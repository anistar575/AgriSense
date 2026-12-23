"""
AgriSense Phase 3: Mandi Price Time-Series Forecaster.

Forecasts wholesale mandi harvest-month prices (`₹/tonne`) from
`data/processed/monthly_mandi_prices.csv` using `statsmodels`
Holt-Winters Exponential Smoothing with automatic SARIMAX / damped-trend /
sparse-history fallbacks.

Handles real dataset nuances cleanly:
  - Extracts the longest contiguous trailing monthly segment (interpolating
    short gaps <= 2 months) so sparse legacy observations (e.g., 2016–2017)
    never create multi-year NaN holes before the 2024–2026 series.
  - Falls back transparently with wide uncertainty intervals when a
    `(state, crop_id)` series has < 12 contiguous months (e.g., `blackgram`,
    `mungbean` with only 1 historical observation).
  - Computes 95% confidence intervals, 12-month historical chart series,
    monthly forecast trajectory up to the target harvest month, and
    annualized + 12-month price volatility percentages.
"""

from __future__ import annotations

import json
import logging
import warnings
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from statsmodels.tsa.holtwinters import ExponentialSmoothing
from statsmodels.tsa.statespace.sarimax import SARIMAX

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("agrisense.forecaster")

ROOT_DIR = Path(__file__).resolve().parents[2]
PRICE_DATA_PATH = ROOT_DIR / "data" / "processed" / "monthly_mandi_prices.csv"
REGISTRY_PATH = ROOT_DIR / "models" / "price_forecaster.joblib"

# Canonical peak harvest month (1..12) per Indian cropping season
SEASON_HARVEST_MONTH: dict[str, int] = {
    "kharif": 11,      # November peak Kharif harvest arrivals
    "rabi": 4,         # April peak Rabi harvest arrivals
    "summer": 6,       # June Zaid / Summer harvest
    "zaid": 6,
    "autumn": 10,      # October
    "winter": 1,       # January
    "whole year": 12,  # +6 months fallback handled dynamically below
}

Z_95 = 1.96


@lru_cache(maxsize=2)
def _load_prices_cached(path_str: str) -> pd.DataFrame:
    df = pd.read_csv(path_str)
    df["dt"] = pd.to_datetime(df["year_month"] + "-01")
    return df.sort_values(["state", "crop_id", "dt"]).reset_index(drop=True)


def _extract_contiguous_trailing_series(
    subset: pd.DataFrame, max_gap_months: int = 2
) -> tuple[pd.Series, pd.DataFrame]:
    """
    Split a `(state, crop_id)` frame at gaps larger than `max_gap_months`
    and return the most recent contiguous segment as a monthly `Series`
    (`freq="MS"`) plus its aligned metadata rows.
    """
    sub = subset.sort_values("dt").drop_duplicates(subset=["dt"], keep="last").copy()
    if len(sub) == 0:
        return pd.Series(dtype=float), sub

    month_diffs = (
        (sub["dt"].dt.year.diff() * 12 + sub["dt"].dt.month.diff())
        .fillna(1)
        .to_numpy()
    )
    break_indices = np.where(month_diffs > (max_gap_months + 1))[0]
    start_idx = int(break_indices[-1]) if len(break_indices) > 0 else 0
    tail = sub.iloc[start_idx:].copy()

    idx = pd.date_range(tail["dt"].min(), tail["dt"].max(), freq="MS")
    s = tail.set_index("dt")["median_price_inr_tonne"].reindex(idx).astype(float)
    s = s.interpolate(method="linear").bfill().ffill()
    s.index.freq = "MS"
    return s, tail


def _months_to_harvest(last_dt: pd.Timestamp, target_season: str) -> tuple[int, pd.Timestamp]:
    season_key = str(target_season).strip().lower()
    if season_key == "whole year":
        horizon = 6
        return horizon, last_dt + pd.DateOffset(months=horizon)

    target_month = SEASON_HARVEST_MONTH.get(season_key, 11)
    months_ahead = (target_month - last_dt.month) % 12
    if months_ahead == 0:
        months_ahead = 12
    harvest_dt = last_dt + pd.DateOffset(months=months_ahead)
    return int(months_ahead), harvest_dt


