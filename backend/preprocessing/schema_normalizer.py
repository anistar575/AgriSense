"""
AgriSense Phase 2: Schema & Unit Normalizer.

Normalizes the three raw datasets in `data/raw/` into clean, join-ready
processed artifacts in `data/processed/`:
  - `clean_soil_climate.csv`
  - `clean_yield_history.csv`
  - `monthly_mandi_prices.csv`
  - `metadata_catalog.json`

Key transformations:
  1. Maps crop/commodity/label names across all 3 sources into a single
     lowercase canonical `crop_id`.
  2. Strips and collapses whitespace in state/district/season/crop columns
     and normalizes district casing to Title Case.
  3. Standardizes coconut production reported as whole-nut counts to tonnes
     using `COCONUT_NUT_TO_TONNE = 0.001` (1 whole nut ~= 1 kg = 0.001 t)
     when raw `Production / Area > 100`.
  4. Computes `yield_tonnes_ha = production_tonnes / area_ha`, removes
     zero/invalid rows, deduplicates synonym overlaps (e.g., Assam reporting
     identical rows under both `Paddy` and `Rice`), and filters extreme
     data-entry yield outliers per crop.
  5. Converts Agmarknet prices from INR/quintal to INR/tonne (`* 10`) and
     aggregates monthly median prices per `(state, crop_id, year_month)`.
"""

from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("agrisense.schema_normalizer")

ROOT_DIR = Path(__file__).resolve().parents[2]
RAW_DATA_DIR = ROOT_DIR / "data" / "raw"
PROCESSED_DATA_DIR = ROOT_DIR / "data" / "processed"

# Standard whole-nut conversion used when OGD records Coconut in nut counts
# rather than tonnes (observed bimodal split cleanly separates at >100/ha).
COCONUT_NUT_THRESHOLD_PER_HA = 100.0
COCONUT_NUT_TO_TONNE = 0.001

# Physical ceiling guards (tonnes / hectare) prior to per-crop IQR fencing.
DEFAULT_MAX_YIELD_T_HA = 100.0
CROP_MAX_YIELD_OVERRIDES: dict[str, float] = {
    "sugarcane": 220.0,
    "banana": 150.0,
    "papaya": 150.0,
    "tapioca": 100.0,
    "potato": 100.0,
    "onion": 100.0,
    "tomato": 120.0,
    "coconut": 60.0,
    "rice": 15.0,
    "wheat": 15.0,
    "maize": 20.0,
    "cotton": 12.0,
    "chickpea": 8.0,
    "pigeonpeas": 8.0,
    "mungbean": 6.0,
    "blackgram": 6.0,
    "lentil": 6.0,
    "mothbeans": 6.0,
    "groundnut": 10.0,
    "soybean": 8.0,
    "mustard": 8.0,
    "jowar": 10.0,
    "bajra": 10.0,
    "ragi": 10.0,
    "barley": 12.0,
    "cashewnut": 10.0,
    "coffee": 6.0,
    "jute": 10.0,
}

# Minimum plausible Agmarknet modal price (INR / quintal) to reject corrupt ticks
# such as ₹1/quintal Moong or ₹139/quintal Maize.
MIN_VALID_MODAL_PRICE_INR_QUINTAL = 200.0

# Aggregate/miscellaneous pseudo-crops present in historical OGD production data
# that should not appear as individual crops in modeling or UI dropdowns.
IGNORED_RAW_CROPS: set[str] = {
    "cond-spcs other",
    "other  rabi pulses",
    "other rabi pulses",
    "other cereals & millets",
    "other citrus fruit",
    "other dry fruit",
    "other fresh fruits",
    "other kharif pulses",
    "other vegetables",
    "other fibres",
    "other misc. pulses",
    "other oilseeds",
    "oilseeds total",
    "pulses total",
    "total foodgrain",
}

