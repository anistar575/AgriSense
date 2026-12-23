import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type LanguageCode = "en" | "hi" | "te";

export const LANGUAGE_STORAGE_KEY = "agrisense_lang";

export const LANGUAGE_OPTIONS: Array<{
  code: LanguageCode;
  shortLabel: string;
  nativeLabel: string;
}> = [
  { code: "en", shortLabel: "EN", nativeLabel: "English" },
  { code: "hi", shortLabel: "हि", nativeLabel: "हिन्दी" },
  { code: "te", shortLabel: "తె", nativeLabel: "తెలుగు" },
];

const EN = {
  // Navigation & Top Bar
  "nav.overview": "Overview & ROI",
  "nav.map": "Map & Plots",
  "nav.diagnostics": "Soil & Diagnostics",
  "nav.trace": "Agent Trace",
  "nav.history": "History",
  "nav.about": "About",
  "nav.runAnalysis": "Run Analysis",
  "nav.analyzing": "Analyzing…",
  "nav.live": "LIVE",
  "nav.init": "INIT",
  "nav.langLabel": "Language",

  // Common Actions & Status
  "common.loading": "Loading...",
  "common.retry": "Retry",
  "common.delete": "Delete",
  "common.remove": "Remove",
  "common.cancel": "Cancel",
  "common.confirm": "Confirm",
  "common.search": "Search",
  "common.locate": "Locate",
  "common.clearAll": "Clear All",
  "common.openReport": "Open Report",
  "common.savePlot": "Save This Plot",
  "common.loadPlot": "Load Plot",
  "common.loaded": "Loaded",
  "common.unpriced": "Unpriced",

  // Parameter Console (InputWorkbench)
  "console.title": "Parameter Console",
  "console.mandiActive": "● MANDI ACTIVE",
  "console.natlFallback": "○ NATL. FALLBACK",
  "console.savedPlots": "Saved Plots ({count})",
  "console.noSavedPlots": "No saved plots yet — save one from Map & Plots.",
  "console.selectSavedPlot": "Select a saved plot…",
  "console.geographyCycle": "Geography & Cycle",
  "console.state": "State / UT",
  "console.district": "District",
  "console.pincode": "Pincode",
  "console.areaHa": "Farm Area (ha)",
  "console.acresCultivation": "{acres} acres cultivation",
  "console.season": "Season",
  "console.season.Kharif": "Kharif",
  "console.season.Rabi": "Rabi",
  "console.season.Summer": "Summer",
  "console.season.Whole Year": "Year",
  "console.soilChemistry": "Soil Chemistry",
  "console.climateProfile": "Climate Profile",
  "console.iqrOpt": "━ IQR OPT",
  "console.pendingUpdated": "Parameters updated — click Run Analysis to predict",
  "console.pendingReady": "Location / inputs ready — click Run Analysis to predict",
  "console.runningPipeline": "Running Pipeline…",
  "console.autoFilled": "Auto-filled from selected location (editable)",
  "console.loadedSavedPlot": 'Loaded saved plot "{label}" (editable)',

  // Soil & Climate Parameter Labels
  "param.N": "Nitrogen (N)",
  "param.P": "Phosphorus (P)",
  "param.K": "Potassium (K)",
  "param.ph": "Soil pH",
  "param.temperature": "Temperature",
  "param.humidity": "Humidity",
  "param.rainfall": "Rainfall",
  "status.OPT": "OPT",
  "status.LOW": "LOW",
  "status.HIGH": "HIGH",
  "status.OUT_LOW": "OUT↓",
  "status.OUT_HIGH": "OUT↑",
  "status.OPTIMAL": "OPTIMAL",
  "status.OUTLIER_LOW": "OUTLIER ↓",
  "status.OUTLIER_HIGH": "OUTLIER ↑",

  // Ready / Overview / Errors / Quick Strip
  "ready.eyebrow": "Ready for Analysis",
  "ready.title": "Configure your plot, then run prediction",
  "ready.desc":
    "Pick a field on the map, search an address or pincode, or adjust soil and climate sliders in the Parameter Console. No prediction runs until you explicitly click Run Analysis.",
  "ready.openMap": "Open Map & Plots",
  "ready.location": "Location",
  "ready.pincode": "Pincode",
  "ready.season": "Season",
  "ready.coordinates": "Coordinates",
  "ready.soil": "Soil (N/P/K/pH)",
  "ready.weather": "Weather",
  "error.pipelineTitle": "Pipeline Error",
  "strip.geospatial": "Geospatial",
  "strip.mapPlots": "Map & Saved Plots",
  "strip.agronomyEda": "Agronomy EDA",
  "strip.soilCorr": "Soil & Correlations",
  "strip.observability": "Observability",
  "strip.agentTrace": "4-Agent Execution Trace",
  "strip.archive": "Archive",
  "strip.history": "Prediction History",
  "strip.savedCount": "{count} saved",
  "strip.historyMeta": "{count} saved runs · Reopen anytime",

  // Hero ROI Banner
  "hero.economicOverride": "Economic Override",
  "hero.inspectReasoning": "Inspect reasoning",
  "hero.roiVerdict": "Recommended ROI Verdict",
  "hero.agroMatch": "Agronomic Match (Unpriced)",
  "hero.projectedRoi": "Projected ROI",
  "hero.agroRank": "Agronomic Rank",
  "hero.suitability": "suitability",
  "hero.harvestWindow": "Target harvest window",
  "hero.farmAllocation": "Farm allocation",
  "hero.formulaTitle": "Deterministic Revenue Formula",
  "hero.expectedYield": "Expected Yield",
  "hero.forecastedMandi": "Forecasted Mandi Price",
  "hero.projectedRevenue": "Projected Revenue",
  "hero.netProfitHa": "Net Profit / ha",
  "hero.cost": "Cost",
  "hero.totalArea": "Total ({area} ha)",
  "hero.gross": "Gross",
  "hero.breakEven": "Break-even Price",
  "hero.nonMsp": "Non-MSP crop",
  "hero.volatility": "Price Volatility",
  "hero.noPriceWarning":
    "No Agmarknet price history exists for the top recommended crops in this region.",

  // Charts & Top-3 Matrix
  "charts.matrixTitle": "Top 3 Suitable Crops — Comparison Matrix",
  "charts.matrixSub": "Ranked economics for {area} ha · {district}, {state}",
  "charts.colCrop": "Candidate Crop",
  "charts.colSuitability": "Suitability",
  "charts.colYield": "Yield (t/ha)",
  "charts.colPrice": "Harvest Price",
  "charts.colRevenue": "Revenue / ha",
  "charts.colCost": "Cost / ha",
  "charts.colProfit": "Net Profit / ha",
  "charts.colRoi": "ROI %",
  "charts.tradeoffTitle": "Suitability vs. Revenue Trade-off",
  "charts.tradeoffSub": "Classifier probability (%) against projected revenue (₹/ha)",
  "charts.fitPct": "Fit %",
  "charts.rev": "Rev.",
  "charts.priceChartTitle": "Mandi Price Trajectory & 95% Forecast Band",
  "charts.priceChartSubFallback": "Historical Agmarknet prices & forecast (₹/t)",
  "charts.forecastStart": "Forecast Start",
  "charts.noMandiTitle": "No Agmarknet Mandi Series Available",
  "charts.noMandiSub":
    "The top-3 agronomic matches lack price series in the processed Agmarknet dataset.",
  "charts.actual": "Actual",
  "charts.forecast": "Forecast",

  // Map & Plots
  "map.pin": "PIN",
  "map.searchPlaceholder": "Search city or address…",
  "map.plotLabelPlaceholder": "Plot label…",
  "map.savedPlotsHeader": "Saved Plots ({count})",
  "map.savedPlotsHint":
    "Loading a plot pans the map and auto-fills inputs without running prediction.",
  "map.emptyTitle": "No saved plots yet",
  "map.emptyDesc":
    "Drop a pin, search an address, or enter a 6-digit pincode, then click Save This Plot.",
  "map.resolving": "Resolving…",
  "map.dragHint": "Click map or drag pin to auto-fill inputs",

  // Soil Diagnostics
  "diag.title": "Soil & Climate Threshold Diagnostics",
  "diag.globalIqr": "global IQR",
  "diag.optimalIqr": "{crop} optimal IQR",
  "diag.fencingNote": "1.5×IQR outlier fencing",
  "diag.farmerProfile": "Farmer Profile",
  "diag.ideal": "Ideal",
  "diag.corrTitle": "Feature Correlation Matrix",
  "diag.inverse": "Inverse",
  "diag.neutral": "Neutral",
  "diag.direct": "Direct",
  "diag.constraints": "Flagged Agronomic Constraints ({count})",

  // Agent Trace
  "trace.title": "LangGraph 4-Agent Observability Timeline",
  "trace.subtitle":
    "Every numerical figure is produced by deterministic Python tools — zero LLM math.",
  "trace.mode": "MODE",
  "trace.total": "TOTAL",
  "trace.executing": "executing…",
  "trace.toolJson": "Tool Output JSON",
  "trace.brief": "Final Decision Brief",
  "trace.stage1.title": "Agronomic EDA Agent",
  "trace.stage1.desc": "SciPy/Pandas IQR outlier fencing + Pearson & Spearman correlation matrix",
  "trace.stage2.title": "Suitability Classifier Agent",
  "trace.stage2.desc": "StandardScaler + XGBoost multi-class suitability ranking with feature drivers",
  "trace.stage3.title": "Yield Regression Agent",
  "trace.stage3.desc": "OneHotEncoder + log-target XGBRegressor with regional median fallback",
  "trace.stage4.title": "Market & ROI Decision Agent",
  "trace.stage4.desc": "statsmodels Holt-Winters mandi forecast × predicted yield − CACP cost",

  // History
  "history.eyebrow": "Persistent Archive",
  "history.savedRuns": "{count} saved runs",
  "history.title": "Prediction History",
  "history.subtitle":
    "Every completed 4-agent analysis is automatically archived locally so you can reopen exact charts, metrics, and execution traces anytime.",
  "history.searchPlaceholder": "Filter state, district, crop…",
  "history.deleteAllQuestion": "Delete all {count}?",
  "history.emptyTitle":
    "No predictions recorded yet — run an analysis to automatically save it here",
  "history.emptyCta": "Go to Overview & Run Analysis",
  "history.noMatch": 'No saved predictions match "{query}".',
  "history.resetFilter": "Reset search filter",
  "history.colTimestamp": "Timestamp",
  "history.colLocation": "Location",
  "history.colSeasonArea": "Season & Area",
  "history.colSnapshot": "Input Snapshot (N/P/K/pH)",
  "history.colWinner": "Winning Crop",
  "history.colYield": "Expected Yield",
  "history.colRevenue": "Projected Revenue",
  "history.colActions": "Actions",
  "history.showing": "Showing {shown} of {total} archived runs · Sorted newest first",
  "history.restoreHint":
    "Click Open Report to restore charts & agent trace without re-running",

  // About & Author + Footer
  "about.banner": "About & Author · Builder Dossier",
  "about.openCollab": "Open to Collaboration & Internships",
  "about.creatorEyebrow": "Creator & Lead Developer",
  "about.role": "Full-Stack Developer & AI/ML Student (Integrated M.Tech)",
  "about.academicStanding": "Academic Standing",
  "about.competitions": "Competitions & Hackathons",
  "about.trackRecord": "Track Record",
  "about.experienceTitle": "Experience & Certifications",
  "about.industryRec": "Industry · Recognition",
  "about.internship": "Internship",
  "about.duration": "Duration:",
  "about.certification": "Certification / Recognition",
  "about.achievement": "Achievement:",
  "about.toolkitEyebrow": "Technical Toolkit",
  "about.skillsTitle": "Skills & Technical Toolkit",
  "about.skillsGroup.languages": "Languages",
  "about.skillsGroup.aiml": "AI / ML & Data",
  "about.skillsGroup.frontend": "Frontend & Mobile",
  "about.skillsGroup.backend": "Backend, DB & DevOps",
  "about.selectedWork": "Selected Engineering Work",
  "about.projectsTitle": "Other Notable Projects",
  "about.aboutProject": "About This Project",
  "about.agrisenseTitle": "About AgriSense",
  "about.pipelineBadge": "4-Agent Deterministic Pipeline",
  "about.agrisenseSummary":
    "Most crop recommendation tools stop at predicting what grows well in a given soil. AgriSense goes a step further—helping Indian farmers pick the most profitable crop, not just the highest-yielding one. By running four strictly grounded, deterministic agents in sequence, it audits soil and climate readings, ranks the Top-3 suitable crops, forecasts district-level yields, and projects monthly mandi prices with confidence intervals to compute expected revenue, indicative cost, and net ROI per hectare.",
  "about.builtWith": "Built With",
};

