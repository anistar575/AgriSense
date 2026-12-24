"""
AgriSense Phase 7: Production-Hardened FastAPI Backend Server.

Endpoints:
- GET    /health                : Lightweight health check for Render/Railway/Docker.
- GET    /api/health            : Detailed readiness, model artifacts, LLM & Maps config.
- GET    /api/metadata          : States, districts per state, seasons, and crop metadata catalog.
- POST   /api/analyze           : Runs the 4-agent LangGraph pipeline and returns full telemetry.
- GET    /api/geo/resolve       : Resolves (lat, lng) -> normalized state/district + live weather.
- GET    /api/locations         : Lists saved farm plot pins.
- POST   /api/locations         : Persists a new labeled farm plot pin.
- DELETE /api/locations/{id}    : Removes a saved farm plot pin.
- GET    /api/history           : Lists saved prediction summaries (newest first).
- GET    /api/history/{id}      : Returns full saved prediction record by ID.
- DELETE /api/history/{id}      : Deletes a single prediction record by ID.
- DELETE /api/history           : Clears all saved prediction history.
"""

from __future__ import annotations

import json
import logging
import os
import re
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT_DIR / "backend"
MODELS_DIR = ROOT_DIR / "models"
PROCESSED_DATA_DIR = ROOT_DIR / "data" / "processed"
PREDICTION_HISTORY_PATH = PROCESSED_DATA_DIR / "prediction_history.json"
_HISTORY_LOCK = threading.Lock()

# Load root .env first, then optional backend/.env without overriding explicit env vars
load_dotenv(ROOT_DIR / ".env", override=False)
load_dotenv(BACKEND_DIR / ".env", override=False)

