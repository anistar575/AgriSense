"""
AgriSense Phase 6: Geocoding, Weather-by-Coordinate & Saved Locations Service.

Features:
  1. Reverse-geocodes `(lat, lng)` via Google Maps Geocoding API using
     `GOOGLE_MAPS_API_KEY` from `.env`, extracting `administrative_area_level_1`
     (state) and `administrative_area_level_2` (district).
  2. Normalizes extracted names (strips `"District"`, `"Dt."`, etc.) and matches
     them against `data/processed/metadata_catalog.json` via exact + fuzzy
     matching (`difflib.get_close_matches`).
  3. Gracefully falls back to nearest major Indian agricultural coordinate
     reference when `GOOGLE_MAPS_API_KEY` is absent or unreachable, transparently
     reporting `geocoder_source`.
  4. Fetches live temperature, relative humidity, and recent/projected rainfall
     from Open-Meteo (`https://api.open-meteo.com/v1/forecast`), falling back to
     deterministic regional seasonal normals if the network call fails.
  5. Persists saved farm plots in `data/processed/saved_locations.json`.
"""

from __future__ import annotations

import json
import logging
import math
import os
import re
import threading
import uuid
from datetime import datetime, timedelta, timezone
from difflib import get_close_matches
from functools import lru_cache
from pathlib import Path
from typing import Any

import pandas as pd
import requests
from dotenv import load_dotenv

from backend.agents.tools import get_metadata_catalog

load_dotenv(Path(__file__).resolve().parents[2] / ".env")

logger = logging.getLogger("agrisense.geo_service")

ROOT_DIR = Path(__file__).resolve().parents[2]
SAVED_LOCATIONS_PATH = ROOT_DIR / "data" / "processed" / "saved_locations.json"
SOIL_CLIMATE_PATH = ROOT_DIR / "data" / "processed" / "clean_soil_climate.csv"
YIELD_HISTORY_PATH = ROOT_DIR / "data" / "processed" / "clean_yield_history.csv"
_LOCATIONS_LOCK = threading.Lock()
IST_TZ = timezone(timedelta(hours=5, minutes=30))

REQUEST_TIMEOUT = 10

# Common Indian state/district spelling aliases (Geocoder -> metadata_catalog canonical)
STATE_ALIASES: dict[str, str] = {
    "orissa": "Odisha",
    "pondicherry": "Puducherry",
    "uttaranchal": "Uttarakhand",
    "nct of delhi": "Uttar Pradesh",
    "delhi": "Uttar Pradesh",
    "andaman & nicobar islands": "Andaman and Nicobar Islands",
    "jammu & kashmir": "Jammu and Kashmir",
    "dadra & nagar haveli": "Dadra and Nagar Haveli",
    "daman and diu": "Gujarat",
}

DISTRICT_ALIASES: dict[str, str] = {
    "bengaluru urban": "Bangalore",
    "bengaluru rural": "Bangalore Rural",
    "bengaluru": "Bangalore",
    "mysuru": "Mysore",
    "belagavi": "Belgaum",
    "kalaburagi": "Gulbarga",
    "ballari": "Bellary",
    "vijayapura": "Bijapur",
    "tumakuru": "Tumkur",
    "shivamogga": "Shimoga",
    "chikkamagaluru": "Chikmagalur",
    "chhatrapati sambhajinagar": "Aurangabad",
    "dharashiv": "Osmanabad",
    "ahilyanagar": "Ahmednagar",
    "prayagraj": "Allahabad",
    "ayodhya": "Faizabad",
    "narmadapuram": "Hoshangabad",
    "ranga reddy": "Rangareddi",
    "rangareddy": "Rangareddi",
    "y.s.r.": "Kadapa",
    "ysr kadapa": "Kadapa",
    "sri potti sriramulu nellore": "Nellore",
    "dr. b.r. ambedkar konaseema": "East Godavari",
    "k.v. rangareddy": "Rangareddi",
    "rupnagar": "Rupnagar",
    "sas nagar": "Mohali",
    "ferozepur": "Firozpur",
}