def _compute_volatility_metrics(series: pd.Series) -> dict[str, float]:
    """Compute month-over-month return volatility (%) and 12-month CV (%)."""
    tail = series.iloc[-12:] if len(series) >= 12 else series
    mean_val = float(tail.mean())
    cv_pct = (float(tail.std(ddof=1)) / mean_val * 100.0) if (len(tail) > 1 and mean_val > 0) else 0.0

    log_rets = np.log(tail / tail.shift(1)).dropna()
    if len(log_rets) >= 2:
        monthly_vol_pct = float(log_rets.std(ddof=1)) * 100.0
        annualized_vol_pct = monthly_vol_pct * float(np.sqrt(12))
    else:
        monthly_vol_pct = 0.0
        annualized_vol_pct = 0.0

    return {
        "monthly_volatility_pct": round(monthly_vol_pct, 2),
        "annualized_volatility_pct": round(annualized_vol_pct, 2),
        "cv_12m_pct": round(cv_pct, 2),
    }


def _fit_forecast_model(
    series: pd.Series, horizon: int
) -> tuple[np.ndarray, np.ndarray, np.ndarray, str, dict[str, float]]:
    """
    Fit forecasting model with automatic fallback order:
      1. Holt-Winters additive damped trend + additive seasonality (period=12) [>= 24 pts]
      2. SARIMAX(1,1,1)(0,1,1,12) [>= 24 pts]
      3. SARIMAX(1,1,0) non-seasonal [>= 12 pts]
      4. Holt-Winters / ExponentialSmoothing damped trend [>= 6 pts]
      5. Last observed value fallback [< 6 pts]
    Returns (mean_fc, lower_95, upper_95, model_name, diagnostics).
    """
    n = len(series)
    values = series.to_numpy(dtype=float)

    # 1. Holt-Winters Additive Seasonal (primary for >= 24 contiguous months)
    if n >= 24:
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                hw = ExponentialSmoothing(
                    series,
                    trend="add",
                    damped_trend=True,
                    seasonal="add",
                    seasonal_periods=12,
                    initialization_method="estimated",
                ).fit(optimized=True, use_brute=False)
                fc = np.asarray(hw.forecast(horizon), dtype=float)
                resid = np.asarray(hw.resid, dtype=float)
                resid = resid[np.isfinite(resid)]
                sigma = float(np.std(resid, ddof=1)) if len(resid) > 2 else float(np.std(values, ddof=1)) * 0.08
                if np.all(np.isfinite(fc)) and np.all(fc > 0):
                    # Expanding horizon uncertainty band: sigma * sqrt(h)
                    steps = np.arange(1, horizon + 1, dtype=float)
                    margin = Z_95 * sigma * np.sqrt(steps)
                    low = np.maximum(0.0, fc - margin)
                    high = fc + margin
                    return (
                        fc,
                        low,
                        high,
                        "holt_winters_additive_damped",
                        {
                            "in_sample_rmse": round(float(np.sqrt(np.mean(resid**2))), 2),
                            "aic": round(float(hw.aic), 2) if np.isfinite(hw.aic) else float("nan"),
                        },
                    )
        except Exception as exc:
            logger.debug("Holt-Winters failed: %s; trying SARIMAX.", exc)

    # 2. Seasonal SARIMAX(1,1,1)(0,1,1,12) fallback
    if n >= 24:
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                sarima = SARIMAX(
                    series,
                    order=(1, 1, 1),
                    seasonal_order=(0, 1, 1, 12),
                    enforce_stationarity=False,
                    enforce_invertibility=False,
                ).fit(disp=False, maxiter=80)
                fc_obj = sarima.get_forecast(steps=horizon)
                fc = np.asarray(fc_obj.predicted_mean, dtype=float)
                ci = np.asarray(fc_obj.conf_int(alpha=0.05), dtype=float)
                if np.all(np.isfinite(fc)) and np.all(fc > 0):
                    resid = np.asarray(sarima.resid, dtype=float)
                    resid = resid[np.isfinite(resid)]
                    return (
                        fc,
                        np.maximum(0.0, ci[:, 0]),
                        ci[:, 1],
                        "sarimax_111_011_12",
                        {
                            "in_sample_rmse": round(float(np.sqrt(np.mean(resid**2))), 2),
                            "aic": round(float(sarima.aic), 2) if np.isfinite(sarima.aic) else float("nan"),
                        },
                    )
        except Exception as exc:
            logger.debug("Seasonal SARIMAX failed: %s; trying non-seasonal SARIMAX.", exc)

    # 3. Non-seasonal SARIMAX(1,1,0)
    if n >= 12:
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                sarima = SARIMAX(
                    series,
                    order=(1, 1, 0),
                    enforce_stationarity=False,
                    enforce_invertibility=False,
                ).fit(disp=False, maxiter=60)
                fc_obj = sarima.get_forecast(steps=horizon)
                fc = np.asarray(fc_obj.predicted_mean, dtype=float)
                ci = np.asarray(fc_obj.conf_int(alpha=0.05), dtype=float)
                if np.all(np.isfinite(fc)) and np.all(fc > 0):
                    resid = np.asarray(sarima.resid, dtype=float)
                    resid = resid[np.isfinite(resid)]
                    return (
                        fc,
                        np.maximum(0.0, ci[:, 0]),
                        ci[:, 1],
                        "sarimax_110",
                        {
                            "in_sample_rmse": round(float(np.sqrt(np.mean(resid**2))), 2),
                            "aic": round(float(sarima.aic), 2) if np.isfinite(sarima.aic) else float("nan"),
                        },
                    )
        except Exception as exc:
            logger.debug("Non-seasonal SARIMAX failed: %s; trying damped ETS.", exc)

    # 4. Damped trend ETS fallback (>= 6 observations)
    if n >= 6:
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                ets = ExponentialSmoothing(
                    series,
                    trend="add",
                    damped_trend=True,
                    seasonal=None,
                    initialization_method="estimated",
                ).fit(optimized=True, use_brute=False)
                fc = np.asarray(ets.forecast(horizon), dtype=float)
                resid = np.asarray(ets.resid, dtype=float)
                resid = resid[np.isfinite(resid)]
                sigma = float(np.std(resid, ddof=1)) if len(resid) > 2 else float(np.std(values, ddof=1)) * 0.12
                steps = np.arange(1, horizon + 1, dtype=float)
                margin = Z_95 * sigma * np.sqrt(steps)
                return (
                    np.maximum(0.0, fc),
                    np.maximum(0.0, fc - margin),
                    fc + margin,
                    "holt_damped_trend",
                    {"in_sample_rmse": round(float(np.sqrt(np.mean(resid**2))), 2)},
                )
        except Exception as exc:
            logger.debug("Damped trend ETS failed: %s; using naive fallback.", exc)

    # 5. Sparse-history last-observed fallback (honest wide uncertainty band)
    last_val = float(values[-1]) if n > 0 else 0.0
    fc = np.full(horizon, last_val, dtype=float)
    steps = np.arange(1, horizon + 1, dtype=float)
    # Use ±15% growing uncertainty when history is sparse (< 6 months)
    margin = last_val * 0.15 * np.sqrt(steps / 3.0)
    return (
        fc,
        np.maximum(0.0, fc - margin),
        fc + margin,
        "sparse_last_observed_fallback",
        {"in_sample_rmse": 0.0},
    )


