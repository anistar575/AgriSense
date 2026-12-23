"""
AgriSense Phase 4: Deterministic Agent Tools.

Wraps Phase 2 EDA functions and Phase 3 ML / time-series forecasting models
into clean, structured Python tool functions with zero LLM math:
  1. `run_agronomic_eda_tool`
  2. `predict_crop_suitability_tool`
  3. `predict_crop_yield_tool`
  4. `forecast_market_roi_tool`
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from backend.ml_pipeline.forecaster import forecast_mandi_price
from backend.ml_pipeline.train_classifier import predict_top_crops
from backend.ml_pipeline.train_regressor import predict_yield
from backend.preprocessing.eda_tools import (
    compute_feature_correlations,
    detect_soil_outliers,
)

ROOT_DIR = Path(__file__).resolve().parents[2]
METADATA_CATALOG_PATH = ROOT_DIR / "data" / "processed" / "metadata_catalog.json"

# Indicative CACP / Ministry of Agriculture A2+FL cultivation cost benchmarks (INR / hectare)
# Clearly tagged as indicative planning estimates inside every tool response.
TYPICAL_CULTIVATION_COST_INR_HA: dict[str, float] = {
    "rice": 58000.0,
    "wheat": 44000.0,
    "maize": 38000.0,
    "cotton": 68000.0,
    "chickpea": 32000.0,
    "pigeonpeas": 36000.0,
    "mungbean": 24000.0,
    "blackgram": 25000.0,
    "lentil": 28000.0,
    "mothbeans": 22000.0,
    "kidneybeans": 38000.0,
    "groundnut": 52000.0,
    "soybean": 35000.0,
    "mustard": 32000.0,
    "onion": 92000.0,
    "potato": 115000.0,
    "tomato": 110000.0,
    "sugarcane": 140000.0,
    "jute": 48000.0,
    "coconut": 55000.0,
    "coffee": 95000.0,
    "banana": 160000.0,
    "mango": 65000.0,
    "apple": 145000.0,
    "grapes": 210000.0,
    "orange": 78000.0,
    "papaya": 105000.0,
    "pomegranate": 125000.0,
    "watermelon": 58000.0,
    "muskmelon": 55000.0,
}
DEFAULT_CULTIVATION_COST_INR_HA = 45000.0


@lru_cache(maxsize=2)
def _load_catalog_cached(path_str: str) -> dict[str, Any]:
    with Path(path_str).open("r", encoding="utf-8") as fh:
        return json.load(fh)


def get_metadata_catalog() -> dict[str, Any]:
    """Load `data/processed/metadata_catalog.json` (cached)."""
    if not METADATA_CATALOG_PATH.exists():
        raise FileNotFoundError(
            f"Metadata catalog not found at {METADATA_CATALOG_PATH}. "
            "Run backend/preprocessing/schema_normalizer.py first."
        )
    return _load_catalog_cached(str(METADATA_CATALOG_PATH.resolve()))


def _display_name(crop_id: str, catalog: dict[str, Any]) -> str:
    entry = catalog.get("crops", {}).get(crop_id)
    if entry and entry.get("display_name"):
        return str(entry["display_name"])
    return crop_id.replace("_", " ").title()


def run_agronomic_eda_tool(
    soil_inputs: dict[str, float],
    target_crop_id: str | None = None,
) -> dict[str, Any]:
    """
    Tool 1: Run deterministic IQR outlier detection and correlation analysis
    over farmer soil & climate inputs.
    """
    outlier_report = detect_soil_outliers(soil_inputs, crop_id=target_crop_id)
    correlations = compute_feature_correlations(top_n_pairs=6)

    constraints: list[str] = []
    for feat in outlier_report["flagged_features"]:
        info = outlier_report["features"][feat]
        constraints.append(info["message"])

    return {
        "outlier_report": outlier_report,
        "correlations": {
            "n_samples": correlations["n_samples"],
            "features": correlations["features"],
            "pearson": correlations["pearson"],
            "spearman": correlations["spearman"],
            "strongest_pairs": correlations["strongest_pairs"],
        },
        "constraints": constraints,
    }


def predict_crop_suitability_tool(
    soil_inputs: dict[str, float],
    top_k: int = 3,
) -> dict[str, Any]:
    """
    Tool 2: Run the trained crop suitability classifier and enrich the top-k
    recommendations with catalog metadata and price availability flags.
    """
    catalog = get_metadata_catalog()
    price_crops = set(catalog.get("price_crops", []))
    raw = predict_top_crops(soil_inputs, top_k=top_k)

    enriched: list[dict[str, Any]] = []
    for rec in raw["recommendations"]:
        cid = rec["crop_id"]
        crop_meta = catalog.get("crops", {}).get(cid, {})
        enriched.append(
            {
                **rec,
                "display_name": _display_name(cid, catalog),
                "has_yield_history": bool(crop_meta.get("has_yield_history", False)),
                "has_price_history": cid in price_crops,
                "observed_seasons": crop_meta.get("seasons", []),
            }
        )

    return {
        "model_name": raw["model_name"],
        "is_calibrated": raw["is_calibrated"],
        "cv_metrics": raw["cv_metrics"],
        "global_feature_importances": raw["global_feature_importances"],
        "input_features": raw["input_features"],
        "recommendations": enriched,
    }


def predict_crop_yield_tool(
    state: str,
    district: str,
    season: str,
    candidates: list[dict[str, Any]],
    rainfall: float | None = None,
    temperature: float | None = None,
) -> dict[str, Any]:
    """
    Tool 3: Predict expected yield (`tonnes / hectare`) and attach honest
    regression validation metrics (`RMSE`, `MAE`, `R²`) for each candidate crop.
    """
    catalog = get_metadata_catalog()
    predictions: list[dict[str, Any]] = []
    shared_metrics: dict[str, Any] = {}

    for rec in candidates:
        cid = rec["crop_id"]
        y_res = predict_yield(
            state=state,
            district=district,
            season=season,
            crop_id=cid,
            rainfall=rainfall,
            temperature=temperature,
        )
        if not shared_metrics:
            shared_metrics = {
                "model_name": y_res["model_metrics"]["model_name"],
                "overall_holdout": y_res["model_metrics"]["overall_holdout"],
                "core_14_crops_holdout": y_res["model_metrics"]["core_14_crops_holdout"],
                "temporal_2023_2026": y_res["model_metrics"]["temporal_2023_2026"],
            }

        predictions.append(
            {
                "agronomic_rank": rec.get("rank"),
                "crop_id": cid,
                "display_name": rec.get("display_name") or _display_name(cid, catalog),
                "suitability_pct": rec.get("confidence_pct"),
                "predicted_yield_t_ha": y_res["predicted_yield_t_ha"],
                "raw_ml_prediction_t_ha": y_res["raw_ml_prediction_t_ha"],
                "prediction_source": y_res["prediction_source"],
                "historical_sample_count": y_res["historical_sample_count"],
                "historical_median_t_ha": y_res["historical_median_t_ha"],
                "confidence_note": y_res["confidence_note"],
                "climate_inputs_used": y_res["climate_inputs_used"],
                "crop_holdout_metrics": y_res["model_metrics"].get("crop_holdout"),
            }
        )

    return {
        "state": state,
        "district": district,
        "season": season,
        "model_metrics": shared_metrics,
        "predictions": predictions,
    }


def forecast_market_roi_tool(
    state: str,
    season: str,
    yield_predictions: list[dict[str, Any]],
    area_ha: float = 1.0,
) -> dict[str, Any]:
    """
    Tool 4: Forecast harvest-month mandi prices (`₹/tonne`), compute
    `Expected Revenue = Predicted Yield × Forecasted Harvest Price`, estimate
    net profit after typical CACP cultivation cost, and rank crops by ROI%.
    Explicitly flags when the #2 or #3 agronomic crop outperforms #1 financially.
    """
    area = max(0.01, float(area_ha))
    catalog = get_metadata_catalog()
    rows: list[dict[str, Any]] = []

    for pred in yield_predictions:
        cid = pred["crop_id"]
        display_name = pred.get("display_name") or _display_name(cid, catalog)
        yield_t_ha = float(pred["predicted_yield_t_ha"])
        cost_ha = float(TYPICAL_CULTIVATION_COST_INR_HA.get(cid, DEFAULT_CULTIVATION_COST_INR_HA))
        cost_source = (
            "cacp_benchmark" if cid in TYPICAL_CULTIVATION_COST_INR_HA else "default_estimate"
        )

        row: dict[str, Any] = {
            "agronomic_rank": pred.get("agronomic_rank"),
            "crop_id": cid,
            "display_name": display_name,
            "suitability_pct": pred.get("suitability_pct"),
            "predicted_yield_t_ha": round(yield_t_ha, 4),
            "cultivation_cost_inr_ha": round(cost_ha, 2),
            "cultivation_cost_source": cost_source,
            "total_cultivation_cost_inr": round(cost_ha * area, 2),
            "area_ha": round(area, 2),
        }

        try:
            fc = forecast_mandi_price(state=state, crop_id=cid, target_season=season)
            price = float(fc["forecast_price_inr_tonne"])
            ci_low = float(fc["confidence_interval_95"]["low"])
            ci_high = float(fc["confidence_interval_95"]["high"])

            rev_ha = yield_t_ha * price
            rev_low_ha = yield_t_ha * ci_low
            rev_high_ha = yield_t_ha * ci_high
            net_profit_ha = rev_ha - cost_ha
            roi_pct = (net_profit_ha / cost_ha * 100.0) if cost_ha > 0 else 0.0
            breakeven_price = (cost_ha / yield_t_ha) if yield_t_ha > 0 else None

            row.update(
                {
                    "price_available": True,
                    "price_scope": fc["price_scope"],
                    "price_model": fc["model_used"],
                    "harvest_month": fc["harvest_month"],
                    "horizon_months": fc["horizon_months"],
                    "latest_observed_month": fc["latest_observed_month"],
                    "latest_observed_price_inr_tonne": fc["latest_observed_price_inr_tonne"],
                    "forecast_price_inr_tonne": round(price, 2),
                    "expected_price_change_pct": fc["expected_change_pct"],
                    "confidence_interval_95": fc["confidence_interval_95"],
                    "volatility_pct": fc["volatility_pct"],
                    "volatility_metrics": fc["volatility_metrics"],
                    "latest_msp_inr_tonne": fc["latest_msp_inr_tonne"],
                    "price_vs_msp_pct": fc["price_vs_msp_pct"],
                    "expected_revenue_inr_ha": round(rev_ha, 2),
                    "expected_revenue_low_inr_ha": round(rev_low_ha, 2),
                    "expected_revenue_high_inr_ha": round(rev_high_ha, 2),
                    "net_profit_inr_ha": round(net_profit_ha, 2),
                    "roi_pct": round(roi_pct, 2),
                    "total_expected_revenue_inr": round(rev_ha * area, 2),
                    "total_net_profit_inr": round(net_profit_ha * area, 2),
                    "break_even_price_inr_tonne": round(breakeven_price, 2) if breakeven_price is not None else None,
                    "historical_12m": fc["historical_12m"],
                    "forecast_trajectory": fc["forecast_trajectory"],
                    "price_warning": fc["warning"],
                }
            )
        except Exception:
            row.update(
                {
                    "price_available": False,
                    "price_scope": None,
                    "price_model": None,
                    "harvest_month": None,
                    "horizon_months": None,
                    "latest_observed_month": None,
                    "latest_observed_price_inr_tonne": None,
                    "forecast_price_inr_tonne": None,
                    "expected_price_change_pct": None,
                    "confidence_interval_95": None,
                    "volatility_pct": None,
                    "volatility_metrics": None,
                    "latest_msp_inr_tonne": None,
                    "price_vs_msp_pct": None,
                    "expected_revenue_inr_ha": None,
                    "expected_revenue_low_inr_ha": None,
                    "expected_revenue_high_inr_ha": None,
                    "net_profit_inr_ha": None,
                    "roi_pct": None,
                    "total_expected_revenue_inr": None,
                    "total_net_profit_inr": None,
                    "break_even_price_inr_tonne": None,
                    "historical_12m": [],
                    "forecast_trajectory": [],
                    "price_warning": (
                        f"No Agmarknet mandi price history available for '{cid}' in the processed dataset."
                    ),
                }
            )

        rows.append(row)

    # Rank crops with valid price forecasts by ROI% (net profit tie-breaker)
    priced_rows = [r for r in rows if r["price_available"]]
    priced_rows.sort(
        key=lambda r: (float(r["roi_pct"]), float(r["net_profit_inr_ha"])),
        reverse=True,
    )
    rank_lookup = {r["crop_id"]: idx for idx, r in enumerate(priced_rows, start=1)}
    for r in rows:
        r["roi_rank"] = rank_lookup.get(r["crop_id"])

    # Determine agronomic #1 vs economic #1 override insight
    agro_winner = next((r for r in rows if r["agronomic_rank"] == 1), rows[0] if rows else None)
    econ_winner = priced_rows[0] if priced_rows else None

    override = False
    override_callout: str | None = None
    if agro_winner and econ_winner:
        if agro_winner["crop_id"] != econ_winner["crop_id"] and agro_winner["price_available"]:
            override = True
            profit_diff = float(econ_winner["net_profit_inr_ha"]) - float(agro_winner["net_profit_inr_ha"])
            roi_diff = float(econ_winner["roi_pct"]) - float(agro_winner["roi_pct"])
            override_callout = (
                f"Economic Override: #{econ_winner['agronomic_rank']} agronomic pick "
                f"{econ_winner['display_name']} outperforms #1 agronomic pick "
                f"{agro_winner['display_name']} financially by "
                f"+₹{profit_diff:,.0f}/ha net profit ({roi_diff:+.1f}% ROI), "
                f"yielding {econ_winner['roi_pct']:.1f}% ROI vs {agro_winner['roi_pct']:.1f}% ROI."
            )
        elif agro_winner["crop_id"] != econ_winner["crop_id"] and not agro_winner["price_available"]:
            override = True
            override_callout = (
                f"Price Coverage Note: #1 agronomic pick {agro_winner['display_name']} has no "
                f"Agmarknet price series in the dataset, so #{econ_winner['agronomic_rank']} "
                f"agronomic pick {econ_winner['display_name']} leads priced ROI analysis at "
                f"{econ_winner['roi_pct']:.1f}% ROI (₹{econ_winner['net_profit_inr_ha']:,.0f}/ha net profit)."
            )

    return {
        "state": state,
        "season": season,
        "area_ha": round(area, 2),
        "currency": "INR (₹)",
        "cost_basis_note": (
            "Cultivation costs use indicative CACP / Ministry of Agriculture A2+FL "
            "cost-of-cultivation benchmarks (₹/ha). Actual farm costs vary by input prices and irrigation."
        ),
        "comparison_table": rows,
        "agronomic_winner_crop_id": agro_winner["crop_id"] if agro_winner else None,
        "economic_winner_crop_id": econ_winner["crop_id"] if econ_winner else None,
        "agronomic_vs_economic_override": override,
        "override_callout": override_callout,
        "priced_crop_count": len(priced_rows),
    }
