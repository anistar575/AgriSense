import { useState } from "react";
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  Radar,
  Tooltip,
} from "recharts";
import { formatNumber } from "../lib/formatters";
import { useLanguage } from "../lib/i18n";

const FEATURE_META = {
  N: { label: "Nitrogen", short: "N" },
  P: { label: "Phosphorus", short: "P" },
  K: { label: "Potassium", short: "K" },
  ph: { label: "Soil pH", short: "pH" },
  temperature: { label: "Temperature", short: "TEMP" },
  humidity: { label: "Humidity", short: "RH" },
  rainfall: { label: "Rainfall", short: "RAIN" },
};

function correlationBg(val) {
  const v = Math.max(-1, Math.min(1, Number(val)));
  const alpha = Math.min(0.88, Math.abs(v) * 0.92);
  if (Math.abs(v) < 0.05) return "#F4F2EC";
  if (v > 0) return `rgba(15, 36, 28, ${alpha.toFixed(2)})`;
  return `rgba(194, 65, 12, ${alpha.toFixed(2)})`;
}

function correlationText(val) {
  return Math.abs(Number(val)) >= 0.42 ? "#FFFFFF" : "#1C1917";
}

function BulletGauge({ featureKey, info, cropOptimal }) {
  const { t } = useLanguage();
  const minVal = Math.min(info.reference_min, info.value);
  const maxVal = Math.max(info.reference_max, info.value);
  const span = maxVal - minVal || 1;
  const pct = (v) => Math.max(0, Math.min(100, ((v - minVal) / span) * 100));

  const q1 = cropOptimal ? cropOptimal.q1 : info.q1;
  const q3 = cropOptimal ? cropOptimal.q3 : info.q3;
  const bandLeft = pct(q1);
  const bandWidth = Math.max(4, pct(q3) - bandLeft);
  const markerLeft = pct(info.value);

  // Align badge status with the displayed IQR band (prioritizing global extreme outlier flags)
  let displayStatus = info.status;
  if (!info.is_outlier) {
    if (info.value < q1) displayStatus = "deficient";
    else if (info.value > q3) displayStatus = "excessive";
    else displayStatus = "optimal";
  }

  const tone = {
    optimal: { label: t("status.OPTIMAL"), text: "text-[#15803D]", dot: "bg-[#15803D]" },
    deficient: { label: t("status.LOW"), text: "text-[#D97706]", dot: "bg-[#D97706]" },
    excessive: { label: t("status.HIGH"), text: "text-[#D97706]", dot: "bg-[#D97706]" },
    outlier_low: { label: t("status.OUTLIER_LOW"), text: "text-[#C2410C]", dot: "bg-[#C2410C]" },
    outlier_high: { label: t("status.OUTLIER_HIGH"), text: "text-[#C2410C]", dot: "bg-[#C2410C]" },
  }[displayStatus] || { label: displayStatus.toUpperCase(), text: "text-[#6B665D]", dot: "bg-[#6B665D]" };

  const meta = FEATURE_META[featureKey] || { label: featureKey, short: featureKey };
  const labelText = FEATURE_META[featureKey] ? t(`param.${featureKey}`) : meta.label;

  return (
    <div className="border-b border-[#E2DED5] py-3 last:border-b-0">
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[11.5px]">
        <div className="flex items-center gap-2">
          <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
          <span className="font-medium text-[#1C1917]">{labelText}</span>
          <span className={`font-mono text-[9.5px] font-semibold tracking-[0.08em] ${tone.text}`}>
            {tone.label}
          </span>
        </div>
        <div className="font-mono text-[11px] tabular-nums">
          <strong className="text-[#0F241C]">{formatNumber(info.value, 1)}</strong>
          <span className="text-[#6B665D]"> {info.unit}</span>
          <span className="ml-2 text-[10px] text-[#8C867B]">
            IQR {formatNumber(q1, featureKey === "ph" || featureKey === "temperature" ? 1 : 0)}–
            {formatNumber(q3, featureKey === "ph" || featureKey === "temperature" ? 1 : 0)}
          </span>
        </div>
      </div>

      <div className="relative h-2 w-full bg-[#ECE9E1]">
        <div
          className="absolute top-0 bottom-0 bg-[#15803D]/30"
          style={{ left: `${bandLeft}%`, width: `${bandWidth}%` }}
        />
        <div
          className={`absolute top-[-2px] bottom-[-2px] w-[3px] -translate-x-1/2 ${tone.dot}`}
          style={{ left: `${markerLeft}%` }}
          title={`${meta.label}: ${info.value} ${info.unit} (z=${info.z_score})`}
        />
      </div>
    </div>
  );
}