def forecast_mandi_price(
    state: str,
    crop_id: str,
    target_season: str = "Rabi",
    data_path: Path | str = PRICE_DATA_PATH,
) -> dict[str, Any]:
    """
    Forecast harvest-month wholesale mandi price (`₹/tonne`) for `(state, crop_id)`.

    Args:
        state: State name (e.g., `"Andhra Pradesh"`).
        crop_id: Canonical lowercase crop_id (e.g., `"rice"`, `"chickpea"`).
        target_season: Target cropping season (`"Kharif"`, `"Rabi"`, `"Summer"`,
            `"Autumn"`, `"Winter"`, `"Whole Year"`).
        data_path: Optional override path to `monthly_mandi_prices.csv`.

    Returns:
        Dictionary containing forecasted harvest-month price (`₹/tonne`),
        95% confidence interval (`low`, `high`), 12-month historical series,
        monthly forecast trajectory, volatility metrics, MSP comparison,
        and model diagnostics.
    """
    path = Path(data_path).resolve()
    if not path.exists():
        raise FileNotFoundError(
            f"Monthly mandi prices not found at {path}. Run backend/preprocessing/schema_normalizer.py first."
        )

    df = _load_prices_cached(str(path))
    st = str(state).strip()
    cid = str(crop_id).strip().lower()

    scope = "state"
    subset = df[(df["state"] == st) & (df["crop_id"] == cid)]
    if subset.empty:
        # Fallback to national monthly median across available states for that crop
        crop_all = df[df["crop_id"] == cid]
        if crop_all.empty:
            raise ValueError(f"No mandi price history available for crop_id='{cid}'.")
        subset = (
            crop_all.groupby(["year_month", "dt"], as_index=False)
            .agg(
                median_price_inr_tonne=("median_price_inr_tonne", "median"),
                msp_inr_tonne=("msp_inr_tonne", "median"),
            )
            .sort_values("dt")
        )
        scope = "national_fallback"

    series, tail_df = _extract_contiguous_trailing_series(subset)
    last_dt = series.index[-1]
    horizon, harvest_dt = _months_to_harvest(last_dt, target_season)

    fc, low, high, model_used, diagnostics = _fit_forecast_model(series, horizon)
    vol = _compute_volatility_metrics(series)

    # Historical 12-month series (for frontend charting)
    hist_tail = tail_df.iloc[-12:]
    msp_lookup = {
        row.year_month: (None if pd.isna(row.msp_inr_tonne) else round(float(row.msp_inr_tonne), 2))
        for row in hist_tail.itertuples(index=False)
    }
    historical_12m = [
        {
            "year_month": str(dt.strftime("%Y-%m")),
            "price_inr_tonne": round(float(val), 2),
            "msp_inr_tonne": msp_lookup.get(str(dt.strftime("%Y-%m"))),
        }
        for dt, val in series.iloc[-12:].items()
    ]

    # Monthly forecast trajectory from +1 month through target harvest month
    fc_dates = pd.date_range(last_dt + pd.DateOffset(months=1), periods=horizon, freq="MS")
    forecast_trajectory = [
        {
            "year_month": str(dt.strftime("%Y-%m")),
            "forecast_price_inr_tonne": round(float(m), 2),
            "low_95_inr_tonne": round(float(lo), 2),
            "high_95_inr_tonne": round(float(hi), 2),
        }
        for dt, m, lo, hi in zip(fc_dates, fc, low, high)
    ]

    harvest_price = round(float(fc[-1]), 2)
    ci_low = round(float(low[-1]), 2)
    ci_high = round(float(high[-1]), 2)
    last_price = round(float(series.iloc[-1]), 2)
    expected_change_pct = round(((harvest_price - last_price) / last_price * 100.0), 2) if last_price > 0 else 0.0

    latest_msp_series = tail_df["msp_inr_tonne"].dropna()
    latest_msp = round(float(latest_msp_series.iloc[-1]), 2) if not latest_msp_series.empty else None
    price_vs_msp_pct = (
        round(((harvest_price - latest_msp) / latest_msp * 100.0), 2)
        if latest_msp and latest_msp > 0
        else None
    )

    warning_msg: str | None = None
    if model_used == "sparse_last_observed_fallback":
        warning_msg = (
            f"Only {len(series)} contiguous monthly record(s) available (latest {last_dt.strftime('%Y-%m')}). "
            "Forecast uses last observed price with widened uncertainty band."
        )
    elif scope == "national_fallback":
        warning_msg = (
            f"No state-level price series for ({st}, {cid}); using aggregated national median series."
        )

    return {
        "state": st,
        "crop_id": cid,
        "target_season": str(target_season).strip(),
        "price_scope": scope,
        "unit": "INR / tonne",
        "model_used": model_used,
        "history_months_used": int(len(series)),
        "latest_observed_month": str(last_dt.strftime("%Y-%m")),
        "latest_observed_price_inr_tonne": last_price,
        "harvest_month": str(harvest_dt.strftime("%Y-%m")),
        "horizon_months": horizon,
        "forecast_price_inr_tonne": harvest_price,
        "expected_change_pct": expected_change_pct,
        "confidence_interval_95": {
            "low": ci_low,
            "high": ci_high,
        },
        "volatility_pct": vol["annualized_volatility_pct"],
        "volatility_metrics": vol,
        "latest_msp_inr_tonne": latest_msp,
        "price_vs_msp_pct": price_vs_msp_pct,
        "historical_12m": historical_12m,
        "forecast_trajectory": forecast_trajectory,
        "diagnostics": diagnostics,
        "warning": warning_msg,
    }