type TranslationKey = keyof typeof EN;

const HI: Record<TranslationKey, string> = {
  // Navigation & Top Bar
  "nav.overview": "सारांश और ROI",
  "nav.map": "मानचित्र और खेत",
  "nav.diagnostics": "मिट्टी और जांच",
  "nav.trace": "एजेंट ट्रेस",
  "nav.history": "इतिहास",
  "nav.about": "परिचय",
  "nav.runAnalysis": "विश्लेषण चलाएं",
  "nav.analyzing": "विश्लेषण हो रहा है…",
  "nav.live": "लाइव",
  "nav.init": "शुरू",
  "nav.langLabel": "भाषा",

  // Common Actions & Status
  "common.loading": "लोड हो रहा है...",
  "common.retry": "पुनः प्रयास करें",
  "common.delete": "हटाएं",
  "common.remove": "हटाएं",
  "common.cancel": "रद्द करें",
  "common.confirm": "पुष्टि करें",
  "common.search": "खोजें",
  "common.locate": "खोजें",
  "common.clearAll": "सभी हटाएं",
  "common.openReport": "रिपोर्ट खोलें",
  "common.savePlot": "यह खेत सहेजें",
  "common.loadPlot": "खेत लोड करें",
  "common.loaded": "लोड हो गया",
  "common.unpriced": "मूल्य अनुपलब्ध",

  // Parameter Console
  "console.title": "पैरामीटर कंसोल",
  "console.mandiActive": "● मंडी डेटा सक्रिय",
  "console.natlFallback": "○ राष्ट्रीय औसत",
  "console.savedPlots": "सहेजे गए खेत ({count})",
  "console.noSavedPlots": "अभी कोई सहेजा गया खेत नहीं — मानचित्र और खेत से सहेजें।",
  "console.selectSavedPlot": "सहेजा गया खेत चुनें…",
  "console.geographyCycle": "स्थान और फसल चक्र",
  "console.state": "राज्य / केंद्र शासित प्रदेश",
  "console.district": "ज़िला",
  "console.pincode": "पिनकोड",
  "console.areaHa": "खेत का क्षेत्रफल (हेक्टेयर)",
  "console.acresCultivation": "{acres} एकड़ खेती",
  "console.season": "मौसम",
  "console.season.Kharif": "खरीफ",
  "console.season.Rabi": "रबी",
  "console.season.Summer": "जायद",
  "console.season.Whole Year": "पूरा वर्ष",
  "console.soilChemistry": "मिट्टी के पोषक तत्व",
  "console.climateProfile": "जलवायु विवरण",
  "console.iqrOpt": "━ आदर्श IQR",
  "console.pendingUpdated": "पैरामीटर अपडेट हो गए — भविष्यवाणी के लिए विश्लेषण चलाएं पर क्लिक करें",
  "console.pendingReady": "स्थान / इनपुट तैयार हैं — भविष्यवाणी के लिए विश्लेषण चलाएं पर क्लिक करें",
  "console.runningPipeline": "पाइपलाइन चल रही है…",
  "console.autoFilled": "चयनित स्थान से स्वतः भरा गया (संपादन योग्य)",
  "console.loadedSavedPlot": 'सहेजा गया खेत "{label}" लोड हुआ (संपादन योग्य)',

  // Soil & Climate Parameter Labels
  "param.N": "नाइट्रोजन (N)",
  "param.P": "फॉस्फोरस (P)",
  "param.K": "पोटैशियम (K)",
  "param.ph": "मिट्टी का pH",
  "param.temperature": "तापमान",
  "param.humidity": "नमी (आर्द्रता)",
  "param.rainfall": "वर्षा",
  "status.OPT": "उत्तम",
  "status.LOW": "कम",
  "status.HIGH": "अधिक",
  "status.OUT_LOW": "बहुत कम↓",
  "status.OUT_HIGH": "बहुत अधिक↑",
  "status.OPTIMAL": "उत्तम",
  "status.OUTLIER_LOW": "सीमा से कम ↓",
  "status.OUTLIER_HIGH": "सीमा से अधिक ↑",

  // Ready / Overview / Errors / Quick Strip
  "ready.eyebrow": "विश्लेषण के लिए तैयार",
  "ready.title": "अपना खेत चुनें, फिर विश्लेषण चलाएं",
  "ready.desc":
    "मानचित्र पर खेत चुनें, पता या पिनकोड खोजें, या पैरामीटर कंसोल में मिट्टी और मौसम स्लाइडर समायोजित करें। जब तक आप विश्लेषण चलाएं पर क्लिक नहीं करते, कोई भविष्यवाणी नहीं चलती।",
  "ready.openMap": "मानचित्र और खेत खोलें",
  "ready.location": "स्थान",
  "ready.pincode": "पिनकोड",
  "ready.season": "मौसम",
  "ready.coordinates": "निर्देशांक",
  "ready.soil": "मिट्टी (N/P/K/pH)",
  "ready.weather": "मौसम स्थिति",
  "error.pipelineTitle": "पाइपलाइन त्रुटि",
  "strip.geospatial": "भू-स्थानिक",
  "strip.mapPlots": "मानचित्र और सहेजे गए खेत",
  "strip.agronomyEda": "कृषि EDA",
  "strip.soilCorr": "मिट्टी और सहसंबंध",
  "strip.observability": "निरीक्षण",
  "strip.agentTrace": "4-एजेंट निष्पादन ट्रेस",
  "strip.archive": "संग्रह",
  "strip.history": "भविष्यवाणी इतिहास",
  "strip.savedCount": "{count} सहेजे गए",
  "strip.historyMeta": "{count} सहेजे गए विश्लेषण · कभी भी पुनः खोलें",

  // Hero ROI Banner
  "hero.economicOverride": "आर्थिक प्राथमिकता",
  "hero.inspectReasoning": "तर्क देखें",
  "hero.roiVerdict": "अनुशंसित लाभ (ROI) निर्णय",
  "hero.agroMatch": "कृषि उपयुक्तता (मूल्य अनुपलब्ध)",
  "hero.projectedRoi": "अनुमानित ROI",
  "hero.agroRank": "कृषि रैंक",
  "hero.suitability": "उपयुक्तता",
  "hero.harvestWindow": "लक्षित कटाई माह",
  "hero.farmAllocation": "खेत क्षेत्र",
  "hero.formulaTitle": "सटीक राजस्व सूत्र",
  "hero.expectedYield": "अनुमानित उपज",
  "hero.forecastedMandi": "अनुमानित मंडी भाव",
  "hero.projectedRevenue": "अनुमानित राजस्व",
  "hero.netProfitHa": "शुद्ध लाभ / हेक्टेयर",
  "hero.cost": "लागत",
  "hero.totalArea": "कुल ({area} ha)",
  "hero.gross": "कुल राजस्व",
  "hero.breakEven": "लागत-बराबर मूल्य",
  "hero.nonMsp": "गैर-MSP फसल",
  "hero.volatility": "मूल्य अस्थिरता",
  "hero.noPriceWarning":
    "इस क्षेत्र में शीर्ष अनुशंसित फसलों के लिए Agmarknet मंडी मूल्य इतिहास उपलब्ध नहीं है।",

  // Charts & Top-3 Matrix
  "charts.matrixTitle": "शीर्ष 3 उपयुक्त फसलें — तुलना तालिका",
  "charts.matrixSub": "{area} ha के लिए रैंक किया गया अर्थशास्त्र · {district}, {state}",
  "charts.colCrop": "प्रमुख फसल",
  "charts.colSuitability": "उपयुक्तता",
  "charts.colYield": "उपज (t/ha)",
  "charts.colPrice": "कटाई भाव",
  "charts.colRevenue": "राजस्व / ha",
  "charts.colCost": "लागत / ha",
  "charts.colProfit": "शुद्ध लाभ / ha",
  "charts.colRoi": "ROI %",
  "charts.tradeoffTitle": "उपयुक्तता बनाम राजस्व तुलना",
  "charts.tradeoffSub": "फसल उपयुक्तता (%) बनाम अनुमानित राजस्व (₹/ha)",
  "charts.fitPct": "उपयुक्तता %",
  "charts.rev": "राजस्व",
  "charts.priceChartTitle": "मंडी मूल्य प्रवृत्ति और 95% पूर्वानुमान दायरा",
  "charts.priceChartSubFallback": "ऐतिहासिक Agmarknet भाव और पूर्वानुमान (₹/t)",
  "charts.forecastStart": "पूर्वानुमान प्रारंभ",
  "charts.noMandiTitle": "Agmarknet मंडी श्रृंखला उपलब्ध नहीं",
  "charts.noMandiSub":
    "शीर्ष-3 उपयुक्त फसलों के लिए संसाधित Agmarknet डेटासेट में मूल्य श्रृंखला उपलब्ध नहीं है।",
  "charts.actual": "वास्तविक",
  "charts.forecast": "अनुमान",

  // Map & Plots
  "map.pin": "पिन",
  "map.searchPlaceholder": "शहर या पता खोजें…",
  "map.plotLabelPlaceholder": "खेत का नाम…",
  "map.savedPlotsHeader": "सहेजे गए खेत ({count})",
  "map.savedPlotsHint":
    "खेत लोड करने पर मानचित्र वहां जाता है और बिना भविष्यवाणी चलाए मान भर जाते हैं।",
  "map.emptyTitle": "अभी कोई सहेजा गया खेत नहीं है",
  "map.emptyDesc":
    "मानचित्र पर पिन लगाएं, पता खोजें या 6-अंकीय पिनकोड डालें, फिर यह खेत सहेजें पर क्लिक करें।",
  "map.resolving": "खोजा जा रहा है…",
  "map.dragHint": "इनपुट स्वतः भरने के लिए मानचित्र पर क्लिक करें या पिन खींचें",

  // Soil Diagnostics
  "diag.title": "मिट्टी और जलवायु सीमा जांच",
  "diag.globalIqr": "वैश्विक IQR",
  "diag.optimalIqr": "{crop} आदर्श IQR",
  "diag.fencingNote": "1.5×IQR आउटलायर सीमा",
  "diag.farmerProfile": "किसान प्रोफ़ाइल",
  "diag.ideal": "आदर्श",
  "diag.corrTitle": "फ़ीचर सहसंबंध मैट्रिक्स",
  "diag.inverse": "विपरीत",
  "diag.neutral": "तटस्थ",
  "diag.direct": "सीधा",
  "diag.constraints": "चिह्नित कृषि सीमाएं ({count})",

  // Agent Trace
  "trace.title": "LangGraph 4-एजेंट निष्पादन टाइमलाइन",
  "trace.subtitle":
    "प्रत्येक संख्यात्मक मान सटीक Python टूल द्वारा निकाला गया है — शून्य LLM गणित।",
  "trace.mode": "मोड",
  "trace.total": "कुल समय",
  "trace.executing": "निष्पादन जारी…",
  "trace.toolJson": "टूल आउटपुट JSON",
  "trace.brief": "अंतिम निर्णय सारांश",
  "trace.stage1.title": "कृषि EDA एजेंट",
  "trace.stage1.desc": "SciPy/Pandas IQR आउटलायर जांच + Pearson और Spearman सहसंबंध",
  "trace.stage2.title": "फसल उपयुक्तता वर्गीकरण एजेंट",
  "trace.stage2.desc": "StandardScaler + XGBoost बहु-वर्ग उपयुक्तता रैंकिंग",
  "trace.stage3.title": "उपज अनुमान एजेंट",
  "trace.stage3.desc": "OneHotEncoder + लॉग-टार्गेट XGBRegressor क्षेत्रीय औसत बैकअप के साथ",
  "trace.stage4.title": "बाज़ार और ROI निर्णय एजेंट",
  "trace.stage4.desc": "statsmodels Holt-Winters मंडी पूर्वानुमान × अनुमानित उपज − CACP लागत",

  // History
  "history.eyebrow": "स्थायी संग्रह",
  "history.savedRuns": "{count} सहेजे गए विश्लेषण",
  "history.title": "भविष्यवाणी इतिहास",
  "history.subtitle":
    "प्रत्येक पूर्ण 4-एजेंट विश्लेषण स्थानीय रूप से सहेजा जाता है ताकि आप चार्ट, मेट्रिक्स और ट्रेस कभी भी पुनः देख सकें।",
  "history.searchPlaceholder": "राज्य, ज़िला या फसल खोजें…",
  "history.deleteAllQuestion": "सभी {count} रिकॉर्ड हटाएं?",
  "history.emptyTitle":
    "अभी कोई भविष्यवाणी दर्ज नहीं है — इसे यहां सहेजने के लिए विश्लेषण चलाएं",
  "history.emptyCta": "सारांश पर जाएं और विश्लेषण चलाएं",
  "history.noMatch": '"{query}" से मेल खाने वाली कोई भविष्यवाणी नहीं मिली।',
  "history.resetFilter": "खोज फ़िल्टर रीसेट करें",
  "history.colTimestamp": "दिनांक और समय",
  "history.colLocation": "स्थान",
  "history.colSeasonArea": "मौसम और क्षेत्र",
  "history.colSnapshot": "इनपुट विवरण (N/P/K/pH)",
  "history.colWinner": "सर्वश्रेष्ठ फसल",
  "history.colYield": "अनुमानित उपज",
  "history.colRevenue": "अनुमानित राजस्व",
  "history.colActions": "कार्रवाई",
  "history.showing": "{total} में से {shown} सहेजे गए परिणाम · नवीनतम पहले",
  "history.restoreHint": "बिना पुनः चलाए चार्ट और एजेंट ट्रेस देखने के लिए रिपोर्ट खोलें पर क्लिक करें",

  // About & Author + Footer
  "about.banner": "परिचय और लेखक · बिल्डर डोज़ियर",
  "about.openCollab": "सहयोग और इंटर्नशिप के लिए उपलब्ध",
  "about.creatorEyebrow": "निर्माता और मुख्य डेवलपर",
  "about.role": "फुल-स्टैक डेवलपर और AI/ML छात्र (इंटीग्रेटेड M.Tech)",
  "about.academicStanding": "शैक्षणिक विवरण",
  "about.competitions": "प्रतियोगिताएं और हैकथॉन",
  "about.trackRecord": "प्रमुख उपलब्धियां",
  "about.experienceTitle": "अनुभव और प्रमाणन",
  "about.industryRec": "उद्योग · सम्मान",
  "about.internship": "इंटर्नशिप",
  "about.duration": "अवधि:",
  "about.certification": "प्रमाणन / सम्मान",
  "about.achievement": "उपलब्धि:",
  "about.toolkitEyebrow": "तकनीकी टूलकिट",
  "about.skillsTitle": "कौशल और तकनीकी टूलकिट",
  "about.skillsGroup.languages": "प्रोग्रामिंग भाषाएं",
  "about.skillsGroup.aiml": "AI / ML और डेटा",
  "about.skillsGroup.frontend": "फ्रंटएंड और मोबाइल",
  "about.skillsGroup.backend": "बैकएंड, डेटाबेस और DevOps",
  "about.selectedWork": "प्रमुख इंजीनियरिंग कार्य",
  "about.projectsTitle": "अन्य प्रमुख प्रोजेक्ट्स",
  "about.aboutProject": "इस प्रोजेक्ट के बारे में",
  "about.agrisenseTitle": "AgriSense के बारे में",
  "about.pipelineBadge": "4-एजेंट सटीक पाइपलाइन",
  "about.agrisenseSummary":
    "अधिकांश फसल सुझाव उपकरण केवल यह बताने पर रुक जाते हैं कि मिट्टी में क्या उग सकता है। AgriSense एक कदम आगे जाकर भारतीय किसानों को केवल सर्वाधिक उपज वाली नहीं, बल्कि सबसे अधिक लाभदायक फसल चुनने में मदद करता है। चार सटीक एजेंटों के माध्यम से यह मिट्टी और मौसम की जांच करता है, शीर्ष-3 उपयुक्त फसलों की रैंकिंग करता है, ज़िला-स्तरीय उपज का अनुमान लगाता है और मासिक मंडी भाव के आधार पर प्रति हेक्टेयर शुद्ध लाभ और ROI की गणना करता है।",
  "about.builtWith": "निर्मित तकनीकें",
};

