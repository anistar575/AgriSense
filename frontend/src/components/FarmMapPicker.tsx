import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  LayersControl,
  useMap,
  useMapEvents,
} from "react-leaflet";
import {
  MapPin,
  Plus,
  Loader2,
  CloudSun,
  Check,
  X,
  Crosshair,
  Search,
  Bookmark,
  Navigation,
} from "lucide-react";
import { formatNumber } from "../lib/formatters";
import { useLanguage } from "../lib/i18n";

export interface GeoCoords {
  lat: number;
  lng: number;
}

export interface SavedFarmLocation {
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
}

interface FarmMapPickerProps {
  activeCoords: GeoCoords;
  mapZoom?: number;
  activeAddress: string;
  activeState: string;
  activeDistrict: string;
  activePincode?: string | null;
  weatherSource?: string | null;
  geocoderSource?: string | null;
  isResolving: boolean;
  savedLocations: SavedFarmLocation[];
  activeSavedId: string | null;
  onPickCoords: (coords: GeoCoords) => void;
  onLocatePincode: (pincode: string) => Promise<void>;
  onSearchAddress?: (query: string) => Promise<void>;
  onSelectSaved: (loc: SavedFarmLocation) => void;
  onSaveCurrent: (label: string) => Promise<void>;
  onDeleteSaved: (id: string) => Promise<void>;
  tall?: boolean;
}

const INDIA_CENTER: [number, number] = [20.5937, 78.9629];