# Explicit canonical crop_id mapping (keys are whitespace-collapsed lowercase).
CROP_CANONICAL_MAP: dict[str, str] = {
    # Rice / Paddy
    "rice": "rice",
    "paddy": "rice",
    "paddy(dhan)(common)": "rice",
    "paddy(dhan)(basmati)": "rice",
    "paddy (dhan) (common)": "rice",
    # Wheat & Cereals
    "wheat": "wheat",
    "maize": "maize",
    "corn": "maize",
    "bajra": "bajra",
    "jowar": "jowar",
    "ragi": "ragi",
    "barley": "barley",
    "small millets": "small_millets",
    "korra": "korra",
    "samai": "samai",
    "varagu": "varagu",
    "jobster": "jobster",
    # Pulses
    "gram": "chickpea",
    "bengal gram": "chickpea",
    "bengal gram(gram)(whole)": "chickpea",
    "chickpea": "chickpea",
    "arhar/tur": "pigeonpeas",
    "arhar": "pigeonpeas",
    "tur": "pigeonpeas",
    "pigeonpea": "pigeonpeas",
    "pigeonpeas": "pigeonpeas",
    "moong": "mungbean",
    "moong(green gram)": "mungbean",
    "green gram": "mungbean",
    "mungbean": "mungbean",
    "urad": "blackgram",
    "blackgram": "blackgram",
    "black gram": "blackgram",
    "black gram (urd beans)(whole)": "blackgram",
    "masoor": "lentil",
    "lentil": "lentil",
    "moth": "mothbeans",
    "mothbeans": "mothbeans",
    "kidneybeans": "kidneybeans",
    "rajmash kholar": "kidneybeans",
    "cowpea(lobia)": "cowpea",
    "horse-gram": "horsegram",
    "khesari": "khesari",
    "peas & beans (pulses)": "peas_beans",
    "ricebean (nagadal)": "ricebean",
    # Oilseeds
    "groundnut": "groundnut",
    "soyabean": "soybean",
    "soybean": "soybean",
    "mustard": "mustard",
    "rapeseed &mustard": "mustard",
    "rapeseed & mustard": "mustard",
    "rapeseed": "mustard",
    "sunflower": "sunflower",
    "sesamum": "sesame",
    "safflower": "safflower",
    "linseed": "linseed",
    "castor seed": "castor",
    "niger seed": "niger_seed",
    # Commercial / Fiber / Plantation
    "cotton": "cotton",
    "cotton(lint)": "cotton",
    "kapas": "seed_cotton",
    "jute": "jute",
    "jute & mesta": "jute_mesta",
    "mesta": "mesta",
    "sannhamp": "sunnhemp",
    "sugarcane": "sugarcane",
    "tobacco": "tobacco",
    "tea": "tea",
    "coffee": "coffee",
    "rubber": "rubber",
    "coconut": "coconut",
    "arecanut": "arecanut",
    "arcanut (processed)": "arecanut_processed",
    "atcanut (raw)": "arecanut_raw",
    "cashewnut": "cashewnut",
    "cashewnut processed": "cashewnut_processed",
    "cashewnut raw": "cashewnut_raw",
    "guar seed": "guar_seed",
    # Fruits
    "apple": "apple",
    "banana": "banana",
    "grapes": "grapes",
    "mango": "mango",
    "orange": "orange",
    "papaya": "papaya",
    "pomegranate": "pomegranate",
    "pome granet": "pomegranate",
    "watermelon": "watermelon",
    "water melon": "watermelon",
    "muskmelon": "muskmelon",
    "ber": "ber",
    "citrus fruit": "citrus_fruit",
    "jack fruit": "jackfruit",
    "lemon": "lemon",
    "litchi": "litchi",
    "peach": "peach",
    "pear": "pear",
    "pineapple": "pineapple",
    "plums": "plums",
    "pome fruit": "pome_fruit",
    "sapota": "sapota",
    # Vegetables & Tubers
    "onion": "onion",
    "potato": "potato",
    "tomato": "tomato",
    "ash gourd": "ash_gourd",
    "bean": "bean",
    "beans & mutter(vegetable)": "beans_peas_veg",
    "beet root": "beetroot",
    "bhindi": "okra",
    "bitter gourd": "bitter_gourd",
    "bottle gourd": "bottle_gourd",
    "brinjal": "brinjal",
    "cabbage": "cabbage",
    "carrot": "carrot",
    "cauliflower": "cauliflower",
    "colocosia": "colocasia",
    "cucumber": "cucumber",
    "drum stick": "drumstick",
    "lab-lab": "lablab",
    "peas (vegetable)": "green_peas",
    "pump kin": "pumpkin",
    "redish": "radish",
    "ribed guard": "ridge_gourd",
    "snak guard": "snake_gourd",
    "sweet potato": "sweet_potato",
    "tapioca": "tapioca",
    "turnip": "turnip",
    "yam": "yam",
    # Spices
    "black pepper": "black_pepper",
    "cardamom": "cardamom",
    "coriander": "coriander",
    "dry chillies": "dry_chillies",
    "dry ginger": "dry_ginger",
    "garlic": "garlic",
    "ginger": "ginger",
    "perilla": "perilla",
    "turmeric": "turmeric",
}

