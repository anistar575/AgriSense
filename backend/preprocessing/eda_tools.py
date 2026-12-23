"""
AgriSense Phase 2: Deterministic Statistical & EDA Engine.

Pure Python / Pandas / SciPy functions with zero LLM math:
  - `detect_soil_outliers(inputs, ...)`: Evaluates farmer N, P, K, pH,
    temperature, humidity, and rainfall against IQR bounds
    (Q1 - 1.5 * IQR, Q3 + 1.5 * IQR) derived from `clean_soil_climate.csv`.
  - `compute_feature_correlations(...)`: Computes Pearson and Spearman
    correlation matrices (with p-values and ranked strong pairs) across
    all soil and climate features.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats

ROOT_DIR = Path(__file__).resolve().parents[2]
DEFAULT_SOIL_DATA_PATH = ROOT_DIR / "data" / "processed" / "clean_soil_climate.csv"

SOIL_FEATURES: list[str] = [
    "N",
    "P",
    "K",
    "temperature",
    "humidity",
    "ph",
    "rainfall",
]

FEATURE_UNITS: dict[str, str] = {
    "N": "kg/ha",
    "P": "kg/ha",
    "K": "kg/ha",
    "temperature": "°C",
    "humidity": "%",
    "ph": "pH",
    "rainfall": "mm",
}

# Case-insensitive alias mapping so callers may pass "pH" or "ph", "n" or "N", etc.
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


@lru_cache(maxsize=4)
def _load_soil_df_cached(path_str: str) -> pd.DataFrame:
    df = pd.read_csv(path_str)
    missing = set(SOIL_FEATURES + ["crop_id"]) - set(df.columns)
    if missing:
        raise ValueError(f"Missing required columns in {path_str}: {sorted(missing)}")
    return df


def load_soil_dataset(dataset_path: Path | str | None = None) -> pd.DataFrame:
    """Load the normalized soil & climate reference dataset."""
    path = Path(dataset_path) if dataset_path is not None else DEFAULT_SOIL_DATA_PATH
    if not path.exists():
        raise FileNotFoundError(
            f"Normalized soil dataset not found at {path}. "
            "Run backend/preprocessing/schema_normalizer.py first."
        )
    # Copy ensures downstream callers cannot mutate the cached frame.
    return _load_soil_df_cached(str(path.resolve())).copy()


def _normalize_input_dict(inputs: dict[str, Any]) -> dict[str, float]:
    normalized: dict[str, float] = {}
    for raw_key, raw_val in inputs.items():
        canon = _INPUT_KEY_MAP.get(str(raw_key).strip().lower())
        if canon is None or raw_val is None:
            continue
        try:
            val = float(raw_val)
        except (TypeError, ValueError):
            raise ValueError(f"Invalid numeric value for '{raw_key}': {raw_val!r}")
        if not np.isfinite(val):
            raise ValueError(f"Non-finite numeric value for '{raw_key}': {raw_val!r}")
        normalized[canon] = val
    return normalized


def _compute_iqr_bounds(series: pd.Series) -> dict[str, float]:
    q1 = float(series.quantile(0.25))
    median = float(series.median())
    q3 = float(series.quantile(0.75))
    iqr = q3 - q1
    lower_bound = q1 - 1.5 * iqr
    upper_bound = q3 + 1.5 * iqr
    mean = float(series.mean())
    std = float(series.std(ddof=1))
    return {
        "q1": q1,
        "median": median,
        "q3": q3,
        "iqr": iqr,
        "lower_bound": lower_bound,
        "upper_bound": upper_bound,
        "mean": mean,
        "std": std,
        "min": float(series.min()),
        "max": float(series.max()),
    }


def _classify_feature(value: float, bounds: dict[str, float], unit: str, feature: str) -> dict[str, Any]:
    q1 = bounds["q1"]
    q3 = bounds["q3"]
    lb = bounds["lower_bound"]
    ub = bounds["upper_bound"]
    std = bounds["std"]
    z_score = (value - bounds["mean"]) / std if std > 0 else 0.0

    if value < lb:
        status = "outlier_low"
        severity = "critical"
        is_outlier = True
        delta = lb - value
        message = (
            f"{feature} ({value:.2f} {unit}) is a low statistical outlier: "
            f"{delta:.2f} {unit} below IQR lower bound ({lb:.2f} {unit})."
        )
    elif value > ub:
        status = "outlier_high"
        severity = "critical"
        is_outlier = True
        delta = value - ub
        message = (
            f"{feature} ({value:.2f} {unit}) is a high statistical outlier: "
            f"{delta:.2f} {unit} above IQR upper bound ({ub:.2f} {unit})."
        )
    elif value < q1:
        status = "deficient"
        severity = "warning"
        is_outlier = False
        delta = q1 - value
        message = (
            f"{feature} ({value:.2f} {unit}) is below optimal range: "
            f"{delta:.2f} {unit} below Q1 ({q1:.2f} {unit})."
        )
    elif value > q3:
        status = "excessive"
        severity = "warning"
        is_outlier = False
        delta = value - q3
        message = (
            f"{feature} ({value:.2f} {unit}) is above optimal range: "
            f"{delta:.2f} {unit} above Q3 ({q3:.2f} {unit})."
        )
    else:
        status = "optimal"
        severity = "normal"
        is_outlier = False
        message = (
            f"{feature} ({value:.2f} {unit}) is within the optimal IQR "
            f"({q1:.2f}–{q3:.2f} {unit})."
        )

    return {
        "value": round(value, 4),
        "unit": unit,
        "status": status,
        "severity": severity,
        "is_outlier": is_outlier,
        "z_score": round(z_score, 4),
        "q1": round(q1, 4),
        "median": round(bounds["median"], 4),
        "q3": round(q3, 4),
        "iqr": round(bounds["iqr"], 4),
        "lower_bound": round(lb, 4),
        "upper_bound": round(ub, 4),
        "reference_min": round(bounds["min"], 4),
        "reference_max": round(bounds["max"], 4),
        "message": message,
    }


def detect_soil_outliers(
    inputs: dict[str, Any],
    dataset_path: Path | str | None = None,
    crop_id: str | None = None,
) -> dict[str, Any]:
    """
    Evaluate farmer soil & climate inputs using deterministic IQR fencing
    (Q1 - 1.5 * IQR, Q3 + 1.5 * IQR) computed from `clean_soil_climate.csv`.

    Args:
        inputs: Dict containing any subset of N, P, K, ph, temperature,
            humidity, rainfall (case-insensitive keys supported).
        dataset_path: Optional override path to `clean_soil_climate.csv`.
        crop_id: Optional canonical lowercase crop_id to evaluate against
            that crop's specific soil/climate distribution in addition to
            global bounds.

    Returns:
        Structured dictionary with per-feature classification, exact IQR
        bounds, percentiles, z-scores, outlier counts, and summary flags.
    """
    parsed = _normalize_input_dict(inputs)
    if not parsed:
        raise ValueError(
            "No valid soil/climate parameters supplied. "
            f"Expected keys from {SOIL_FEATURES}."
        )

    df = load_soil_dataset(dataset_path)
    global_df = df

    target_crop = crop_id.strip().lower() if crop_id else None
    reference_scope = "global"
    ref_df = global_df
    if target_crop:
        crop_subset = global_df[global_df["crop_id"] == target_crop]
        if crop_subset.empty:
            raise ValueError(f"crop_id '{target_crop}' not found in soil & climate dataset.")
        ref_df = crop_subset
        reference_scope = f"crop:{target_crop}"

    feature_results: dict[str, dict[str, Any]] = {}
    outlier_features: list[str] = []
    deficient_features: list[str] = []
    excessive_features: list[str] = []
    optimal_features: list[str] = []

    for feature in SOIL_FEATURES:
        if feature not in parsed:
            continue
        value = parsed[feature]
        ref_series = ref_df[feature]
        bounds = _compute_iqr_bounds(ref_series)
        result = _classify_feature(value, bounds, FEATURE_UNITS[feature], feature)
        result["percentile"] = round(
            float(stats.percentileofscore(ref_series.to_numpy(), value, kind="rank")), 2
        )

        # When evaluating against a specific crop, attach global IQR outlier check too.
        if target_crop:
            g_bounds = _compute_iqr_bounds(global_df[feature])
            g_lb, g_ub = g_bounds["lower_bound"], g_bounds["upper_bound"]
            result["is_global_outlier"] = bool(value < g_lb or value > g_ub)
            result["global_lower_bound"] = round(g_lb, 4)
            result["global_upper_bound"] = round(g_ub, 4)

        feature_results[feature] = result
        status = result["status"]
        if status in ("outlier_low", "outlier_high"):
            outlier_features.append(feature)
        elif status == "deficient":
            deficient_features.append(feature)
        elif status == "excessive":
            excessive_features.append(feature)
        else:
            optimal_features.append(feature)

    if outlier_features:
        overall_status = "outlier_detected"
    elif deficient_features or excessive_features:
        overall_status = "suboptimal"
    else:
        overall_status = "optimal"

    return {
        "reference_scope": reference_scope,
        "reference_sample_count": int(len(ref_df)),
        "crop_id": target_crop,
        "overall_status": overall_status,
        "outlier_count": len(outlier_features),
        "outlier_features": outlier_features,
        "deficient_features": deficient_features,
        "excessive_features": excessive_features,
        "optimal_features": optimal_features,
        "flagged_features": outlier_features + deficient_features + excessive_features,
        "features": feature_results,
    }


def _correlation_strength(abs_r: float) -> str:
    if abs_r >= 0.7:
        return "strong"
    if abs_r >= 0.4:
        return "moderate"
    if abs_r >= 0.2:
        return "weak"
    return "negligible"


def compute_feature_correlations(
    dataset_path: Path | str | None = None,
    crop_id: str | None = None,
    top_n_pairs: int = 10,
) -> dict[str, Any]:
    """
    Compute deterministic Pearson and Spearman correlation matrices across all
    soil and climate features using SciPy/Pandas.

    Args:
        dataset_path: Optional override path to `clean_soil_climate.csv`.
        crop_id: Optional canonical lowercase crop_id to scope correlations.
        top_n_pairs: Number of strongest feature pairs to return.

    Returns:
        Dictionary containing feature list, sample count, Pearson/Spearman
        matrices and two-tailed p-value matrices, and ranked strongest pairs.
    """
    df = load_soil_dataset(dataset_path)
    target_crop = crop_id.strip().lower() if crop_id else None
    if target_crop:
        df = df[df["crop_id"] == target_crop]
        if df.empty:
            raise ValueError(f"crop_id '{target_crop}' not found in soil & climate dataset.")

    subset = df[SOIL_FEATURES]
    pearson_df = subset.corr(method="pearson")
    spearman_df = subset.corr(method="spearman")

    pearson_matrix: dict[str, dict[str, float]] = {}
    spearman_matrix: dict[str, dict[str, float]] = {}
    pearson_pvals: dict[str, dict[str, float]] = {}
    spearman_pvals: dict[str, dict[str, float]] = {}
    pairs: list[dict[str, Any]] = []

    for i, feat_a in enumerate(SOIL_FEATURES):
        pearson_matrix[feat_a] = {}
        spearman_matrix[feat_a] = {}
        pearson_pvals[feat_a] = {}
        spearman_pvals[feat_a] = {}

        col_a = subset[feat_a].to_numpy()
        for j, feat_b in enumerate(SOIL_FEATURES):
            col_b = subset[feat_b].to_numpy()
            if i == j:
                p_r, p_p = 1.0, 0.0
                s_r, s_p = 1.0, 0.0
            else:
                p_res = stats.pearsonr(col_a, col_b)
                s_res = stats.spearmanr(col_a, col_b)
                p_r = float(p_res.statistic) if np.isfinite(p_res.statistic) else 0.0
                p_p = float(p_res.pvalue) if np.isfinite(p_res.pvalue) else 1.0
                s_r = float(s_res.statistic) if np.isfinite(s_res.statistic) else 0.0
                s_p = float(s_res.pvalue) if np.isfinite(s_res.pvalue) else 1.0

                if i < j:
                    pairs.append(
                        {
                            "feature_a": feat_a,
                            "feature_b": feat_b,
                            "pearson_r": round(p_r, 4),
                            "pearson_pvalue": float(f"{p_p:.4e}"),
                            "spearman_rho": round(s_r, 4),
                            "spearman_pvalue": float(f"{s_p:.4e}"),
                            "strength": _correlation_strength(max(abs(p_r), abs(s_r))),
                        }
                    )

            pearson_matrix[feat_a][feat_b] = round(p_r, 4)
            spearman_matrix[feat_a][feat_b] = round(s_r, 4)
            pearson_pvals[feat_a][feat_b] = float(f"{p_p:.4e}")
            spearman_pvals[feat_a][feat_b] = float(f"{s_p:.4e}")

    pairs.sort(key=lambda item: max(abs(item["pearson_r"]), abs(item["spearman_rho"])), reverse=True)

    return {
        "reference_scope": f"crop:{target_crop}" if target_crop else "global",
        "crop_id": target_crop,
        "features": list(SOIL_FEATURES),
        "n_samples": int(len(subset)),
        "pearson": pearson_matrix,
        "pearson_pvalues": pearson_pvals,
        "spearman": spearman_matrix,
        "spearman_pvalues": spearman_pvals,
        "strongest_pairs": pairs[:top_n_pairs],
        # Cross-check compatibility flag against pandas matrices
        "_pandas_max_diff": round(
            float(
                max(
                    (
                        abs(pearson_df.loc[a, b] - pearson_matrix[a][b])
                        for a in SOIL_FEATURES
                        for b in SOIL_FEATURES
                    ),
                    default=0.0,
                )
            ),
            6,
        ),
        "_spearman_max_diff": round(
            float(
                max(
                    (
                        abs(spearman_df.loc[a, b] - spearman_matrix[a][b])
                        for a in SOIL_FEATURES
                        for b in SOIL_FEATURES
                    ),
                    default=0.0,
                )
            ),
            6,
        ),
    }


def get_soil_summary_stats(
    dataset_path: Path | str | None = None,
    crop_id: str | None = None,
) -> dict[str, dict[str, float]]:
    """Return deterministic descriptive statistics (IQR, mean, std, min, max) per feature."""
    df = load_soil_dataset(dataset_path)
    if crop_id:
        target = crop_id.strip().lower()
        df = df[df["crop_id"] == target]
        if df.empty:
            raise ValueError(f"crop_id '{target}' not found in soil & climate dataset.")

    return {
        feature: {k: round(v, 4) for k, v in _compute_iqr_bounds(df[feature]).items()}
        for feature in SOIL_FEATURES
    }


if __name__ == "__main__":
    sample_inputs = {
        "N": 200,         # high outlier
        "P": 45,          # optimal
        "K": 30,          # optimal
        "temperature": 25.5,
        "humidity": 78.0,
        "ph": 4.1,        # low outlier
        "rainfall": 110.0,
    }
    print("=== Outlier Detection Smoke Test ===")
    print(json.dumps(detect_soil_outliers(sample_inputs), indent=2))
    print("\n=== Top Feature Correlations ===")
    corr = compute_feature_correlations(top_n_pairs=5)
    print(json.dumps(corr["strongest_pairs"], indent=2))