# Representative Indian agricultural hubs for fallback geocoding when
# GOOGLE_MAPS_API_KEY is not configured or unreachable.
INDIAN_REFERENCE_HUBS: list[dict[str, Any]] = [
    {"state": "Punjab", "district": "Ludhiana", "lat": 30.9010, "lng": 75.8573},
    {"state": "Punjab", "district": "Amritsar", "lat": 31.6340, "lng": 74.8723},
    {"state": "Punjab", "district": "Patiala", "lat": 30.3398, "lng": 76.3869},
    {"state": "Haryana", "district": "Karnal", "lat": 29.6857, "lng": 76.9905},
    {"state": "Uttar Pradesh", "district": "Lucknow", "lat": 26.8467, "lng": 80.9462},
    {"state": "Uttar Pradesh", "district": "Meerut", "lat": 28.9845, "lng": 77.7064},
    {"state": "Uttar Pradesh", "district": "Varanasi", "lat": 25.3176, "lng": 82.9739},
    {"state": "Uttar Pradesh", "district": "Agra", "lat": 27.1767, "lng": 78.0081},
    {"state": "Rajasthan", "district": "Jaipur", "lat": 26.9124, "lng": 75.7873},
    {"state": "Gujarat", "district": "Ahmedabad", "lat": 23.0225, "lng": 72.5714},
    {"state": "Madhya Pradesh", "district": "Indore", "lat": 22.7196, "lng": 75.8577},
    {"state": "Madhya Pradesh", "district": "Bhopal", "lat": 23.2599, "lng": 77.4126},
    {"state": "Madhya Pradesh", "district": "Jabalpur", "lat": 23.1815, "lng": 79.9864},
    {"state": "Maharashtra", "district": "Nashik", "lat": 19.9975, "lng": 73.7898},
    {"state": "Maharashtra", "district": "Pune", "lat": 18.5204, "lng": 73.8567},
    {"state": "Maharashtra", "district": "Nagpur", "lat": 21.1458, "lng": 79.0882},
    {"state": "Maharashtra", "district": "Solapur", "lat": 17.6599, "lng": 75.9064},
    {"state": "Andhra Pradesh", "district": "Guntur", "lat": 16.3067, "lng": 80.4365},
    {"state": "Andhra Pradesh", "district": "Krishna", "lat": 16.5062, "lng": 80.6480},
    {"state": "Andhra Pradesh", "district": "Kurnool", "lat": 15.8281, "lng": 78.0373},
    {"state": "Andhra Pradesh", "district": "Anantapur", "lat": 14.6819, "lng": 77.6006},
    {"state": "Telangana", "district": "Warangal", "lat": 17.9689, "lng": 79.5941},
    {"state": "Telangana", "district": "Karimnagar", "lat": 18.4386, "lng": 79.1288},
    {"state": "Telangana", "district": "Nizamabad", "lat": 18.6725, "lng": 78.0941},
    {"state": "Telangana", "district": "Hyderabad", "lat": 17.3850, "lng": 78.4867},
    {"state": "Karnataka", "district": "Belgaum", "lat": 15.8497, "lng": 74.4977},
    {"state": "Karnataka", "district": "Mysore", "lat": 12.2958, "lng": 76.6394},
    {"state": "Karnataka", "district": "Dharwad", "lat": 15.4589, "lng": 75.0078},
    {"state": "Karnataka", "district": "Raichur", "lat": 16.2120, "lng": 77.3439},
    {"state": "Tamil Nadu", "district": "Thanjavur", "lat": 10.7870, "lng": 79.1378},
    {"state": "Tamil Nadu", "district": "Coimbatore", "lat": 11.0168, "lng": 76.9558},
    {"state": "Tamil Nadu", "district": "Madurai", "lat": 9.9252, "lng": 78.1198},
    {"state": "Kerala", "district": "Thrissur", "lat": 10.5276, "lng": 76.2144},
    {"state": "West Bengal", "district": "Bardhaman", "lat": 23.2324, "lng": 87.8615},
    {"state": "Bihar", "district": "Patna", "lat": 25.5941, "lng": 85.1376},
    {"state": "Odisha", "district": "Cuttack", "lat": 20.4625, "lng": 85.8830},
    {"state": "Assam", "district": "Kamrup", "lat": 26.1445, "lng": 91.7362},
]

# Regional seasonal weather fallback normals when Open-Meteo is unreachable
REGIONAL_WEATHER_FALLBACK: dict[str, dict[str, float]] = {
    "Punjab": {"temperature": 24.0, "humidity": 62.0, "rainfall": 75.0},
    "Haryana": {"temperature": 25.0, "humidity": 58.0, "rainfall": 65.0},
    "Uttar Pradesh": {"temperature": 25.5, "humidity": 68.0, "rainfall": 95.0},
    "Andhra Pradesh": {"temperature": 27.5, "humidity": 76.0, "rainfall": 98.0},
    "Telangana": {"temperature": 27.0, "humidity": 66.0, "rainfall": 92.0},
    "Maharashtra": {"temperature": 26.0, "humidity": 64.0, "rainfall": 88.0},
    "Karnataka": {"temperature": 25.0, "humidity": 70.0, "rainfall": 102.0},
    "Tamil Nadu": {"temperature": 28.0, "humidity": 75.0, "rainfall": 90.0},
    "Madhya Pradesh": {"temperature": 24.5, "humidity": 56.0, "rainfall": 82.0},
    "Kerala": {"temperature": 27.0, "humidity": 84.0, "rainfall": 215.0},
    "West Bengal": {"temperature": 26.5, "humidity": 80.0, "rainfall": 165.0},
    "Assam": {"temperature": 25.0, "humidity": 83.0, "rainfall": 195.0},
}
DEFAULT_WEATHER_FALLBACK = {"temperature": 25.5, "humidity": 68.0, "rainfall": 95.0}


