import { useEffect, useState, useCallback, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, RefreshCw, ArrowUpRight, Play, MapPin } from "lucide-react";
import Header from "./components/Header";
import InputWorkbench from "./components/InputWorkbench";
import FarmMapPicker from "./components/FarmMapPicker";
import AgentStepper from "./components/AgentStepper";
import HeroRoiBanner from "./components/HeroRoiBanner";
import ChartsGrid from "./components/ChartsGrid";
import SoilDiagnosticsSection from "./components/SoilDiagnosticsSection";
import PredictionHistory from "./components/PredictionHistory";
import AboutAuthor from "./components/AboutAuthor";
import { useLanguage } from "./lib/i18n";
import {
  clearPredictionHistory,
  deleteLocation,
  deletePrediction,
  fetchHealth,
  fetchMetadata,
  getPredictionById,
  getPredictionHistory,
  getSavedLocations,
  resolveGeoLocation,
  resolvePincode,
  runAnalysis,
  saveLocation,
  searchGeoAddress,
} from "./lib/api";
import { SOIL_PARAM_CONFIG } from "./lib/formatters";

const INITIAL_COORDS = { lat: 16.3067, lng: 80.4365 };

const INITIAL_FORM = {
  state: "Andhra Pradesh",
  district: "Guntur",
  season: "Kharif",
  area_ha: 2.0,
  soil: {
    N: 112,
    P: 46,
    K: 20,
    ph: 6.9,
    rainfall: 82,
    temperature: 25.0,
    humidity: 79.0,
  },
};

function AnalysisSkeleton() {
  return (
    <div className="space-y-5">
      <div className="border border-[#E2DED5] bg-white p-6">
        <div className="agri-skeleton mb-3 h-3 w-48 rounded-[3px]" />
        <div className="agri-skeleton mb-4 h-12 w-72 rounded-[4px]" />
        <div className="agri-skeleton h-14 w-full rounded-[4px]" />
      </div>
      <div className="border border-[#E2DED5] bg-white p-6">
        <div className="agri-skeleton mb-3 h-4 w-56 rounded-[3px]" />
        <div className="agri-skeleton h-40 w-full rounded-[4px]" />
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <div className="agri-skeleton h-72 border border-[#E2DED5]" />
        <div className="agri-skeleton h-72 border border-[#E2DED5]" />
      </div>
    </div>
  );
}

function clampToConfig(key, rawValue, fallback) {
  const cfg = SOIL_PARAM_CONFIG.find((c) => c.key === key);
  const num = Number(rawValue);
  if (!Number.isFinite(num)) return fallback;
  if (!cfg) return num;
  const clamped = Math.max(cfg.min, Math.min(cfg.max, num));
  return cfg.step < 1 ? Math.round(clamped * 10) / 10 : Math.round(clamped);
}

