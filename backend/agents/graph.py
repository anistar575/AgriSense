"""
AgriSense Phase 4: LangGraph 4-Agent Decision Workflow.

Sequential 4-node StateGraph:
  START -> eda_agent -> suitability_agent -> yield_agent -> market_roi_agent -> END

Strict Grounding Rule:
  Every numeric value originates verbatim from the deterministic Python tools
  in `backend/agents/tools.py`. If `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) is
  configured in `.env`, Gemini polishes concise narratives strictly grounded
  in the tool JSON payload; otherwise, the workflow uses deterministic
  rule-based synthesis seamlessly with zero LLM dependency.
"""

from __future__ import annotations

import json
import logging
import os
import time
from pathlib import Path
from typing import Any, TypedDict

from dotenv import load_dotenv
from langgraph.graph import END, START, StateGraph

from backend.agents.tools import (
    forecast_market_roi_tool,
    predict_crop_suitability_tool,
    predict_crop_yield_tool,
    run_agronomic_eda_tool,
)

load_dotenv(Path(__file__).resolve().parents[2] / ".env")

logger = logging.getLogger("agrisense.graph")


class AgriSenseState(TypedDict, total=False):
    # Inputs
    state: str
    district: str
    season: str
    area_ha: float
    soil_inputs: dict[str, float]
    top_k: int

    # Deterministic tool outputs
    eda_result: dict[str, Any]
    suitability_result: dict[str, Any]
    yield_result: dict[str, Any]
    market_roi_result: dict[str, Any]

    # Agent narratives & final brief
    eda_narrative: str
    suitability_narrative: str
    yield_narrative: str
    market_roi_narrative: str
    executive_summary: str

    # Telemetry
    agent_trace: list[dict[str, Any]]
    llm_mode: str
    errors: list[str]


def _get_gemini_api_key() -> str | None:
    for var in ("GEMINI_API_KEY", "GOOGLE_API_KEY"):
        val = (os.getenv(var) or "").strip()
        if val and "your_google_gemini_api_key" not in val.lower():
            return val
    return None


def _synthesize_narrative(
    agent_label: str,
    system_instruction: str,
    payload: dict[str, Any],
    fallback_text: str,
) -> tuple[str, str]:
    """
    Optionally rewrite a strictly grounded narrative via Gemini if configured;
    always fall back to deterministic rule-based synthesis if no valid key is
    present or if the external call fails.
    """
    api_key = _get_gemini_api_key()
    if not api_key:
        return fallback_text, "deterministic_fallback"

    try:
        from langchain_core.messages import HumanMessage, SystemMessage
        from langchain_google_genai import ChatGoogleGenerativeAI

        llm = ChatGoogleGenerativeAI(
            model="gemini-2.5-flash",
            temperature=0.1,
            google_api_key=api_key,
            max_retries=1,
            timeout=20,
        )
        messages = [
            SystemMessage(
                content=(
                    f"{system_instruction}\n"
                    "STRICT GROUNDING RULE: Copy every number verbatim from the JSON data. "
                    "Do NOT invent, estimate, or alter any metric, currency value, or percentage. "
                    "Keep the tone clear, concise, and practical for an Indian farmer or agronomist "
                    "(max 4 sentences)."
                )
            ),
            HumanMessage(
                content=(
                    f"Agent: {agent_label}\n"
                    f"Tool Output JSON:\n{json.dumps(payload, indent=2, default=str)}"
                )
            ),
        ]
        response = llm.invoke(messages)
        content = getattr(response, "content", "")
        if isinstance(content, list):
            text = " ".join(
                part.get("text", "") if isinstance(part, dict) else str(part)
                for part in content
            ).strip()
        else:
            text = str(content).strip()
        if text:
            return text, "gemini"
    except Exception as exc:
        logger.warning("Gemini synthesis failed for %s (%s); using deterministic fallback.", agent_label, exc)

    return fallback_text, "deterministic_fallback"