def _get_google_maps_api_key() -> str | None:
    key = (os.getenv("GOOGLE_MAPS_API_KEY") or "").strip()
    if key and "your_google_maps_api_key" not in key.lower():
        return key
    return None


def _clean_region_name(raw: str) -> str:
    text = re.sub(r"\s+", " ", (raw or "").strip())
    # Strip trailing administrative suffixes common in geocoder output
    text = re.sub(r"\s+(district|dist\.?|division|revenue district|zilla|taluka)$", "", text, flags=re.I)
    return text.strip()


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def normalize_state_name(raw_state: str, catalog: dict[str, Any]) -> str:
    """Match raw state name against `metadata_catalog.json` via alias + exact + fuzzy."""
    valid_states: list[str] = catalog.get("states", [])
    cleaned = _clean_region_name(raw_state)
    lower = cleaned.lower()

    if lower in STATE_ALIASES:
        alias = STATE_ALIASES[lower]
        if alias in valid_states:
            return alias

    lower_map = {s.lower(): s for s in valid_states}
    if lower in lower_map:
        return lower_map[lower]

    matches = get_close_matches(lower, list(lower_map.keys()), n=1, cutoff=0.65)
    if matches:
        return lower_map[matches[0]]

    return valid_states[0] if valid_states else cleaned.title()


def normalize_district_name(raw_district: str, state: str, catalog: dict[str, Any]) -> str:
    """Match raw district name against valid districts in `state` via alias + exact + fuzzy."""
    valid_districts: list[str] = catalog.get("districts_by_state", {}).get(state, [])
    if not valid_districts:
        return _clean_region_name(raw_district).title()

    cleaned = _clean_region_name(raw_district)
    lower = cleaned.lower()

    if lower in DISTRICT_ALIASES:
        alias = DISTRICT_ALIASES[lower]
        for d in valid_districts:
            if d.lower() == alias.lower():
                return d

    lower_map = {d.lower(): d for d in valid_districts}
    if lower in lower_map:
        return lower_map[lower]

    # Try substring containment (e.g. "Guntur Rural" -> "Guntur")
    for dl, canon in lower_map.items():
        if dl in lower or lower in dl:
            return canon

    matches = get_close_matches(lower, list(lower_map.keys()), n=1, cutoff=0.58)
    if matches:
        return lower_map[matches[0]]

    return valid_districts[0]


def _nearest_reference_hub(lat: float, lng: float) -> dict[str, Any]:
    return min(
        INDIAN_REFERENCE_HUBS,
        key=lambda hub: _haversine_km(lat, lng, hub["lat"], hub["lng"]),
    )


