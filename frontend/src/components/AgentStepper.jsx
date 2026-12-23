import { useState } from "react";
import { ChevronDown, ChevronRight, Terminal, CheckCircle2, Loader2 } from "lucide-react";
import { useLanguage } from "../lib/i18n";

const STAGES = [
  {
    nodeName: "eda_agent",
    code: "01",
    titleKey: "trace.stage1.title",
    tool: "run_agronomic_eda_tool",
    descKey: "trace.stage1.desc",
  },
  {
    nodeName: "suitability_agent",
    code: "02",
    titleKey: "trace.stage2.title",
    tool: "predict_crop_suitability_tool",
    descKey: "trace.stage2.desc",
  },
  {
    nodeName: "yield_agent",
    code: "03",
    titleKey: "trace.stage3.title",
    tool: "predict_crop_yield_tool",
    descKey: "trace.stage3.desc",
  },
  {
    nodeName: "market_roi_agent",
    code: "04",
    titleKey: "trace.stage4.title",
    tool: "forecast_market_roi_tool",
    descKey: "trace.stage4.desc",
  },
];

function getToolSnippet(nodeName, analysis) {
  if (!analysis) return null;
  if (nodeName === "eda_agent") {
    return {
      overall_status: analysis.eda?.outlier_report?.overall_status,
      outlier_features: analysis.eda?.outlier_report?.outlier_features,
      deficient_features: analysis.eda?.outlier_report?.deficient_features,
      excessive_features: analysis.eda?.outlier_report?.excessive_features,
      constraints: analysis.eda?.constraints,
    };
  }
  if (nodeName === "suitability_agent") {
    return {
      model: analysis.suitability?.model_name,
      cv_metrics: analysis.suitability?.cv_metrics,
      recommendations: analysis.suitability?.recommendations?.map((r) => ({
        rank: r.rank,
        crop: r.display_name,
        confidence_pct: r.confidence_pct,
        price_history: r.has_price_history,
        top_driver: r.key_drivers?.[0]?.label,
      })),
    };
  }
  if (nodeName === "yield_agent") {
    return {
      model_metrics: analysis.yield_predictions?.model_metrics,
      predictions: analysis.yield_predictions?.predictions?.map((p) => ({
        crop: p.display_name,
        yield_t_ha: p.predicted_yield_t_ha,
        source: p.prediction_source,
        samples: p.historical_sample_count,
      })),
    };
  }
  if (nodeName === "market_roi_agent") {
    return {
      agronomic_winner: analysis.market_roi?.agronomic_winner_crop_id,
      economic_winner: analysis.market_roi?.economic_winner_crop_id,
      override: analysis.market_roi?.agronomic_vs_economic_override,
      comparison: analysis.market_roi?.comparison_table?.map((r) => ({
        crop: r.display_name,
        harvest_month: r.harvest_month,
        forecast_inr_t: r.forecast_price_inr_tonne,
        revenue_inr_ha: r.expected_revenue_inr_ha,
        net_profit_inr_ha: r.net_profit_inr_ha,
        roi_pct: r.roi_pct,
        model: r.price_model,
      })),
    };
  }
  return null;
}