def _eda_fallback_text(eda: dict[str, Any]) -> str:
    rep = eda["outlier_report"]
    status = rep["overall_status"]
    n_outliers = rep["outlier_count"]
    flagged = rep["flagged_features"]
    optimal = rep["optimal_features"]

    if status == "optimal":
        return (
            f"All {len(optimal)} measured soil and climate parameters fall inside the global optimal "
            f"interquartile range across {rep['reference_sample_count']:,} reference records, "
            "with zero statistical outliers detected."
        )

    parts = [
        f"Agronomic diagnostics flagged {len(flagged)} of {len(rep['features'])} parameters "
        f"({n_outliers} statistical IQR outlier{'s' if n_outliers != 1 else ''}) against "
        f"{rep['reference_sample_count']:,} reference samples."
    ]
    if rep["outlier_features"]:
        details = "; ".join(rep["features"][f]["message"] for f in rep["outlier_features"])
        parts.append(f"Critical outliers: {details}")
    if rep["deficient_features"] or rep["excessive_features"]:
        sub_list = []
        if rep["deficient_features"]:
            sub_list.append(f"below Q1: {', '.join(rep['deficient_features'])}")
        if rep["excessive_features"]:
            sub_list.append(f"above Q3: {', '.join(rep['excessive_features'])}")
        parts.append(f"Watchlist ({'; '.join(sub_list)}). Soil correction is recommended before sowing.")
    return " ".join(parts)


def _suitability_fallback_text(suit: dict[str, Any]) -> str:
    recs = suit["recommendations"]
    if not recs:
        return "No crop suitability recommendations could be generated."
    top = recs[0]
    top_drivers = ", ".join(
        f"{d['label']} ({d['value']} {d['unit']} vs ideal {d['crop_ideal_range']})"
        for d in top["key_drivers"][:2]
    )
    others = ", ".join(
        f"{r['display_name']} ({r['confidence_pct']:.2f}%)"
        for r in recs[1:]
    )
    cv = suit["cv_metrics"]
    text = (
        f"Top agronomic match: {top['display_name']} at {top['confidence_pct']:.2f}% suitability "
        f"({suit['model_name']}, 5-fold CV Macro F1={cv['macro_f1']:.4f}, Top-3 Acc={cv['top_3_accuracy']:.4f}), "
        f"driven primarily by {top_drivers}."
    )
    if others:
        text += f" Runner-up matches: {others}."
    return text


def _yield_fallback_text(yld: dict[str, Any]) -> str:
    preds = yld["predictions"]
    m = yld["model_metrics"]
    core = m.get("core_14_crops_holdout", {})
    overall = m.get("overall_holdout", {})

    lines = [
        f"{p['display_name']}: {p['predicted_yield_t_ha']:.2f} t/ha "
        f"({p['prediction_source']}, n={p['historical_sample_count']})"
        for p in preds
    ]
    return (
        f"Expected {yld['season']} yields in {yld['district']}, {yld['state']}: "
        + "; ".join(lines)
        + f". Model validation ({m.get('model_name', 'xgboost')}): overall holdout "
        f"R²={overall.get('r2', 0):.4f}, RMSE={overall.get('rmse_t_ha', 0):.4f} t/ha; "
        f"core 14 crops R²={core.get('r2', 0):.4f}, MAE={core.get('mae_t_ha', 0):.4f} t/ha."
    )