function ReadyToAnalyzeCard({ form, activePincode, activeCoords, onRun, onOpenMap, isRunning }) {
  const { t } = useLanguage();
  return (
    <div className="border border-[#E2DED5] bg-white p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#6B665D]">
            {t("ready.eyebrow")}
          </div>
          <h2 className="mt-1.5 font-editorial text-[32px] leading-[1.05] tracking-[-0.015em] text-[#0F241C]">
            {t("ready.title")}
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-[#6B665D]">
            {t("ready.desc")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenMap}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#E2DED5] bg-[#F4F2EC] px-3.5 text-[12px] font-semibold text-[#0F241C] transition hover:border-[#0F241C]/40 hover:bg-[#ECE9E1]"
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>{t("ready.openMap")}</span>
          </button>
          <button
            type="button"
            onClick={onRun}
            disabled={isRunning}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#0F241C] px-4 text-[12px] font-semibold text-white transition hover:bg-[#19382C] disabled:opacity-60"
          >
            <Play className="h-3 w-3 fill-current" />
            <span>{t("nav.runAnalysis")}</span>
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 border-t border-[#E2DED5] pt-5 sm:grid-cols-4 lg:grid-cols-6">
        {[
          { label: t("ready.location"), value: `${form.district}, ${form.state}` },
          { label: t("ready.pincode"), value: activePincode || "—" },
          { label: t("ready.season"), value: t(`console.season.${form.season}`) },
          { label: t("ready.coordinates"), value: `${activeCoords.lat.toFixed(3)}°N, ${activeCoords.lng.toFixed(3)}°E` },
          { label: t("ready.soil"), value: `${form.soil.N}/${form.soil.P}/${form.soil.K}/${form.soil.ph}` },
          { label: t("ready.weather"), value: `${form.soil.temperature}°C · ${form.soil.humidity}% · ${form.soil.rainfall}mm` },
        ].map((item) => (
          <div key={item.label} className="rounded-[5px] border border-[#E2DED5] bg-[#F4F2EC]/65 px-3 py-2">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#6B665D]">
              {item.label}
            </div>
            <div className="mt-0.5 truncate font-mono text-[11.5px] font-medium text-[#0F241C] tabular-nums">
              {item.value}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState("overview");
  const [health, setHealth] = useState(null);
  const [metadata, setMetadata] = useState(null);
  const [form, setForm] = useState({
    ...INITIAL_FORM,
    soil: { ...INITIAL_FORM.soil },
  });
  const [activeCoords, setActiveCoords] = useState(INITIAL_COORDS);
  const [mapZoom, setMapZoom] = useState(undefined);
  const [activePincode, setActivePincode] = useState(null);
  const [activeAddress, setActiveAddress] = useState(
    `${INITIAL_FORM.district}, ${INITIAL_FORM.state}, India`
  );
  const [weatherSource, setWeatherSource] = useState(null);
  const [geocoderSource, setGeocoderSource] = useState(null);
  const [isResolvingGeo, setIsResolvingGeo] = useState(false);

  const [savedLocations, setSavedLocations] = useState([]);
  const [activeSavedId, setActiveSavedId] = useState(null);

  const [history, setHistory] = useState([]);
  const [activeHistoryId, setActiveHistoryId] = useState(null);
  const [openingHistoryId, setOpeningHistoryId] = useState(null);
  const [deletingHistoryId, setDeletingHistoryId] = useState(null);
  const [isClearingHistory, setIsClearingHistory] = useState(false);

  const [analysis, setAnalysis] = useState(null);
  const [isRunning, setIsRunning] = useState(false);
  const [activeStepIdx, setActiveStepIdx] = useState(-1);
  const [error, setError] = useState(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [hasPendingChanges, setHasPendingChanges] = useState(false);
  const [autoFilledNotice, setAutoFilledNotice] = useState(null);
  const [soilBaselineSource, setSoilBaselineSource] = useState(null);
  const coordsRef = useRef(activeCoords);
  const pincodeRef = useRef(activePincode);
  coordsRef.current = activeCoords;
  pincodeRef.current = activePincode;

  const refreshHistory = useCallback(async () => {
    try {
      const resp = await getPredictionHistory();
      setHistory(resp?.history || []);
    } catch {
      // Keep UI usable if history endpoint fails temporarily
    }
  }, []);

  const refreshSavedLocations = useCallback(async () => {
    const resp = await getSavedLocations();
    const list = resp?.locations || [];
    setSavedLocations(list);
    return list;
  }, []);

  const applyGeoResolution = useCallback((geo, fallbackPincode = null) => {
    const nextCoords = { lat: geo.lat, lng: geo.lng };
    const nextPin = geo.pincode || fallbackPincode || null;
    const soilDefaults = geo.defaults?.soil_defaults;
    const inferredSeason = geo.defaults?.season;
    const weather = geo.weather;

    setActiveCoords(nextCoords);
    setActivePincode(nextPin);
    setActiveAddress(
      geo.formatted_address ||
        `${geo.district}, ${geo.state}${nextPin ? `, ${nextPin}` : ""}, India`
    );
    setWeatherSource(weather?.source || null);
    setGeocoderSource(geo.geocoder_source || null);
    setSoilBaselineSource(soilDefaults?.source || null);
    setAutoFilledNotice({ key: "console.autoFilled" });

    setForm((prev) => ({
      ...prev,
      state: geo.state || prev.state,
      district: geo.district || prev.district,
      season: inferredSeason || prev.season,
      soil: {
        ...prev.soil,
        N: soilDefaults?.N !== undefined ? clampToConfig("N", soilDefaults.N, prev.soil.N) : prev.soil.N,
        P: soilDefaults?.P !== undefined ? clampToConfig("P", soilDefaults.P, prev.soil.P) : prev.soil.P,
        K: soilDefaults?.K !== undefined ? clampToConfig("K", soilDefaults.K, prev.soil.K) : prev.soil.K,
        ph:
          soilDefaults?.pH !== undefined
            ? clampToConfig("ph", soilDefaults.pH, prev.soil.ph)
            : prev.soil.ph,
        temperature:
          weather?.temperature !== undefined
            ? clampToConfig("temperature", weather.temperature, prev.soil.temperature)
            : prev.soil.temperature,
        humidity:
          weather?.humidity !== undefined
            ? clampToConfig("humidity", weather.humidity, prev.soil.humidity)
            : prev.soil.humidity,
        rainfall:
          weather?.rainfall !== undefined
            ? clampToConfig("rainfall", weather.rainfall, prev.soil.rainfall)
            : prev.soil.rainfall,
      },
    }));
    setHasPendingChanges(true);
  }, []);

  const executeAnalysis = useCallback(
    async (targetForm, metaOverrides = {}) => {
      setError(null);
      setIsRunning(true);
      setActiveStepIdx(0);

      const timers = [
        setTimeout(() => setActiveStepIdx(1), 150),
        setTimeout(() => setActiveStepIdx(2), 320),
        setTimeout(() => setActiveStepIdx(3), 520),
      ];

      try {
        const coords = metaOverrides.coords ?? coordsRef.current;
        const pin = metaOverrides.pincode !== undefined ? metaOverrides.pincode : pincodeRef.current;
        const payload = {
          state: targetForm.state,
          district: targetForm.district,
          season: targetForm.season,
          area_ha: Number(targetForm.area_ha),
          top_k: 3,
          ...(pin ? { pincode: pin } : {}),
          ...(coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)
            ? { lat: coords.lat, lng: coords.lng }
            : {}),
          ...targetForm.soil,
        };
        const result = await runAnalysis(payload);
        setAnalysis(result);
        setActiveHistoryId(null);
        setHasPendingChanges(false);
        setMobileDrawerOpen(false);
        await refreshHistory();
        return result;
      } catch (err) {
        setError(err.message || "Failed to execute analysis pipeline.");
        return null;
      } finally {
        timers.forEach(clearTimeout);
        setIsRunning(false);
        setActiveStepIdx(-1);
      }
    },
    [refreshHistory]
  );

  useEffect(() => {
    let mounted = true;
    Promise.all([fetchHealth(), fetchMetadata(), getSavedLocations(), getPredictionHistory()])
      .then(([h, meta, locsResp, histResp]) => {
        if (!mounted) return;
        setHealth(h);
        setMetadata(meta);
        setSavedLocations(locsResp?.locations || []);
        setHistory(histResp?.history || []);
      })
      .catch((err) => {
        if (!mounted) return;
        setError(`Cannot connect to AgriSense API: ${err.message}`);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const handlePickCoords = async (coords) => {
    setError(null);
    setActiveCoords(coords);
    setMapZoom(undefined);
    setActiveSavedId(null);
    setIsResolvingGeo(true);
    try {
      const geo = await resolveGeoLocation(coords.lat, coords.lng);
      applyGeoResolution(geo, null);
    } catch (err) {
      setError(`Location resolve failed: ${err.message}`);
    } finally {
      setIsResolvingGeo(false);
    }
  };

  const handleLocatePincode = async (pincode) => {
    setError(null);
    setActiveSavedId(null);
    setIsResolvingGeo(true);
    try {
      const geo = await resolvePincode(pincode);
      setMapZoom(13);
      applyGeoResolution(geo, pincode);
    } finally {
      setIsResolvingGeo(false);
    }
  };

  const handleSearchAddress = async (query) => {
    setError(null);
    setActiveSavedId(null);
    setIsResolvingGeo(true);
    try {
      const geo = await searchGeoAddress(query);
      setMapZoom(12);
      applyGeoResolution(geo, /^\d{6}$/.test(query.trim()) ? query.trim() : null);
    } finally {
      setIsResolvingGeo(false);
    }
  };

  const handleSaveCurrentLocation = async (label) => {
    const econId = analysis?.market_roi?.economic_winner_crop_id;
    const econRow = analysis?.market_roi?.comparison_table?.find((r) => r.crop_id === econId);
    const topCropRow = econRow || analysis?.market_roi?.comparison_table?.[0];

    const created = await saveLocation({
      label,
      lat: activeCoords.lat,
      lng: activeCoords.lng,
      state: form.state,
      district: form.district,
      pincode: activePincode && /^\d{6}$/.test(activePincode) ? activePincode : null,
      season: form.season,
      area_ha: Number(form.area_ha),
      formatted_address: activeAddress,
      soil_inputs: { ...form.soil },
      top_crop: topCropRow?.display_name || null,
      top_roi_pct: topCropRow?.price_available ? topCropRow.roi_pct : null,
    });
    await refreshSavedLocations();
    setActiveSavedId(created.id);
  };

  const handleSelectSavedLocation = (loc) => {
    setError(null);
    setActiveSavedId(loc.id);
    setActiveCoords({ lat: loc.lat, lng: loc.lng });
    setMapZoom(12);
    setActivePincode(loc.pincode || null);
    setActiveAddress(loc.formatted_address || `${loc.district}, ${loc.state}, India`);
    setAutoFilledNotice({ key: "console.loadedSavedPlot", label: loc.label });
    setSoilBaselineSource(null);
    setForm((prev) => ({
      state: loc.state,
      district: loc.district,
      season: loc.season || prev.season,
      area_ha: loc.area_ha || prev.area_ha,
      soil:
        loc.soil_inputs && Object.keys(loc.soil_inputs).length > 0
          ? {
              ...prev.soil,
              ...loc.soil_inputs,
              ph:
                loc.soil_inputs.ph ??
                loc.soil_inputs.pH ??
                prev.soil.ph,
            }
          : { ...prev.soil },
    }));
    setHasPendingChanges(true);
  };

  const handleDeleteSavedLocation = async (id) => {
    await deleteLocation(id);
    setSavedLocations((prev) => prev.filter((item) => item.id !== id));
    if (activeSavedId === id) {
      setActiveSavedId(null);
    }
  };

  const handleOpenHistoryReport = async (id) => {
    setError(null);
    setOpeningHistoryId(id);
    try {
      const record = await getPredictionById(id);
      if (record?.location) {
        const loc = record.location;
        const inp = record.inputs || {};
        setForm({
          state: loc.state,
          district: loc.district,
          season: loc.season,
          area_ha: loc.area_ha,
          soil: {
            N: Number(inp.N ?? form.soil.N),
            P: Number(inp.P ?? form.soil.P),
            K: Number(inp.K ?? form.soil.K),
            ph: Number(inp.pH ?? inp.ph ?? form.soil.ph),
            temperature: Number(inp.temperature ?? form.soil.temperature),
            humidity: Number(inp.humidity ?? form.soil.humidity),
            rainfall: Number(inp.rainfall ?? form.soil.rainfall),
          },
        });
        setActivePincode(loc.pincode || null);
        setActiveAddress(
          `${loc.district}, ${loc.state}${loc.pincode ? `, ${loc.pincode}` : ""}, India`
        );
        if (Number.isFinite(loc.lat) && Number.isFinite(loc.lng)) {
          setActiveCoords({ lat: loc.lat, lng: loc.lng });
          setMapZoom(11);
        }
      }
      setActiveSavedId(null);
      setAnalysis(record.full_result);
      setActiveHistoryId(record.id);
      setHasPendingChanges(false);
      setAutoFilledNotice(null);
      setActiveTab("overview");
    } catch (err) {
      setError(`Failed to open saved prediction: ${err.message}`);
    } finally {
      setOpeningHistoryId(null);
    }
  };

  const handleDeleteHistoryItem = async (id) => {
    setError(null);
    setDeletingHistoryId(id);
    try {
      await deletePrediction(id);
      setHistory((prev) => prev.filter((item) => item.id !== id));
      if (activeHistoryId === id) {
        setActiveHistoryId(null);
      }
    } catch (err) {
      setError(`Failed to delete prediction record: ${err.message}`);
    } finally {
      setDeletingHistoryId(null);
    }
  };

  const handleClearHistory = async () => {
    setError(null);
    setIsClearingHistory(true);
    try {
      await clearPredictionHistory();
      setHistory([]);
      setActiveHistoryId(null);
    } catch (err) {
      setError(`Failed to clear prediction history: ${err.message}`);
      throw err;
    } finally {
      setIsClearingHistory(false);
    }
  };

  const handleLocationChange = (field, value) => {
    setActiveSavedId(null);
    setHasPendingChanges(true);
    setForm((prev) => {
      if (field === "state") {
        const nextDistricts = metadata?.districts_by_state?.[value] || [];
        return {
          ...prev,
          state: value,
          district: nextDistricts[0] || "",
        };
      }
      return { ...prev, [field]: value };
    });
  };

  const handleSoilChange = (key, value) => {
    setHasPendingChanges(true);
    setForm((prev) => ({
      ...prev,
      soil: {
        ...prev.soil,
        [key]: value,
      },
    }));
  };

  const handleFieldChange = (field, value) => {
    setHasPendingChanges(true);
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handlePincodeFieldChange = (val) => {
    const clean = val.replace(/\D/g, "").slice(0, 6);
    setActivePincode(clean || null);
    setHasPendingChanges(true);
  };

  const featureStatuses = {};
  if (analysis?.eda?.outlier_report?.features) {
    Object.entries(analysis.eda.outlier_report.features).forEach(([k, v]) => {
      featureStatuses[k] = v.status;
    });
  }

  const outlierCount = analysis?.eda?.outlier_report?.outlier_count || 0;
  const resolvedAutoFilledNotice = autoFilledNotice
    ? typeof autoFilledNotice === "string"
      ? autoFilledNotice
      : t(autoFilledNotice.key, { label: autoFilledNotice.label || "" })
    : null;

  return (
    <div className="min-h-screen bg-[#F4F2EC] text-[#1C1917]">
      <Header
        health={health}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activeCoords={activeCoords}
        activePincode={activePincode}
        isRunning={isRunning}
        onRun={() => executeAnalysis(form)}
        hasPendingChanges={hasPendingChanges}
        mobileDrawerOpen={mobileDrawerOpen}
        onToggleMobileDrawer={() => setMobileDrawerOpen((o) => !o)}
        savedCount={savedLocations.length}
        outlierCount={outlierCount}
        historyCount={history.length}
      />

      <div className="flex min-h-[calc(100vh-56px)] flex-col lg:flex-row">
        {/* Left Dock: 320px fixed on desktop, collapsible drawer on mobile (hidden on About page) */}
        {activeTab !== "about" && (
          <div
            className={`w-full shrink-0 border-b border-[#E2DED5] bg-white lg:sticky lg:top-14 lg:h-[calc(100vh-56px)] lg:w-[320px] lg:overflow-y-auto lg:border-r lg:border-b-0 agri-scroll ${
              mobileDrawerOpen ? "block" : "hidden lg:block"
            }`}
          >
            <InputWorkbench
              metadata={metadata}
              form={form}
              activePincode={activePincode || ""}
              onPincodeChange={handlePincodeFieldChange}
              onLocationChange={handleLocationChange}
              onSoilChange={handleSoilChange}
              onFieldChange={handleFieldChange}
              onRun={() => executeAnalysis(form)}
              isRunning={isRunning}
              hasPendingChanges={hasPendingChanges}
              hasAnalysis={Boolean(analysis)}
              autoFilledNotice={resolvedAutoFilledNotice}
              soilBaselineSource={soilBaselineSource}
              savedLocations={savedLocations}
              activeSavedId={activeSavedId}
              onSelectSavedLocation={handleSelectSavedLocation}
              onDeleteSavedLocation={handleDeleteSavedLocation}
              featureStatuses={featureStatuses}
            />
          </div>
        )}

        {/* Main Canvas */}
        <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
          <div className="mx-auto max-w-[1260px] space-y-5">
            {error && (
              <div className="flex items-start justify-between gap-3 border border-[#C2410C]/35 bg-[#FDF3E7] px-4 py-3 text-[12.5px] text-[#9A3412]">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C2410C]" />
                  <div>
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em]">
                      {t("error.pipelineTitle")}
                    </div>
                    <p className="mt-0.5">{error}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => executeAnalysis(form)}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[4px] border border-[#C2410C]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#C2410C] hover:bg-[#FDF3E7]"
                >
                  <RefreshCw className="h-3 w-3" />
                  {t("common.retry")}
                </button>
              </div>
            )}

            <AnimatePresence mode="wait">
              {activeTab === "overview" && (
                <motion.div
                  key="tab-overview"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="space-y-5"
                >
                  {isRunning && !analysis ? (
                    <AnalysisSkeleton />
                  ) : analysis ? (
                    <div className={`space-y-5 transition-opacity duration-200 ${isRunning ? "opacity-60" : "opacity-100"}`}>
                      <HeroRoiBanner analysis={analysis} onOpenTab={setActiveTab} />
                      <ChartsGrid analysis={analysis} />

                      {/* Editorial quick-navigation strip to deeper tabs */}
                      <div className="grid grid-cols-1 border border-[#E2DED5] bg-[#FFFFFF] sm:grid-cols-2 xl:grid-cols-4">
                        {[
                          {
                            tab: "map",
                            eyebrow: t("strip.geospatial"),
                            title: t("strip.mapPlots"),
                            meta: `${activeCoords.lat.toFixed(2)}°N, ${activeCoords.lng.toFixed(2)}°E · ${t("strip.savedCount", { count: savedLocations.length })}`,
                          },
                          {
                            tab: "diagnostics",
                            eyebrow: t("strip.agronomyEda"),
                            title: t("strip.soilCorr"),
                            meta: `${outlierCount} IQR · Pearson & Spearman`,
                          },
                          {
                            tab: "trace",
                            eyebrow: t("strip.observability"),
                            title: t("strip.agentTrace"),
                            meta: `${analysis.total_duration_ms?.toFixed(0)} ms · JSON`,
                          },
                          {
                            tab: "history",
                            eyebrow: t("strip.archive"),
                            title: t("strip.history"),
                            meta: t("strip.historyMeta", { count: history.length }),
                          },
                        ].map((item, idx) => (
                          <button
                            key={item.tab}
                            type="button"
                            onClick={() => setActiveTab(item.tab)}
                            className={`group flex items-center justify-between p-4 text-left transition hover:bg-[#F4F2EC] ${
                              idx === 0
                                ? ""
                                : idx === 1
                                ? "border-t border-[#E2DED5] sm:border-t-0 sm:border-l"
                                : idx === 2
                                ? "border-t border-[#E2DED5] xl:border-t-0 xl:border-l"
                                : "border-t border-[#E2DED5] sm:border-l xl:border-t-0"
                            }`}
                          >
                            <div>
                              <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#6B665D]">
                                {item.eyebrow}
                              </div>
                              <div className="mt-0.5 text-[13px] font-semibold text-[#0F241C]">
                                {item.title}
                              </div>
                              <div className="mt-0.5 font-mono text-[10.5px] text-[#6B665D] tabular-nums">
                                {item.meta}
                              </div>
                            </div>
                            <ArrowUpRight className="h-4 w-4 text-[#8C867B] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#0F241C]" />
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <ReadyToAnalyzeCard
                      form={form}
                      activePincode={activePincode}
                      activeCoords={activeCoords}
                      onRun={() => executeAnalysis(form)}
                      onOpenMap={() => setActiveTab("map")}
                      isRunning={isRunning}
                    />
                  )}
                </motion.div>
              )}

              {activeTab === "map" && (
                <motion.div
                  key="tab-map"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="space-y-5"
                >
                  <FarmMapPicker
                    activeCoords={activeCoords}
                    mapZoom={mapZoom}
                    activeAddress={activeAddress}
                    activeState={form.state}
                    activeDistrict={form.district}
                    activePincode={activePincode}
                    weatherSource={weatherSource}
                    geocoderSource={geocoderSource}
                    isResolving={isResolvingGeo}
                    savedLocations={savedLocations}
                    activeSavedId={activeSavedId}
                    onPickCoords={handlePickCoords}
                    onLocatePincode={handleLocatePincode}
                    onSearchAddress={handleSearchAddress}
                    onSelectSaved={handleSelectSavedLocation}
                    onSaveCurrent={handleSaveCurrentLocation}
                    onDeleteSaved={handleDeleteSavedLocation}
                    tall={true}
                  />
                  {analysis && <HeroRoiBanner analysis={analysis} onOpenTab={setActiveTab} />}
                </motion.div>
              )}

              {activeTab === "diagnostics" && (
                <motion.div
                  key="tab-diagnostics"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                >
                  {analysis ? (
                    <SoilDiagnosticsSection analysis={analysis} metadata={metadata} />
                  ) : (
                    <ReadyToAnalyzeCard
                      form={form}
                      activePincode={activePincode}
                      activeCoords={activeCoords}
                      onRun={() => executeAnalysis(form)}
                      onOpenMap={() => setActiveTab("map")}
                      isRunning={isRunning}
                    />
                  )}
                </motion.div>
              )}

              {activeTab === "trace" && (
                <motion.div
                  key="tab-trace"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                >
                  <AgentStepper
                    analysis={analysis}
                    isRunning={isRunning}
                    activeStepIdx={activeStepIdx}
                  />
                </motion.div>
              )}

              {activeTab === "history" && (
                <motion.div
                  key="tab-history"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                >
                  <PredictionHistory
                    history={history}
                    activeHistoryId={activeHistoryId}
                    openingId={openingHistoryId}
                    deletingId={deletingHistoryId}
                    isClearing={isClearingHistory}
                    onOpenReport={handleOpenHistoryReport}
                    onDelete={handleDeleteHistoryItem}
                    onClearAll={handleClearHistory}
                    onStartNewRun={() => setActiveTab("overview")}
                  />
                </motion.div>
              )}

              {activeTab === "about" && (
                <motion.div
                  key="tab-about"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                >
                  <AboutAuthor />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </main>
      </div>
    </div>
  );
}