DISPLAY_NAME_OVERRIDES: dict[str, str] = {
    "pigeonpeas": "Pigeon Pea (Arhar/Tur)",
    "chickpea": "Chickpea (Gram)",
    "mungbean": "Mung Bean (Moong)",
    "blackgram": "Black Gram (Urad)",
    "lentil": "Lentil (Masoor)",
    "mothbeans": "Moth Bean",
    "kidneybeans": "Kidney Bean (Rajma)",
    "soybean": "Soybean",
    "mustard": "Rapeseed & Mustard",
    "pomegranate": "Pomegranate",
    "watermelon": "Watermelon",
    "muskmelon": "Muskmelon",
    "seed_cotton": "Seed Cotton (Kapas)",
    "rice": "Rice (Paddy)",
    "cotton": "Cotton (Lint)",
}

SOIL_FEATURE_COLUMNS: list[str] = [
    "N",
    "P",
    "K",
    "temperature",
    "humidity",
    "ph",
    "rainfall",
]


def _clean_text(value: Any) -> str:
    """Strip leading/trailing whitespace and collapse repeated internal spaces."""
    if pd.isna(value):
        return ""
    return re.sub(r"\s+", " ", str(value).strip())


def _clean_text_series(series: pd.Series) -> pd.Series:
    return (
        series.astype("string")
        .str.strip()
        .str.replace(r"\s+", " ", regex=True)
    )


def _normalize_district_name(series: pd.Series) -> pd.Series:
    """Clean whitespace and standardize district names to Title Case."""
    cleaned = _clean_text_series(series).str.title()
    # Keep small acronyms or parentheses neat
    return cleaned.str.replace(r"\s*\(\s*", " (", regex=True).str.replace(
        r"\s*\)\s*", ")", regex=True
    ).str.strip()


def normalize_crop_name(raw_name: Any) -> str | None:
    """
    Map a raw crop, commodity, or label name to its canonical lowercase `crop_id`.
    Returns None for aggregate/miscellaneous pseudo-crops or empty strings.
    """
    key = _clean_text(raw_name).lower()
    if not key or key in IGNORED_RAW_CROPS:
        return None
    if key in CROP_CANONICAL_MAP:
        return CROP_CANONICAL_MAP[key]
    # Fallback slugification for any unseen crop name
    slug = re.sub(r"[^a-z0-9]+", "_", key).strip("_")
    return slug or None


def _display_name_for_crop(crop_id: str) -> str:
    if crop_id in DISPLAY_NAME_OVERRIDES:
        return DISPLAY_NAME_OVERRIDES[crop_id]
    return crop_id.replace("_", " ").title()


def _track_aliases(
    alias_map: dict[str, set[str]], raw_series: pd.Series, crop_ids: pd.Series
) -> None:
    pairs = pd.DataFrame({"raw": raw_series, "crop_id": crop_ids}).dropna().drop_duplicates()
    for row in pairs.itertuples(index=False):
        raw_clean = _clean_text(row.raw)
        if raw_clean and row.crop_id:
            alias_map.setdefault(str(row.crop_id), set()).add(raw_clean)


def normalize_soil_climate(
    raw_path: Path,
    out_path: Path,
    alias_map: dict[str, set[str]],
) -> pd.DataFrame:
    """Clean and normalize `crop_recommendation.csv` -> `clean_soil_climate.csv`."""
    logger.info("Loading soil & climate dataset: %s", raw_path)
    df = pd.read_csv(raw_path)
    initial_rows = len(df)

    df["raw_label"] = _clean_text_series(df["label"])
    df["crop_id"] = df["raw_label"].map(normalize_crop_name)
    _track_aliases(alias_map, df["raw_label"], df["crop_id"])

    for col in SOIL_FEATURE_COLUMNS:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    df = df.dropna(subset=SOIL_FEATURE_COLUMNS + ["crop_id"]).copy()

    # Basic physical domain sanity checks
    df = df[
        (df["N"] >= 0)
        & (df["P"] >= 0)
        & (df["K"] >= 0)
        & (df["humidity"].between(0, 100))
        & (df["ph"].between(0, 14))
        & (df["rainfall"] >= 0)
        & (df["temperature"].between(-10, 60))
    ].copy()

    df = df[SOIL_FEATURE_COLUMNS + ["crop_id"]].drop_duplicates().reset_index(drop=True)
    df.to_csv(out_path, index=False)
    logger.info(
        "Saved %s (%d -> %d rows, %d unique crops)",
        out_path.name,
        initial_rows,
        len(df),
        df["crop_id"].nunique(),
    )
    return df