function createPinIcon(fill: string, scale = 1): L.DivIcon {
  const w = Math.round(26 * scale);
  const h = Math.round(35 * scale);
  return L.divIcon({
    className: "agrisense-leaflet-pin",
    html: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 28 38" fill="none" style="filter: drop-shadow(0 2px 3px rgba(15,36,28,0.32));">
      <path d="M14 1C6.82 1 1 6.82 1 14C1 23.75 14 37 14 37C14 37 27 23.75 27 14C27 6.82 21.18 1 14 1Z" fill="${fill}" stroke="#FFFFFF" stroke-width="2"/>
      <circle cx="14" cy="14" r="4.5" fill="#FFFFFF"/>
    </svg>`,
    iconSize: [w, h],
    iconAnchor: [Math.round(w / 2), h],
    popupAnchor: [0, -Math.round(h * 0.85)],
  });
}

function MapClickHandler({ onPickCoords }: { onPickCoords: (coords: GeoCoords) => void }) {
  useMapEvents({
    click(e) {
      onPickCoords({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  return null;
}

function MapViewController({ coords, zoom }: { coords: GeoCoords; zoom?: number }) {
  const map = useMap();
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (!Number.isFinite(coords.lat) || !Number.isFinite(coords.lng)) return;
    if (isFirstRender.current) {
      isFirstRender.current = false;
      map.setView([coords.lat, coords.lng], zoom ?? 5, { animate: false });
      return;
    }
    const targetZoom = zoom && Number.isFinite(zoom) ? zoom : Math.max(map.getZoom(), 6);
    map.flyTo([coords.lat, coords.lng], targetZoom, { duration: 0.65 });
  }, [map, coords.lat, coords.lng, zoom]);

  return null;
}

export default function FarmMapPicker({
  activeCoords,
  mapZoom,
  activeAddress,
  activeState,
  activeDistrict,
  activePincode,
  weatherSource,
  geocoderSource,
  isResolving,
  savedLocations,
  activeSavedId,
  onPickCoords,
  onLocatePincode,
  onSearchAddress,
  onSelectSaved,
  onSaveCurrent,
  onDeleteSaved,
  tall = false,
}: FarmMapPickerProps) {
  const { t } = useLanguage();
  const [isAdding, setIsAdding] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pincodeInput, setPincodeInput] = useState("");
  const [pincodeError, setPincodeError] = useState<string | null>(null);
  const [addressInput, setAddressInput] = useState("");
  const [addressError, setAddressError] = useState<string | null>(null);

  const activePinIcon = useMemo(() => createPinIcon("#C2410C", 1.1), []);
  const savedPinIcon = useMemo(() => createPinIcon("#0F241C", 0.92), []);

  const handleConfirmSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newLabel.trim() || `${activeDistrict} Plot`;
    setIsSaving(true);
    setSaveError(null);
    try {
      await onSaveCurrent(trimmed);
      setNewLabel("");
      setIsAdding(false);
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : "Could not save plot");
    } finally {
      setIsSaving(false);
    }
  };

  const handlePincodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pincodeInput.trim();
    if (!/^\d{6}$/.test(clean)) {
      setPincodeError("6 digits required");
      return;
    }
    setPincodeError(null);
    try {
      await onLocatePincode(clean);
    } catch (err: unknown) {
      setPincodeError(err instanceof Error ? err.message : "Lookup failed");
    }
  };

  const handleAddressSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSearchAddress) return;
    const clean = addressInput.trim();
    if (clean.length < 2) {
      setAddressError("Enter a city or address");
      return;
    }
    setAddressError(null);
    try {
      if (/^\d{6}$/.test(clean)) {
        await onLocatePincode(clean);
      } else {
        await onSearchAddress(clean);
      }
    } catch (err: unknown) {
      setAddressError(err instanceof Error ? err.message : "Address not found");
    }
  };

  return (
    <section className="overflow-hidden border border-[#E2DED5] bg-[#FFFFFF]">
      {/* Edge-to-edge interactive map with floating frosted-glass overlay bar */}
      <div className={`relative z-0 w-full ${tall ? "h-[520px]" : "h-[360px]"}`}>
        {/* Floating translucent frosted-glass pincode, address search & action overlay */}
        <div className="pointer-events-none absolute top-3 right-[68px] left-12 z-[500] flex flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-black/10 bg-white/88 px-2.5 py-1.5 backdrop-blur-md">
              <form onSubmit={handlePincodeSubmit} className="flex items-center gap-1.5">
                <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#6B665D]">
                  {t("map.pin")}
                </span>
                <input
                  id="pincode-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pincodeInput}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
                    setPincodeInput(digits);
                    if (pincodeError) setPincodeError(null);
                  }}
                  placeholder="261001"
                  className="w-20 rounded-[4px] border border-[#E2DED5] bg-white px-2 py-1 font-mono text-[11.5px] font-medium text-[#1C1917] tabular-nums placeholder:text-[#8C867B] focus:border-[#0F241C] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isResolving}
                  className="inline-flex h-[26px] items-center gap-1 whitespace-nowrap rounded-[4px] bg-[#0F241C] px-2.5 text-[11px] font-semibold text-white transition hover:bg-[#19382C] disabled:opacity-60"
                >
                  {isResolving ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <MapPin className="h-3 w-3" />
                  )}
                  <span>{t("common.locate")}</span>
                </button>
              </form>
              {pincodeError && (
                <span className="px-1 font-mono text-[10px] font-medium text-[#C2410C]">
                  {pincodeError}
                </span>
              )}
            </div>

            {onSearchAddress && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-black/10 bg-white/88 px-2.5 py-1.5 backdrop-blur-md">
                <form onSubmit={handleAddressSubmit} className="flex items-center gap-1.5">
                  <Search className="h-3 w-3 text-[#6B665D]" />
                  <input
                    id="address-search-input"
                    type="text"
                    value={addressInput}
                    onChange={(e) => {
                      setAddressInput(e.target.value);
                      if (addressError) setAddressError(null);
                    }}
                    placeholder={t("map.searchPlaceholder")}
                    className="w-40 rounded-[4px] border border-[#E2DED5] bg-white px-2 py-1 text-[11.5px] text-[#1C1917] placeholder:text-[#8C867B] focus:border-[#0F241C] focus:outline-none sm:w-44"
                  />
                  <button
                    type="submit"
                    disabled={isResolving}
                    className="inline-flex h-[26px] items-center whitespace-nowrap rounded-[4px] border border-[#E2DED5] bg-[#F4F2EC] px-2.5 text-[11px] font-semibold text-[#0F241C] transition hover:bg-[#ECE9E1] disabled:opacity-60"
                  >
                    {t("common.search")}
                  </button>
                </form>
                {addressError && (
                  <span className="px-1 font-mono text-[10px] font-medium text-[#C2410C]">
                    {addressError}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <div
              className="hidden items-center gap-1.5 rounded-md border border-black/10 bg-white/85 px-2.5 py-1.5 font-mono text-[10.5px] text-[#1C1917] backdrop-blur-md sm:inline-flex"
              title={`Geocoder: ${geocoderSource || "default"} · Weather: ${weatherSource || "pending"}`}
            >
              <Crosshair className="h-3 w-3 text-[#6B665D]" />
              <span className="max-w-[200px] truncate">
                {activeDistrict}, {activeState}
                {activePincode ? ` · ${activePincode}` : ""}
              </span>
              {weatherSource && (
                <span className="inline-flex items-center gap-1 border-l border-[#CEC8BC] pl-1.5 text-[#15803D]">
                  <CloudSun className="h-3 w-3" />
                  {weatherSource === "open_meteo_live" ? "LIVE" : "FALLBACK"}
                </span>
              )}
            </div>

            {!isAdding ? (
              <button
                type="button"
                onClick={() => {
                  setSaveError(null);
                  setNewLabel(`${activeDistrict} Plot`);
                  setIsAdding(true);
                }}
                className="inline-flex h-[32px] items-center gap-1 whitespace-nowrap rounded-md border border-black/10 bg-white/95 px-2.5 text-[11px] font-semibold text-[#0F241C] backdrop-blur-md transition hover:bg-[#0F241C] hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t("common.savePlot")}</span>
              </button>
            ) : (
              <form
                onSubmit={handleConfirmSave}
                className="flex items-center gap-1 rounded-md border border-black/10 bg-white/95 p-1 backdrop-blur-md"
              >
                <input
                  id="save-plot-label-input"
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder={t("map.plotLabelPlaceholder")}
                  maxLength={50}
                  autoFocus
                  className="w-32 rounded-[4px] border border-[#0F241C] bg-white px-2 py-0.5 text-[11px] text-[#1C1917] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-[4px] bg-[#0F241C] text-white hover:bg-[#19382C]"
                  aria-label="Save plot"
                >
                  {isSaving ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Check className="h-3 w-3" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsAdding(false);
                    setSaveError(null);
                  }}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-[4px] border border-[#E2DED5] text-[#6B665D] hover:bg-[#F4F2EC]"
                  aria-label="Cancel"
                >
                  <X className="h-3 w-3" />
                </button>
              </form>
            )}
            {saveError && (
              <span className="rounded bg-white/95 px-2 py-1 font-mono text-[10px] font-medium text-[#C2410C]">
                {saveError}
              </span>
            )}
          </div>
        </div>

        <MapContainer
          center={INDIA_CENTER}
          zoom={5}
          scrollWheelZoom={true}
          className="h-full w-full"
        >
          <LayersControl position="topright">
            <LayersControl.BaseLayer checked name="Street (OpenStreetMap)">
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
            </LayersControl.BaseLayer>
            <LayersControl.BaseLayer name="Satellite (Esri)">
              <TileLayer
                attribution="Tiles &copy; Esri"
                url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
              />
            </LayersControl.BaseLayer>
          </LayersControl>

          <MapClickHandler onPickCoords={onPickCoords} />
          <MapViewController coords={activeCoords} zoom={mapZoom} />

          {savedLocations.map((loc) => {
            const isActive = activeSavedId === loc.id;
            return (
              <Marker
                key={loc.id}
                position={[loc.lat, loc.lng]}
                icon={isActive ? activePinIcon : savedPinIcon}
                draggable={isActive}
                eventHandlers={{
                  click: () => onSelectSaved(loc),
                  dragend: (e) => {
                    const ll = (e.target as L.Marker).getLatLng();
                    onPickCoords({ lat: ll.lat, lng: ll.lng });
                  },
                }}
              >
                <Popup>
                  <div className="font-sans text-[11.5px] leading-snug">
                    <div className="font-semibold text-[#0F241C]">{loc.label}</div>
                    <div className="text-[#6B665D]">
                      {loc.district}, {loc.state}
                      {loc.pincode ? ` (${loc.pincode})` : ""}
                    </div>
                    {loc.top_crop && (
                      <div className="mt-1 font-mono text-[10.5px] text-[#15803D]">
                        {loc.top_crop}
                        {loc.top_roi_pct !== null && loc.top_roi_pct !== undefined
                          ? ` · ${formatNumber(loc.top_roi_pct, 1)}% ROI`
                          : ""}
                      </div>
                    )}
                  </div>
                </Popup>
              </Marker>
            );
          })}

          {!activeSavedId && (
            <Marker
              position={[activeCoords.lat, activeCoords.lng]}
              icon={activePinIcon}
              draggable={true}
              eventHandlers={{
                dragend: (e) => {
                  const ll = (e.target as L.Marker).getLatLng();
                  onPickCoords({ lat: ll.lat, lng: ll.lng });
                },
              }}
            >
              <Popup>
                <div className="font-sans text-[11.5px] leading-snug">
                  <div className="font-semibold text-[#C2410C]">Active Field Pin</div>
                  <div className="text-[#1C1917]">
                    {activeDistrict}, {activeState}
                    {activePincode ? ` (${activePincode})` : ""}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#6B665D]">
                    Drag to adjust boundary
                  </div>
                </div>
              </Popup>
            </Marker>
          )}
        </MapContainer>
      </div>

      {/* Active location summary bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2DED5] bg-[#F4F2EC]/60 px-4 py-2 font-mono text-[10.5px] text-[#6B665D] tabular-nums">
        <span className="truncate">
          {(activeAddress || `${activeDistrict}, ${activeState}`)
            .split(", ")
            .filter((part, idx, arr) => idx === 0 || part !== arr[idx - 1])
            .join(", ")}
        </span>
        <span className="shrink-0 text-[#0F241C]">
          {activeCoords.lat.toFixed(4)}°N, {activeCoords.lng.toFixed(4)}°E
          {isResolving ? ` · ${t("map.resolving")}` : ` · ${t("map.dragHint")}`}
        </span>
      </div>

      {/* Saved Plots Management Panel */}
      <div className="border-t border-[#E2DED5] bg-white px-4 py-4 sm:px-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bookmark className="h-3.5 w-3.5 text-[#0F241C]" />
            <h3 className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#0F241C]">
              {t("map.savedPlotsHeader", { count: savedLocations.length })}
            </h3>
          </div>
          <span className="text-[11px] text-[#6B665D]">
            {t("map.savedPlotsHint")}
          </span>
        </div>

        {savedLocations.length === 0 ? (
          <div className="rounded-[5px] border border-dashed border-[#CEC8BC] bg-[#F4F2EC]/45 px-4 py-5 text-center">
            <p className="text-[12.5px] font-medium text-[#1C1917]">
              {t("map.emptyTitle")}
            </p>
            <p className="mt-0.5 text-[11.5px] text-[#6B665D]">
              {t("map.emptyDesc")}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {savedLocations.map((loc) => {
              const isActive = activeSavedId === loc.id;
              return (
                <article
                  key={loc.id}
                  className={`flex flex-col justify-between rounded-[6px] border p-3 transition ${
                    isActive
                      ? "border-[#0F241C] bg-[#ECF5EF]/45"
                      : "border-[#E2DED5] bg-[#F4F2EC]/40 hover:border-[#0F241C]/40"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            isActive ? "bg-[#15803D]" : "bg-[#C2410C]"
                          }`}
                        />
                        <h4 className="truncate text-[13px] font-semibold text-[#0F241C]">
                          {loc.label}
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteSaved(loc.id)}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] border border-transparent text-[14px] font-bold leading-none text-[#8C867B] transition hover:border-[#C2410C]/30 hover:bg-[#FDF3E7] hover:text-[#C2410C]"
                        aria-label={`Delete ${loc.label}`}
                        title={`Delete ${loc.label}`}
                      >
                        ×
                      </button>
                    </div>

                    <div className="mt-1.5 text-[11.5px] font-medium text-[#1C1917]">
                      {loc.state} / {loc.district}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] text-[#6B665D] tabular-nums">
                      <span>{loc.pincode ? `PIN ${loc.pincode}` : "No PIN"}</span>
                      <span className="text-[#CEC8BC]">·</span>
                      <span>
                        {loc.lat.toFixed(4)}°N, {loc.lng.toFixed(4)}°E
                      </span>
                    </div>
                    {loc.top_crop && (
                      <div className="mt-1.5 font-mono text-[10px] text-[#15803D] tabular-nums">
                        Last: {loc.top_crop}
                        {loc.top_roi_pct !== null && loc.top_roi_pct !== undefined
                          ? ` · ${formatNumber(loc.top_roi_pct, 1)}% ROI`
                          : ""}
                      </div>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#E2DED5] pt-2.5">
                    <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[#8C867B]">
                      {loc.season} · {formatNumber(loc.area_ha, 1)} ha
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectSaved(loc)}
                      className={`inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[4px] px-2.5 text-[11px] font-semibold transition ${
                        isActive
                          ? "bg-[#15803D] text-white"
                          : "bg-[#0F241C] text-white hover:bg-[#19382C]"
                      }`}
                    >
                      <Navigation className="h-3 w-3" />
                      <span>{isActive ? t("common.loaded") : t("common.loadPlot")}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