export default function SoilDiagnosticsSection({ analysis, metadata }) {
  const { t } = useLanguage();
  const [corrMethod, setCorrMethod] = useState("pearson");
  const eda = analysis?.eda;
  const outlierFeatures = eda?.outlier_report?.features || {};
  const corr = eda?.correlations;

  const topCrop = analysis?.suitability?.recommendations?.[0];
  const topCropOptimal = topCrop ? metadata?.crops?.[topCrop.crop_id]?.soil_optimal_ranges : null;

  const radarData = Object.keys(FEATURE_META)
    .map((key) => {
      const info = outlierFeatures[key];
      if (!info) return null;
      const min = info.reference_min;
      const max = info.reference_max;
      const span = max - min || 1;
      const farmerNorm = Math.max(0, Math.min(100, ((info.value - min) / span) * 100));
      const idealMed = topCropOptimal?.[key]?.median ?? info.median;
      const idealNorm = Math.max(0, Math.min(100, ((idealMed - min) / span) * 100));
      return {
        metric: FEATURE_META[key].short,
        farmer: Math.round(farmerNorm),
        ideal: Math.round(idealNorm),
        farmerRaw: `${formatNumber(info.value, key === "ph" ? 1 : 0)} ${info.unit}`,
        idealRaw: `${formatNumber(idealMed, key === "ph" ? 1 : 0)} ${info.unit}`,
      };
    })
    .filter(Boolean);

  const matrixFeatures = corr?.features || [];
  const activeMatrix = corr?.[corrMethod] || {};

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 border border-[#E2DED5] bg-[#FFFFFF] xl:grid-cols-12">
        {/* Soil Bullet Gauges */}
        <section className="border-b border-[#E2DED5] p-5 xl:col-span-7 xl:border-r xl:border-b-0">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-[12.5px] font-semibold tracking-tight text-[#1C1917]">
                {t("diag.title")}
              </h2>
              <p className="text-[11px] text-[#6B665D]">
                {topCropOptimal && topCrop
                  ? t("diag.optimalIqr", { crop: topCrop.display_name })
                  : t("diag.globalIqr")}{" "}
                ({t("diag.fencingNote")})
              </p>
            </div>
            <span
              className={`font-mono text-[10px] font-semibold uppercase tracking-[0.12em] ${
                eda?.outlier_report?.overall_status === "optimal"
                  ? "text-[#15803D]"
                  : eda?.outlier_report?.overall_status === "outlier_detected"
                  ? "text-[#C2410C]"
                  : "text-[#D97706]"
              }`}
            >
              ● {eda?.outlier_report?.overall_status?.replace("_", " ")}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
            <div className="md:col-span-7">
              {Object.keys(FEATURE_META).map((key) => {
                const info = outlierFeatures[key];
                if (!info) return null;
                return (
                  <BulletGauge
                    key={key}
                    featureKey={key}
                    info={info}
                    cropOptimal={topCropOptimal?.[key]}
                  />
                );
              })}
            </div>

            <div className="flex flex-col justify-between md:col-span-5">
              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={radarData} outerRadius="74%">
                    <PolarGrid stroke="#E2DED5" />
                    <PolarAngleAxis
                      dataKey="metric"
                      tick={{ fill: "#6B665D", fontSize: 10, fontFamily: "JetBrains Mono" }}
                    />
                    <Tooltip
                      formatter={(value, name, props) => [
                        name === "Farmer" ? props.payload.farmerRaw : props.payload.idealRaw,
                        name,
                      ]}
                      contentStyle={{
                        backgroundColor: "rgba(15, 36, 28, 0.95)",
                        border: "1px solid rgba(255,255,255,0.1)",
                        borderRadius: "6px",
                        color: "#F4F2EC",
                        fontSize: "11px",
                        fontFamily: "JetBrains Mono",
                      }}
                      itemStyle={{ color: "#F4F2EC" }}
                    />
                    <Radar
                      name={topCrop ? `${topCrop.display_name.split(" (")[0]} Ideal` : "Ideal"}
                      dataKey="ideal"
                      stroke="#D97706"
                      fill="#D97706"
                      fillOpacity={0.14}
                      strokeWidth={1.75}
                    />
                    <Radar
                      name="Farmer"
                      dataKey="farmer"
                      stroke="#0F241C"
                      fill="#15803D"
                      fillOpacity={0.24}
                      strokeWidth={2}
                    />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
              <div className="flex items-center justify-center gap-4 font-mono text-[10px] text-[#6B665D]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 bg-[#0F241C]" /> {t("diag.farmerProfile")}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 bg-[#D97706]" />
                  {topCrop ? `${topCrop.display_name.split(" (")[0]} ${t("diag.ideal")}` : t("diag.ideal")}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Pearson / Spearman Correlation Matrix */}
        <section className="flex flex-col p-5 xl:col-span-5">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-[12.5px] font-semibold tracking-tight text-[#1C1917]">
                {t("diag.corrTitle")}
              </h3>
              <p className="text-[11px] text-[#6B665D]">
                {corrMethod === "pearson" ? "Pearson r" : "Spearman ρ"} · n={corr?.n_samples?.toLocaleString() || "2,200"}
              </p>
            </div>
            <div className="flex overflow-hidden rounded-[4px] border border-[#E2DED5]">
              {["pearson", "spearman"].map((m, idx) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCorrMethod(m)}
                  className={`px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.08em] transition ${
                    idx > 0 ? "border-l border-[#E2DED5]" : ""
                  } ${
                    corrMethod === m
                      ? "bg-[#0F241C] text-white"
                      : "bg-[#F4F2EC] text-[#6B665D] hover:text-[#1C1917]"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="agri-scroll overflow-x-auto">
            <table className="w-full border-separate border-spacing-[2px] text-center font-mono text-[10px] tabular-nums">
              <thead>
                <tr>
                  <th className="w-10" />
                  {matrixFeatures.map((f) => (
                    <th key={f} className="pb-1 font-medium text-[#6B665D]">
                      {FEATURE_META[f]?.short || f}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrixFeatures.map((rowF) => (
                  <tr key={rowF}>
                    <td className="pr-1.5 text-right font-medium text-[#6B665D]">
                      {FEATURE_META[rowF]?.short || rowF}
                    </td>
                    {matrixFeatures.map((colF) => {
                      const val = activeMatrix?.[rowF]?.[colF] ?? 0;
                      return (
                        <td
                          key={colF}
                          className="rounded-[2px] px-1 py-2 transition hover:ring-1 hover:ring-[#0F241C]"
                          style={{
                            backgroundColor: correlationBg(val),
                            color: correlationText(val),
                          }}
                          title={`${rowF} vs ${colF}: ${corrMethod}=${Number(val).toFixed(4)}`}
                        >
                          {Number(val).toFixed(2)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-auto flex items-center justify-between pt-4 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#6B665D]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 bg-[#C2410C]/85" /> -1.0 {t("diag.inverse")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 border border-[#E2DED5] bg-[#F4F2EC]" /> 0.0 {t("diag.neutral")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 bg-[#0F241C]/90" /> +1.0 {t("diag.direct")}
            </span>
          </div>
        </section>
      </div>

      {/* Deterministic Constraints Callout */}
      {eda?.constraints?.length > 0 && (
        <section className="border border-[#E2DED5] bg-[#FFFFFF] p-5">
          <div className="mb-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#C2410C]">
            {t("diag.constraints", { count: eda.constraints.length })}
          </div>
          <ul className="divide-y divide-[#E2DED5] font-mono text-[11.5px] text-[#1C1917]">
            {eda.constraints.map((c, idx) => (
              <li key={idx} className="py-2 first:pt-0 last:pb-0">
                {c}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