def _filter_yield_outliers_per_crop(df: pd.DataFrame) -> tuple[pd.DataFrame, int]:
    """Apply physical domain caps + Tukey extreme upper fence (Q3 + 3*IQR) per crop."""
    before = len(df)
    max_cap = df["crop_id"].map(
        lambda c: CROP_MAX_YIELD_OVERRIDES.get(c, DEFAULT_MAX_YIELD_T_HA)
    )
    df = df[(df["yield_tonnes_ha"] > 0) & (df["yield_tonnes_ha"] <= max_cap)].copy()

    # Per-crop extreme IQR upper fence for crops with sufficient history (>= 20 rows)
    stats = df.groupby("crop_id")["yield_tonnes_ha"].agg(
        count="count",
        q1=lambda s: float(s.quantile(0.25)),
        q3=lambda s: float(s.quantile(0.75)),
    )
    stats["iqr"] = stats["q3"] - stats["q1"]
    stats["upper_fence"] = np.where(
        (stats["count"] >= 20) & (stats["iqr"] > 0),
        stats["q3"] + 3.0 * stats["iqr"],
        np.inf,
    )
    df = df.join(stats[["upper_fence"]], on="crop_id")
    df = df[df["yield_tonnes_ha"] <= df["upper_fence"]].drop(columns=["upper_fence"]).copy()

    removed = before - len(df)
    return df, removed


def normalize_yield_history(
    raw_path: Path,
    out_path: Path,
    alias_map: dict[str, set[str]],
) -> pd.DataFrame:
    """Clean and normalize `district_crop_production.csv` -> `clean_yield_history.csv`."""
    logger.info("Loading district crop production dataset: %s", raw_path)
    df = pd.read_csv(raw_path)
    initial_rows = len(df)

    df["state"] = _clean_text_series(df["State_Name"])
    df["district"] = _normalize_district_name(df["District_Name"])
    df["season"] = _clean_text_series(df["Season"])
    df["raw_crop"] = _clean_text_series(df["Crop"])
    df["crop_id"] = df["raw_crop"].map(normalize_crop_name)
    df["year"] = pd.to_numeric(df["Crop_Year"], errors="coerce").astype("Int64")
    df["area_ha"] = pd.to_numeric(df["Area"], errors="coerce")
    df["production_raw"] = pd.to_numeric(df["Production"], errors="coerce")
    df["data_source"] = _clean_text_series(df["Data_Source"])

    # Drop ignored aggregate pseudo-crops and missing/non-positive critical values
    ignored_count = int(df["crop_id"].isna().sum())
    df = df.dropna(
        subset=["state", "district", "season", "crop_id", "year", "area_ha", "production_raw"]
    ).copy()
    df = df[(df["state"] != "") & (df["district"] != "") & (df["season"] != "")]
    df = df[(df["area_ha"] > 0) & (df["production_raw"] > 0)].copy()
    df["year"] = df["year"].astype(int)

    # Track aliases only for retained valid crops
    _track_aliases(alias_map, df["raw_crop"], df["crop_id"])

    # Standardize Coconut nut-count rows -> tonnes
    raw_yield = df["production_raw"] / df["area_ha"]
    coconut_nut_mask = (df["crop_id"] == "coconut") & (
        raw_yield > COCONUT_NUT_THRESHOLD_PER_HA
    )
    coconut_converted = int(coconut_nut_mask.sum())
    df["unit_converted"] = np.where(coconut_nut_mask, "nuts_to_tonnes_x0.001", "none")
    df["production_tonnes"] = np.where(
        coconut_nut_mask,
        df["production_raw"] * COCONUT_NUT_TO_TONNE,
        df["production_raw"],
    )
    df["yield_tonnes_ha"] = df["production_tonnes"] / df["area_ha"]

    # Deduplicate synonym overlaps on (state, district, year, season, crop_id)
    # e.g. Assam OGD files report identical Area/Production under both Paddy & Rice.
    df["_is_exact_canonical"] = (
        df["raw_crop"].str.lower() == df["crop_id"].str.replace("_", " ")
    ).astype(int)
    df = df.sort_values(
        by=["state", "district", "year", "season", "crop_id", "_is_exact_canonical", "area_ha"],
        ascending=[True, True, True, True, True, False, False],
    )
    before_dedup = len(df)
    df = df.drop_duplicates(
        subset=["state", "district", "year", "season", "crop_id"], keep="first"
    ).drop(columns=["_is_exact_canonical"])
    dedup_removed = before_dedup - len(df)

    # Filter extreme outliers per crop
    df, outlier_removed = _filter_yield_outliers_per_crop(df)

    out_cols = [
        "state",
        "district",
        "year",
        "season",
        "crop_id",
        "raw_crop",
        "area_ha",
        "production_tonnes",
        "yield_tonnes_ha",
        "unit_converted",
        "data_source",
    ]
    df = df[out_cols].reset_index(drop=True)
    df["area_ha"] = df["area_ha"].round(2)
    df["production_tonnes"] = df["production_tonnes"].round(4)
    df["yield_tonnes_ha"] = df["yield_tonnes_ha"].round(4)
    df.to_csv(out_path, index=False)

    logger.info(
        "Saved %s (%d -> %d rows | ignored_agg=%d, coconut_converted=%d, dedup=%d, outliers=%d, crops=%d)",
        out_path.name,
        initial_rows,
        len(df),
        ignored_count,
        coconut_converted,
        dedup_removed,
        outlier_removed,
        df["crop_id"].nunique(),
    )
    return df


