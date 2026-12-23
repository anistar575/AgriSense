import { motion } from "framer-motion";
import { Menu, X, Loader2, Play, Crosshair } from "lucide-react";
import { LANGUAGE_OPTIONS, useLanguage } from "../lib/i18n";

const TABS = [
  { id: "overview", labelKey: "nav.overview" },
  { id: "map", labelKey: "nav.map" },
  { id: "diagnostics", labelKey: "nav.diagnostics" },
  { id: "trace", labelKey: "nav.trace" },
  { id: "history", labelKey: "nav.history" },
  { id: "about", labelKey: "nav.about" },
];

export default function Header({
  health,
  activeTab,
  onSelectTab,
  activeCoords,
  activePincode,
  isRunning,
  onRun,
  hasPendingChanges = false,
  mobileDrawerOpen,
  onToggleMobileDrawer,
  savedCount,
  outlierCount,
  historyCount = 0,
}) {
  const { lang, setLang, t } = useLanguage();
  const isHealthy = health?.status === "ok";

  return (
    <header className="sticky top-0 z-30 border-b border-[#E2DED5] bg-[#FFFFFF]/95 backdrop-blur-md">
      <div className="flex h-14 items-center justify-between gap-3 px-4 lg:px-6">
        {/* Left: Wordmark + live pulse dot */}
        <div className="flex shrink-0 items-center gap-3">
          <button
            type="button"
            onClick={onToggleMobileDrawer}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E2DED5] bg-[#F4F2EC] text-[#0F241C] transition hover:bg-[#ECE9E1] lg:hidden"
            aria-label="Toggle parameter dock"
          >
            {mobileDrawerOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab("overview")}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-[5px] bg-[#0F241C] text-[#F4F2EC]">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M12 21V9" strokeLinecap="round" />
                <path d="M12 13C12 9 15 6 20 6C20 11 17 14 12 13Z" strokeLinejoin="round" />
                <path d="M12 16C12 12.5 9.5 10 5 10C5 14 7.5 16.5 12 16Z" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-semibold tracking-[-0.02em] text-[#0F241C]">
                AgriSense
              </span>
              <span
                className="relative flex h-2 w-2"
                title={isHealthy ? "Backend API live" : "Connecting to backend API"}
              >
                {isHealthy && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#15803D] opacity-60" />
                )}
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    isHealthy ? "bg-[#15803D]" : "bg-[#D97706]"
                  }`}
                />
              </span>
              <span className="hidden font-mono text-[10px] uppercase tracking-[0.12em] text-[#6B665D] xl:inline">
                {isHealthy ? t("nav.live") : t("nav.init")}
              </span>
            </div>
          </button>
        </div>

        {/* Center: Quick-switch segmented tabs with animated layoutId underline */}
        <nav
          aria-label="Workstation views"
          className="hidden h-full items-stretch gap-1 md:flex"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            const badge =
              tab.id === "map" && savedCount > 0
                ? savedCount
                : tab.id === "diagnostics" && outlierCount > 0
                ? outlierCount
                : tab.id === "history" && historyCount > 0
                ? historyCount
                : null;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`relative flex items-center gap-1.5 whitespace-nowrap px-3 text-[12.5px] font-medium transition-colors ${
                  active ? "text-[#0F241C]" : "text-[#6B665D] hover:text-[#1C1917]"
                }`}
              >
                <span>{t(tab.labelKey)}</span>
                {badge !== null && (
                  <span
                    className={`rounded-[3px] px-1 py-px font-mono text-[10px] leading-none tabular-nums ${
                      tab.id === "diagnostics"
                        ? "text-[#C2410C]"
                        : tab.id === "history"
                        ? "bg-[#ECE9E1] text-[#0F241C]"
                        : "text-[#15803D]"
                    }`}
                  >
                    {badge}
                  </span>
                )}
                {active && (
                  <motion.span
                    layoutId="activeNavUnderline"
                    transition={{ type: "spring", stiffness: 520, damping: 38 }}
                    className="absolute right-1.5 bottom-0 left-1.5 h-[2px] bg-[#0F241C]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Active coordinate badge + Language Switcher + Run Analysis */}
        <div className="flex shrink-0 items-center gap-2">
          {activeCoords && (
            <button
              type="button"
              onClick={() => onSelectTab("map")}
              title={t("nav.map")}
              className="hidden items-center gap-1.5 whitespace-nowrap rounded-md border border-[#E2DED5] bg-[#F4F2EC] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[#1C1917] tabular-nums transition hover:border-[#0F241C]/40 xl:inline-flex"
            >
              <Crosshair className="h-3 w-3 text-[#6B665D]" />
              <span>
                {activeCoords.lat.toFixed(2)}°N, {activeCoords.lng.toFixed(2)}°E
              </span>
              {activePincode && (
                <span className="border-l border-[#CEC8BC] pl-1.5 text-[#6B665D]">
                  {activePincode}
                </span>
              )}
            </button>
          )}

          {/* Segmented Language Switcher */}
          <div
            role="group"
            aria-label={t("nav.langLabel")}
            className="inline-flex h-8 shrink-0 items-center overflow-hidden rounded-md border border-[#E2DED5] bg-[#F4F2EC]"
          >
            {LANGUAGE_OPTIONS.map((opt, idx) => {
              const active = lang === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLang(opt.code)}
                  aria-pressed={active}
                  title={opt.nativeLabel}
                  className={`h-full whitespace-nowrap px-2 text-[11px] font-semibold transition ${
                    idx > 0 ? "border-l border-[#E2DED5]" : ""
                  } ${
                    active
                      ? "bg-[#0F241C] text-[#F4F2EC]"
                      : "text-[#6B665D] hover:bg-[#ECE9E1] hover:text-[#0F241C]"
                  }`}
                >
                  {opt.shortLabel}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onRun}
            disabled={isRunning}
            title={
              hasPendingChanges
                ? t("console.pendingUpdated")
                : t("nav.runAnalysis")
            }
            className="relative inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#0F241C] px-3.5 text-[12px] font-semibold text-white transition hover:bg-[#19382C] disabled:cursor-not-allowed disabled:opacity-65"
          >
            {isRunning ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{t("nav.analyzing")}</span>
              </>
            ) : (
              <>
                <Play className="h-3 w-3 fill-current" />
                <span>{t("nav.runAnalysis")}</span>
                {hasPendingChanges && (
                  <span
                    className="ml-0.5 h-2 w-2 rounded-full bg-[#F59E0B] ring-2 ring-[#0F241C]"
                    aria-label={t("console.pendingUpdated")}
                  />
                )}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Compact mobile tab strip */}
      <nav
        aria-label="Mobile workstation views"
        className="flex overflow-x-auto border-t border-[#E2DED5] bg-[#F4F2EC] md:hidden"
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`relative flex-1 whitespace-nowrap px-2 py-2 text-[11px] font-medium transition ${
                active ? "text-[#0F241C]" : "text-[#6B665D]"
              }`}
            >
              {t(tab.labelKey)}
              {tab.id === "history" && historyCount > 0 && (
                <span className="ml-1 font-mono text-[9.5px] text-[#6B665D] tabular-nums">
                  {historyCount}
                </span>
              )}
              {active && (
                <motion.span
                  layoutId="activeMobileNavUnderline"
                  className="absolute right-0 bottom-0 left-0 h-[2px] bg-[#0F241C]"
                />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
