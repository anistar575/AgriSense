/**
 * Centralized AgriSense API Client (Phase 7).
 *
 * Uses `VITE_API_BASE_URL` in production (e.g., Render/Railway HTTPS URL)
 * and defaults to `http://127.0.0.1:8000` during local development.
 * Includes timeout handling and friendly cold-start / unreachable errors.
 */

export const API_BASE_URL: string = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
  "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const DEFAULT_TIMEOUT_MS = 25_000;
const ANALYZE_TIMEOUT_MS = 45_000;

export interface HealthResponse {
  status: "ok" | "degraded";
  models_loaded?: boolean;
  datasets_ready?: boolean;
  models?: Record<string, boolean>;
  llm_synthesis_mode?: string;
  google_geocoding_enabled?: boolean;
}

export interface AnalyzePayload {
  state: string;
  district: string;
  season: string;
  N: number;
  P: number;
  K: number;
  temperature: number;
  humidity: number;
  ph: number;
  rainfall: number;
  area_ha: number;
  top_k?: number;
  pincode?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export interface GeoSoilDefaults {
  N: number;
  P: number;
  K: number;
  pH: number;
  source: string;
  scope?: string;
  reference_crops?: string[];
  sample_count?: number;
}

export interface GeoDefaultsPayload {
  season: string;
  soil_defaults: GeoSoilDefaults;
}

export interface GeoResolveResponse {
  lat: number;
  lng: number;
  state: string;
  district: string;
  pincode?: string | null;
  locality?: string | null;
  formatted_address: string;
  geocoder_source: string;
  weather: {
    temperature: number;
    humidity: number;
    rainfall: number;
    source: string;
  };
  defaults?: GeoDefaultsPayload;
}

export interface SavedLocationRecord {
  id: string;
  label: string;
  lat: number;
  lng: number;
  state: string;
  district: string;
  pincode?: string | null;
  season: string;
  area_ha: number;
  formatted_address?: string;
  soil_inputs?: Record<string, number>;
  top_crop?: string | null;
  top_roi_pct?: number | null;
  created_at?: string;
}

export interface SavedLocationPayload {
  label: string;
  lat: number;
  lng: number;
  state: string;
  district: string;
  pincode?: string | null;
  season: string;
  area_ha: number;
  formatted_address?: string;
  soil_inputs?: Record<string, number>;
  top_crop?: string | null;
  top_roi_pct?: number | null;
}

export interface PredictionLocation {
  state: string;
  district: string;
  pincode?: string | null;
  lat?: number | null;
  lng?: number | null;
  season: string;
  area_ha: number;
}

export interface PredictionInputs {
  N: number;
  P: number;
  K: number;
  pH: number;
  temperature: number;
  humidity: number;
  rainfall: number;
}

export interface PredictionTopCrop {
  name: string | null;
  crop_id?: string | null;
  suitability_pct: number | null;
  expected_yield_t_ha: number | null;
  forecasted_price_inr_t: number | null;
  projected_revenue_inr_ha: number | null;
  net_profit_inr_ha?: number | null;
  roi_pct?: number | null;
  price_available?: boolean;
}

export interface PredictionHistorySummary {
  id: string;
  timestamp: string;
  location: PredictionLocation;
  inputs?: PredictionInputs;
  top_crop: PredictionTopCrop;
}

export interface PredictionHistoryRecord extends PredictionHistorySummary {
  inputs: PredictionInputs;
  full_result: Record<string, unknown>;
}

async function fetchWithTimeout<T>(
  path: string,
  options: RequestInit = {},
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
  fallbackError: string = "Request failed"
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      signal: controller.signal,
    });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error(
        `Backend request timed out after ${Math.round(
          timeoutMs / 1000
        )}s. The server may be waking from a cold start — please retry in a moment.`
      );
    }
    throw new Error(
      `Unable to reach AgriSense API (${API_BASE_URL}). Verify the backend is running or waking up.`
    );
  } finally {
    window.clearTimeout(timer);
  }

  if (!res.ok) {
    let detail = fallbackError;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") {
        detail = body.detail;
      } else if (Array.isArray(body?.detail)) {
        detail = body.detail
          .map((d: { loc?: Array<string | number>; msg?: string }) => {
            const field = d.loc ? d.loc[d.loc.length - 1] : "field";
            return `${field}: ${d.msg}`;
          })
          .join("; ");
      }
    } catch {
      if (res.status === 502 || res.status === 503 || res.status === 504) {
        detail = "Backend service is starting up or temporarily unavailable. Please retry shortly.";
      }
    }
    throw new Error(detail);
  }

  return (await res.json()) as T;
}