def normalize_mandi_prices(
    raw_path: Path,
    out_path: Path,
    alias_map: dict[str, set[str]],
) -> pd.DataFrame:
    """Clean Agmarknet prices, convert INR/quintal -> INR/tonne, aggregate monthly medians."""
    logger.info("Loading Agmarknet mandi prices: %s", raw_path)
    df = pd.read_csv(raw_path)
    initial_rows = len(df)

    df["state"] = _clean_text_series(df["state"])
    df["district"] = _normalize_district_name(df["district"])
    df["raw_commodity"] = _clean_text_series(df["commodity"])
    df["crop_id"] = df["raw_commodity"].map(normalize_crop_name)
    df["arrival_dt"] = pd.to_datetime(df["arrival_date"], errors="coerce")

    for col in ("min_price", "max_price", "modal_price", "arrivals_tonnes", "msp_inr_quintal"):
        df[col] = pd.to_numeric(df[col], errors="coerce")

    df = df.drop_duplicates().copy()
    df = df.dropna(subset=["state", "crop_id", "arrival_dt", "modal_price"]).copy()
    df = df[
        (df["state"] != "")
        & (df["modal_price"] >= MIN_VALID_MODAL_PRICE_INR_QUINTAL)
    ].copy()

    _track_aliases(alias_map, df["raw_commodity"], df["crop_id"])

    # Convert INR/quintal -> INR/tonne (1 tonne = 10 quintals)
    df["modal_price_inr_tonne"] = df["modal_price"] * 10.0
    df["min_price_inr_tonne"] = np.where(df["min_price"] > 0, df["min_price"] * 10.0, np.nan)
    df["max_price_inr_tonne"] = np.where(df["max_price"] > 0, df["max_price"] * 10.0, np.nan)
    df["msp_inr_tonne"] = np.where(
        df["msp_inr_quintal"] > 0, df["msp_inr_quintal"] * 10.0, np.nan
    )

    df["year"] = df["arrival_dt"].dt.year.astype(int)
    df["month"] = df["arrival_dt"].dt.month.astype(int)
    df["year_month"] = df["arrival_dt"].dt.strftime("%Y-%m")

    monthly = (
        df.groupby(["state", "crop_id", "year_month", "year", "month"], as_index=False)
        .agg(
            median_price_inr_tonne=("modal_price_inr_tonne", "median"),
            mean_price_inr_tonne=("modal_price_inr_tonne", "mean"),
            p25_price_inr_tonne=("modal_price_inr_tonne", lambda s: float(s.quantile(0.25))),
            p75_price_inr_tonne=("modal_price_inr_tonne", lambda s: float(s.quantile(0.75))),
            min_modal_price_inr_tonne=("modal_price_inr_tonne", "min"),
            max_modal_price_inr_tonne=("modal_price_inr_tonne", "max"),
            msp_inr_tonne=("msp_inr_tonne", "median"),
            total_arrivals_tonnes=("arrivals_tonnes", lambda s: float(s.dropna().sum())),
            n_observations=("modal_price_inr_tonne", "count"),
            n_markets=("market", "nunique"),
        )
        .sort_values(["state", "crop_id", "year_month"])
        .reset_index(drop=True)
    )

    price_cols = [
        "median_price_inr_tonne",
        "mean_price_inr_tonne",
        "p25_price_inr_tonne",
        "p75_price_inr_tonne",
        "min_modal_price_inr_tonne",
        "max_modal_price_inr_tonne",
        "msp_inr_tonne",
        "total_arrivals_tonnes",
    ]
    for col in price_cols:
        monthly[col] = monthly[col].round(2)

    monthly.to_csv(out_path, index=False)
    logger.info(
        "Saved %s (%d daily rows -> %d monthly rows, %d states, %d crops, %s to %s)",
        out_path.name,
        initial_rows,
        len(monthly),
        monthly["state"].nunique(),
        monthly["crop_id"].nunique(),
        monthly["year_month"].min(),
        monthly["year_month"].max(),
    )
    return monthly