def _evaluate_backtest(data_path: Path) -> dict[str, Any]:
    """
    Honest rolling holdout backtest across all contiguous >= 24-month series:
    holds out the final 4 months (2026-09 to 2026-12) and evaluates MAE / MAPE.
    """
    df = _load_prices_cached(str(data_path.resolve()))
    abs_errors: list[float] = []
    pct_errors: list[float] = []
    model_counts: dict[str, int] = {}
    tested_series = 0

    for (state, crop_id), grp in df.groupby(["state", "crop_id"]):
        series, _ = _extract_contiguous_trailing_series(grp)
        if len(series) < 28:
            continue
        train = series.iloc[:-4]
        actual = series.iloc[-4:].to_numpy(dtype=float)
        fc, _, _, model_used, _ = _fit_forecast_model(train, horizon=4)
        err = np.abs(actual - fc)
        abs_errors.extend(err.tolist())
        pct_errors.extend((err / np.maximum(actual, 1.0) * 100.0).tolist())
        model_counts[model_used] = model_counts.get(model_used, 0) + 1
        tested_series += 1

    return {
        "backtest_strategy": "Last 4 months holdout (2026-09 to 2026-12) across all contiguous series >= 28 months",
        "tested_series_count": tested_series,
        "mae_inr_tonne": round(float(np.mean(abs_errors)), 2) if abs_errors else None,
        "mape_pct": round(float(np.mean(pct_errors)), 2) if pct_errors else None,
        "model_selection_counts": model_counts,
    }