export default function AgentStepper({ analysis, isRunning, activeStepIdx }) {
  const { t } = useLanguage();
  const [openNodes, setOpenNodes] = useState({ market_roi_agent: true });

  const traceByNode = {};
  (analysis?.agent_trace || []).forEach((item) => {
    traceByNode[item.node_name] = item;
  });

  const toggleNode = (nodeName) => {
    setOpenNodes((prev) => ({ ...prev, [nodeName]: !prev[nodeName] }));
  };

  return (
    <section className="border border-[#E2DED5] bg-[#FFFFFF]">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DED5] px-5 py-3">
        <div className="flex items-center gap-2">
          <Terminal className="h-3.5 w-3.5 text-[#0F241C]" />
          <div>
            <h2 className="text-[12.5px] font-semibold tracking-tight text-[#1C1917]">
              {t("trace.title")}
            </h2>
            <p className="text-[11px] text-[#6B665D]">
              {t("trace.subtitle")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 font-mono text-[10.5px] text-[#6B665D] tabular-nums">
          <span>
            {t("trace.mode")}{" "}
            <strong className="text-[#0F241C]">
              {analysis?.llm_mode === "gemini" ? "GEMINI GROUNDED" : "DETERMINISTIC"}
            </strong>
          </span>
          {analysis?.total_duration_ms !== undefined && !isRunning && (
            <span className="border-l border-[#E2DED5] pl-3">
              {t("trace.total")} <strong className="text-[#15803D]">{analysis.total_duration_ms.toFixed(1)} ms</strong>
            </span>
          )}
        </div>
      </div>

      {/* Vertical hairline observability timeline */}
      <div className="p-5 sm:p-6">
        <div className="relative space-y-0">
          {/* Vertical connector line */}
          <div className="absolute top-3 bottom-3 left-[11px] w-px bg-[#E2DED5]" />

          {STAGES.map((stage, idx) => {
            const trace = traceByNode[stage.nodeName];
            const isCompleted = !isRunning && Boolean(trace);
            const isCurrent = isRunning && activeStepIdx === idx;
            const isOpen = Boolean(openNodes[stage.nodeName] && isCompleted);

            return (
              <div key={stage.nodeName} className="relative pl-9 pb-5 last:pb-0">
                {/* Status dot */}
                <span
                  className={`absolute top-1 left-0 flex h-[23px] w-[23px] items-center justify-center rounded-full border bg-white ${
                    isCompleted
                      ? "border-[#15803D] text-[#15803D]"
                      : isCurrent
                      ? "border-[#D97706] text-[#D97706]"
                      : "border-[#CEC8BC] text-[#8C867B]"
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : isCurrent ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <span className="font-mono text-[9px] font-semibold">{stage.code}</span>
                  )}
                </span>

                <div className="border border-[#E2DED5] bg-[#F4F2EC]/45">
                  <button
                    type="button"
                    disabled={!isCompleted}
                    onClick={() => toggleNode(stage.nodeName)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left transition hover:bg-[#F4F2EC] disabled:cursor-default"
                  >
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="font-mono text-[10px] font-semibold text-[#6B665D]">
                        [{stage.code}]
                      </span>
                      <span className="text-[13px] font-semibold text-[#1C1917]">
                        {t(stage.titleKey)}
                      </span>
                      <code className="font-mono text-[10.5px] text-[#6B665D]">
                        {stage.tool}()
                      </code>
                    </div>

                    <div className="flex items-center gap-3 font-mono text-[10.5px] tabular-nums">
                      {isCompleted && trace?.duration_ms !== undefined && (
                        <span className="text-[#15803D]">{trace.duration_ms.toFixed(1)} ms</span>
                      )}
                      {isCurrent && <span className="text-[#D97706]">{t("trace.executing")}</span>}
                      {isCompleted && (
                        isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5 text-[#6B665D]" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-[#6B665D]" />
                        )
                      )}
                    </div>
                  </button>

                  {!isOpen && (
                    <div className="border-t border-[#E2DED5]/70 px-4 py-1.5 text-[11px] text-[#6B665D]">
                      {t(stage.descKey)}
                    </div>
                  )}

                  {isOpen && trace && (
                    <div className="border-t border-[#E2DED5] bg-[#FFFFFF] p-4">
                      <p className="mb-3 text-[12.5px] leading-relaxed text-[#1C1917]">
                        {trace.summary}
                      </p>

                      {trace.highlights?.length > 0 && (
                        <div className="mb-3 flex flex-wrap gap-1.5">
                          {trace.highlights.map((h, i) => (
                            <span
                              key={i}
                              className="rounded-[3px] border border-[#E2DED5] bg-[#F4F2EC] px-2 py-0.5 font-mono text-[10px] text-[#1C1917] tabular-nums"
                            >
                              {h}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="mb-1 font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#6B665D]">
                        {t("trace.toolJson")}
                      </div>
                      <pre className="agri-scroll max-h-64 overflow-auto rounded-[4px] border border-[#0F241C]/20 bg-[#0F241C] p-3 font-mono text-[10.5px] leading-relaxed text-[#E2ECE7] tabular-nums">
                        {JSON.stringify(getToolSnippet(stage.nodeName, analysis), null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Actionable Executive Brief */}
      {analysis?.executive_summary && (
        <div className="border-t border-[#E2DED5] bg-[#F4F2EC]/70 px-5 py-4 sm:px-6">
          <div className="mb-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#0F241C]">
            {t("trace.brief")}
          </div>
          <pre className="whitespace-pre-wrap font-sans text-[12.5px] leading-relaxed text-[#1C1917]">
            {analysis.executive_summary}
          </pre>
        </div>
      )}
    </section>
  );
}