def build_metadata_catalog(
    soil_df: pd.DataFrame,
    yield_df: pd.DataFrame,
    price_df: pd.DataFrame,
    alias_map: dict[str, set[str]],
    out_path: Path,
) -> dict[str, Any]:
    """Generate `metadata_catalog.json` for frontend dropdowns and validation."""
    states = sorted(yield_df["state"].unique().tolist())
    price_states = sorted(price_df["state"].unique().tolist())
    seasons = sorted(yield_df["season"].unique().tolist())

    districts_by_state: dict[str, list[str]] = {
        state: sorted(group["district"].unique().tolist())
        for state, group in yield_df.groupby("state")
    }

    soil_crops = set(soil_df["crop_id"].unique())
    yield_crops = set(yield_df["crop_id"].unique())
    price_crops = set(price_df["crop_id"].unique())
    all_crops = sorted(soil_crops | yield_crops | price_crops)

    # Precompute yield stats & seasons per crop
    yield_stats = (
        yield_df.groupby("crop_id")
        .agg(
            yield_records=("yield_tonnes_ha", "count"),
            median_yield_tonnes_ha=("yield_tonnes_ha", "median"),
            min_year=("year", "min"),
            max_year=("year", "max"),
        )
        .to_dict(orient="index")
    )
    seasons_by_crop: dict[str, list[str]] = {
        cid: sorted(g["season"].unique().tolist())
        for cid, g in yield_df.groupby("crop_id")
    }
    states_by_crop: dict[str, list[str]] = {
        cid: sorted(g["state"].unique().tolist())
        for cid, g in yield_df.groupby("crop_id")
    }

    # Precompute latest price stats per crop
    price_stats = {}
    for cid, g in price_df.groupby("crop_id"):
        latest_ym = g["year_month"].max()
        latest_med = float(g.loc[g["year_month"] == latest_ym, "median_price_inr_tonne"].median())
        latest_msp_series = g.loc[g["year_month"] == latest_ym, "msp_inr_tonne"].dropna()
        latest_msp = float(latest_msp_series.median()) if not latest_msp_series.empty else None
        price_stats[cid] = {
            "price_months": int(g["year_month"].nunique()),
            "price_rows": int(len(g)),
            "latest_year_month": str(latest_ym),
            "latest_median_price_inr_tonne": round(latest_med, 2),
            "latest_msp_inr_tonne": round(latest_msp, 2) if latest_msp is not None else None,
        }

    # Precompute soil optimal (IQR) profiles per crop
    soil_profiles: dict[str, dict[str, dict[str, float]]] = {}
    for cid, g in soil_df.groupby("crop_id"):
        profile: dict[str, dict[str, float]] = {}
        for col in SOIL_FEATURE_COLUMNS:
            s = g[col]
            profile[col] = {
                "min": round(float(s.min()), 2),
                "q1": round(float(s.quantile(0.25)), 2),
                "median": round(float(s.median()), 2),
                "q3": round(float(s.quantile(0.75)), 2),
                "max": round(float(s.max()), 2),
            }
        soil_profiles[str(cid)] = profile

    crops_catalog: dict[str, dict[str, Any]] = {}
    for cid in all_crops:
        y_info = yield_stats.get(cid)
        p_info = price_stats.get(cid)
        crops_catalog[cid] = {
            "crop_id": cid,
            "display_name": _display_name_for_crop(cid),
            "has_soil_profile": cid in soil_crops,
            "has_yield_history": cid in yield_crops,
            "has_price_history": cid in price_crops,
            "raw_aliases": sorted(alias_map.get(cid, set())),
            "seasons": seasons_by_crop.get(cid, []),
            "state_count": len(states_by_crop.get(cid, [])),
            "yield_records": int(y_info["yield_records"]) if y_info else 0,
            "median_yield_tonnes_ha": (
                round(float(y_info["median_yield_tonnes_ha"]), 4) if y_info else None
            ),
            "price_months": p_info["price_months"] if p_info else 0,
            "latest_price_year_month": p_info["latest_year_month"] if p_info else None,
            "latest_median_price_inr_tonne": (
                p_info["latest_median_price_inr_tonne"] if p_info else None
            ),
            "latest_msp_inr_tonne": p_info["latest_msp_inr_tonne"] if p_info else None,
            "soil_optimal_ranges": soil_profiles.get(cid),
        }

    catalog: dict[str, Any] = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "units": {
            "area": "hectare (ha)",
            "production": "metric tonne (t)",
            "yield": "tonnes / hectare (t/ha)",
            "price": "INR / tonne (₹/t)",
            "coconut_nut_to_tonne_factor": COCONUT_NUT_TO_TONNE,
            "soil_npk": "kg/ha (ratio index as in ICAR/Kaggle dataset)",
            "temperature": "°C",
            "humidity": "%",
            "rainfall": "mm",
        },
        "states": states,
        "price_states": price_states,
        "districts_by_state": districts_by_state,
        "seasons": seasons,
        "soil_crops": sorted(soil_crops),
        "price_crops": sorted(price_crops),
        "core_tri_dataset_crops": sorted(soil_crops & yield_crops & price_crops),
        "yield_and_price_crops": sorted(yield_crops & price_crops),
        "year_range_yield": [int(yield_df["year"].min()), int(yield_df["year"].max())],
        "year_month_range_price": [
            str(price_df["year_month"].min()),
            str(price_df["year_month"].max()),
        ],
        "summary_counts": {
            "clean_soil_climate_rows": int(len(soil_df)),
            "clean_yield_history_rows": int(len(yield_df)),
            "monthly_mandi_prices_rows": int(len(price_df)),
            "total_states": len(states),
            "total_state_district_pairs": sum(len(v) for v in districts_by_state.values()),
            "total_crops": len(all_crops),
            "soil_crop_count": len(soil_crops),
            "yield_crop_count": len(yield_crops),
            "price_crop_count": len(price_crops),
        },
        "crops": crops_catalog,
    }

    with out_path.open("w", encoding="utf-8") as fh:
        json.dump(catalog, fh, indent=2, ensure_ascii=False)

    logger.info(
        "Saved %s (%d states, %d districts, %d seasons, %d crops, %d tri-dataset crops)",
        out_path.name,
        len(states),
        catalog["summary_counts"]["total_state_district_pairs"],
        len(seasons),
        len(all_crops),
        len(catalog["core_tri_dataset_crops"]),
    )
    return catalog


def run_normalization(
    raw_dir: Path = RAW_DATA_DIR,
    processed_dir: Path = PROCESSED_DATA_DIR,
) -> dict[str, Any]:
    """Execute the full Phase 2 schema and unit normalization pipeline."""
    processed_dir.mkdir(parents=True, exist_ok=True)
    alias_map: dict[str, set[str]] = {}

    soil_df = normalize_soil_climate(
        raw_dir / "crop_recommendation.csv",
        processed_dir / "clean_soil_climate.csv",
        alias_map,
    )
    yield_df = normalize_yield_history(
        raw_dir / "district_crop_production.csv",
        processed_dir / "clean_yield_history.csv",
        alias_map,
    )
    price_df = normalize_mandi_prices(
        raw_dir / "agmarknet_mandi_prices.csv",
        processed_dir / "monthly_mandi_prices.csv",
        alias_map,
    )
    catalog = build_metadata_catalog(
        soil_df,
        yield_df,
        price_df,
        alias_map,
        processed_dir / "metadata_catalog.json",
    )
    return catalog


if __name__ == "__main__":
    run_normalization()