def _market_roi_fallback_text(
    roi: dict[str, Any], state: str, district: str, season: str
) -> tuple[str, str]:
    table = roi["comparison_table"]
    priced = [r for r in table if r["price_available"]]
    if not priced:
        narrative = (
            f"None of the top-{len(table)} agronomic crops currently have Agmarknet mandi price "
            f"series in the processed dataset for {state} ({season}). Review the agronomic "
            "suitability and yield predictions directly before selecting a crop."
        )
        summary = (
            f"Decision Brief for {district}, {state} ({season}): {narrative} "
            f"Cultivation benchmarks are shown for planning only."
        )
        return narrative, summary

    best = sorted(priced, key=lambda r: (r["roi_pct"], r["net_profit_inr_ha"]), reverse=True)[0]
    area = roi["area_ha"]
    parts = [
        f"Top economic recommendation: {best['display_name']} — forecasted {best['harvest_month']} "
        f"mandi price ₹{best['forecast_price_inr_tonne']:,.2f}/t "
        f"(95% CI: ₹{best['confidence_interval_95']['low']:,.0f}–₹{best['confidence_interval_95']['high']:,.0f}/t, "
        f"annualized volatility {best['volatility_pct']:.1f}%). "
        f"At {best['predicted_yield_t_ha']:.2f} t/ha, expected revenue is "
        f"₹{best['expected_revenue_inr_ha']:,.0f}/ha with estimated net profit "
        f"₹{best['net_profit_inr_ha']:,.0f}/ha ({best['roi_pct']:.1f}% ROI after "
        f"₹{best['cultivation_cost_inr_ha']:,.0f}/ha indicative cultivation cost; "
        f"₹{best['total_net_profit_inr']:,.0f} total across {area:g} ha)."
    ]
    if best.get("latest_msp_inr_tonne"):
        parts.append(
            f"Forecast sits {best['price_vs_msp_pct']:+.1f}% relative to the latest MSP "
            f"(₹{best['latest_msp_inr_tonne']:,.0f}/t)."
        )
    if roi.get("override_callout"):
        parts.append(roi["override_callout"])

    narrative = " ".join(parts)

    summary_lines = [
        f"AgriSense Decision Brief — {district}, {state} ({season}, {area:g} ha):",
        f"• Recommended Crop (by ROI): {best['display_name']} ({best['roi_pct']:.1f}% ROI, "
        f"₹{best['net_profit_inr_ha']:,.0f}/ha net profit, ₹{best['total_net_profit_inr']:,.0f} total).",
        f"• Expected Harvest Revenue: ₹{best['expected_revenue_inr_ha']:,.0f}/ha "
        f"({best['predicted_yield_t_ha']:.2f} t/ha × ₹{best['forecast_price_inr_tonne']:,.0f}/t in {best['harvest_month']}).",
        f"• Break-even Mandi Price: ₹{best['break_even_price_inr_tonne']:,.0f}/t "
        f"(volatility {best['volatility_pct']:.1f}%).",
    ]
    if roi.get("override_callout"):
        summary_lines.append(f"• Key Trade-off: {roi['override_callout']}")
    return narrative, "\n".join(summary_lines)


def _eda_node(state: AgriSenseState) -> dict[str, Any]:
    t0 = time.perf_counter()
    eda = run_agronomic_eda_tool(state["soil_inputs"])
    fallback = _eda_fallback_text(eda)
    narrative, mode = _synthesize_narrative(
        agent_label="EDA & Soil Diagnostics Agent",
        system_instruction="Summarize soil/climate IQR outlier checks and practical field constraints.",
        payload={"outlier_report": eda["outlier_report"], "constraints": eda["constraints"]},
        fallback_text=fallback,
    )
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    trace = list(state.get("agent_trace", []))
    rep = eda["outlier_report"]
    trace.append(
        {
            "agent": "Agronomic EDA Agent",
            "node_name": "eda_agent",
            "status": "completed",
            "duration_ms": elapsed_ms,
            "llm_mode": mode,
            "summary": narrative,
            "highlights": [
                f"Overall Status: {rep['overall_status']}",
                f"Outliers Detected: {rep['outlier_count']} ({', '.join(rep['outlier_features']) or 'none'})",
                f"Optimal Features: {len(rep['optimal_features'])} / {len(rep['features'])}",
            ],
        }
    )
    return {
        "eda_result": eda,
        "eda_narrative": narrative,
        "agent_trace": trace,
        "llm_mode": mode,
    }