def reverse_geocode_coords(lat: float, lng: float) -> dict[str, Any]:
    """
    Reverse-geocode `(lat, lng)` using Google Maps Geocoding API when
    `GOOGLE_MAPS_API_KEY` is configured; otherwise fall back cleanly to the
    nearest Indian agricultural reference hub.
    """
    catalog = get_metadata_catalog()
    api_key = _get_google_maps_api_key()

    if api_key:
        try:
            resp = requests.get(
                "https://maps.googleapis.com/maps/api/geocode/json",
                params={"latlng": f"{lat},{lng}", "key": api_key, "language": "en"},
                timeout=REQUEST_TIMEOUT,
            )
            data = resp.json()
            if data.get("status") == "OK" and data.get("results"):
                raw_state = ""
                raw_district = ""
                raw_pincode = ""
                formatted_address = data["results"][0].get("formatted_address", "")

                for result in data["results"]:
                    for comp in result.get("address_components", []):
                        types = comp.get("types", [])
                        if not raw_state and "administrative_area_level_1" in types:
                            raw_state = comp.get("long_name", "")
                        if not raw_district and (
                            "administrative_area_level_2" in types
                            or "administrative_area_level_3" in types
                        ):
                            raw_district = comp.get("long_name", "")
                        if not raw_district and "locality" in types:
                            raw_district = comp.get("long_name", "")
                        if not raw_pincode and "postal_code" in types:
                            raw_pincode = comp.get("long_name", "")
                    if raw_state and raw_district and raw_pincode:
                        break

                if raw_state:
                    state = normalize_state_name(raw_state, catalog)
                    district = normalize_district_name(raw_district or state, state, catalog)
                    return {
                        "state": state,
                        "district": district,
                        "pincode": raw_pincode or None,
                        "raw_state": raw_state,
                        "raw_district": raw_district,
                        "formatted_address": formatted_address or f"{district}, {state}, India",
                        "geocoder_source": "google_maps",
                    }
            logger.warning("Google Geocoding returned status=%s; using coordinate fallback.", data.get("status"))
        except Exception as exc:
            logger.warning("Google Geocoding request failed (%s); using coordinate fallback.", exc)

    hub = _nearest_reference_hub(lat, lng)
    dist_km = _haversine_km(lat, lng, hub["lat"], hub["lng"])
    state = normalize_state_name(hub["state"], catalog)
    district = normalize_district_name(hub["district"], state, catalog)
    return {
        "state": state,
        "district": district,
        "pincode": None,
        "raw_state": hub["state"],
        "raw_district": hub["district"],
        "formatted_address": f"{district}, {state}, India (nearest reference ~{dist_km:.0f} km)",
        "geocoder_source": "regional_coordinate_fallback",
    }


def fetch_open_meteo_weather(lat: float, lng: float, state: str = "") -> dict[str, Any]:
    """
    Fetch current temperature, humidity, and recent/projected precipitation from
    Open-Meteo (`https://api.open-meteo.com/v1/forecast`).
    Scales 7-day precipitation sum to an indicative monthly equivalent (mm)
    clamped within agronomic classifier range, with regional fallback on failure.
    """
    try:
        resp = requests.get(
            "https://api.open-meteo.com/v1/forecast",
            params={
                "latitude": round(lat, 4),
                "longitude": round(lng, 4),
                "current": "temperature_2m,relative_humidity_2m,precipitation",
                "daily": "precipitation_sum",
                "past_days": 14,
                "forecast_days": 7,
                "timezone": "Asia/Kolkata",
            },
            timeout=REQUEST_TIMEOUT,
        )
        resp.raise_for_status()
        data = resp.json()
        current = data.get("current", {})
        daily_precip = [
            float(x) for x in data.get("daily", {}).get("precipitation_sum", []) if x is not None
        ]

        temp = current.get("temperature_2m")
        hum = current.get("relative_humidity_2m")
        # Convert ~21-day precipitation window to indicative monthly mm (floored at 25mm so dry winter snaps stay realistic)
        if daily_precip:
            total_21d = sum(daily_precip)
            monthly_est = (total_21d / len(daily_precip)) * 30.0
            # Blend slightly with regional seasonal floor when current month is dry
            fb_rain = REGIONAL_WEATHER_FALLBACK.get(state, DEFAULT_WEATHER_FALLBACK)["rainfall"]
            rainfall = max(20.0, min(300.0, round(0.55 * monthly_est + 0.45 * fb_rain, 1)))
        else:
            rainfall = REGIONAL_WEATHER_FALLBACK.get(state, DEFAULT_WEATHER_FALLBACK)["rainfall"]

        if temp is not None and hum is not None:
            return {
                "temperature": round(float(temp), 1),
                "humidity": round(max(10.0, min(100.0, float(hum))), 1),
                "rainfall": rainfall,
                "source": "open_meteo_live",
            }
    except Exception as exc:
        logger.warning("Open-Meteo weather fetch failed (%s); using regional fallback.", exc)

    fb = REGIONAL_WEATHER_FALLBACK.get(state, DEFAULT_WEATHER_FALLBACK)
    return {
        "temperature": fb["temperature"],
        "humidity": fb["humidity"],
        "rainfall": fb["rainfall"],
        "source": "regional_seasonal_fallback",
    }


def infer_indian_season(month: int | None = None) -> str:
    """
    Infer the active Indian cropping season from the month in IST:
      - June–October (6–10) -> Kharif
      - November–March (11, 12, 1, 2, 3) -> Rabi
      - April–May (4–5) -> Summer
    """
    if month is None:
        month = datetime.now(IST_TZ).month
    if 6 <= month <= 10:
        return "Kharif"
    if month in (4, 5):
        return "Summer"
    return "Rabi"