const TE: Record<TranslationKey, string> = {
  // Navigation & Top Bar
  "nav.overview": "సారాంశం & ROI",
  "nav.map": "మ్యాప్ & ప్లాట్లు",
  "nav.diagnostics": "నేల & నిర్ధారణ",
  "nav.trace": "ఏజెంట్ ట్రేస్",
  "nav.history": "చరిత్ర",
  "nav.about": "గురించి",
  "nav.runAnalysis": "విశ్లేషణ ప్రారంభించు",
  "nav.analyzing": "విశ్లేషిస్తోంది…",
  "nav.live": "లైవ్",
  "nav.init": "సిద్ధం",
  "nav.langLabel": "భాష",

  // Common Actions & Status
  "common.loading": "లోడ్ అవుతోంది...",
  "common.retry": "మళ్లీ ప్రయత్నించు",
  "common.delete": "తొలగించు",
  "common.remove": "తొలగించు",
  "common.cancel": "రద్దు చేయి",
  "common.confirm": "నిర్ధారించు",
  "common.search": "వెతుకు",
  "common.locate": "గుర్తించు",
  "common.clearAll": "అన్నీ క్లియర్ చేయి",
  "common.openReport": "నివేదిక తెరువు",
  "common.savePlot": "ఈ ప్లాట్ సేవ్ చేయి",
  "common.loadPlot": "ప్లాట్ లోడ్ చేయి",
  "common.loaded": "లోడ్ అయింది",
  "common.unpriced": "ధర అందుబాటులో లేదు",

  // Parameter Console
  "console.title": "పారామీటర్ కన్సోల్",
  "console.mandiActive": "● మండి డేటా సక్రియం",
  "console.natlFallback": "○ జాతీయ సగటు",
  "console.savedPlots": "సేవ్ చేసిన ప్లాట్లు ({count})",
  "console.noSavedPlots": "ఇంకా సేవ్ చేసిన ప్లాట్లు లేవు — మ్యాప్ & ప్లాట్లలో సేవ్ చేయండి.",
  "console.selectSavedPlot": "సేవ్ చేసిన ప్లాట్ ఎంచుకోండి…",
  "console.geographyCycle": "ప్రాంతం & పంట కాలం",
  "console.state": "రాష్ట్రం / UT",
  "console.district": "జిల్లా",
  "console.pincode": "పిన్‌కోడ్",
  "console.areaHa": "పొలం విస్తీర్ణం (హెక్టార్లు)",
  "console.acresCultivation": "{acres} ఎకరాల సాగు",
  "console.season": "సీజన్",
  "console.season.Kharif": "ఖరీఫ్",
  "console.season.Rabi": "రబీ",
  "console.season.Summer": "వేసవి",
  "console.season.Whole Year": "సంవత్సరం",
  "console.soilChemistry": "నేల పోషకాలు",
  "console.climateProfile": "వాతావరణ వివరాలు",
  "console.iqrOpt": "━ ఆదర్శ IQR",
  "console.pendingUpdated": "విలువలు మారాయి — అంచనా కోసం విశ్లేషణ ప్రారంభించు క్లిక్ చేయండి",
  "console.pendingReady": "ప్రాంతం / విలువలు సిద్ధం — అంచనా కోసం విశ్లేషణ ప్రారంభించు క్లిక్ చేయండి",
  "console.runningPipeline": "పైప్‌లైన్ నడుస్తోంది…",
  "console.autoFilled": "ఎంచుకున్న ప్రాంతం నుండి స్వయంచాలకంగా పూరించబడింది (సవరించవచ్చు)",
  "console.loadedSavedPlot": 'సేవ్ చేసిన ప్లాట్ "{label}" లోడ్ అయింది (సవరించవచ్చు)',

  // Soil & Climate Parameter Labels
  "param.N": "నత్రజని (N)",
  "param.P": "భాస్వరం (P)",
  "param.K": "పొటాషియం (K)",
  "param.ph": "నేల pH",
  "param.temperature": "ఉష్ణోగ్రత",
  "param.humidity": "తేమ (ఆర్ద్రత)",
  "param.rainfall": "వర్షపాతం",
  "status.OPT": "ఉత్తమం",
  "status.LOW": "తక్కువ",
  "status.HIGH": "ఎక్కువ",
  "status.OUT_LOW": "చాలా తక్కువ↓",
  "status.OUT_HIGH": "చాలా ఎక్కువ↑",
  "status.OPTIMAL": "ఉత్తమం",
  "status.OUTLIER_LOW": "పరిమితి కన్నా తక్కువ ↓",
  "status.OUTLIER_HIGH": "పరిమితి కన్నా ఎక్కువ ↑",

  // Ready / Overview / Errors / Quick Strip
  "ready.eyebrow": "విశ్లేషణకు సిద్ధం",
  "ready.title": "మీ పొలాన్ని ఎంచుకుని, విశ్లేషణ ప్రారంభించండి",
  "ready.desc":
    "మ్యాప్‌లో పొలాన్ని ఎంచుకోండి, చిరునామా లేదా పిన్‌కోడ్ వెతకండి, లేదా పారామీటర్ కన్సోల్‌లో నేల, వాతావరణ స్లైడర్లను మార్చండి. మీరు విశ్లేషణ ప్రారంభించు క్లిక్ చేసే వరకు అంచనా నడవదు.",
  "ready.openMap": "మ్యాప్ & ప్లాట్లు తెరువు",
  "ready.location": "ప్రాంతం",
  "ready.pincode": "పిన్‌కోడ్",
  "ready.season": "సీజన్",
  "ready.coordinates": "అక్షాంశ రేఖాంశాలు",
  "ready.soil": "నేల (N/P/K/pH)",
  "ready.weather": "వాతావరణం",
  "error.pipelineTitle": "పైప్‌లైన్ లోపం",
  "strip.geospatial": "భౌగోళికం",
  "strip.mapPlots": "మ్యాప్ & సేవ్ చేసిన ప్లాట్లు",
  "strip.agronomyEda": "వ్యవసాయ EDA",
  "strip.soilCorr": "నేల & సహసంబంధాలు",
  "strip.observability": "పర్యవేక్షణ",
  "strip.agentTrace": "4-ఏజెంట్ అమలు ట్రేస్",
  "strip.archive": "ఆర్కైవ్",
  "strip.history": "అంచనా చరిత్ర",
  "strip.savedCount": "{count} సేవ్ చేయబడినవి",
  "strip.historyMeta": "{count} సేవ్ చేసిన విశ్లేషణలు · ఎప్పుడైనా చూడండి",

  // Hero ROI Banner
  "hero.economicOverride": "ఆర్థిక ప్రాధాన్యత",
  "hero.inspectReasoning": "కారణం చూడండి",
  "hero.roiVerdict": "సిఫార్సు చేసిన లాభ (ROI) నిర్ణయం",
  "hero.agroMatch": "వ్యవసాయ అనుకూలత (ధర లేదు)",
  "hero.projectedRoi": "అంచనా ROI",
  "hero.agroRank": "వ్యవసాయ ర్యాంక్",
  "hero.suitability": "అనుకూలత",
  "hero.harvestWindow": "లక్ష్య కోత నెల",
  "hero.farmAllocation": "పొలం విస్తీర్ణం",
  "hero.formulaTitle": "ఖచ్చితమైన ఆదాయ సూత్రం",
  "hero.expectedYield": "అంచనా దిగుబడి",
  "hero.forecastedMandi": "అంచనా మండి ధర",
  "hero.projectedRevenue": "అంచనా ఆదాయం",
  "hero.netProfitHa": "నికర లాభం / హెక్టారు",
  "hero.cost": "ఖర్చు",
  "hero.totalArea": "మొత్తం ({area} ha)",
  "hero.gross": "మొత్తం ఆదాయం",
  "hero.breakEven": "లాభనష్ట రహిత ధర",
  "hero.nonMsp": "MSP లేని పంట",
  "hero.volatility": "ధర అస్థిరత",
  "hero.noPriceWarning":
    "ఈ ప్రాంతంలో అగ్ర సిఫార్సు చేసిన పంటలకు Agmarknet మండి ధర చరిత్ర అందుబాటులో లేదు.",

  // Charts & Top-3 Matrix
  "charts.matrixTitle": "టాప్ 3 అనుకూల పంటలు — పోలిక పట్టిక",
  "charts.matrixSub": "{area} ha కోసం ఆర్థిక ర్యాంకింగ్ · {district}, {state}",
  "charts.colCrop": "పంట",
  "charts.colSuitability": "అనుకూలత",
  "charts.colYield": "దిగుబడి (t/ha)",
  "charts.colPrice": "కోత ధర",
  "charts.colRevenue": "ఆదాయం / ha",
  "charts.colCost": "ఖర్చు / ha",
  "charts.colProfit": "నికర లాభం / ha",
  "charts.colRoi": "ROI %",
  "charts.tradeoffTitle": "అనుకూలత vs ఆదాయ పోలిక",
  "charts.tradeoffSub": "పంట అనుకూలత (%) మరియు అంచనా ఆదాయం (₹/ha)",
  "charts.fitPct": "అనుకూలత %",
  "charts.rev": "ఆదాయం",
  "charts.priceChartTitle": "మండి ధర గమనం & 95% అంచనా పరిధి",
  "charts.priceChartSubFallback": "గత Agmarknet ధరలు & అంచనా (₹/t)",
  "charts.forecastStart": "అంచనా ప్రారంభం",
  "charts.noMandiTitle": "Agmarknet మండి ధర డేటా లేదు",
  "charts.noMandiSub":
    "టాప్-3 అనుకూల పంటలకు ప్రాసెస్ చేసిన Agmarknet డేటాసెట్‌లో ధర శ్రేణి లేదు.",
  "charts.actual": "వాస్తవం",
  "charts.forecast": "అంచనా",

  // Map & Plots
  "map.pin": "పిన్",
  "map.searchPlaceholder": "నగరం లేదా చిరునామా వెతకండి…",
  "map.plotLabelPlaceholder": "ప్లాట్ పేరు…",
  "map.savedPlotsHeader": "సేవ్ చేసిన ప్లాట్లు ({count})",
  "map.savedPlotsHint":
    "ప్లాట్ లోడ్ చేస్తే మ్యాప్ అక్కడికి మారుతుంది మరియు అంచనా నడవకుండానే వివరాలు పూరించబడతాయి.",
  "map.emptyTitle": "ఇంకా సేవ్ చేసిన ప్లాట్లు లేవు",
  "map.emptyDesc":
    "మ్యాప్‌లో పిన్ ఉంచండి, చిరునామా వెతకండి లేదా 6-అంకెల పిన్‌కోడ్ నమోదు చేసి, ఈ ప్లాట్ సేవ్ చేయి క్లిక్ చేయండి.",
  "map.resolving": "వెతుకుతోంది…",
  "map.dragHint": "వివరాలు స్వయంచాలకంగా పూరించడానికి మ్యాప్‌పై క్లిక్ చేయండి లేదా పిన్ లాగండి",

  // Soil Diagnostics
  "diag.title": "నేల & వాతావరణ పరిమితి నిర్ధారణ",
  "diag.globalIqr": "సాధారణ IQR",
  "diag.optimalIqr": "{crop} ఆదర్శ IQR",
  "diag.fencingNote": "1.5×IQR అవుట్‌లయర్ పరిమితి",
  "diag.farmerProfile": "రైతు ప్రొఫైల్",
  "diag.ideal": "ఆదర్శం",
  "diag.corrTitle": "లక్షణాల సహసంబంధ పట్టిక",
  "diag.inverse": "విలోమం",
  "diag.neutral": "తటస్థం",
  "diag.direct": "ప్రత్యక్షం",
  "diag.constraints": "గుర్తించిన వ్యవసాయ పరిమితులు ({count})",

  // Agent Trace
  "trace.title": "LangGraph 4-ఏజెంట్ అమలు కాలక్రమం",
  "trace.subtitle":
    "ప్రతి సంఖ్య ఖచ్చితమైన Python టూల్స్ ద్వారా లెక్కించబడింది — LLM గణితం లేదు.",
  "trace.mode": "మోడ్",
  "trace.total": "మొత్తం సమయం",
  "trace.executing": "అమలవుతోంది…",
  "trace.toolJson": "టూల్ అవుట్‌పుట్ JSON",
  "trace.brief": "తుది నిర్ణయ సారాంశం",
  "trace.stage1.title": "వ్యవసాయ EDA ఏజెంట్",
  "trace.stage1.desc": "SciPy/Pandas IQR అవుట్‌లయర్ తనిఖీ + Pearson & Spearman సహసంబంధం",
  "trace.stage2.title": "పంట అనుకూలత వర్గీకరణ ఏజెంట్",
  "trace.stage2.desc": "StandardScaler + XGBoost బహుళ-తరగతి అనుకూలత ర్యాంకింగ్",
  "trace.stage3.title": "దిగుబడి అంచనా ఏజెంట్",
  "trace.stage3.desc": "OneHotEncoder + లాగ్-టార్గెట్ XGBRegressor ప్రాంతీయ సగటు ఫాల్‌బ్యాక్‌తో",
  "trace.stage4.title": "మార్కెట్ & ROI నిర్ణయ ఏజెంట్",
  "trace.stage4.desc": "statsmodels Holt-Winters మండి అంచనా × దిగుబడి − CACP ఖర్చు",

  // History
  "history.eyebrow": "శాశ్వత ఆర్కైవ్",
  "history.savedRuns": "{count} సేవ్ చేసిన విశ్లేషణలు",
  "history.title": "అంచనా చరిత్ర",
  "history.subtitle":
    "పూర్తయిన ప్రతి 4-ఏజెంట్ విశ్లేషణ స్థానికంగా సేవ్ చేయబడుతుంది, తద్వారా మీరు చార్టులు మరియు ట్రేస్‌ను ఎప్పుడైనా తిరిగి తెరవవచ్చు.",
  "history.searchPlaceholder": "రాష్ట్రం, జిల్లా లేదా పంట వెతకండి…",
  "history.deleteAllQuestion": "అన్ని {count} రికార్డులను తొలగించాలా?",
  "history.emptyTitle":
    "ఇంకా అంచనాలు నమోదు కాలేదు — ఇక్కడ సేవ్ చేయడానికి విశ్లేషణ ప్రారంభించండి",
  "history.emptyCta": "సారాంశానికి వెళ్లి విశ్లేషణ ప్రారంభించండి",
  "history.noMatch": '"{query}" కు సరిపోలే అంచనాలు ఏవీ లేవు.',
  "history.resetFilter": "శోధన ఫిల్టర్ రీసెట్ చేయి",
  "history.colTimestamp": "తేదీ & సమయం",
  "history.colLocation": "ప్రాంతం",
  "history.colSeasonArea": "సీజన్ & విస్తీర్ణం",
  "history.colSnapshot": "ఇన్‌పుట్ వివరాలు (N/P/K/pH)",
  "history.colWinner": "అగ్ర పంట",
  "history.colYield": "అంచనా దిగుబడి",
  "history.colRevenue": "అంచనా ఆదాయం",
  "history.colActions": "చర్యలు",
  "history.showing": "{total} లో {shown} సేవ్ చేసినవి · కొత్తవి మొదట",
  "history.restoreHint": "మళ్లీ నడపకుండా చార్టులు & ట్రేస్ చూడటానికి నివేదిక తెరువు క్లిక్ చేయండి",

  // About & Author + Footer
  "about.banner": "గురించి & రచయిత · బిల్డర్ డోసియర్",
  "about.openCollab": "సహకారం & ఇంటర్న్‌షిప్‌లకు సిద్ధం",
  "about.creatorEyebrow": "సృష్టికర్త & ప్రధాన డెవలపర్",
  "about.role": "ఫుల్-స్టాక్ డెవలపర్ & AI/ML విద్యార్థి (ఇంటిగ్రేటెడ్ M.Tech)",
  "about.academicStanding": "విద్యా వివరాలు",
  "about.competitions": "పోటీలు & హ్యాకథాన్‌లు",
  "about.trackRecord": "అనుభవ పట్టిక",
  "about.experienceTitle": "అనుభవం & ధృవపత్రాలు",
  "about.industryRec": "పరిశ్రమ · గుర్తింపు",
  "about.internship": "ఇంటర్న్‌షిప్",
  "about.duration": "వ్యవధి:",
  "about.certification": "ధృవపత్రం / గుర్తింపు",
  "about.achievement": "సాధన:",
  "about.toolkitEyebrow": "సాంకేతిక నైపుణ్యాలు",
  "about.skillsTitle": "నైపుణ్యాలు & టెక్నికల్ టూల్‌కిట్",
  "about.skillsGroup.languages": "ప్రోగ్రామింగ్ భాషలు",
  "about.skillsGroup.aiml": "AI / ML & డేటా",
  "about.skillsGroup.frontend": "ఫ్రంట్‌ఎండ్ & మొబైల్",
  "about.skillsGroup.backend": "బ్యాకెండ్, డేటాబేస్ & DevOps",
  "about.selectedWork": "ఎంచుకున్న ఇంజనీరింగ్ ప్రాజెక్టులు",
  "about.projectsTitle": "ఇతర ముఖ్యమైన ప్రాజెక్టులు",
  "about.aboutProject": "ఈ ప్రాజెక్ట్ గురించి",
  "about.agrisenseTitle": "AgriSense గురించి",
  "about.pipelineBadge": "4-ఏజెంట్ ఖచ్చితమైన పైప్‌లైన్",
  "about.agrisenseSummary":
    "చాలా పంట సిఫార్సు సాధనాలు నేలలో ఏ పంట బాగా పండుతుందో చెప్పడంతోనే ఆగిపోతాయి. AgriSense ఒక అడుగు ముందుకు వేసి, భారతీయ రైతులకు ఎక్కువ దిగుబడి ఇచ్చే పంట మాత్రమే కాకుండా అత్యధిక లాభదాయకమైన పంటను ఎంచుకోవడంలో సహాయపడుతుంది. నాలుగు ఖచ్చితమైన ఏజెంట్ల ద్వారా నేల, వాతావరణ పరీక్షలు చేసి, టాప్-3 అనుకూల పంటలను ర్యాంక్ చేసి, జిల్లా దిగుబడి మరియు నెలవారీ మండి ధరలను అంచనా వేసి నికర లాభం మరియు ROI% లెక్కిస్తుంది.",
  "about.builtWith": "ఉపయోగించిన సాంకేతికతలు",
};

const TRANSLATIONS: Record<LanguageCode, Record<TranslationKey, string>> = {
  en: EN,
  hi: HI,
  te: TE,
};

interface LanguageContextValue {
  lang: LanguageCode;
  setLang: (next: LanguageCode) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function getInitialLanguage(): LanguageCode {
  if (typeof window === "undefined") return "en";
  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === "en" || saved === "hi" || saved === "te") {
      return saved;
    }
  } catch {
    // Ignore storage read errors in restricted contexts
  }
  return "en";
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<LanguageCode>(getInitialLanguage);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = lang;
    }
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    } catch {
      // Ignore storage write errors
    }
  }, [lang]);

  const setLang = useCallback((next: LanguageCode) => {
    setLangState(next);
  }, []);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>): string => {
      const template = TRANSLATIONS[lang]?.[key] ?? EN[key] ?? key;
      if (!vars) return template;
      return template.replace(/\{(\w+)\}/g, (_, k) =>
        vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : `{${k}}`
      );
    },
    [lang]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({ lang, setLang, t }),
    [lang, setLang, t]
  );

  return React.createElement(LanguageContext.Provider, { value }, children);
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return ctx;
}