def _suitability_node(state: AgriSenseState) -> dict[str, Any]:
    t0 = time.perf_counter()
    top_k = int(state.get("top_k", 3))
    suit = predict_crop_suitability_tool(state["soil_inputs"], top_k=top_k)
    fallback = _suitability_fallback_text(suit)
    narrative, mode = _synthesize_narrative(
        agent_label="Crop Suitability Agent",
        system_instruction="Explain why the top 3 crops fit the soil and weather profile based on key drivers.",
        payload={
            "model_name": suit["model_name"],
            "cv_metrics": suit["cv_metrics"],
            "recommendations": suit["recommendations"],
        },
        fallback_text=fallback,
    )
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    trace = list(state.get("agent_trace", []))
    trace.append(
        {
            "agent": "Crop Suitability Agent",
            "node_name": "suitability_agent",
            "status": "completed",
            "duration_ms": elapsed_ms,
            "llm_mode": mode,
            "summary": narrative,
            "highlights": [
                f"#{r['rank']} {r['display_name']}: {r['confidence_pct']:.2f}%"
                for r in suit["recommendations"]
            ],
        }
    )
    return {
        "suitability_result": suit,
        "suitability_narrative": narrative,
        "agent_trace": trace,
        "llm_mode": mode if state.get("llm_mode") == "gemini" or mode == "gemini" else "deterministic_fallback",
    }


def _yield_node(state: AgriSenseState) -> dict[str, Any]:
    t0 = time.perf_counter()
    soil = state["soil_inputs"]
    candidates = state["suitability_result"]["recommendations"]
    yld = predict_crop_yield_tool(
        state=state["state"],
        district=state["district"],
        season=state["season"],
        candidates=candidates,
        rainfall=soil.get("rainfall"),
        temperature=soil.get("temperature"),
    )
    fallback = _yield_fallback_text(yld)
    narrative, mode = _synthesize_narrative(
        agent_label="Yield Prediction Agent",
        system_instruction="Report predicted yields (t/ha), historical fallback status, and honest RMSE/R² metrics.",
        payload=yld,
        fallback_text=fallback,
    )
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    trace = list(state.get("agent_trace", []))
    overall = yld["model_metrics"].get("overall_holdout", {})
    trace.append(
        {
            "agent": "Yield Prediction Agent",
            "node_name": "yield_agent",
            "status": "completed",
            "duration_ms": elapsed_ms,
            "llm_mode": mode,
            "summary": narrative,
            "highlights": [
                f"{p['display_name']}: {p['predicted_yield_t_ha']:.2f} t/ha [{p['prediction_source']}]"
                for p in yld["predictions"]
            ]
            + [f"Holdout R²={overall.get('r2', 0):.4f}, RMSE={overall.get('rmse_t_ha', 0):.4f} t/ha"],
        }
    )
    return {
        "yield_result": yld,
        "yield_narrative": narrative,
        "agent_trace": trace,
        "llm_mode": mode if state.get("llm_mode") == "gemini" or mode == "gemini" else "deterministic_fallback",
    }


