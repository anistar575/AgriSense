"""
AgriSense Phase 3: Crop Suitability Classifier.

Trains and benchmarks Random Forest and XGBoost pipelines
(`StandardScaler` + classifier) on `data/processed/clean_soil_climate.csv`
to predict canonical `crop_id` from `[N, P, K, temperature, humidity, ph, rainfall]`.

Evaluates with 5-fold Stratified Cross-Validation (Accuracy, Macro F1,
Top-3 Accuracy, Log Loss), calibrates probabilities using sigmoid/isotonic
validation comparison when helpful, saves the winning model bundle to
`models/crop_classifier.joblib`, and exposes:
    `predict_top_crops(features_dict, top_k=3)`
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
from sklearn.calibration import CalibratedClassifierCV
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, f1_score, log_loss, top_k_accuracy_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import LabelEncoder, StandardScaler
from xgboost import XGBClassifier

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("agrisense.train_classifier")

ROOT_DIR = Path(__file__).resolve().parents[2]
SOIL_DATA_PATH = ROOT_DIR / "data" / "processed" / "clean_soil_climate.csv"
MODEL_PATH = ROOT_DIR / "models" / "crop_classifier.joblib"

FEATURE_COLUMNS: list[str] = [
    "N",
    "P",
    "K",
    "temperature",
    "humidity",
    "ph",
    "rainfall",
]

FEATURE_LABELS: dict[str, tuple[str, str]] = {
    "N": ("Nitrogen (N)", "kg/ha"),
    "P": ("Phosphorus (P)", "kg/ha"),
    "K": ("Potassium (K)", "kg/ha"),
    "temperature": ("Temperature", "°C"),
    "humidity": ("Humidity", "%"),
    "ph": ("Soil pH", "pH"),
    "rainfall": ("Rainfall", "mm"),
}

_INPUT_KEY_MAP: dict[str, str] = {
    "n": "N",
    "nitrogen": "N",
    "p": "P",
    "phosphorus": "P",
    "phosphorous": "P",
    "k": "K",
    "potassium": "K",
    "temperature": "temperature",
    "temp": "temperature",
    "humidity": "humidity",
    "ph": "ph",
    "rainfall": "rainfall",
    "rain": "rainfall",
}

RANDOM_STATE = 42
N_FOLDS = 5


def _build_candidates() -> dict[str, Pipeline]:
    rf = Pipeline(
        steps=[
            ("scaler", StandardScaler()),
            (
                "clf",
                RandomForestClassifier(
                    n_estimators=300,
                    max_depth=18,
                    min_samples_split=2,
                    min_samples_leaf=1,
                    random_state=RANDOM_STATE,
                    n_jobs=-1,
                ),
            ),
        ]
    )
    xgb = Pipeline(
        steps=[
            ("scaler", StandardScaler()),
            (
                "clf",
                XGBClassifier(
                    n_estimators=220,
                    max_depth=5,
                    learning_rate=0.08,
                    subsample=0.85,
                    colsample_bytree=0.85,
                    reg_lambda=1.5,
                    objective="multi:softprob",
                    eval_metric="mlogloss",
                    random_state=RANDOM_STATE,
                    n_jobs=-1,
                    tree_method="hist",
                ),
            ),
        ]
    )
    return {
        "random_forest": rf,
        "xgboost": xgb,
    }


def _compute_crop_stats(df: pd.DataFrame) -> dict[str, dict[str, dict[str, float]]]:
    stats: dict[str, dict[str, dict[str, float]]] = {}
    for crop_id, grp in df.groupby("crop_id"):
        stats[str(crop_id)] = {}
        for col in FEATURE_COLUMNS:
            s = grp[col]
            std = float(s.std(ddof=1))
            stats[str(crop_id)][col] = {
                "mean": round(float(s.mean()), 4),
                "std": round(std if std > 1e-6 else 1e-6, 4),
                "q1": round(float(s.quantile(0.25)), 4),
                "median": round(float(s.median()), 4),
                "q3": round(float(s.quantile(0.75)), 4),
                "min": round(float(s.min()), 4),
                "max": round(float(s.max()), 4),
            }
    return stats


def _extract_feature_importances(pipeline: Pipeline) -> dict[str, float]:
    estimator = pipeline.named_steps.get("clf")
    if isinstance(estimator, CalibratedClassifierCV):
        # Average feature importances across calibrated base estimators when available
        importances_list = []
        for cc in estimator.calibrated_classifiers_:
            base = cc.estimator
            if hasattr(base, "feature_importances_"):
                importances_list.append(np.asarray(base.feature_importances_, dtype=float))
        raw = np.mean(importances_list, axis=0) if importances_list else np.ones(len(FEATURE_COLUMNS))
    elif hasattr(estimator, "feature_importances_"):
        raw = np.asarray(estimator.feature_importances_, dtype=float)
    else:
        raw = np.ones(len(FEATURE_COLUMNS))

    total = float(raw.sum()) or 1.0
    return {
        col: round(float(val / total), 4)
        for col, val in zip(FEATURE_COLUMNS, raw)
    }


def train_and_save_classifier(
    data_path: Path = SOIL_DATA_PATH,
    model_path: Path = MODEL_PATH,
) -> dict[str, Any]:
    """Train, cross-validate, compare, calibrate, and persist the crop suitability classifier."""
    logger.info("Loading soil & climate data from %s", data_path)
    df = pd.read_csv(data_path)
    X = df[FEATURE_COLUMNS].astype(float)
    le = LabelEncoder()
    y = le.fit_transform(df["crop_id"].astype(str))
    class_names = [str(c) for c in le.classes_]

    cv = StratifiedKFold(n_splits=N_FOLDS, shuffle=True, random_state=RANDOM_STATE)
    candidates = _build_candidates()
    comparison: dict[str, dict[str, float]] = {}

    for name, pipe in candidates.items():
        logger.info("Evaluating %s with %d-fold Stratified CV...", name, N_FOLDS)
        oof_proba = cross_val_predict(
            pipe, X, y, cv=cv, method="predict_proba", n_jobs=1
        )
        oof_pred = np.argmax(oof_proba, axis=1)
        acc = float(accuracy_score(y, oof_pred))
        macro_f1 = float(f1_score(y, oof_pred, average="macro"))
        top3_acc = float(top_k_accuracy_score(y, oof_proba, k=3, labels=np.arange(len(class_names))))
        ll = float(log_loss(y, oof_proba, labels=np.arange(len(class_names))))

        comparison[name] = {
            "accuracy": round(acc, 5),
            "macro_f1": round(macro_f1, 5),
            "top_3_accuracy": round(top3_acc, 5),
            "log_loss": round(ll, 5),
        }
        logger.info(
            "  %s -> Accuracy=%.4f | Macro F1=%.4f | Top-3 Acc=%.4f | LogLoss=%.4f",
            name, acc, macro_f1, top3_acc, ll,
        )

    # Select winner prioritizing Macro F1, breaking ties by lower Log Loss
    best_name = max(
        comparison.keys(),
        key=lambda k: (round(comparison[k]["macro_f1"], 4), -comparison[k]["log_loss"]),
    )
    logger.info("Selected winning model family: %s", best_name)

    # Verify whether sigmoid calibration improves probability quality (log_loss)
    base_pipe = candidates[best_name]
    uncal_ll = comparison[best_name]["log_loss"]

    calibrated_estimator = CalibratedClassifierCV(
        estimator=base_pipe.named_steps["clf"],
        method="sigmoid",
        cv=3,
    )
    calibrated_pipe = Pipeline(
        steps=[
            ("scaler", StandardScaler()),
            ("clf", calibrated_estimator),
        ]
    )
    cal_oof_proba = cross_val_predict(
        calibrated_pipe, X, y, cv=cv, method="predict_proba", n_jobs=1
    )
    cal_oof_pred = np.argmax(cal_oof_proba, axis=1)
    cal_metrics = {
        "accuracy": round(float(accuracy_score(y, cal_oof_pred)), 5),
        "macro_f1": round(float(f1_score(y, cal_oof_pred, average="macro")), 5),
        "top_3_accuracy": round(
            float(top_k_accuracy_score(y, cal_oof_proba, k=3, labels=np.arange(len(class_names)))),
            5,
        ),
        "log_loss": round(float(log_loss(y, cal_oof_proba, labels=np.arange(len(class_names)))), 5),
    }
    logger.info(
        "  %s (sigmoid-calibrated) -> Accuracy=%.4f | Macro F1=%.4f | Top-3 Acc=%.4f | LogLoss=%.4f",
        best_name,
        cal_metrics["accuracy"],
        cal_metrics["macro_f1"],
        cal_metrics["top_3_accuracy"],
        cal_metrics["log_loss"],
    )

    if cal_metrics["log_loss"] < uncal_ll and cal_metrics["macro_f1"] >= comparison[best_name]["macro_f1"] - 0.005:
        final_pipe = calibrated_pipe
        final_metrics = cal_metrics
        is_calibrated = True
        calibration_method = "sigmoid"
    else:
        final_pipe = base_pipe
        final_metrics = comparison[best_name]
        is_calibrated = False
        calibration_method = "none_raw_lower_logloss"

    logger.info("Refitting final %s model (calibrated=%s) on full dataset (%d rows)...", best_name, is_calibrated, len(df))
    final_pipe.fit(X, y)

    global_feature_importances = _extract_feature_importances(final_pipe)
    crop_stats = _compute_crop_stats(df)

    bundle: dict[str, Any] = {
        "model_name": best_name,
        "is_calibrated": is_calibrated,
        "calibration_method": calibration_method,
        "pipeline": final_pipe,
        "label_encoder": le,
        "class_names": class_names,
        "feature_columns": list(FEATURE_COLUMNS),
        "cv_folds": N_FOLDS,
        "cv_metrics": final_metrics,
        "comparison_metrics": {
            **comparison,
            f"{best_name}_calibrated": cal_metrics,
        },
        "feature_importances": global_feature_importances,
        "crop_stats": crop_stats,
        "n_samples": int(len(df)),
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }

    model_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, model_path, compress=3)
    logger.info("Saved crop suitability classifier bundle to %s (%.2f MB)", model_path, model_path.stat().st_size / (1024 * 1024))
    return bundle


@lru_cache(maxsize=2)
def _load_bundle_cached(path_str: str) -> dict[str, Any]:
    return joblib.load(path_str)


def _normalize_features(features_dict: dict[str, Any]) -> dict[str, float]:
    parsed: dict[str, float] = {}
    for raw_k, raw_v in features_dict.items():
        canon = _INPUT_KEY_MAP.get(str(raw_k).strip().lower())
        if canon is None or raw_v is None:
            continue
        val = float(raw_v)
        if not np.isfinite(val):
            raise ValueError(f"Non-finite value for feature '{raw_k}': {raw_v!r}")
        parsed[canon] = val

    missing = [col for col in FEATURE_COLUMNS if col not in parsed]
    if missing:
        raise ValueError(f"Missing required features for crop prediction: {missing}")
    return parsed


def _compute_feature_drivers(
    parsed: dict[str, float],
    crop_stat: dict[str, dict[str, float]],
    importances: dict[str, float],
    max_drivers: int = 3,
) -> list[dict[str, Any]]:
    """
    Identify the top agronomic feature drivers explaining a crop's match score
    by combining global model feature importance with distance from the crop's IQR.
    """
    drivers: list[dict[str, Any]] = []
    for col in FEATURE_COLUMNS:
        val = parsed[col]
        st = crop_stat[col]
        q1, med, q3, std = st["q1"], st["median"], st["q3"], st["std"]
        z_dist = abs(val - med) / std
        in_iqr = q1 <= val <= q3
        if in_iqr:
            fit = "optimal_match"
        elif val < q1:
            fit = "below_ideal"
        else:
            fit = "above_ideal"

        # Alignment score rewards features that are both important and close to crop median
        alignment = importances.get(col, 0.1) * float(np.exp(-0.35 * z_dist))
        label, unit = FEATURE_LABELS[col]
        drivers.append(
            {
                "feature": col,
                "label": label,
                "value": round(val, 2),
                "unit": unit,
                "crop_ideal_range": f"{q1:.1f}–{q3:.1f} {unit}",
                "crop_median": round(med, 2),
                "fit": fit,
                "importance": round(importances.get(col, 0.0), 4),
                "alignment_score": round(alignment, 4),
            }
        )

    drivers.sort(key=lambda d: d["alignment_score"], reverse=True)
    return drivers[:max_drivers]


def predict_top_crops(
    features_dict: dict[str, Any],
    top_k: int = 3,
    model_path: Path | str = MODEL_PATH,
) -> dict[str, Any]:
    """
    Predict the top-k most suitable crops from soil & climate measurements.

    Args:
        features_dict: Mapping containing N, P, K, temperature, humidity, ph, rainfall
            (case-insensitive keys accepted).
        top_k: Number of top crops to return (default 3).
        model_path: Optional override path to `crop_classifier.joblib`.

    Returns:
        Dictionary with `recommendations` (ranked list of crop_id, probability,
        confidence_pct, key_drivers), `model_name`, `cv_metrics`, and input echo.
    """
    path = Path(model_path).resolve()
    if not path.exists():
        raise FileNotFoundError(
            f"Classifier model not found at {path}. Run backend/ml_pipeline/train_classifier.py first."
        )

    bundle = _load_bundle_cached(str(path))
    parsed = _normalize_features(features_dict)
    X_in = pd.DataFrame([[parsed[col] for col in FEATURE_COLUMNS]], columns=FEATURE_COLUMNS)

    pipeline: Pipeline = bundle["pipeline"]
    class_names: list[str] = bundle["class_names"]
    importances: dict[str, float] = bundle["feature_importances"]
    crop_stats: dict[str, dict[str, dict[str, float]]] = bundle["crop_stats"]

    proba = np.asarray(pipeline.predict_proba(X_in)[0], dtype=float)
    proba = proba / (float(proba.sum()) or 1.0)
    k = max(1, min(int(top_k), len(class_names)))
    top_indices = np.argsort(proba)[::-1][:k]

    recommendations: list[dict[str, Any]] = []
    for rank, idx in enumerate(top_indices, start=1):
        crop_id = class_names[int(idx)]
        p = float(proba[int(idx)])
        drivers = _compute_feature_drivers(parsed, crop_stats[crop_id], importances, max_drivers=3)
        recommendations.append(
            {
                "rank": rank,
                "crop_id": crop_id,
                "probability": round(p, 4),
                "confidence_pct": round(p * 100.0, 2),
                "key_drivers": drivers,
            }
        )

    return {
        "model_name": bundle["model_name"],
        "is_calibrated": bundle["is_calibrated"],
        "cv_metrics": bundle["cv_metrics"],
        "input_features": {col: round(parsed[col], 4) for col in FEATURE_COLUMNS},
        "global_feature_importances": importances,
        "recommendations": recommendations,
    }


if __name__ == "__main__":
    trained = train_and_save_classifier()
    print("\n=== Classifier CV Metrics ===")
    print(json.dumps(trained["comparison_metrics"], indent=2))
    print("\n=== Feature Importances ===")
    print(json.dumps(trained["feature_importances"], indent=2))
    print("\n=== Sample Prediction (Rice-like soil) ===")
    sample = predict_top_crops(
        {"N": 90, "P": 42, "K": 43, "temperature": 22.5, "humidity": 82.0, "ph": 6.5, "rainfall": 215.0},
        top_k=3,
    )
    print(json.dumps(sample["recommendations"], indent=2))
