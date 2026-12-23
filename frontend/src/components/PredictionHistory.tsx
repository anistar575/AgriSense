import React, { useMemo, useState } from "react";
import {
  Clock,
  Search,
  Trash2,
  ArrowUpRight,
  Loader2,
  X,
  AlertTriangle,
  History,
} from "lucide-react";
import type { PredictionHistorySummary } from "../lib/api";
import { formatINR, formatNumber } from "../lib/formatters";
import { useLanguage } from "../lib/i18n";

interface PredictionHistoryProps {
  history: PredictionHistorySummary[];
  activeHistoryId: string | null;
  openingId: string | null;
  deletingId: string | null;
  isClearing: boolean;
  onOpenReport: (id: string) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  onClearAll: () => Promise<void> | void;
  onStartNewRun?: () => void;
}

function formatTimestamp(iso: string): { date: string; time: string } {
  if (!iso) return { date: "—", time: "" };
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return { date: iso, time: "" };
  const date = parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const time = parsed.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  return { date, time };
}

export default function PredictionHistory({
  history,
  activeHistoryId,
  openingId,
  deletingId,
  isClearing,
  onOpenReport,
  onDelete,
  onClearAll,
  onStartNewRun,
}: PredictionHistoryProps) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return history;
    return history.filter((item) => {
      const loc = item.location;
      const crop = item.top_crop;
      const haystack = [
        loc?.state,
        loc?.district,
        loc?.pincode,
        loc?.season,
        crop?.name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [history, query]);

  const handleConfirmClear = async () => {
    try {
      await onClearAll();
      setConfirmClear(false);
    } catch {
      // Keep UI responsive; parent surfaces error banner
    }
  };

  return (
    <section className="border border-[#E2DED5] bg-[#FFFFFF]">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2DED5] px-5 py-4 sm:px-6">
        <div>
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#6B665D]">
            <History className="h-3 w-3 text-[#0F241C]" />
            <span>{t("history.eyebrow")}</span>
            <span className="text-[#CEC8BC]">/</span>
            <span className="tabular-nums text-[#0F241C]">
              {t("history.savedRuns", { count: history.length })}
            </span>
          </div>
          <h2 className="mt-1 font-editorial text-[30px] leading-[1.05] tracking-[-0.015em] text-[#0F241C]">
            {t("history.title")}
          </h2>
          <p className="mt-0.5 text-[12px] text-[#6B665D]">
            {t("history.subtitle")}
          </p>
        </div>

        {/* Search & Clear All Toolbar */}
        {history.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8C867B]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("history.searchPlaceholder")}
                aria-label={t("history.searchPlaceholder")}
                className="h-8 w-56 rounded-[5px] border border-[#E2DED5] bg-[#F4F2EC] pr-7 pl-8 text-[12px] text-[#1C1917] placeholder:text-[#8C867B] focus:border-[#0F241C] focus:bg-white focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label={t("history.resetFilter")}
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-[#8C867B] hover:text-[#1C1917]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                disabled={isClearing}
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[5px] border border-[#E2DED5] bg-white px-3 text-[11.5px] font-medium text-[#C2410C] transition hover:border-[#C2410C]/40 hover:bg-[#FDF3E7] disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t("common.clearAll")}</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 rounded-[5px] border border-[#C2410C]/40 bg-[#FDF3E7] px-2.5 py-1 text-[11px] text-[#9A3412]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#C2410C]" />
                <span className="font-medium">
                  {t("history.deleteAllQuestion", { count: history.length })}
                </span>
                <button
                  type="button"
                  onClick={handleConfirmClear}
                  disabled={isClearing}
                  className="inline-flex items-center gap-1 rounded-[4px] bg-[#C2410C] px-2 py-0.5 text-[10.5px] font-semibold text-white transition hover:bg-[#9A3412] disabled:opacity-60"
                >
                  {isClearing ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                  <span>{t("common.confirm")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  disabled={isClearing}
                  className="rounded-[4px] border border-[#C2410C]/30 bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#9A3412] hover:bg-white/70"
                >
                  {t("common.cancel")}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Empty State */}
      {history.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#E2DED5] bg-[#F4F2EC] text-[#6B665D]">
            <Clock className="h-5 w-5" />
          </div>
          <p className="mt-4 max-w-md text-[14px] font-medium text-[#0F241C]">
            {t("history.emptyTitle")}
          </p>
          <p className="mt-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#8C867B]">
            data/processed/prediction_history.json
          </p>
          {onStartNewRun && (
            <button
              type="button"
              onClick={onStartNewRun}
              className="mt-5 inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#0F241C] px-4 text-[12px] font-semibold text-white transition hover:bg-[#19382C]"
            >
              <span>{t("history.emptyCta")}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ) : filtered.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-[13px] text-[#6B665D]">
            {t("history.noMatch", { query })}
          </p>
          <button
            type="button"
            onClick={() => setQuery("")}
            className="mt-2 font-mono text-[11px] font-medium text-[#15803D] underline-offset-2 hover:underline"
          >
            {t("history.resetFilter")}
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto agri-scroll">
          <table className="w-full min-w-[920px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#E2DED5] bg-[#F4F2EC]/75 font-mono text-[9.5px] uppercase tracking-[0.13em] text-[#6B665D]">
                <th className="px-5 py-2.5 font-medium">{t("history.colTimestamp")}</th>
                <th className="px-4 py-2.5 font-medium">{t("history.colLocation")}</th>
                <th className="px-4 py-2.5 font-medium">{t("history.colSeasonArea")}</th>
                <th className="px-4 py-2.5 font-medium">{t("history.colSnapshot")}</th>
                <th className="px-4 py-2.5 font-medium">{t("history.colWinner")}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t("history.colYield")}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t("history.colRevenue")}</th>
                <th className="px-5 py-2.5 text-right font-medium">{t("history.colActions")}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const { date, time } = formatTimestamp(item.timestamp);
                const loc = item.location || ({} as PredictionHistorySummary["location"]);
                const crop = item.top_crop || ({} as PredictionHistorySummary["top_crop"]);
                const inp = item.inputs;
                const isActive = activeHistoryId === item.id;
                const isOpening = openingId === item.id;
                const isDeleting = deletingId === item.id;

                return (
                  <tr
                    key={item.id}
                    className={`border-b border-[#E2DED5] last:border-b-0 transition-colors ${
                      isActive ? "bg-[#ECF5EF]/55" : "hover:bg-[#F4F2EC]/60"
                    }`}
                  >
                    {/* Timestamp */}
                    <td className="px-5 py-3.5 align-middle font-mono text-[11px] tabular-nums">
                      <div className="font-medium text-[#1C1917]">{date}</div>
                      <div className="text-[10px] text-[#8C867B]">{time}</div>
                    </td>

                    {/* Location */}
                    <td className="px-4 py-3.5 align-middle">
                      <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#0F241C]">
                        <span>{loc.district}</span>
                        {isActive && (
                          <span className="rounded-[3px] bg-[#15803D] px-1.5 py-px font-mono text-[9px] font-medium uppercase tracking-[0.08em] text-white">
                            Open
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-[#6B665D] tabular-nums">
                        <span>{loc.state}</span>
                        {loc.pincode && (
                          <>
                            <span className="text-[#CEC8BC]">·</span>
                            <span>{loc.pincode}</span>
                          </>
                        )}
                      </div>
                    </td>

                    {/* Season & Area */}
                    <td className="px-4 py-3.5 align-middle">
                      <span className="inline-block rounded-[4px] border border-[#E2DED5] bg-[#F4F2EC] px-2 py-0.5 font-mono text-[10px] font-medium text-[#0F241C]">
                        {loc.season}
                      </span>
                      <div className="mt-1 font-mono text-[10.5px] text-[#6B665D] tabular-nums">
                        {formatNumber(loc.area_ha, 2)} ha
                      </div>
                    </td>

                    {/* Input Snapshot */}
                    <td className="px-4 py-3.5 align-middle font-mono text-[11px] text-[#1C1917] tabular-nums">
                      {inp ? (
                        <div className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#E2DED5] bg-[#F4F2EC]/60 px-2 py-1">
                          <span title="Nitrogen (kg/ha)">{formatNumber(inp.N, 0)}</span>
                          <span className="text-[#CEC8BC]">/</span>
                          <span title="Phosphorus (kg/ha)">{formatNumber(inp.P, 0)}</span>
                          <span className="text-[#CEC8BC]">/</span>
                          <span title="Potassium (kg/ha)">{formatNumber(inp.K, 0)}</span>
                          <span className="text-[#CEC8BC]">/</span>
                          <span title="Soil pH" className="text-[#0F241C] font-semibold">
                            {formatNumber(inp.pH, 1)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[#8C867B]">—</span>
                      )}
                    </td>

                    {/* Winning Crop */}
                    <td className="px-4 py-3.5 align-middle">
                      <div className="font-editorial text-[24px] leading-none text-[#0F241C]">
                        {crop.name || "—"}
                      </div>
                      {crop.suitability_pct !== null && crop.suitability_pct !== undefined && (
                        <div className="mt-1 font-mono text-[10px] text-[#6B665D] tabular-nums">
                          {formatNumber(crop.suitability_pct, 1)}% suit.
                          {crop.roi_pct !== null && crop.roi_pct !== undefined && (
                            <span
                              className={`ml-1.5 font-semibold ${
                                crop.roi_pct >= 0 ? "text-[#15803D]" : "text-[#C2410C]"
                              }`}
                            >
                              · {formatNumber(crop.roi_pct, 1)}% ROI
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Expected Yield */}
                    <td className="px-4 py-3.5 text-right align-middle font-mono text-[12px] font-medium text-[#1C1917] tabular-nums">
                      {crop.expected_yield_t_ha !== null && crop.expected_yield_t_ha !== undefined
                        ? `${formatNumber(crop.expected_yield_t_ha, 2)} t/ha`
                        : "—"}
                    </td>

                    {/* Projected Revenue */}
                    <td className="px-4 py-3.5 text-right align-middle font-mono tabular-nums">
                      <div
                        className={`text-[12.5px] font-semibold ${
                          crop.projected_revenue_inr_ha !== null &&
                          crop.projected_revenue_inr_ha !== undefined
                            ? "text-[#15803D]"
                            : "text-[#8C867B]"
                        }`}
                      >
                        {crop.projected_revenue_inr_ha !== null &&
                        crop.projected_revenue_inr_ha !== undefined
                          ? `${formatINR(crop.projected_revenue_inr_ha, 0)}/ha`
                          : t("common.unpriced")}
                      </div>
                      {crop.forecasted_price_inr_t !== null &&
                        crop.forecasted_price_inr_t !== undefined && (
                          <div className="mt-0.5 text-[10px] text-[#8C867B]">
                            @ {formatINR(crop.forecasted_price_inr_t, 0)}/t
                          </div>
                        )}
                    </td>

                    {/* Actions */}
                    <td className="px-5 py-3.5 text-right align-middle">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenReport(item.id)}
                          disabled={isOpening || isDeleting}
                          className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[4px] border border-[#0F241C] bg-[#0F241C] px-2.5 text-[11px] font-semibold text-white transition hover:bg-[#19382C] disabled:opacity-60"
                        >
                          {isOpening ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <ArrowUpRight className="h-3 w-3" />
                          )}
                          <span>{t("common.openReport")}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(item.id)}
                          disabled={isDeleting || isOpening}
                          aria-label={`${t("common.delete")} ${loc.district}, ${loc.state}`}
                          title={t("common.delete")}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] border border-[#E2DED5] bg-white text-[#6B665D] transition hover:border-[#C2410C]/40 hover:bg-[#FDF3E7] hover:text-[#C2410C] disabled:opacity-50"
                        >
                          {isDeleting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Footer count strip */}
      {history.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2DED5] bg-[#F4F2EC]/65 px-5 py-2 font-mono text-[10px] text-[#6B665D] tabular-nums">
          <span>
            {t("history.showing", { shown: filtered.length, total: history.length })}
          </span>
          <span className="uppercase tracking-[0.08em] text-[#8C867B]">
            {t("history.restoreHint")}
          </span>
        </div>
      )}
    </section>
  );
}