def _market_roi_node(state: AgriSenseState) -> dict[str, Any]:
    t0 = time.perf_counter()
    roi = forecast_market_roi_tool(
        state=state["state"],
        season=state["season"],
        yield_predictions=state["yield_result"]["predictions"],
        area_ha=float(state.get("area_ha", 1.0)),
    )
    fallback_narrative, fallback_summary = _market_roi_fallback_text(
        roi, state["state"], state["district"], state["season"]
    )
    # Trim bulky chart arrays before sending to optional LLM
    compact_table = [
        {k: v for k, v in r.items() if k not in ("historical_12m", "forecast_trajectory")}
        for r in roi["comparison_table"]
    ]
    narrative, mode = _synthesize_narrative(
        agent_label="Market & ROI Decision Agent",
        system_instruction=(
            "Deliver an actionable harvest-month price, revenue, profit, and ROI comparison brief. "
            "If a #2 or #3 agronomic crop outperforms #1 financially, highlight that clearly."
        ),
        payload={
            "state": state["state"],
            "district": state["district"],
            "season": state["season"],
            "area_ha": roi["area_ha"],
            "override_callout": roi["override_callout"],
            "comparison_table": compact_table,
        },
        fallback_text=fallback_narrative,
    )
    exec_summary = fallback_summary if mode == "deterministic_fallback" else (
        f"{fallback_summary.splitlines()[0]}\n{narrative}"
    )
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    trace = list(state.get("agent_trace", []))
    highlights = []
    if roi.get("economic_winner_crop_id"):
        winner = next(r for r in roi["comparison_table"] if r["crop_id"] == roi["economic_winner_crop_id"])
        highlights.append(
            f"Top ROI Crop: {winner['display_name']} ({winner['roi_pct']:.1f}% ROI, ₹{winner['net_profit_inr_ha']:,.0f}/ha)"
        )
    if roi.get("agronomic_vs_economic_override"):
        highlights.append("Economic Override: Lower agronomic rank beat #1 on ROI")
    highlights.append(f"Crops with price forecasts: {roi['priced_crop_count']} / {len(roi['comparison_table'])}")

    trace.append(
        {
            "agent": "Market & ROI Decision Agent",
            "node_name": "market_roi_agent",
            "status": "completed",
            "duration_ms": elapsed_ms,
            "llm_mode": mode,
            "summary": narrative,
            "highlights": highlights,
        }
    )
    return {
        "market_roi_result": roi,
        "market_roi_narrative": narrative,
        "executive_summary": exec_summary,
        "agent_trace": trace,
        "llm_mode": mode if state.get("llm_mode") == "gemini" or mode == "gemini" else "deterministic_fallback",
    }


def build_agrisense_graph():
    """Compile the sequential 4-agent LangGraph workflow."""
    graph = StateGraph(AgriSenseState)
    graph.add_node("eda_agent", _eda_node)
    graph.add_node("suitability_agent", _suitability_node)
    graph.add_node("yield_agent", _yield_node)
    graph.add_node("market_roi_agent", _market_roi_node)

    graph.add_edge(START, "eda_agent")
    graph.add_edge("eda_agent", "suitability_agent")
    graph.add_edge("suitability_agent", "yield_agent")
    graph.add_edge("yield_agent", "market_roi_agent")
    graph.add_edge("market_roi_agent", END)

    return graph.compile()


agrisense_graph = build_agrisense_graph()


def run_agrisense_analysis(
    state: str,
    district: str,
    season: str,
    soil_inputs: dict[str, float],
    area_ha: float = 1.0,
    top_k: int = 3,
) -> dict[str, Any]:
    """Execute the full 4-agent AgriSense analysis and return API-ready telemetry."""
    t_start = time.perf_counter()
    initial_state: AgriSenseState = {
        "state": str(state).strip(),
        "district": str(district).strip(),
        "season": str(season).strip(),
        "area_ha": max(0.01, float(area_ha)),
        "soil_inputs": {k: float(v) for k, v in soil_inputs.items()},
        "top_k": max(1, min(5, int(top_k))),
        "agent_trace": [],
        "errors": [],
    }
    final_state = agrisense_graph.invoke(initial_state)
    total_ms = round((time.perf_counter() - t_start) * 1000.0, 2)

    return {
        "request": {
            "state": initial_state["state"],
            "district": initial_state["district"],
            "season": initial_state["season"],
            "area_ha": initial_state["area_ha"],
            "top_k": initial_state["top_k"],
            "soil_inputs": initial_state["soil_inputs"],
        },
        "llm_mode": final_state.get("llm_mode", "deterministic_fallback"),
        "total_duration_ms": total_ms,
        "agent_trace": final_state.get("agent_trace", []),
        "eda": {
            **final_state["eda_result"],
            "narrative": final_state.get("eda_narrative", ""),
        },
        "suitability": {
            **final_state["suitability_result"],
            "narrative": final_state.get("suitability_narrative", ""),
        },
        "yield_predictions": {
            **final_state["yield_result"],
            "narrative": final_state.get("yield_narrative", ""),
        },
        "market_roi": {
            **final_state["market_roi_result"],
            "narrative": final_state.get("market_roi_narrative", ""),
        },
        "executive_summary": final_state.get("executive_summary", ""),
    }