from backend.agents.graph import _get_gemini_api_key, run_agrisense_analysis
from backend.agents.tools import get_metadata_catalog
from backend.utils.geo_service import (
    _get_google_maps_api_key,
    create_saved_location,
    delete_saved_location,
    init_saved_locations_store,
    list_saved_locations,
    resolve_address,
    resolve_coordinates,
    resolve_pincode,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("agrisense.api")

REQUIRED_MODELS = (
    "crop_classifier.joblib",
    "yield_regressor.joblib",
    "price_forecaster.joblib",
)
REQUIRED_DATASETS = (
    "clean_soil_climate.csv",
    "clean_yield_history.csv",
    "monthly_mandi_prices.csv",
    "metadata_catalog.json",
)


def _parse_cors_origins() -> tuple[list[str], str | None]:
    """
    Parse `ALLOWED_ORIGINS` env var into exact origins list and an optional
    regex for wildcard subdomain patterns like `https://*.vercel.app` and
    `https://*.onrender.com`.
    """
    default_origins = (
        "http://localhost:5173,"
        "http://127.0.0.1:5173,"
        "http://localhost:4173,"
        "http://127.0.0.1:4173,"
        "https://agrisense-1-mz0d.onrender.com,"
        "https://agri-sense-orpin-seven.vercel.app,"
        "https://*.onrender.com,"
        "https://*.vercel.app"
    )
    raw = os.getenv("ALLOWED_ORIGINS", default_origins)
    exact_origins: list[str] = []
    regex_parts: list[str] = []

    for token in raw.split(","):
        origin = token.strip().rstrip("/")
        if not origin or origin == "*":
            continue
        if "*" in origin:
            escaped = re.escape(origin).replace(r"\*", r"[a-zA-Z0-9-]+")
            regex_parts.append(f"^{escaped}$")
        else:
            exact_origins.append(origin)

    # Always ensure Render & Vercel deployment origins are allowed
    for required_regex in (
        r"^https://[a-zA-Z0-9-]+\.onrender\.com$",
        r"^https://[a-zA-Z0-9-]+\.vercel\.app$",
    ):
        if required_regex not in regex_parts:
            regex_parts.append(required_regex)

    if not exact_origins and not regex_parts:
        exact_origins = ["http://localhost:5173", "http://127.0.0.1:5173"]

    origin_regex = "|".join(regex_parts) if regex_parts else None
    return exact_origins, origin_regex


ALLOWED_ORIGINS, ALLOWED_ORIGIN_REGEX = _parse_cors_origins()
logger.info(
    "CORS configured | exact_origins=%s | origin_regex=%s",
    ALLOWED_ORIGINS,
    ALLOWED_ORIGIN_REGEX,
)

app = FastAPI(
    title="AgriSense AI API",
    description=(
        "Multi-agent precision agriculture advisory API powered by deterministic "
        "EDA, XGBoost suitability/yield models, statsmodels mandi price forecasting, "
        "a 4-agent LangGraph workflow, and geo-coordinate crop intelligence."
    ),
    version="1.2.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_origin_regex=ALLOWED_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


def _check_artifacts() -> tuple[dict[str, bool], dict[str, bool]]:
    model_status = {name: (MODELS_DIR / name).is_file() for name in REQUIRED_MODELS}
    dataset_status = {name: (PROCESSED_DATA_DIR / name).is_file() for name in REQUIRED_DATASETS}
    return model_status, dataset_status


# ---------------------------------------------------------------------------
# Persistent Prediction History Store (JSON)
# ---------------------------------------------------------------------------

def _write_history_unlocked(items: list[dict[str, Any]]) -> None:
    PREDICTION_HISTORY_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = PREDICTION_HISTORY_PATH.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8") as fh:
        json.dump(items, fh, indent=2, ensure_ascii=False)
    tmp.replace(PREDICTION_HISTORY_PATH)


def _ensure_history_file_unlocked() -> None:
    if not PREDICTION_HISTORY_PATH.exists():
        _write_history_unlocked([])


def _read_history_unlocked() -> list[dict[str, Any]]:
    _ensure_history_file_unlocked()
    try:
        with PREDICTION_HISTORY_PATH.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, list) else []
    except Exception:
        logger.warning("Could not parse prediction_history.json; treating as empty list.")
        return []


def _extract_top_crop_summary(result: dict[str, Any]) -> dict[str, Any]:
    market_roi = result.get("market_roi") or {}
    table: list[dict[str, Any]] = market_roi.get("comparison_table") or []
    econ_id = market_roi.get("economic_winner_crop_id")
    agro_id = market_roi.get("agronomic_winner_crop_id")

    winning = next((row for row in table if row.get("crop_id") == econ_id), None)
    if winning is None:
        winning = next((row for row in table if row.get("crop_id") == agro_id), None)
    if winning is None and table:
        winning = table[0]

    if not winning:
        return {
            "name": None,
            "crop_id": None,
            "suitability_pct": None,
            "expected_yield_t_ha": None,
            "forecasted_price_inr_t": None,
            "projected_revenue_inr_ha": None,
            "net_profit_inr_ha": None,
            "roi_pct": None,
            "price_available": False,
        }

    return {
        "name": winning.get("display_name"),
        "crop_id": winning.get("crop_id"),
        "suitability_pct": winning.get("suitability_pct"),
        "expected_yield_t_ha": winning.get("predicted_yield_t_ha"),
        "forecasted_price_inr_t": winning.get("forecast_price_inr_tonne"),
        "projected_revenue_inr_ha": winning.get("expected_revenue_inr_ha"),
        "net_profit_inr_ha": winning.get("net_profit_inr_ha"),
        "roi_pct": winning.get("roi_pct"),
        "price_available": bool(winning.get("price_available")),
    }


def _append_prediction_history(payload: AnalyzeRequest, result: dict[str, Any]) -> dict[str, Any]:
    location: dict[str, Any] = {
        "state": payload.state.strip(),
        "district": payload.district.strip(),
        "season": payload.season.strip(),
        "area_ha": round(float(payload.area_ha), 2),
    }
    if payload.pincode:
        location["pincode"] = payload.pincode.strip()
    if payload.lat is not None:
        location["lat"] = round(float(payload.lat), 5)
    if payload.lng is not None:
        location["lng"] = round(float(payload.lng), 5)

    inputs = {
        "N": float(payload.N),
        "P": float(payload.P),
        "K": float(payload.K),
        "pH": float(payload.ph),
        "temperature": float(payload.temperature),
        "humidity": float(payload.humidity),
        "rainfall": float(payload.rainfall),
    }

    record = {
        "id": str(uuid.uuid4()),
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "location": location,
        "inputs": inputs,
        "top_crop": _extract_top_crop_summary(result),
        "full_result": result,
    }

    with _HISTORY_LOCK:
        items = _read_history_unlocked()
        items.append(record)
        _write_history_unlocked(items)
    return record


# Ensure both persistent JSON stores exist as `[]` on startup (never seed demo data).
init_saved_locations_store()
with _HISTORY_LOCK:
    _ensure_history_file_unlocked()


class AnalyzeRequest(BaseModel):
    state: str = Field(..., min_length=1, examples=["Karnataka"])
    district: str = Field(..., min_length=1, examples=["Belgaum"])
    season: str = Field(..., min_length=1, examples=["Kharif"])
    N: float = Field(..., ge=0, le=500, description="Soil Nitrogen (kg/ha)", examples=[80])
    P: float = Field(..., ge=0, le=500, description="Soil Phosphorus (kg/ha)", examples=[48])
    K: float = Field(..., ge=0, le=500, description="Soil Potassium (kg/ha)", examples=[20])
    temperature: float = Field(..., ge=-10, le=60, description="Temperature (°C)", examples=[24.5])
    humidity: float = Field(..., ge=0, le=100, description="Relative Humidity (%)", examples=[65.0])
    ph: float = Field(..., ge=0, le=14, description="Soil pH", examples=[6.4])
    rainfall: float = Field(..., ge=0, le=1500, description="Rainfall (mm)", examples=[85.0])
    area_ha: float = Field(1.0, gt=0, le=10000, description="Cultivation area in hectares")
    top_k: int = Field(3, ge=1, le=5, description="Number of top candidate crops to evaluate")
    pincode: str | None = Field(None, description="Optional 6-digit Indian pincode")
    lat: float | None = Field(None, ge=-90, le=90, description="Optional latitude")
    lng: float | None = Field(None, ge=-180, le=180, description="Optional longitude")


class SavedLocationCreate(BaseModel):
    label: str = Field(..., min_length=1, max_length=60, examples=["Guntur Farm"])
    lat: float = Field(..., ge=-90, le=90, examples=[16.3067])
    lng: float = Field(..., ge=-180, le=180, examples=[80.4365])
    state: str = Field(..., min_length=1, examples=["Andhra Pradesh"])
    district: str = Field(..., min_length=1, examples=["Guntur"])
    pincode: str | None = Field(None, pattern=r"^\d{6}$", examples=["522001"])
    season: str = Field("Kharif", min_length=1)
    area_ha: float = Field(1.0, gt=0, le=10000)
    formatted_address: str | None = None
    soil_inputs: dict[str, float] | None = None
    top_crop: str | None = None
    top_roi_pct: float | None = None


@app.get("/health")
def root_health_check() -> JSONResponse:
    """Lightweight health probe for Render / Railway / Docker."""
    model_status, dataset_status = _check_artifacts()
    models_loaded = all(model_status.values())
    datasets_ready = all(dataset_status.values())
    healthy = models_loaded and datasets_ready
    body = {
        "status": "ok" if healthy else "degraded",
        "models_loaded": models_loaded,
        "datasets_ready": datasets_ready,
    }
    return JSONResponse(status_code=200 if healthy else 503, content=body)


@app.get("/api/health")
def health_check() -> dict[str, Any]:
    """Detailed health endpoint consumed by the frontend header."""
    model_status, dataset_status = _check_artifacts()
    models_loaded = all(model_status.values())
    datasets_ready = all(dataset_status.values())
    return {
        "status": "ok" if (models_loaded and datasets_ready) else "degraded",
        "models_loaded": models_loaded,
        "datasets_ready": datasets_ready,
        "models": model_status,
        "datasets": dataset_status,
        "llm_synthesis_mode": "gemini" if _get_gemini_api_key() else "deterministic_fallback",
        "google_geocoding_enabled": bool(_get_google_maps_api_key()),
    }


@app.get("/api/metadata")
def get_metadata() -> dict[str, Any]:
    """Return states, districts per state, seasons, and crop metadata catalog."""
    try:
        return get_metadata_catalog()
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Failed to load metadata catalog")
        raise HTTPException(status_code=500, detail=f"Failed to load metadata: {exc}") from exc


@app.post("/api/analyze")
def analyze_farm(payload: AnalyzeRequest) -> dict[str, Any]:
    """Run the 4-agent LangGraph pipeline and return complete JSON telemetry."""
    soil_inputs = {
        "N": payload.N,
        "P": payload.P,
        "K": payload.K,
        "temperature": payload.temperature,
        "humidity": payload.humidity,
        "ph": payload.ph,
        "rainfall": payload.rainfall,
    }
    try:
        result = run_agrisense_analysis(
            state=payload.state,
            district=payload.district,
            season=payload.season,
            soil_inputs=soil_inputs,
            area_ha=payload.area_ha,
            top_k=payload.top_k,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Analysis pipeline failed")
        raise HTTPException(status_code=500, detail=f"Analysis pipeline failed: {exc}") from exc

    try:
        _append_prediction_history(payload, result)
    except Exception:
        logger.exception("Failed to persist prediction history entry")

    return result


@app.get("/api/geo/resolve")
def geo_resolve(
    lat: float = Query(..., ge=-90, le=90, description="Latitude"),
    lng: float = Query(..., ge=-180, le=180, description="Longitude"),
) -> dict[str, Any]:
    """Resolve coordinates into normalized Indian state/district + live Open-Meteo weather."""
    try:
        return resolve_coordinates(lat, lng)
    except Exception as exc:
        logger.exception("Coordinate resolution failed")
        raise HTTPException(status_code=500, detail=f"Geo resolve failed: {exc}") from exc


@app.get("/api/geo/pincode/{pincode}")
def geo_resolve_pincode(pincode: str) -> dict[str, Any]:
    """Resolve a 6-digit Indian pincode via India Post + Google Geocoding + Open-Meteo."""
    try:
        return resolve_pincode(pincode)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Pincode resolution failed")
        raise HTTPException(status_code=500, detail=f"Pincode resolve failed: {exc}") from exc


@app.get("/api/geo/search")
def geo_search_address(
    q: str = Query(..., min_length=2, max_length=160, description="Indian place name, address, or 6-digit pincode"),
) -> dict[str, Any]:
    """Forward-geocode a place/address query -> normalized state/district + weather + defaults."""
    try:
        return resolve_address(q)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Address search failed")
        raise HTTPException(status_code=500, detail=f"Address search failed: {exc}") from exc


@app.get("/api/locations")
def get_locations() -> dict[str, Any]:
    """List all saved farm plot locations."""
    return {"locations": list_saved_locations()}


@app.post("/api/locations", status_code=201)
def add_location(payload: SavedLocationCreate) -> dict[str, Any]:
    """Persist a new labeled farm plot location."""
    return create_saved_location(payload.model_dump())


@app.delete("/api/locations/{location_id}")
def remove_location(location_id: str) -> dict[str, Any]:
    """Delete a saved farm plot location by ID."""
    removed = delete_saved_location(location_id)
    if not removed:
        raise HTTPException(status_code=404, detail=f"Location '{location_id}' not found.")
    return {"deleted": True, "id": location_id}


@app.get("/api/history")
def get_prediction_history() -> dict[str, Any]:
    """List saved prediction summaries sorted newest first."""
    with _HISTORY_LOCK:
        items = _read_history_unlocked()
    sorted_items = sorted(items, key=lambda r: r.get("timestamp", ""), reverse=True)
    summaries = [
        {
            "id": item.get("id"),
            "timestamp": item.get("timestamp"),
            "location": item.get("location"),
            "inputs": item.get("inputs"),
            "top_crop": item.get("top_crop"),
        }
        for item in sorted_items
    ]
    return {"history": summaries}


@app.get("/api/history/{history_id}")
def get_prediction_history_item(history_id: str) -> dict[str, Any]:
    """Return a single full saved prediction record including full_result."""
    with _HISTORY_LOCK:
        items = _read_history_unlocked()
    record = next((item for item in items if item.get("id") == history_id), None)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Prediction record '{history_id}' not found.")
    return record


@app.delete("/api/history/{history_id}")
def delete_prediction_history_item(history_id: str) -> dict[str, Any]:
    """Delete a single prediction history record by ID."""
    with _HISTORY_LOCK:
        items = _read_history_unlocked()
        remaining = [item for item in items if item.get("id") != history_id]
        if len(remaining) == len(items):
            raise HTTPException(status_code=404, detail=f"Prediction record '{history_id}' not found.")
        _write_history_unlocked(remaining)
    return {"deleted": True, "id": history_id}


@app.delete("/api/history")
def clear_prediction_history() -> dict[str, Any]:
    """Clear all saved prediction history records."""
    with _HISTORY_LOCK:
        items = _read_history_unlocked()
        count = len(items)
        _write_history_unlocked([])
    return {"cleared": True, "deleted_count": count}