@lru_cache(maxsize=1)
def _load_baseline_datasets() -> tuple[pd.DataFrame, pd.DataFrame]:
    """Load processed soil-climate and yield history datasets (cached in memory)."""
    soil_df = pd.read_csv(SOIL_CLIMATE_PATH)
    yield_df = pd.read_csv(YIELD_HISTORY_PATH, usecols=["state", "season", "crop_id", "area_ha"])
    soil_df["crop_id"] = soil_df["crop_id"].astype(str).str.strip().str.lower()
    yield_df["state_norm"] = yield_df["state"].astype(str).str.strip().str.lower()
    yield_df["season_norm"] = yield_df["season"].astype(str).str.strip().str.lower()
    yield_df["crop_id"] = yield_df["crop_id"].astype(str).str.strip().str.lower()
    yield_df["area_ha"] = pd.to_numeric(yield_df["area_ha"], errors="coerce").fillna(0.0)
    return soil_df, yield_df


def estimate_regional_soil_defaults(state: str, season: str | None = None) -> dict[str, Any]:
    """
    Estimate baseline soil N, P, K, pH from `clean_soil_climate.csv` using median
    profiles for crops commonly grown in `(state, season)` per `clean_yield_history.csv`.
    Falls back to state-wide crops, then global dataset medians if sparse.
    """
    active_season = season or infer_indian_season()
    try:
        soil_df, yield_df = _load_baseline_datasets()
    except Exception as exc:
        logger.warning("Could not load baseline CSVs (%s); using static defaults.", exc)
        return {
            "N": 50,
            "P": 48,
            "K": 32,
            "pH": 6.5,
            "source": "regional_baseline",
            "scope": "static_fallback",
            "reference_crops": [],
            "sample_count": 0,
        }

    available_crops = set(soil_df["crop_id"].unique())
    st_norm = (state or "").strip().lower()
    se_norm = active_season.strip().lower()

    matched_crops: list[str] = []
    subset = pd.DataFrame()
    scope = "dataset_median"

    # 1. State + season top crops overlapping with clean_soil_climate.csv
    st_se_df = yield_df[
        (yield_df["state_norm"] == st_norm) & (yield_df["season_norm"] == se_norm)
    ]
    if not st_se_df.empty:
        ranked = st_se_df.groupby("crop_id")["area_ha"].sum().sort_values(ascending=False)
        overlap = [c for c in ranked.index if c in available_crops][:5]
        if overlap:
            cand = soil_df[soil_df["crop_id"].isin(overlap)]
            if len(cand) >= 15:
                subset = cand
                matched_crops = overlap
                scope = "state_season"

    # 2. Fallback to all seasons for that state
    if subset.empty:
        st_df = yield_df[yield_df["state_norm"] == st_norm]
        if not st_df.empty:
            ranked = st_df.groupby("crop_id")["area_ha"].sum().sort_values(ascending=False)
            overlap = [c for c in ranked.index if c in available_crops][:5]
            if overlap:
                cand = soil_df[soil_df["crop_id"].isin(overlap)]
                if len(cand) >= 15:
                    subset = cand
                    matched_crops = overlap
                    scope = "state"

    # 3. Fallback to global dataset median
    if subset.empty:
        subset = soil_df
        scope = "dataset_median"

    return {
        "N": int(round(float(subset["N"].median()))),
        "P": int(round(float(subset["P"].median()))),
        "K": int(round(float(subset["K"].median()))),
        "pH": round(float(subset["ph"].median()), 1),
        "source": "regional_baseline",
        "scope": scope,
        "reference_crops": matched_crops,
        "sample_count": int(len(subset)),
    }


def _build_location_defaults(state: str, season: str | None = None) -> dict[str, Any]:
    active_season = season or infer_indian_season()
    return {
        "season": active_season,
        "soil_defaults": estimate_regional_soil_defaults(state, active_season),
    }


def resolve_coordinates(lat: float, lng: float) -> dict[str, Any]:
    """Resolve `(lat, lng)` -> normalized `{ state, district, pincode, formatted_address, weather, defaults }`."""
    geo = reverse_geocode_coords(lat, lng)
    weather = fetch_open_meteo_weather(lat, lng, state=geo["state"])
    defaults = _build_location_defaults(geo["state"])
    return {
        "lat": round(float(lat), 5),
        "lng": round(float(lng), 5),
        "state": geo["state"],
        "district": geo["district"],
        "pincode": geo.get("pincode"),
        "formatted_address": geo["formatted_address"],
        "geocoder_source": geo["geocoder_source"],
        "weather": weather,
        "defaults": defaults,
    }


