import { AlertTriangle, ArrowUpRight, CheckCircle2 } from "lucide-react";
import { formatINR, formatNumber, formatMonthShort } from "../lib/formatters";
import { useLanguage } from "../lib/i18n";

export default function HeroRoiBanner({ analysis, onOpenTab }) {
  const { t } = useLanguage();
  const roi = analysis?.market_roi;
  const suit = analysis?.suitability;
  const yld = analysis?.yield_predictions;
  if (!roi || !suit) return null;

  const table = roi.comparison_table || [];
  const agroWinner = table.find((r) => r.crop_id === roi.agronomic_winner_crop_id) || table[0];
  const econWinner = table.find((r) => r.crop_id === roi.economic_winner_crop_id) || null;
  const isOverride = Boolean(roi.agronomic_vs_economic_override && econWinner);
  const heroCrop = econWinner || agroWinner;

  const overallMetrics = yld?.model_metrics?.overall_holdout;
  const coreMetrics = yld?.model_metrics?.core_14_crops_holdout;
  const clfMetrics = suit?.cv_metrics;

  const profitDelta =
    econWinner && agroWinner?.price_available
      ? Number(econWinner.net_profit_inr_ha) - Number(agroWinner.net_profit_inr_ha)
      : null;

  return (
    <section className="border border-[#E2DED5] bg-[#FFFFFF]">
      {/* Top ochre override callout strip (only when #2/#3 beats #1 financially or unpriced #1) */}
      {isOverride && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D97706]/30 bg-[#FDF3E7] px-5 py-2.5 text-[12px] text-[#9A3412]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#C2410C]" />
            <span>
              <strong className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#C2410C]">
                {t("hero.economicOverride")}
              </strong>
              <span className="mx-2 text-[#D97706]/60">|</span>
              {profitDelta !== null ? (
                <>
                  #{econWinner.agronomic_rank} suitable crop{" "}
                  <strong>{econWinner.display_name}</strong> earns{" "}
                  <strong className="font-mono tabular-nums text-[#C2410C]">
                    +{formatINR(profitDelta)}/ha
                  </strong>{" "}
                  more net profit than #{agroWinner.agronomic_rank} {agroWinner.display_name}.
                </>
              ) : (
                <>
                  #{agroWinner?.agronomic_rank} suitable crop{" "}
                  <strong>{agroWinner?.display_name}</strong> ({formatNumber(agroWinner?.suitability_pct, 1)}%) has no Agmarknet price history;{" "}
                  <strong>{econWinner.display_name}</strong> leads priced ROI at{" "}
                  <strong className="font-mono tabular-nums">
                    {formatNumber(econWinner.roi_pct, 1)}%
                  </strong>.
                </>
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab?.("trace")}
            className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-[10.5px] font-medium text-[#C2410C] underline-offset-2 hover:underline"
          >
            {t("hero.inspectReasoning")}
            <ArrowUpRight className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Main Verdict Grid (border-collapse bento) */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Editorial Serif Crop Verdict */}
        <div className="flex flex-col justify-between p-5 sm:p-6 lg:col-span-7 lg:border-r lg:border-[#E2DED5]">
          <div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#6B665D]">
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  econWinner ? "text-[#15803D]" : "text-[#6B665D]"
                }`}
              >
                <CheckCircle2 className="h-3 w-3" />
                {econWinner ? t("hero.roiVerdict") : t("hero.agroMatch")}
              </span>
              <span className="text-[#CEC8BC]">/</span>
              <span>
                {analysis.request.district}, {analysis.request.state}
              </span>
              <span className="text-[#CEC8BC]">/</span>
              <span>{analysis.request.season}</span>
            </div>

            <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-4">
              <h1 className="font-editorial text-[42px] leading-[1.02] tracking-[-0.015em] text-[#0F241C] sm:text-[50px]">
                {heroCrop?.display_name}
              </h1>

              {econWinner && (
                <div className="text-right">
                  <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#6B665D]">
                    {t("hero.projectedRoi")}
                  </div>
                  <div
                    className={`font-mono text-[32px] font-semibold leading-none tracking-[-0.03em] tabular-nums ${
                      econWinner.roi_pct >= 0 ? "text-[#15803D]" : "text-[#C2410C]"
                    }`}
                  >
                    {econWinner.roi_pct >= 0 ? "" : ""}
                    {formatNumber(econWinner.roi_pct, 1)}
                    <span className="text-[18px] font-normal text-[#6B665D]">%</span>
                  </div>
                </div>
              )}
            </div>

            <p className="mt-2 text-[12.5px] text-[#6B665D]">
              {t("hero.agroRank")}{" "}
              <span className="font-mono font-medium text-[#1C1917]">
                #{heroCrop?.agronomic_rank}
              </span>{" "}
              ({formatNumber(heroCrop?.suitability_pct, 2)}% {t("hero.suitability")})
              {heroCrop?.harvest_month && (
                <>
                  {" "}· {t("hero.harvestWindow")}{" "}
                  <span className="font-mono font-medium text-[#1C1917]">
                    {formatMonthShort(heroCrop.harvest_month)}
                  </span>
                </>
              )}
              {" "}· {t("hero.farmAllocation")}{" "}
              <span className="whitespace-nowrap font-mono font-medium text-[#1C1917] tabular-nums">
                {analysis.request.area_ha}&nbsp;ha
              </span>
            </p>
          </div>

          {/* Monospace Formula Strip */}
          {econWinner ? (
            <div className="mt-5 border-t border-[#E2DED5] pt-4">
              <div className="mb-2 font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#6B665D]">
                {t("hero.formulaTitle")}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-[#E2DED5] bg-[#F4F2EC] px-3.5 py-2.5 font-mono text-[13px] tabular-nums">
                <div>
                  <div className="font-semibold text-[#0F241C]">
                    {formatNumber(econWinner.predicted_yield_t_ha, 2)} t/ha
                  </div>
                  <div className="text-[9.5px] text-[#6B665D]">{t("hero.expectedYield")}</div>
                </div>
                <span className="text-[#8C867B]">×</span>
                <div>
                  <div className="font-semibold text-[#0F241C]">
                    {formatINR(econWinner.forecast_price_inr_tonne, 0)}/t
                  </div>
                  <div className="text-[9.5px] text-[#6B665D]">{t("hero.forecastedMandi")}</div>
                </div>
                <span className="text-[#8C867B]">=</span>
                <div>
                  <div className="font-semibold text-[#15803D]">
                    {formatINR(econWinner.expected_revenue_inr_ha, 0)}/ha
                  </div>
                  <div className="text-[9.5px] text-[#6B665D]">{t("hero.projectedRevenue")}</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-md border border-[#E2DED5] bg-[#F4F2EC] px-3.5 py-2.5 text-[12px] text-[#6B665D]">
              {heroCrop?.price_warning || t("hero.noPriceWarning")}
            </div>
          )}
        </div>

        {/* Right: Hairline 2×2 KPI Bento Grid */}
        <div className="grid grid-cols-2 border-t border-[#E2DED5] lg:col-span-5 lg:border-t-0">
          <div className="border-r border-b border-[#E2DED5] p-4 sm:p-5">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#6B665D]">
              {t("hero.netProfitHa")}
            </div>
            <div
              className={`mt-1.5 font-mono text-[22px] font-semibold tracking-[-0.02em] tabular-nums ${
                !econWinner
                  ? "text-[#8C867B]"
                  : econWinner.net_profit_inr_ha >= 0
                  ? "text-[#0F241C]"
                  : "text-[#C2410C]"
              }`}
            >
              {econWinner ? formatINR(econWinner.net_profit_inr_ha) : "—"}
            </div>
            <div className="mt-1 font-mono text-[10.5px] text-[#6B665D] tabular-nums">
              {t("hero.cost")} {formatINR(heroCrop?.cultivation_cost_inr_ha)}/ha
            </div>
          </div>

          <div className="border-b border-[#E2DED5] p-4 sm:p-5">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#6B665D]">
              {t("hero.totalArea", { area: roi.area_ha })}
            </div>
            <div
              className={`mt-1.5 font-mono text-[22px] font-semibold tracking-[-0.02em] tabular-nums ${
                !econWinner
                  ? "text-[#8C867B]"
                  : econWinner.total_net_profit_inr >= 0
                  ? "text-[#15803D]"
                  : "text-[#C2410C]"
              }`}
            >
              {econWinner ? formatINR(econWinner.total_net_profit_inr) : "—"}
            </div>
            <div className="mt-1 font-mono text-[10.5px] text-[#6B665D] tabular-nums">
              {t("hero.gross")} {econWinner ? formatINR(econWinner.total_expected_revenue_inr) : "—"}
            </div>
          </div>

          <div className="border-r border-[#E2DED5] p-4 sm:p-5">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#6B665D]">
              {t("hero.breakEven")}
            </div>
            <div className="mt-1.5 font-mono text-[20px] font-semibold tracking-[-0.02em] text-[#1C1917] tabular-nums">
              {econWinner?.break_even_price_inr_tonne
                ? `${formatINR(econWinner.break_even_price_inr_tonne)}/t`
                : "—"}
            </div>
            <div className="mt-1 font-mono text-[10.5px] text-[#6B665D] tabular-nums">
              {econWinner?.latest_msp_inr_tonne
                ? `MSP ${formatINR(econWinner.latest_msp_inr_tonne)}/t`
                : t("hero.nonMsp")}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#6B665D]">
              {t("hero.volatility")}
            </div>
            <div
              className={`mt-1.5 font-mono text-[20px] font-semibold tracking-[-0.02em] tabular-nums ${
                (econWinner?.volatility_pct ?? 0) >= 35 ? "text-[#C2410C]" : "text-[#1C1917]"
              }`}
            >
              {econWinner ? `${formatNumber(econWinner.volatility_pct, 1)}%` : "—"}
            </div>
            <div className="mt-1 font-mono text-[10.5px] text-[#6B665D] tabular-nums">
              {econWinner?.price_vs_msp_pct !== null && econWinner?.price_vs_msp_pct !== undefined
                ? `${econWinner.price_vs_msp_pct >= 0 ? "+" : ""}${formatNumber(
                    econWinner.price_vs_msp_pct,
                    1
                  )}% vs MSP`
                : "Annualized log-ret"}
            </div>
          </div>
        </div>
      </div>

      {/* Honest Model Precision Footer */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 border-t border-[#E2DED5] bg-[#F4F2EC]/70 px-5 py-2 font-mono text-[10.5px] text-[#6B665D] tabular-nums">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {clfMetrics && (
            <span>
              CLF F1 <strong className="text-[#1C1917]">{clfMetrics.macro_f1?.toFixed(4)}</strong>
            </span>
          )}
          {overallMetrics && (
            <span>
              YIELD R² <strong className="text-[#1C1917]">{overallMetrics.r2?.toFixed(4)}</strong> · RMSE{" "}
              <strong className="text-[#1C1917]">{overallMetrics.rmse_t_ha?.toFixed(2)}</strong> t/ha
            </span>
          )}
          {coreMetrics && (
            <span>
              CORE-14 R² <strong className="text-[#1C1917]">{coreMetrics.r2?.toFixed(4)}</strong> · MAE{" "}
              <strong className="text-[#1C1917]">{coreMetrics.mae_t_ha?.toFixed(2)}</strong> t/ha
            </span>
          )}
        </div>
        <span className="text-[10px] uppercase tracking-[0.08em] text-[#8C867B]">
          Run {analysis.total_duration_ms?.toFixed(0)} ms ·{" "}
          {analysis.llm_mode === "gemini" ? "Gemini" : "Deterministic"}
        </span>
      </div>
    </section>
  );
}