export function fetchHealth(): Promise<HealthResponse> {
  return fetchWithTimeout<HealthResponse>(
    "/api/health",
    {},
    DEFAULT_TIMEOUT_MS,
    "Backend health check failed"
  );
}

export function fetchMetadata(): Promise<Record<string, unknown>> {
  return fetchWithTimeout<Record<string, unknown>>(
    "/api/metadata",
    {},
    DEFAULT_TIMEOUT_MS,
    "Failed to load metadata catalog"
  );
}

export function runAnalysis(payload: AnalyzePayload): Promise<Record<string, unknown>> {
  return fetchWithTimeout<Record<string, unknown>>(
    "/api/analyze",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    ANALYZE_TIMEOUT_MS,
    "Analysis pipeline failed"
  );
}

export function resolveGeoLocation(lat: number, lng: number): Promise<GeoResolveResponse> {
  const params = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
  });
  return fetchWithTimeout<GeoResolveResponse>(
    `/api/geo/resolve?${params.toString()}`,
    {},
    DEFAULT_TIMEOUT_MS,
    "Failed to resolve coordinates"
  );
}

export const resolveCoordinates = resolveGeoLocation;

export function resolvePincode(pincode: string): Promise<GeoResolveResponse> {
  return fetchWithTimeout<GeoResolveResponse>(
    `/api/geo/pincode/${encodeURIComponent(pincode.trim())}`,
    {},
    DEFAULT_TIMEOUT_MS,
    "Failed to resolve pincode"
  );
}

export function searchGeoAddress(query: string): Promise<GeoResolveResponse> {
  const params = new URLSearchParams({ q: query.trim() });
  return fetchWithTimeout<GeoResolveResponse>(
    `/api/geo/search?${params.toString()}`,
    {},
    DEFAULT_TIMEOUT_MS,
    "Failed to find that address"
  );
}

export function getSavedLocations(): Promise<{ locations: SavedLocationRecord[] }> {
  return fetchWithTimeout<{ locations: SavedLocationRecord[] }>(
    "/api/locations",
    {},
    DEFAULT_TIMEOUT_MS,
    "Failed to load saved locations"
  );
}

export const fetchLocations = getSavedLocations;

export function saveLocation(payload: SavedLocationPayload): Promise<SavedLocationRecord> {
  return fetchWithTimeout<SavedLocationRecord>(
    "/api/locations",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    DEFAULT_TIMEOUT_MS,
    "Failed to save farm location"
  );
}

export function deleteLocation(id: string): Promise<{ deleted: boolean; id: string }> {
  return fetchWithTimeout<{ deleted: boolean; id: string }>(
    `/api/locations/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    DEFAULT_TIMEOUT_MS,
    "Failed to delete farm location"
  );
}

export function getPredictionHistory(): Promise<{ history: PredictionHistorySummary[] }> {
  return fetchWithTimeout<{ history: PredictionHistorySummary[] }>(
    "/api/history",
    {},
    DEFAULT_TIMEOUT_MS,
    "Failed to load prediction history"
  );
}

export function getPredictionById(id: string): Promise<PredictionHistoryRecord> {
  return fetchWithTimeout<PredictionHistoryRecord>(
    `/api/history/${encodeURIComponent(id)}`,
    {},
    DEFAULT_TIMEOUT_MS,
    "Failed to load saved prediction report"
  );
}

export function deletePrediction(id: string): Promise<{ deleted: boolean; id: string }> {
  return fetchWithTimeout<{ deleted: boolean; id: string }>(
    `/api/history/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    DEFAULT_TIMEOUT_MS,
    "Failed to delete prediction record"
  );
}

export function clearPredictionHistory(): Promise<{ cleared: boolean; deleted_count: number }> {
  return fetchWithTimeout<{ cleared: boolean; deleted_count: number }>(
    "/api/history",
    { method: "DELETE" },
    DEFAULT_TIMEOUT_MS,
    "Failed to clear prediction history"
  );
}