def _hub_for_region(state: str, district: str) -> dict[str, Any]:
    """Return best-matching reference hub coordinates for fallback pincode geocoding."""
    dist_lower = (district or "").lower()
    st_lower = (state or "").lower()
    for hub in INDIAN_REFERENCE_HUBS:
        if hub["district"].lower() == dist_lower and hub["state"].lower() == st_lower:
            return hub
    for hub in INDIAN_REFERENCE_HUBS:
        if hub["state"].lower() == st_lower:
            return hub
    return INDIAN_REFERENCE_HUBS[4]  # central-north fallback (Lucknow)


def resolve_pincode(pincode: str) -> dict[str, Any]:
    """
    Resolve a 6-digit Indian pincode using:
      1. India Post API (`https://api.postalpincode.in/pincode/{pincode}`) for locality/district/state.
      2. Google Maps Geocoding API (`components=country:IN|postal_code:{pincode}`) for `{ lat, lng }`
         (falling back to matching reference hub if GOOGLE_MAPS_API_KEY is absent or fails).
      3. Metadata normalization + Open-Meteo live weather.
    """
    clean_pin = (pincode or "").strip()
    if not re.fullmatch(r"\d{6}", clean_pin):
        raise ValueError("Invalid Indian pincode. Please enter exactly 6 digits.")

    catalog = get_metadata_catalog()
    raw_state = ""
    raw_district = ""
    locality = ""
    block = ""

    # 1. India Post API for authoritative postal metadata (with retry on transient resets)
    ip_headers = {"User-Agent": "AgriSense-GeoService/1.0", "Accept": "application/json"}
    for attempt in range(2):
        try:
            ip_resp = requests.get(
                f"https://api.postalpincode.in/pincode/{clean_pin}",
                headers=ip_headers,
                timeout=REQUEST_TIMEOUT,
            )
            ip_resp.raise_for_status()
            ip_data = ip_resp.json()
            if isinstance(ip_data, list) and ip_data and ip_data[0].get("Status") == "Success":
                post_offices = ip_data[0].get("PostOffice") or []
                if post_offices:
                    # Prefer a Head Post Office when present for a cleaner locality name
                    po = next(
                        (p for p in post_offices if str(p.get("BranchType", "")).lower() == "head post office"),
                        post_offices[0],
                    )
                    locality = str(po.get("Name") or "").strip()
                    block = str(po.get("Block") or "").strip()
                    raw_district = str(po.get("District") or "").strip()
                    raw_state = str(po.get("State") or "").strip()
            elif isinstance(ip_data, list) and ip_data and ip_data[0].get("Status") == "Error":
                raise LookupError(f"Pincode '{clean_pin}' was not found in India Post records.")
            break
        except LookupError:
            raise
        except Exception as exc:
            logger.warning("India Post API attempt %d failed for pincode %s (%s).", attempt + 1, clean_pin, exc)

    # 2. Google Geocoding API for exact coordinates
    lat: float | None = None
    lng: float | None = None
    formatted_address = ""
    geocoder_source = "regional_coordinate_fallback"

    api_key = _get_google_maps_api_key()
    if api_key:
        try:
            g_resp = requests.get(
                "https://maps.googleapis.com/maps/api/geocode/json",
                params={
                    "components": f"country:IN|postal_code:{clean_pin}",
                    "key": api_key,
                    "language": "en",
                },
                timeout=REQUEST_TIMEOUT,
            )
            g_data = g_resp.json()
            if g_data.get("status") == "OK" and g_data.get("results"):
                top = g_data["results"][0]
                loc = top.get("geometry", {}).get("location", {})
                if "lat" in loc and "lng" in loc:
                    lat = float(loc["lat"])
                    lng = float(loc["lng"])
                    geocoder_source = "google_maps"
                formatted_address = top.get("formatted_address", "")
                for comp in top.get("address_components", []):
                    types = comp.get("types", [])
                    if not raw_state and "administrative_area_level_1" in types:
                        raw_state = comp.get("long_name", "")
                    if not raw_district and (
                        "administrative_area_level_2" in types
                        or "administrative_area_level_3" in types
                    ):
                        raw_district = comp.get("long_name", "")
                    if not locality and "locality" in types:
                        locality = comp.get("long_name", "")
        except Exception as exc:
            logger.warning("Google Geocoding failed for pincode %s (%s).", clean_pin, exc)

    if not raw_state and not raw_district:
        raise LookupError(f"Could not resolve pincode '{clean_pin}'.")

    state = normalize_state_name(raw_state or raw_district, catalog)
    district = normalize_district_name(raw_district or state, state, catalog)

    if lat is None or lng is None:
        hub = _hub_for_region(state, district)
        lat = float(hub["lat"])
        lng = float(hub["lng"])
        if not formatted_address:
            parts = [p for p in [locality, district, state, clean_pin, "India"] if p]
            formatted_address = ", ".join(parts)
    elif not formatted_address:
        parts = [p for p in [locality, district, state, clean_pin, "India"] if p]
        formatted_address = ", ".join(parts)

    weather = fetch_open_meteo_weather(lat, lng, state=state)
    defaults = _build_location_defaults(state)
    return {
        "lat": round(lat, 5),
        "lng": round(lng, 5),
        "state": state,
        "district": district,
        "pincode": clean_pin,
        "locality": locality or block or district,
        "formatted_address": formatted_address,
        "geocoder_source": geocoder_source,
        "weather": weather,
        "defaults": defaults,
    }


