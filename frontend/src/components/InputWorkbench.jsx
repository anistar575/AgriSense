import { Loader2, Play, MapPin, Sparkles, X } from "lucide-react";
import { PRIMARY_SEASONS, SOIL_PARAM_CONFIG } from "../lib/formatters";
import { useLanguage } from "../lib/i18n";

function PrecisionSliderRow({ config, value, onChange, status }) {
  const { t } = useLanguage();
  const pct = (v) =>
    Math.max(0, Math.min(100, ((v - config.min) / (config.max - config.min)) * 100));

  const leftPct = pct(config.optMin);
  const widthPct = Math.max(2, pct(config.optMax) - leftPct);

  const isOutlier = status === "outlier_low" || status === "outlier_high";
  const isSub = status === "deficient" || status === "excessive";

  const dotColor = isOutlier
    ? "bg-[#C2410C]"
    : isSub
    ? "bg-[#D97706]"
    : status === "optimal"
    ? "bg-[#15803D]"
    : "bg-[#CEC8BC]";

  const statusTag = {
    optimal: { text: t("status.OPT"), cls: "text-[#15803D]" },
    deficient: { text: t("status.LOW"), cls: "text-[#C2410C]" },
    excessive: { text: t("status.HIGH"), cls: "text-[#C2410C]" },
    outlier_low: { text: t("status.OUT_LOW"), cls: "text-[#C2410C] font-semibold" },
    outlier_high: { text: t("status.OUT_HIGH"), cls: "text-[#C2410C] font-semibold" },
  }[status];

  return (
    <div className="border-b border-[#E2DED5] py-2.5 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor}`} />
          <label
            htmlFor={`param-${config.key}`}
            className="truncate text-[12px] font-medium text-[#1C1917]"
          >
            {t(`param.${config.key}`)}
          </label>
          {statusTag && (
            <span className={`shrink-0 font-mono text-[9.5px] tracking-wider ${statusTag.cls}`}>
              {statusTag.text}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <input
            id={`param-${config.key}`}
            type="number"
            min={config.min}
            max={config.max}
            step={config.step}
            value={value}
            onChange={(e) => {
              const raw = parseFloat(e.target.value);
              if (!Number.isNaN(raw)) {
                onChange(config.key, Math.max(config.min, Math.min(config.max, raw)));
              }
            }}
            className="w-14 rounded-[4px] border border-transparent bg-[#F4F2EC] px-1.5 py-0.5 text-right font-mono text-[11.5px] font-medium text-[#1C1917] tabular-nums transition focus:border-[#0F241C] focus:bg-white focus:outline-none"
          />
          <span className="w-9 font-mono text-[10px] text-[#6B665D]">
            {config.unit}
          </span>
        </div>
      </div>

      {/* Hairline slider track with optimal IQR marker */}
      <div className="relative mt-1 flex h-4 items-center">
        <div className="pointer-events-none absolute inset-x-0 h-[2px] bg-[#E2DED5]">
          <div
            className="absolute top-[-1px] bottom-[-1px] bg-[#15803D]/55"
            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
            title={`Global IQR: ${config.optMin}–${config.optMax} ${config.unit}`}
          />
        </div>
        <input
          type="range"
          min={config.min}
          max={config.max}
          step={config.step}
          value={value}
          onChange={(e) => onChange(config.key, parseFloat(e.target.value))}
          className="agri-slider relative z-10"
        />
      </div>

      <div className="flex items-center justify-between font-mono text-[9px] text-[#8C867B] tabular-nums">
        <span>{config.min}</span>
        <span>
          IQR {config.optMin}–{config.optMax}
        </span>
        <span>{config.max}</span>
      </div>
    </div>
  );
}

export default function InputWorkbench({
  metadata,
  form,
  activePincode = "",
  onPincodeChange,
  onLocationChange,
  onSoilChange,
  onFieldChange,
  onRun,
  isRunning,
  hasPendingChanges = false,
  hasAnalysis = false,
  autoFilledNotice = null,
  soilBaselineSource = null,
  savedLocations = [],
  activeSavedId = null,
  onSelectSavedLocation,
  onDeleteSavedLocation,
  featureStatuses,
}) {
  const { t } = useLanguage();
  const states = metadata?.states || [];
  const priceStates = new Set(metadata?.price_states || []);
  const districts = metadata?.districts_by_state?.[form.state] || [];
  const soilConfigs = SOIL_PARAM_CONFIG.filter((c) => c.group === "soil");
  const climateConfigs = SOIL_PARAM_CONFIG.filter((c) => c.group === "climate");
  const hasMandiPrices = priceStates.has(form.state);

  return (
    <aside className="flex h-full flex-col bg-[#FFFFFF]">
      {/* Compact obsidian header strip */}
      <div className="flex items-center justify-between bg-[#0F241C] px-4 py-2.5 text-[#F4F2EC]">
        <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em]">
          {t("console.title")}
        </span>
        <span className="font-mono text-[10px] text-[#A7BDB3]">
          {hasMandiPrices ? t("console.mandiActive") : t("console.natlFallback")}
        </span>
      </div>

      {/* Saved Plots Quick Switcher */}
      <div className="border-b border-[#E2DED5] bg-[#F4F2EC]/55 px-4 py-2.5">
        <div className="mb-1 flex items-center justify-between">
          <span className="inline-flex items-center gap-1 font-mono text-[9.5px] font-medium uppercase tracking-[0.14em] text-[#6B665D]">
            <MapPin className="h-2.5 w-2.5 text-[#0F241C]" />
            {t("console.savedPlots", { count: savedLocations.length })}
          </span>
          {activeSavedId && onDeleteSavedLocation && (
            <button
              type="button"
              onClick={() => onDeleteSavedLocation(activeSavedId)}
              title={t("common.remove")}
              className="inline-flex items-center gap-0.5 rounded-[3px] px-1 py-0.5 font-mono text-[9.5px] text-[#C2410C] transition hover:bg-[#FDF3E7]"
            >
              <X className="h-2.5 w-2.5" />
              <span>{t("common.remove")}</span>
            </button>
          )}
        </div>
        {savedLocations.length === 0 ? (
          <p className="text-[11px] text-[#8C867B]">
            {t("console.noSavedPlots")}
          </p>
        ) : (
          <select
            id="select-saved-plot"
            aria-label={t("console.selectSavedPlot")}
            value={activeSavedId || ""}
            onChange={(e) => {
              const chosen = savedLocations.find((loc) => loc.id === e.target.value);
              if (chosen && onSelectSavedLocation) {
                onSelectSavedLocation(chosen);
              }
            }}
            className="w-full rounded-[5px] border border-[#E2DED5] bg-white px-2.5 py-1.5 text-[12px] font-medium text-[#1C1917] focus:border-[#0F241C] focus:outline-none"
          >
            <option value="">{t("console.selectSavedPlot")}</option>
            {savedLocations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.label} — {loc.district}
                {loc.pincode ? ` (${loc.pincode})` : ""}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Auto-filled subtle notice */}
      {autoFilledNotice && (
        <div
          className="flex items-center gap-1.5 border-b border-[#15803D]/20 bg-[#ECF5EF] px-4 py-1.5 text-[10.5px] font-medium text-[#15803D]"
          title={
            soilBaselineSource
              ? `Soil baseline source: ${soilBaselineSource}`
              : "All values remain fully editable"
          }
        >
          <Sparkles className="h-3 w-3 shrink-0" />
          <span className="truncate">{autoFilledNotice}</span>
        </div>
      )}

      {/* Location & Season */}
      <div className="space-y-2.5 border-b border-[#E2DED5] px-4 py-3.5">
        <div className="font-mono text-[9.5px] font-medium uppercase tracking-[0.14em] text-[#6B665D]">
          {t("console.geographyCycle")}
        </div>

        <div className="grid grid-cols-1 gap-2">
          <div>
            <label
              htmlFor="select-state"
              className="mb-1 block text-[10.5px] font-medium text-[#6B665D]"
            >
              {t("console.state")}
            </label>
            <select
              id="select-state"
              value={form.state}
              onChange={(e) => onLocationChange("state", e.target.value)}
              className="w-full rounded-[5px] border border-[#E2DED5] bg-[#F4F2EC] px-2.5 py-1.5 text-[12.5px] font-medium text-[#1C1917] focus:border-[#0F241C] focus:bg-white focus:outline-none"
            >
              {states.map((st) => (
                <option key={st} value={st}>
                  {priceStates.has(st) ? `${st} ★` : st}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-12 gap-2">
            <div className="col-span-7">
              <label
                htmlFor="select-district"
                className="mb-1 block text-[10.5px] font-medium text-[#6B665D]"
              >
                {t("console.district")}
              </label>
              <select
                id="select-district"
                value={form.district}
                onChange={(e) => onLocationChange("district", e.target.value)}
                className="w-full rounded-[5px] border border-[#E2DED5] bg-[#F4F2EC] px-2 py-1.5 text-[12.5px] font-medium text-[#1C1917] focus:border-[#0F241C] focus:bg-white focus:outline-none"
              >
                {districts.map((dist) => (
                  <option key={dist} value={dist}>
                    {dist}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-5">
              <label
                htmlFor="input-pincode-field"
                className="mb-1 block text-[10.5px] font-medium text-[#6B665D]"
              >
                {t("console.pincode")}
              </label>
              <input
                id="input-pincode-field"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="—"
                value={activePincode}
                onChange={(e) => onPincodeChange && onPincodeChange(e.target.value)}
                className="w-full rounded-[5px] border border-[#E2DED5] bg-[#F4F2EC] px-2 py-1.5 font-mono text-[12px] font-medium text-[#1C1917] tabular-nums placeholder:text-[#8C867B] focus:border-[#0F241C] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-12 gap-2">
            <div className="col-span-5">
              <label
                htmlFor="input-area"
                className="mb-1 block text-[10.5px] font-medium text-[#6B665D]"
              >
                {t("console.areaHa")}
              </label>
              <input
                id="input-area"
                type="number"
                min={0.1}
                max={1000}
                step={0.5}
                value={form.area_ha}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!Number.isNaN(val) && val > 0) {
                    onFieldChange("area_ha", Math.min(1000, val));
                  }
                }}
                className="w-full rounded-[5px] border border-[#E2DED5] bg-[#F4F2EC] px-2 py-1.5 font-mono text-[12.5px] font-medium text-[#1C1917] tabular-nums focus:border-[#0F241C] focus:bg-white focus:outline-none"
              />
            </div>
            <div className="col-span-7 flex flex-col justify-end pb-1.5">
              <span className="font-mono text-[10px] text-[#8C867B] tabular-nums">
                {t("console.acresCultivation", { acres: (form.area_ha * 2.471).toFixed(1) })}
              </span>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-[10.5px] font-medium text-[#6B665D]">
              <span>{t("console.season")}</span>
            </div>
            <div className="grid grid-cols-4 overflow-hidden rounded-[5px] border border-[#E2DED5]">
              {PRIMARY_SEASONS.map((seas, idx) => {
                const active = form.season === seas;
                return (
                  <button
                    key={seas}
                    type="button"
                    onClick={() => onFieldChange("season", seas)}
                    className={`py-1.5 text-[10.5px] font-semibold transition ${
                      idx > 0 ? "border-l border-[#E2DED5]" : ""
                    } ${
                      active
                        ? "bg-[#0F241C] text-white"
                        : "bg-[#F4F2EC] text-[#6B665D] hover:bg-[#ECE9E1] hover:text-[#1C1917]"
                    }`}
                  >
                    {t(`console.season.${seas}`)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Soil Chemistry */}
      <div className="border-b border-[#E2DED5] px-4 py-3">
        <div className="mb-1 flex items-center justify-between">
          <span className="font-mono text-[9.5px] font-medium uppercase tracking-[0.14em] text-[#6B665D]">
            {t("console.soilChemistry")}
          </span>
          <span className="font-mono text-[9px] text-[#15803D]">{t("console.iqrOpt")}</span>
        </div>
        {soilConfigs.map((cfg) => (
          <PrecisionSliderRow
            key={cfg.key}
            config={cfg}
            value={form.soil[cfg.key]}
            onChange={onSoilChange}
            status={featureStatuses?.[cfg.key]}
          />
        ))}
      </div>

      {/* Climate Inputs */}
      <div className="border-b border-[#E2DED5] px-4 py-3">
        <div className="mb-1 font-mono text-[9.5px] font-medium uppercase tracking-[0.14em] text-[#6B665D]">
          {t("console.climateProfile")}
        </div>
        {climateConfigs.map((cfg) => (
          <PrecisionSliderRow
            key={cfg.key}
            config={cfg}
            value={form.soil[cfg.key]}
            onChange={onSoilChange}
            status={featureStatuses?.[cfg.key]}
          />
        ))}
      </div>

      {/* Bottom Dock Execute CTA */}
      <div className="mt-auto space-y-2 p-4">
        {hasPendingChanges && !isRunning && (
          <div className="rounded-[4px] border border-[#D97706]/35 bg-[#FEF3C7]/60 px-2.5 py-1.5 text-center text-[10.5px] font-medium text-[#92400E]">
            {hasAnalysis
              ? t("console.pendingUpdated")
              : t("console.pendingReady")}
          </div>
        )}
        <button
          type="button"
          onClick={onRun}
          disabled={isRunning || !metadata}
          className="flex h-9 w-full items-center justify-center gap-2 whitespace-nowrap rounded-md bg-[#0F241C] text-[12.5px] font-semibold text-white transition hover:bg-[#19382C] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isRunning ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{t("console.runningPipeline")}</span>
            </>
          ) : (
            <>
              <Play className="h-3 w-3 fill-current" />
              <span>{t("nav.runAnalysis")}</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
