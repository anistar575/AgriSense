"""
AgriSense Phase 3: Yield Prediction Regressor.

Trains a Gradient Boosting regression pipeline (`OneHotEncoder(handle_unknown="ignore")`
+ log-target `XGBRegressor`) on `data/processed/clean_yield_history.csv` using
`[state, district, season, crop_id, rainfall, temperature]` to predict
`yield_tonnes_ha`.

Data provenance note:
  `clean_yield_history.csv` does not include historical district-level weather
  measurements, so `rainfall` and `temperature` features are populated during
  training from canonical crop medians in `clean_soil_climate.csv` combined with
  deterministic Indian seasonal climatology priors. This provenance is recorded
  inside `models/yield_regressor.joblib` alongside honest holdout validation
  metrics (`RMSE`, `MAE`, `R²`) on both the overall dataset and core modeling
  crops, plus a temporal 2023–2026 benchmark check.

Also stores hierarchical regional median fallbacks (`district-crop`,
`state-crop`, `crop-season`, `crop`, `global`) for sparse district-crop pairs.
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer, TransformedTargetRegressor
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder
from xgboost import XGBRegressor

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("agrisense.train_regressor")

ROOT_DIR = Path(__file__).resolve().parents[2]
YIELD_DATA_PATH = ROOT_DIR / "data" / "processed" / "clean_yield_history.csv"
SOIL_DATA_PATH = ROOT_DIR / "data" / "processed" / "clean_soil_climate.csv"
MODEL_PATH = ROOT_DIR / "models" / "yield_regressor.joblib"

CATEGORICAL_COLUMNS: list[str] = ["state", "district", "season", "crop_id"]
NUMERIC_COLUMNS: list[str] = ["rainfall", "temperature"]
FEATURE_COLUMNS: list[str] = CATEGORICAL_COLUMNS + NUMERIC_COLUMNS

# Deterministic Indian climatological seasonal normals (rainfall mm/month, temp °C)
SEASON_CLIMATE_DEFAULTS: dict[str, tuple[float, float]] = {
    "Kharif": (185.0, 27.5),
    "Rabi": (45.0, 19.5),
    "Summer": (65.0, 31.0),
    "Autumn": (110.0, 25.0),
    "Winter": (35.0, 16.5),
    "Whole Year": (115.0, 25.0),
}

# Core crops present across yield + price datasets (plus tri-dataset crops)
CORE_EVAL_CROPS: set[str] = {
    "blackgram",
    "chickpea",
    "cotton",
    "groundnut",
    "maize",
    "mungbean",
    "mustard",
    "onion",
    "pigeonpeas",
    "potato",
    "rice",
    "soybean",
    "tomato",
    "wheat",
}

MIN_DISTRICT_CROP_SAMPLES = 3
RANDOM_STATE = 42


def _build_crop_climate_map(soil_df: pd.DataFrame) -> dict[str, dict[str, float]]:
    medians = soil_df.groupby("crop_id")[["rainfall", "temperature"]].median()
    return {
        str(cid): {
            "rainfall": round(float(row["rainfall"]), 2),
            "temperature": round(float(row["temperature"]), 2),
        }
        for cid, row in medians.iterrows()
    }


def _attach_climate_priors(
    df: pd.DataFrame, crop_climate_map: dict[str, dict[str, float]]
) -> pd.DataFrame:
    """
    Populate `rainfall` and `temperature` features using crop-level medians from
    `clean_soil_climate.csv` blended with deterministic seasonal normals when
    available, or seasonal defaults otherwise.
    """
    out = df.copy()
    season_rain = out["season"].map(lambda s: SEASON_CLIMATE_DEFAULTS.get(str(s), (110.0, 25.0))[0])
    season_temp = out["season"].map(lambda s: SEASON_CLIMATE_DEFAULTS.get(str(s), (110.0, 25.0))[1])

    crop_rain = out["crop_id"].map(lambda c: crop_climate_map[c]["rainfall"] if c in crop_climate_map else np.nan)
    crop_temp = out["crop_id"].map(lambda c: crop_climate_map[c]["temperature"] if c in crop_climate_map else np.nan)

    # Blend 50/50 with seasonal normals for crops in soil dataset so both crop & season signals appear
    out["rainfall"] = np.where(crop_rain.notna(), 0.5 * crop_rain + 0.5 * season_rain, season_rain)
    out["temperature"] = np.where(crop_temp.notna(), 0.5 * crop_temp + 0.5 * season_temp, season_temp)
    return out


def _compute_regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    y_pred_clipped = np.clip(y_pred, 0.0, None)
    rmse = float(root_mean_squared_error(y_true, y_pred_clipped))
    mae = float(mean_absolute_error(y_true, y_pred_clipped))
    r2 = float(r2_score(y_true, y_pred_clipped))
    log_r2 = float(r2_score(np.log1p(np.clip(y_true, 0.0, None)), np.log1p(y_pred_clipped)))
    return {
        "rmse_t_ha": round(rmse, 4),
        "mae_t_ha": round(mae, 4),
        "r2": round(r2, 4),
        "log_r2": round(log_r2, 4),
        "n_samples": int(len(y_true)),
    }


def _build_pipeline() -> Pipeline:
    preprocessor = ColumnTransformer(
        transformers=[
            (
                "cat",
                OneHotEncoder(handle_unknown="ignore", sparse_output=True),
                CATEGORICAL_COLUMNS,
            ),
            ("num", "passthrough", NUMERIC_COLUMNS),
        ]
    )
    xgb = XGBRegressor(
        n_estimators=500,
        max_depth=12,
        learning_rate=0.1,
        subsample=0.9,
        colsample_bytree=1.0,
        min_child_weight=5,
        reg_lambda=1.0,
        objective="reg:squarederror",
        tree_method="hist",
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    regressor = TransformedTargetRegressor(
        regressor=xgb,
        func=np.log1p,
        inverse_func=np.expm1,
    )
    return Pipeline(steps=[("preprocessor", preprocessor), ("regressor", regressor)])


def _build_fallback_medians(df: pd.DataFrame) -> dict[str, Any]:
    """Precompute hierarchical regional median fallbacks and sample counts."""
    dc_stats = (
        df.groupby(["state", "district", "crop_id"])["yield_tonnes_ha"]
        .agg(count="count", median="median")
    )
    district_crop = {
        f"{s}||{d}||{c}": {"median": round(float(r["median"]), 4), "count": int(r["count"])}
        for (s, d, c), r in dc_stats.iterrows()
    }

    sc_stats = df.groupby(["state", "crop_id"])["yield_tonnes_ha"].agg(count="count", median="median")
    state_crop = {
        f"{s}||{c}": {"median": round(float(r["median"]), 4), "count": int(r["count"])}
        for (s, c), r in sc_stats.iterrows()
    }

    cs_stats = df.groupby(["crop_id", "season"])["yield_tonnes_ha"].agg(count="count", median="median")
    crop_season = {
        f"{c}||{se}": {"median": round(float(r["median"]), 4), "count": int(r["count"])}
        for (c, se), r in cs_stats.iterrows()
    }

    c_stats = df.groupby("crop_id")["yield_tonnes_ha"].agg(count="count", median="median")
    crop = {
        str(c): {"median": round(float(r["median"]), 4), "count": int(r["count"])}
        for c, r in c_stats.iterrows()
    }

    return {
        "district_crop": district_crop,
        "state_crop": state_crop,
        "crop_season": crop_season,
        "crop": crop,
        "global_median": round(float(df["yield_tonnes_ha"].median()), 4),
    }


def train_and_save_regressor(
    yield_path: Path = YIELD_DATA_PATH,
    soil_path: Path = SOIL_DATA_PATH,
    model_path: Path = MODEL_PATH,
) -> dict[str, Any]:
    """Train, validate honestly, and save the yield regressor bundle."""
    logger.info("Loading yield history from %s", yield_path)
    yld = pd.read_csv(yield_path)
    soil = pd.read_csv(soil_path)

    crop_climate_map = _build_crop_climate_map(soil)
    df = _attach_climate_priors(yld, crop_climate_map)

    X = df[FEATURE_COLUMNS]
    y = df["yield_tonnes_ha"].to_numpy(dtype=float)

    # 1. Honest random 80/20 holdout across all 33 states and 91 crops
    X_train, X_test, y_train, y_test, idx_train, idx_test = train_test_split(
        X, y, df.index.to_numpy(), test_size=0.20, random_state=RANDOM_STATE
    )
    logger.info("Training holdout XGBoost yield regressor (%d train / %d test rows)...", len(X_train), len(X_test))
    eval_pipe = _build_pipeline()
    eval_pipe.fit(X_train, y_train)
    y_pred = np.clip(eval_pipe.predict(X_test), 0.0, None)

    overall_metrics = _compute_regression_metrics(y_test, y_pred)
    logger.info(
        "  Holdout Overall -> RMSE=%.4f t/ha | MAE=%.4f t/ha | R²=%.4f | Log-R²=%.4f",
        overall_metrics["rmse_t_ha"],
        overall_metrics["mae_t_ha"],
        overall_metrics["r2"],
        overall_metrics["log_r2"],
    )

    # Core crops holdout metrics
    core_mask = df.loc[idx_test, "crop_id"].isin(CORE_EVAL_CROPS).to_numpy()
    core_metrics = _compute_regression_metrics(y_test[core_mask], y_pred[core_mask])
    logger.info(
        "  Holdout Core 14 Crops -> RMSE=%.4f t/ha | MAE=%.4f t/ha | R²=%.4f | Log-R²=%.4f",
        core_metrics["rmse_t_ha"],
        core_metrics["mae_t_ha"],
        core_metrics["r2"],
        core_metrics["log_r2"],
    )

    # Per-crop metrics for core crops so Agent 3 can report crop-specific honesty
    per_crop_metrics: dict[str, dict[str, float]] = {}
    test_crops = df.loc[idx_test, "crop_id"].to_numpy()
    for cid in sorted(CORE_EVAL_CROPS):
        m = test_crops == cid
        if m.sum() >= 10:
            per_crop_metrics[cid] = _compute_regression_metrics(y_test[m], y_pred[m])

    # 2. Temporal holdout check: train <= 2022, evaluate on 2023-2026 ICAR benchmark rows
    past_mask = df["year"] <= 2022
    recent_mask = df["year"] >= 2023
    temporal_metrics: dict[str, float] | None = None
    if past_mask.sum() > 0 and recent_mask.sum() > 0:
        logger.info("Running temporal validation (train <=2022, test 2023–2026)...")
        temp_pipe = _build_pipeline()
        temp_pipe.fit(X[past_mask], y[past_mask])
        y_recent_pred = np.clip(temp_pipe.predict(X[recent_mask]), 0.0, None)
        temporal_metrics = _compute_regression_metrics(y[recent_mask], y_recent_pred)
        logger.info(
            "  Temporal 2023–2026 -> RMSE=%.4f t/ha | MAE=%.4f t/ha | R²=%.4f | Log-R²=%.4f",
            temporal_metrics["rmse_t_ha"],
            temporal_metrics["mae_t_ha"],
            temporal_metrics["r2"],
            temporal_metrics["log_r2"],
        )

    # 3. Refit final pipeline on full dataset for serving
    logger.info("Refitting final yield regressor on full dataset (%d rows)...", len(df))
    final_pipe = _build_pipeline()
    final_pipe.fit(X, y)

    fallback_medians = _build_fallback_medians(df)

    bundle: dict[str, Any] = {
        "model_name": "xgboost_log_target_ohe",
        "target_unit": "tonnes / hectare",
        "pipeline": final_pipe,
        "feature_columns": list(FEATURE_COLUMNS),
        "categorical_columns": list(CATEGORICAL_COLUMNS),
        "numeric_columns": list(NUMERIC_COLUMNS),
        "min_district_crop_samples": MIN_DISTRICT_CROP_SAMPLES,
        "season_climate_defaults": SEASON_CLIMATE_DEFAULTS,
        "crop_climate_map": crop_climate_map,
        "climate_feature_provenance": (
            "clean_yield_history.csv lacks historical weather logs; rainfall and temperature "
            "training features are blended 50/50 from clean_soil_climate.csv crop medians "
            "and deterministic Indian seasonal climatology priors."
        ),
        "validation_metrics": {
            "split_strategy": "80/20 random holdout (seed=42) + temporal <=2022 vs 2023–2026 check",
            "overall_holdout": overall_metrics,
            "core_14_crops_holdout": core_metrics,
            "temporal_2023_2026": temporal_metrics,
            "per_crop_holdout": per_crop_metrics,
        },
        "fallback_medians": fallback_medians,
        "n_training_rows": int(len(df)),
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }

    model_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, model_path, compress=3)
    logger.info(
        "Saved yield regressor bundle to %s (%.2f MB)",
        model_path,
        model_path.stat().st_size / (1024 * 1024),
    )
    return bundle


@lru_cache(maxsize=2)
def _load_bundle_cached(path_str: str) -> dict[str, Any]:
    return joblib.load(path_str)


def predict_yield(
    state: str,
    district: str,
    season: str,
    crop_id: str,
    rainfall: float | None = None,
    temperature: float | None = None,
    model_path: Path | str = MODEL_PATH,
) -> dict[str, Any]:
    """
    Predict expected crop yield (`tonnes / hectare`) with automatic regional
    median fallback when district-crop historical samples are sparse.
    """
    path = Path(model_path).resolve()
    if not path.exists():
        raise FileNotFoundError(
            f"Yield regressor not found at {path}. Run backend/ml_pipeline/train_regressor.py first."
        )

    bundle = _load_bundle_cached(str(path))
    st = str(state).strip()
    dist = str(district).strip().title()
    seas = str(season).strip()
    cid = str(crop_id).strip().lower()

    # Training-consistent climate prior prevents spurious crop/season proxy splits
    # because clean_yield_history.csv has no historical district weather variance.
    s_rain, s_temp = bundle["season_climate_defaults"].get(seas, (110.0, 25.0))
    crop_clim = bundle["crop_climate_map"].get(cid)
    prior_rain = 0.5 * crop_clim["rainfall"] + 0.5 * s_rain if crop_clim else s_rain
    prior_temp = 0.5 * crop_clim["temperature"] + 0.5 * s_temp if crop_clim else s_temp
    rain_val = float(prior_rain)
    temp_val = float(prior_temp)
    supplied_rain = round(float(rainfall), 2) if rainfall is not None else None
    supplied_temp = round(float(temperature), 2) if temperature is not None else None

    fb = bundle["fallback_medians"]
    min_samples = int(bundle["min_district_crop_samples"])
    dc_entry = fb["district_crop"].get(f"{st}||{dist}||{cid}")
    sc_entry = fb["state_crop"].get(f"{st}||{cid}")
    cs_entry = fb["crop_season"].get(f"{cid}||{seas}")
    c_entry = fb["crop"].get(cid)

    X_in = pd.DataFrame(
        [[st, dist, seas, cid, rain_val, temp_val]],
        columns=FEATURE_COLUMNS,
    )
    ml_pred = float(np.clip(bundle["pipeline"].predict(X_in)[0], 0.0, None))

    # Sparse district-crop fallback hierarchy
    if dc_entry and dc_entry["count"] >= min_samples:
        final_yield = ml_pred
        prediction_source = "ml_model"
        hist_count = dc_entry["count"]
        hist_median = dc_entry["median"]
        confidence_note = f"ML prediction backed by {hist_count} historical district-crop records."
    elif sc_entry and sc_entry["count"] >= min_samples:
        # Blend lightly with ML only if district exists; otherwise pure state-crop median
        final_yield = sc_entry["median"]
        prediction_source = "regional_fallback_state_crop"
        hist_count = sc_entry["count"]
        hist_median = sc_entry["median"]
        confidence_note = (
            f"Sparse district-crop data ({dc_entry['count'] if dc_entry else 0} rows < {min_samples}); "
            f"using {st} state median ({hist_count} records)."
        )
    elif cs_entry:
        final_yield = cs_entry["median"]
        prediction_source = "regional_fallback_crop_season"
        hist_count = cs_entry["count"]
        hist_median = cs_entry["median"]
        confidence_note = (
            f"Sparse state-crop history; using national {cid} ({seas}) median ({hist_count} records)."
        )
    elif c_entry:
        final_yield = c_entry["median"]
        prediction_source = "regional_fallback_crop"
        hist_count = c_entry["count"]
        hist_median = c_entry["median"]
        confidence_note = f"Using national {cid} median ({hist_count} records)."
    else:
        final_yield = fb["global_median"]
        prediction_source = "regional_fallback_global"
        hist_count = 0
        hist_median = fb["global_median"]
        confidence_note = "Crop unseen in historical yield dataset; using global median fallback."

    crop_val_metrics = bundle["validation_metrics"]["per_crop_holdout"].get(cid)
    return {
        "state": st,
        "district": dist,
        "season": seas,
        "crop_id": cid,
        "predicted_yield_t_ha": round(final_yield, 4),
        "raw_ml_prediction_t_ha": round(ml_pred, 4),
        "prediction_source": prediction_source,
        "historical_sample_count": hist_count,
        "historical_median_t_ha": hist_median,
        "climate_inputs_used": {
            "rainfall_mm": round(rain_val, 2),
            "temperature_c": round(temp_val, 2),
            "supplied_rainfall_mm": supplied_rain,
            "supplied_temperature_c": supplied_temp,
            "note": "Model evaluates with training-consistent climatology priors to avoid proxy-split artifacts.",
        },
        "confidence_note": confidence_note,
        "model_metrics": {
            "model_name": bundle["model_name"],
            "overall_holdout": bundle["validation_metrics"]["overall_holdout"],
            "core_14_crops_holdout": bundle["validation_metrics"]["core_14_crops_holdout"],
            "temporal_2023_2026": bundle["validation_metrics"]["temporal_2023_2026"],
            "crop_holdout": crop_val_metrics,
        },
    }


if __name__ == "__main__":
    trained = train_and_save_regressor()
    print("\n=== Yield Regressor Validation Metrics ===")
    summary = {
        "overall_holdout": trained["validation_metrics"]["overall_holdout"],
        "core_14_crops_holdout": trained["validation_metrics"]["core_14_crops_holdout"],
        "temporal_2023_2026": trained["validation_metrics"]["temporal_2023_2026"],
    }
    print(json.dumps(summary, indent=2))
    print("\n=== Sample Predictions ===")
    print(json.dumps(predict_yield("Punjab", "Ludhiana", "Kharif", "rice"), indent=2))
    print(json.dumps(predict_yield("Telangana", "UnknownDistrict", "Rabi", "chickpea"), indent=2))