def resolve_address(query: str) -> dict[str, Any]:
    """
    Forward-geocode a free-text Indian address/city/district query.
    If the query is a 6-digit Indian pincode, delegates to `resolve_pincode`.
    Uses Google Maps Geocoding API if configured, else OpenStreetMap Nominatim,
    else fuzzy lookup against `INDIAN_REFERENCE_HUBS` / metadata catalog.
    """
    clean_q = re.sub(r"\s+", " ", (query or "").strip())
    if not clean_q:
        raise ValueError("Please enter a place name, address, or 6-digit pincode.")
    if re.fullmatch(r"\d{6}", clean_q):
        return resolve_pincode(clean_q)

    catalog = get_metadata_catalog()
    lat: float | None = None
    lng: float | None = None
    raw_state = ""
    raw_district = ""
    raw_pincode = ""
    locality = ""
    formatted_address = ""
    geocoder_source = "regional_coordinate_fallback"

    # 1. Google Maps Geocoding API (if configured)
    api_key = _get_google_maps_api_key()
    if api_key:
        try:
            g_resp = requests.get(
                "https://maps.googleapis.com/maps/api/geocode/json",
                params={
                    "address": clean_q,
                    "components": "country:IN",
                    "key": api_key,
                    "language": "en",
                },
                timeout=REQUEST_TIMEOUT,
            )
            g_data = g_resp.json()
            if g_data.get("status") == "OK" and g_data.get("results"):
                top = g_data["results"][0]
                loc = top.get("geometry", {}).get("location", {})
                if "lat" in loc and "lng" in loc:
                    lat = float(loc["lat"])
                    lng = float(loc["lng"])
                    geocoder_source = "google_maps"
                formatted_address = top.get("formatted_address", "")
                for comp in top.get("address_components", []):
                    types = comp.get("types", [])
                    if not raw_state and "administrative_area_level_1" in types:
                        raw_state = comp.get("long_name", "")
                    if not raw_district and (
                        "administrative_area_level_2" in types
                        or "administrative_area_level_3" in types
                    ):
                        raw_district = comp.get("long_name", "")
                    if not locality and "locality" in types:
                        locality = comp.get("long_name", "")
                    if not raw_pincode and "postal_code" in types:
                        pin_match = re.search(r"\b(\d{6})\b", str(comp.get("long_name", "")))
                        if pin_match:
                            raw_pincode = pin_match.group(1)
        except Exception as exc:
            logger.warning("Google forward geocoding failed for '%s' (%s).", clean_q, exc)

    # 2. OpenStreetMap Nominatim fallback (India-restricted)
    if lat is None or lng is None:
        try:
            n_resp = requests.get(
                "https://nominatim.openstreetmap.org/search",
                params={
                    "q": clean_q,
                    "countrycodes": "in",
                    "format": "jsonv2",
                    "addressdetails": 1,
                    "limit": 1,
                },
                headers={"User-Agent": "AgriSense-GeoService/1.0"},
                timeout=REQUEST_TIMEOUT,
            )
            n_resp.raise_for_status()
            n_results = n_resp.json()
            if isinstance(n_results, list) and n_results:
                top = n_results[0]
                lat = float(top["lat"])
                lng = float(top["lon"])
                addr = top.get("address") or {}
                raw_state = str(addr.get("state") or addr.get("state_district") or "").strip()
                raw_district = str(
                    addr.get("state_district")
                    or addr.get("county")
                    or addr.get("city")
                    or addr.get("town")
                    or ""
                ).strip()
                locality = str(
                    addr.get("village")
                    or addr.get("town")
                    or addr.get("city")
                    or addr.get("suburb")
                    or ""
                ).strip()
                pin_raw = str(addr.get("postcode") or "")
                pin_match = re.search(r"\b(\d{6})\b", pin_raw)
                raw_pincode = pin_match.group(1) if pin_match else ""
                formatted_address = str(top.get("display_name") or "")
                geocoder_source = "osm_nominatim"
        except Exception as exc:
            logger.warning("Nominatim search failed for '%s' (%s).", clean_q, exc)

    # 3. Local hub / catalog fuzzy fallback if external geocoders fail
    if lat is None or lng is None:
        q_lower = clean_q.lower()
        hub_match = next(
            (
                h for h in INDIAN_REFERENCE_HUBS
                if q_lower in h["district"].lower() or q_lower in h["state"].lower()
                or h["district"].lower() in q_lower
            ),
            None,
        )
        if hub_match:
            lat = float(hub_match["lat"])
            lng = float(hub_match["lng"])
            raw_state = hub_match["state"]
            raw_district = hub_match["district"]
            formatted_address = f"{raw_district}, {raw_state}, India"
            geocoder_source = "regional_coordinate_fallback"
        else:
            # Check metadata catalog districts/states
            for st_name, dist_list in catalog.get("districts_by_state", {}).items():
                d_hit = next((d for d in dist_list if q_lower == d.lower() or q_lower in d.lower()), None)
                if d_hit:
                    raw_state = st_name
                    raw_district = d_hit
                    hub = _hub_for_region(st_name, d_hit)
                    lat = float(hub["lat"])
                    lng = float(hub["lng"])
                    formatted_address = f"{d_hit}, {st_name}, India"
                    geocoder_source = "regional_coordinate_fallback"
                    break

    if lat is None or lng is None:
        raise LookupError(f"Could not find location '{clean_q}' in India.")

    state = normalize_state_name(raw_state or raw_district or clean_q, catalog)
    district = normalize_district_name(raw_district or locality or state, state, catalog)
    if not formatted_address:
        parts = [p for p in [locality, district, state, raw_pincode, "India"] if p]
        formatted_address = ", ".join(parts)

    weather = fetch_open_meteo_weather(lat, lng, state=state)
    defaults = _build_location_defaults(state)
    return {
        "lat": round(lat, 5),
        "lng": round(lng, 5),
        "state": state,
        "district": district,
        "pincode": raw_pincode or None,
        "locality": locality or district,
        "formatted_address": formatted_address,
        "geocoder_source": geocoder_source,
        "weather": weather,
        "defaults": defaults,
    }


