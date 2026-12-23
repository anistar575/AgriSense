import { useState, useEffect, useMemo } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import { AlertCircle } from "lucide-react";
import { formatINR, formatINRCompact, formatNumber, formatMonthShort } from "../lib/formatters";
import { useLanguage } from "../lib/i18n";

function DarkTradeoffTooltip({ active, payload, label, t }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  return (
    <div className="rounded-md border border-white/10 bg-[#0F241C]/95 px-3 py-2.5 text-[11.5px] text-[#F4F2EC] backdrop-blur-md">
      <div className="mb-1.5 border-b border-white/10 pb-1 font-semibold tracking-tight">
        {label}
      </div>
      <div className="space-y-1 font-mono text-[11px] tabular-nums">
        <div className="flex items-center justify-between gap-5">
          <span className="text-[#A7BDB3]">{t("charts.colSuitability")}</span>
          <span>{formatNumber(row.suitability_pct, 2)}%</span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="text-[#FCD34D]">{t("charts.colRevenue")}</span>
          <span>{row.price_available ? formatINR(row.expected_revenue_inr_ha) : t("common.unpriced")}</span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="text-[#A7BDB3]">{t("hero.expectedYield")}</span>
          <span>{formatNumber(row.predicted_yield_t_ha, 2)} t/ha</span>
        </div>
        {row.price_available && (
          <div className="flex items-center justify-between gap-5 border-t border-white/10 pt-1">
            <span className="text-[#A7BDB3]">ROI</span>
            <span className={row.roi_pct >= 0 ? "text-[#86EFAC]" : "text-[#FDBA74]"}>
              {formatNumber(row.roi_pct, 1)}%
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function DarkPriceTooltip({ active, payload, label, t }) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  return (
    <div className="rounded-md border border-white/10 bg-[#0F241C]/95 px-3 py-2.5 text-[11.5px] text-[#F4F2EC] backdrop-blur-md">
      <div className="mb-1.5 flex items-center justify-between gap-4 border-b border-white/10 pb-1">
        <span className="font-mono font-semibold">{label}</span>
        <span className="font-mono text-[9.5px] uppercase tracking-wider text-[#FCD34D]">
          {d.isForecast ? t("charts.forecast") : t("charts.actual")}
        </span>
      </div>
      <div className="space-y-1 font-mono text-[11px] tabular-nums">
        {d.actual !== null && d.actual !== undefined && (
          <div className="flex justify-between gap-5">
            <span className="text-[#A7BDB3]">Mandi Median</span>
            <span>{formatINR(d.actual)}/t</span>
          </div>
        )}
        {d.forecast !== null && d.forecast !== undefined && (
          <div className="flex justify-between gap-5">
            <span className="text-[#FCD34D]">Predicted</span>
            <span>{formatINR(d.forecast)}/t</span>
          </div>
        )}
        {d.ciRange && (
          <div className="flex justify-between gap-5">
            <span className="text-[#A7BDB3]">95% Band</span>
            <span>
              {formatINRCompact(d.ciRange[0])}–{formatINRCompact(d.ciRange[1])}
            </span>
          </div>
        )}
        {d.msp !== null && d.msp !== undefined && (
          <div className="flex justify-between gap-5 border-t border-white/10 pt-1">
            <span className="text-[#A7BDB3]">GoI MSP</span>
            <span>{formatINR(d.msp)}/t</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ChartsGrid({ analysis }) {
  const { t } = useLanguage();
  const table = analysis?.market_roi?.comparison_table || [];
  const pricedRows = useMemo(() => table.filter((r) => r.price_available), [table]);
  const [selectedCropId, setSelectedCropId] = useState(null);

  useEffect(() => {
    const winner = analysis?.market_roi?.economic_winner_crop_id;
    if (winner && pricedRows.some((r) => r.crop_id === winner)) {
      setSelectedCropId(winner);
    } else if (pricedRows.length > 0) {
      setSelectedCropId(pricedRows[0].crop_id);
    } else {
      setSelectedCropId(null);
    }
  }, [analysis, pricedRows]);

  const activePriceCrop =
    pricedRows.find((r) => r.crop_id === selectedCropId) || pricedRows[0] || null;

  const tradeoffData = table.map((r) => ({
    name: r.display_name,
    shortName: r.display_name.split(" (")[0],
    suitability_pct: Number(r.suitability_pct ?? 0),
    predicted_yield_t_ha: Number(r.predicted_yield_t_ha ?? 0),
    expected_revenue_inr_ha: r.price_available ? Number(r.expected_revenue_inr_ha ?? 0) : 0,
    roi_pct: r.price_available ? Number(r.roi_pct ?? 0) : null,
    price_available: r.price_available,
  }));

  const maxYield = Math.max(1, ...table.map((r) => Number(r.predicted_yield_t_ha ?? 0)));

  const { priceSeries, forecastStartLabel } = useMemo(() => {
    if (!activePriceCrop) return { priceSeries: [], forecastStartLabel: null };
    const hist = activePriceCrop.historical_12m || [];
    const fc = activePriceCrop.forecast_trajectory || [];
    const points = hist.map((p, idx) => ({
      ym: p.year_month,
      label: formatMonthShort(p.year_month),
      actual: p.price_inr_tonne,
      forecast: idx === hist.length - 1 ? p.price_inr_tonne : null,
      ciRange: idx === hist.length - 1 ? [p.price_inr_tonne, p.price_inr_tonne] : null,
      msp: p.msp_inr_tonne,
      isForecast: false,
    }));
    fc.forEach((f) => {
      points.push({
        ym: f.year_month,
        label: formatMonthShort(f.year_month),
        actual: null,
        forecast: f.forecast_price_inr_tonne,
        ciRange: [f.low_95_inr_tonne, f.high_95_inr_tonne],
        msp: activePriceCrop.latest_msp_inr_tonne,
        isForecast: true,
      });
    });
    const startLabel = hist.length > 0 ? formatMonthShort(hist[hist.length - 1].year_month) : null;
    return { priceSeries: points, forecastStartLabel: startLabel };
  }, [activePriceCrop]);

  const priceDomain = useMemo(() => {
    const vals = [];
    priceSeries.forEach((p) => {
      if (p.actual != null) vals.push(p.actual);
      if (p.forecast != null) vals.push(p.forecast);
      if (p.ciRange) vals.push(p.ciRange[0], p.ciRange[1]);
      if (p.msp != null) vals.push(p.msp);
    });
    if (!vals.length) return ["auto", "auto"];
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const pad = Math.max(500, (max - min) * 0.14);
    return [Math.max(0, Math.floor((min - pad) / 500) * 500), Math.ceil((max + pad) / 500) * 500];
  }, [priceSeries]);

  const yieldByCrop = {};
  (analysis?.yield_predictions?.predictions || []).forEach((p) => {
    yieldByCrop[p.crop_id] = p;
  });

  return (
    <div className="space-y-5">
      {/* Refined Top-3 Crop Comparison Matrix (border-collapse style) */}
      <section className="border border-[#E2DED5] bg-[#FFFFFF]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DED5] px-5 py-3">
          <div>
            <h2 className="text-[12.5px] font-semibold tracking-tight text-[#1C1917]">
              {t("charts.matrixTitle")}
            </h2>
            <p className="text-[11px] text-[#6B665D]">
              {t("charts.matrixSub", {
                area: analysis.request.area_ha,
                district: analysis.request.district,
                state: analysis.request.state,
              })}
            </p>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8C867B]">
            INR / Metric Tonne
          </span>
        </div>

        <div className="agri-scroll overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-[#E2DED5] bg-[#F4F2EC] font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#6B665D]">
                <th className="px-5 py-2.5">{t("charts.colCrop")}</th>
                <th className="px-3 py-2.5">{t("charts.colSuitability")}</th>
                <th className="px-3 py-2.5">{t("charts.colYield")}</th>
                <th className="px-3 py-2.5 text-right">{t("charts.colPrice")}</th>
                <th className="px-3 py-2.5 text-right">{t("charts.colRevenue")}</th>
                <th className="px-3 py-2.5 text-right">{t("charts.colCost")}</th>
                <th className="px-3 py-2.5 text-right">{t("charts.colProfit")}</th>
                <th className="px-5 py-2.5 text-right">{t("charts.colRoi")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2DED5]">
              {table.map((row) => {
                const isEconWinner = row.crop_id === analysis?.market_roi?.economic_winner_crop_id;
                const yMeta = yieldByCrop[row.crop_id];
                const yieldRatio = Math.max(8, Math.min(100, (Number(row.predicted_yield_t_ha) / maxYield) * 100));
                return (
                  <tr
                    key={row.crop_id}
                    className={`transition-colors ${
                      isEconWinner
                        ? "bg-[#ECF5EF]/75 hover:bg-[#ECF5EF]"
                        : "hover:bg-[#F4F2EC]/60"
                    }`}
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-4 w-[2px] ${
                            isEconWinner ? "bg-[#15803D]" : "bg-transparent"
                          }`}
                        />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#1C1917]">{row.display_name}</span>
                            {isEconWinner && (
                              <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#15803D]">
                                ROI #1
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[9.5px] text-[#6B665D]">
                            AGRO #{row.agronomic_rank}
                            {row.roi_rank ? ` · ECON #${row.roi_rank}` : " · NO PRICE"}
                            {" · "}
                            {yMeta?.prediction_source === "ml_model"
                              ? `ML n=${yMeta.historical_sample_count}`
                              : "REG. FALLBACK"}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Thin horizontal progress bar for suitability probability */}
                    <td className="px-3 py-3.5">
                      <div className="w-28">
                        <div className="mb-1 font-mono text-[11px] font-medium text-[#1C1917] tabular-nums">
                          {formatNumber(row.suitability_pct, 2)}%
                        </div>
                        <div className="h-[3px] w-full bg-[#E2DED5]">
                          <div
                            className={`h-full ${isEconWinner ? "bg-[#15803D]" : "bg-[#0F241C]"}`}
                            style={{ width: `${Math.max(3, Math.min(100, row.suitability_pct))}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    {/* Inline yield spark-indicator */}
                    <td className="px-3 py-3.5">
                      <div className="w-24">
                        <div className="mb-1 font-mono text-[11px] font-medium text-[#1C1917] tabular-nums">
                          {formatNumber(row.predicted_yield_t_ha, 2)} t/ha
                        </div>
                        <div className="h-[3px] w-full bg-[#E2DED5]">
                          <div
                            className="h-full bg-[#D97706]"
                            style={{ width: `${yieldRatio}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-3.5 text-right font-mono tabular-nums">
                      {row.price_available ? (
                        <div>
                          <div className="font-medium text-[#1C1917]">
                            {formatINR(row.forecast_price_inr_tonne)}/t
                          </div>
                          <div className="text-[9.5px] text-[#6B665D]">
                            {formatMonthShort(row.harvest_month)} · {formatNumber(row.volatility_pct, 1)}% vol
                          </div>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#8C867B]">{t("common.unpriced")}</span>
                      )}
                    </td>

                    <td className="px-3 py-3.5 text-right font-mono text-[#1C1917] tabular-nums">
                      {row.price_available ? formatINR(row.expected_revenue_inr_ha) : "—"}
                    </td>

                    <td className="px-3 py-3.5 text-right font-mono text-[#6B665D] tabular-nums">
                      {formatINR(row.cultivation_cost_inr_ha)}
                    </td>

                    <td
                      className={`px-3 py-3.5 text-right font-mono font-semibold tabular-nums ${
                        !row.price_available
                          ? "text-[#8C867B]"
                          : row.net_profit_inr_ha >= 0
                          ? "text-[#15803D]"
                          : "text-[#C2410C]"
                      }`}
                    >
                      {row.price_available ? formatINR(row.net_profit_inr_ha) : "—"}
                    </td>

                    <td className="px-5 py-3.5 text-right font-mono tabular-nums">
                      {row.price_available ? (
                        <span
                          className={`text-[13px] font-semibold ${
                            row.roi_pct >= 0 ? "text-[#15803D]" : "text-[#C2410C]"
                          }`}
                        >
                          {formatNumber(row.roi_pct, 1)}%
                        </span>
                      ) : (
                        <span className="text-[#8C867B]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Border-collapse 2-panel Charts Bento */}
      <div className="grid grid-cols-1 border border-[#E2DED5] bg-[#FFFFFF] xl:grid-cols-12">
        {/* Suitability vs Revenue Trade-off Chart */}
        <section className="flex flex-col border-b border-[#E2DED5] p-5 xl:col-span-5 xl:border-r xl:border-b-0">
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[12.5px] font-semibold tracking-tight text-[#1C1917]">
                {t("charts.tradeoffTitle")}
              </h3>
              <p className="text-[11px] text-[#6B665D]">
                {t("charts.tradeoffSub")}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-3 whitespace-nowrap font-mono text-[9.5px] uppercase text-[#6B665D]">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="h-2 w-2 shrink-0 bg-[#0F241C]" /> {t("charts.fitPct")}
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="h-2 w-2 shrink-0 bg-[#D97706]" /> {t("charts.rev")}
              </span>
            </div>
          </div>

          <div className="h-[268px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={tradeoffData}
                margin={{ top: 8, right: 6, left: -6, bottom: 0 }}
                barGap={4}
                barCategoryGap="28%"
              >
                <CartesianGrid stroke="#E8E4DB" strokeDasharray="2 2" vertical={false} />
                <XAxis
                  dataKey="shortName"
                  tick={{ fill: "#6B665D", fontSize: 11, fontFamily: "Inter", fontWeight: 500 }}
                  axisLine={{ stroke: "#E2DED5" }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fill: "#6B665D", fontSize: 10, fontFamily: "JetBrains Mono" }}
                  axisLine={false}
                  tickLine={false}
                  width={42}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tickFormatter={(v) => formatINRCompact(v)}
                  tick={{ fill: "#6B665D", fontSize: 10, fontFamily: "JetBrains Mono" }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip content={<DarkTradeoffTooltip t={t} />} cursor={{ fill: "rgba(244,242,236,0.7)" }} />
                <Bar
                  yAxisId="left"
                  dataKey="suitability_pct"
                  fill="#0F241C"
                  radius={[2, 2, 0, 0]}
                  barSize={26}
                  isAnimationActive={false}
                />
                <Bar
                  yAxisId="right"
                  dataKey="expected_revenue_inr_ha"
                  fill="#D97706"
                  radius={[2, 2, 0, 0]}
                  barSize={26}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Mandi Price Forecast Chart */}
        <section className="flex flex-col p-5 xl:col-span-7">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-[12.5px] font-semibold tracking-tight text-[#1C1917]">
                {t("charts.priceChartTitle")}
              </h3>
              <p className="text-[11px] text-[#6B665D]">
                {activePriceCrop
                  ? `${activePriceCrop.price_model} · ${formatMonthShort(
                      activePriceCrop.harvest_month
                    )} · Vol ${formatNumber(activePriceCrop.volatility_pct, 1)}%${
                      activePriceCrop.latest_msp_inr_tonne
                        ? ` · MSP ${formatINR(activePriceCrop.latest_msp_inr_tonne)}/t`
                        : ""
                    }`
                  : t("charts.priceChartSubFallback")}
              </p>
            </div>

            {pricedRows.length > 0 && (
              <div className="flex flex-wrap gap-3 border-b border-[#E2DED5]">
                {pricedRows.map((row) => {
                  const active = activePriceCrop?.crop_id === row.crop_id;
                  return (
                    <button
                      key={row.crop_id}
                      type="button"
                      onClick={() => setSelectedCropId(row.crop_id)}
                      className={`border-b-2 pb-1 text-[11px] font-medium transition ${
                        active
                          ? "border-[#0F241C] text-[#0F241C]"
                          : "border-transparent text-[#6B665D] hover:text-[#1C1917]"
                      }`}
                    >
                      {row.display_name.split(" (")[0]}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {activePriceCrop ? (
            <>
              <div className="h-[268px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={priceSeries} margin={{ top: 10, right: 28, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="agrisenseCiFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#D97706" stopOpacity={0.26} />
                        <stop offset="100%" stopColor="#D97706" stopOpacity={0.04} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="#E8E4DB" strokeDasharray="2 2" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: "#6B665D", fontSize: 10, fontFamily: "JetBrains Mono" }}
                      axisLine={{ stroke: "#E2DED5" }}
                      tickLine={false}
                      interval="preserveStartEnd"
                      minTickGap={22}
                    />
                    <YAxis
                      domain={priceDomain}
                      tickFormatter={(v) => formatINRCompact(v)}
                      tick={{ fill: "#6B665D", fontSize: 10, fontFamily: "JetBrains Mono" }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                    />
                    <Tooltip content={<DarkPriceTooltip t={t} />} />
                    {forecastStartLabel && (
                      <ReferenceLine
                        x={forecastStartLabel}
                        stroke="#0F241C"
                        strokeOpacity={0.45}
                        strokeDasharray="3 3"
                        label={{
                          value: t("charts.forecastStart"),
                          position: "insideTopLeft",
                          fill: "#0F241C",
                          fontSize: 9.5,
                          fontFamily: "JetBrains Mono",
                        }}
                      />
                    )}
                    {activePriceCrop.latest_msp_inr_tonne && (
                      <ReferenceLine
                        y={activePriceCrop.latest_msp_inr_tonne}
                        stroke="#15803D"
                        strokeOpacity={0.55}
                        strokeDasharray="4 4"
                      />
                    )}
                    <Area
                      type="monotone"
                      dataKey="ciRange"
                      fill="url(#agrisenseCiFill)"
                      stroke="none"
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="actual"
                      stroke="#0F241C"
                      strokeWidth={2}
                      dot={{ r: 2, fill: "#0F241C" }}
                      connectNulls={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="forecast"
                      stroke="#C2410C"
                      strokeWidth={2}
                      strokeDasharray="5 3"
                      dot={{ r: 2.5, fill: "#C2410C", stroke: "#FFFFFF", strokeWidth: 1.5 }}
                      connectNulls={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              {activePriceCrop.price_warning && (
                <div className="mt-2.5 flex items-center gap-1.5 border-l-2 border-[#D97706] bg-[#FDF3E7] px-3 py-1.5 text-[11px] text-[#9A3412]">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{activePriceCrop.price_warning}</span>
                </div>
              )}
            </>
          ) : (
            <div className="flex h-[268px] flex-col items-center justify-center border border-dashed border-[#CEC8BC] bg-[#F4F2EC] p-6 text-center">
              <AlertCircle className="mb-2 h-5 w-5 text-[#C2410C]" />
              <p className="text-[12.5px] font-semibold text-[#1C1917]">
                {t("charts.noMandiTitle")}
              </p>
              <p className="mt-1 max-w-sm text-[11px] text-[#6B665D]">
                {t("charts.noMandiSub")}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