def build_and_save_forecaster_registry(
    data_path: Path = PRICE_DATA_PATH,
    registry_path: Path = REGISTRY_PATH,
) -> dict[str, Any]:
    """
    Run backtest evaluation across all mandi series, precompute summary metadata
    and default Rabi/Kharif baseline forecasts, and save `models/price_forecaster.joblib`.
    """
    df = _load_prices_cached(str(data_path.resolve()))
    logger.info("Evaluating price forecaster backtest across all (state, crop_id) series...")
    backtest = _evaluate_backtest(data_path)
    logger.info(
        "  Backtest (%d series) -> MAE=%.2f ₹/t | MAPE=%.2f%% | Models=%s",
        backtest["tested_series_count"],
        backtest["mae_inr_tonne"] or 0.0,
        backtest["mape_pct"] or 0.0,
        backtest["model_selection_counts"],
    )

    series_catalog: dict[str, dict[str, Any]] = {}
    for (state, crop_id), grp in df.groupby(["state", "crop_id"]):
        series, _ = _extract_contiguous_trailing_series(grp)
        key = f"{state}||{crop_id}"
        series_catalog[key] = {
            "state": str(state),
            "crop_id": str(crop_id),
            "total_months": int(len(grp)),
            "contiguous_trailing_months": int(len(series)),
            "start_month": str(series.index[0].strftime("%Y-%m")),
            "end_month": str(series.index[-1].strftime("%Y-%m")),
            "latest_price_inr_tonne": round(float(series.iloc[-1]), 2),
        }

    bundle: dict[str, Any] = {
        "model_family": "statsmodels Holt-Winters Additive Damped + SARIMAX Auto-Fallback",
        "price_data_path": str(data_path.relative_to(ROOT_DIR)) if data_path.is_relative_to(ROOT_DIR) else str(data_path),
        "unit": "INR / tonne",
        "season_harvest_months": SEASON_HARVEST_MONTH,
        "backtest_metrics": backtest,
        "series_count": len(series_catalog),
        "series_catalog": series_catalog,
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }

    registry_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, registry_path, compress=3)
    logger.info("Saved price forecaster registry to %s (%.2f KB)", registry_path, registry_path.stat().st_size / 1024)
    return bundle


if __name__ == "__main__":
    reg = build_and_save_forecaster_registry()
    print("\n=== Forecaster Backtest Metrics ===")
    print(json.dumps(reg["backtest_metrics"], indent=2))
    print("\n=== Sample Forecasts ===")
    samples = [
        ("Andhra Pradesh", "rice", "Kharif"),
        ("Madhya Pradesh", "chickpea", "Rabi"),
        ("Maharashtra", "onion", "Rabi"),
        ("Punjab", "wheat", "Rabi"),
        ("Telangana", "mungbean", "Kharif"),
    ]
    for st, cid, seas in samples:
        res = forecast_mandi_price(st, cid, seas)
        print(
            f"  {st:16s} | {cid:10s} | {seas:6s} -> "
            f"harvest={res['harvest_month']} | fc={res['forecast_price_inr_tonne']:,.2f} ₹/t "
            f"(95% CI: [{res['confidence_interval_95']['low']:,.2f}, {res['confidence_interval_95']['high']:,.2f}]) | "
            f"vol={res['volatility_pct']:.2f}% | model={res['model_used']}"
        )