# ---------------------------------------------------------------------------
# Saved Farm Locations Persistence (JSON)
# ---------------------------------------------------------------------------

def _ensure_locations_file_unlocked() -> None:
    if not SAVED_LOCATIONS_PATH.exists():
        _write_locations_unlocked([])


def _read_locations_unlocked() -> list[dict[str, Any]]:
    _ensure_locations_file_unlocked()
    try:
        with SAVED_LOCATIONS_PATH.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, list) else []
    except Exception:
        return []


def _write_locations_unlocked(items: list[dict[str, Any]]) -> None:
    SAVED_LOCATIONS_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = SAVED_LOCATIONS_PATH.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8") as fh:
        json.dump(items, fh, indent=2, ensure_ascii=False)
    tmp.replace(SAVED_LOCATIONS_PATH)


def init_saved_locations_store() -> None:
    with _LOCATIONS_LOCK:
        _ensure_locations_file_unlocked()


def list_saved_locations() -> list[dict[str, Any]]:
    with _LOCATIONS_LOCK:
        return _read_locations_unlocked()


def create_saved_location(payload: dict[str, Any]) -> dict[str, Any]:
    record: dict[str, Any] = {
        "id": str(uuid.uuid4())[:8],
        "label": str(payload["label"]).strip(),
        "lat": round(float(payload["lat"]), 5),
        "lng": round(float(payload["lng"]), 5),
        "state": str(payload["state"]).strip(),
        "district": str(payload["district"]).strip(),
        "pincode": (str(payload["pincode"]).strip() if payload.get("pincode") else None),
        "season": str(payload.get("season", "Kharif")).strip(),
        "area_ha": round(float(payload.get("area_ha", 1.0)), 2),
        "formatted_address": str(payload.get("formatted_address") or f"{payload['district']}, {payload['state']}").strip(),
        "soil_inputs": payload.get("soil_inputs") or {},
        "top_crop": payload.get("top_crop"),
        "top_roi_pct": payload.get("top_roi_pct"),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    with _LOCATIONS_LOCK:
        items = _read_locations_unlocked()
        items.append(record)
        _write_locations_unlocked(items)
    return record


def delete_saved_location(location_id: str) -> bool:
    with _LOCATIONS_LOCK:
        items = _read_locations_unlocked()
        remaining = [item for item in items if item.get("id") != location_id]
        if len(remaining) == len(items):
            return False
        _write_locations_unlocked(remaining)
        return True
