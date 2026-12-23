# AgriSense — AI Agricultural Intelligence System

> **Pick the most *profitable* crop, not just the highest-yielding one.**

**AgriSense** is a full-stack precision agronomy and mandi ROI workstation built for Indian agriculture. Instead of stopping at "what crop grows well here?", AgriSense combines **soil & climate diagnostics**, **crop suitability classification**, **district-level yield prediction**, and **monthly mandi price forecasting** inside a deterministic 4-agent LangGraph pipeline—helping farmers, agronomists, judges, and learners compare projected revenue, indicative cultivation costs, and net return per hectare side by side.

---

## 1. Overview & Key Features

Most crop-recommendation demos optimize only for agronomic fit or raw tonnage. In reality, a bumper harvest of an oversupplied crop can earn less than a moderate harvest of a high-demand crop. **AgriSense** bridges agronomy and market economics in a single click:

1. **Pick a Plot:** Search by Indian 6-digit **PIN code**, enter an address/district, or click directly on the interactive map.
2. **Auto-Fill Local Context:** Live weather (temperature, humidity, rainfall) and regional soil baselines (N, P, K, pH) plus the likely cropping season populate automatically—and remain fully editable before you run analysis.
3. **Run the 4-Agent Pipeline:** Nothing runs silently behind your back; clicking **Run Analysis** executes four strictly grounded agents to audit soil outliers, rank the **Top-3 suitable crops**, forecast expected yield (`t/ha`), and project mandi prices (`₹/tonne`) with confidence intervals.
4. **Compare Profit & Risk:** Instantly review the economic winner alongside projected revenue, indicative A2+FL cultivation cost, net profit, and ROI%.

### Highlights
- **Google Maps / Pincode Lookup:** Reverse-geocoding, forward address search, and 6-digit India Post PIN code lookup with coordinate fallback when API keys are omitted.
- **Auto-Filled Weather & Soil Baselines:** Real-time weather via Open-Meteo and regional NPK/pH defaults grounded in historical Indian datasets—all editable via precision sliders.
- **Top-3 Crop Suitability:** Probability-ranked crop recommendations tailored to soil nutrients, pH, temperature, humidity, and rainfall.
- **District-Level Yield Prediction:** Expected harvest yield (`t/ha`) adjusted by state, district, season, and crop with transparent holdout metrics (`R²`, `RMSE`, `MAE`).
- **Mandi Price Forecasting:** Multi-month time-series mandi price forecasts with confidence bands, net profit, and ROI% comparison across candidate crops.
- **Saved Plots:** Bookmark frequently inspected fields with coordinates, soil readings, and last ROI summary for instant reloading.
- **Prediction History:** Automatically archives every analysis run so past reports can be reopened, compared, or deleted anytime.
- **Strict Numeric Grounding:** Every figure comes directly from deterministic Python/ML tools—optional Gemini integration polishes plain-language summaries strictly from tool JSON without inventing numbers.

---

## 2. Tools & Tech Stack

Designed to be easy to read, fork, and learn from:

| Layer | Technologies | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React, Vite, TypeScript, Tailwind CSS, Recharts, Framer Motion, `@vis.gl/react-google-maps` | Editorial precision workstation UI, interactive charts, smooth transitions, and mapping integrations |
| **Backend** | FastAPI, Uvicorn, Pydantic | High-performance REST API, strict request/response validation, CORS, and health endpoints |
| **Agentic AI** | LangGraph (`StateGraph`) | 4-agent deterministic pipeline: **EDA**, **Crop Suitability**, **Yield Prediction**, **Market & ROI Synthesizer** |
| **Data & ML** | Python, `pandas`, `numpy`, `scipy`, `scikit-learn` / `XGBoost`, `statsmodels`, `joblib` | Soil outlier & correlation EDA, crop classification, yield regression, time-series mandi price forecasting, and fast artifact loading |
| **External APIs** | Google Maps JavaScript API, Places API (New), Geocoding API, Open-Meteo API, India Post PIN Code API | Interactive maps, address/PIN resolution, reverse geocoding, and live coordinate-based weather |

> **Map Resilience:** The frontend also includes a `leaflet` / `react-leaflet` OpenStreetMap tile layer so interactive field selection works cleanly even before configuring a Google Maps JavaScript key.

> **Deployment Ready:** Includes [`backend/Dockerfile`](backend/Dockerfile), [`render.yaml`](render.yaml), [`frontend/vercel.json`](frontend/vercel.json), and step-by-step cloud instructions in [`DEPLOY.md`](DEPLOY.md).

---

## 3. Architecture & Workflow

AgriSense executes a sequential, deterministic **4-agent LangGraph `StateGraph`**. Every calculation happens inside verified Python tools (`backend/agents/tools.py`) before any optional narrative polish occurs.

```mermaid
flowchart LR
    U["Farmer / User Input<br/>(Location, PIN, Soil NPK, pH, Weather)"] --> API["FastAPI Backend<br/>POST /api/analyze"]
    API --> A1["1. EDA Agent<br/>SciPy / IQR Outliers &<br/>Feature Correlations"]
    A1 --> A2["2. Crop Suitability Agent<br/>scikit-learn Classifier<br/>(Top-3 Crops & Probabilities)"]
    A2 --> A3["3. Yield Prediction Agent<br/>XGBoost Regressor<br/>(t/ha + RMSE / R²)"]
    A3 --> A4["4. Market & ROI Synthesizer<br/>statsmodels Time-Series Forecast<br/>(Price CI, Revenue, Cost, ROI%)"]
    A4 --> OUT["Grounded JSON Report<br/>+ Execution Trace & History"]
    OUT --> UI["React Workstation<br/>Hero ROI Banner, Charts & Diagnostics"]
```

```text
START
  │
  ├─► [1] eda_agent          ──► Detects NPK/pH/climate IQR outliers & correlations (scipy/pandas)
  │
  ├─► [2] suitability_agent  ──► Ranks Top-3 suitable crops & calibrated probabilities (crop_classifier.joblib)
  │
  ├─► [3] yield_agent        ──► Predicts district/season yield in t/ha with fallback hierarchy (yield_regressor.joblib)
  │
  ├─► [4] market_roi_agent   ──► Forecasts monthly mandi prices & CI bands, computes Revenue, Profit & ROI% (statsmodels)
  │
  ▼
 END  ──► Strictly grounded summary (optional Gemini polish; deterministic rule-based fallback by default)
```

### Repository Structure
```text
agrisense/
├── backend/
│   ├── agents/          # LangGraph 4-agent workflow & deterministic tool wrappers
│   ├── api/             # FastAPI server, Pydantic schemas, persistence endpoints
│   ├── ml_pipeline/     # Classifier, regressor & time-series forecaster modules
│   ├── preprocessing/   # Schema normalization & agronomic EDA tools
│   ├── scripts/         # Reproducible data acquisition script (fetch_real_data.py)
│   ├── utils/           # Geocoding, PIN lookup, Open-Meteo weather & saved plots service
│   ├── Dockerfile       # Container image for Render / Railway deployment
│   └── .env.example     # Backend environment variable template
├── data/processed/      # Normalized CSV datasets & metadata_catalog.json
├── frontend/
│   ├── src/
│   │   ├── components/  # Header, Workbench, Map Picker, ROI Banner, Charts, Diagnostics, History, About
│   │   └── lib/         # Centralized API client & number/currency formatters
│   ├── vercel.json      # SPA routing configuration for Vercel
│   └── .env.example     # Frontend environment variable template
├── models/              # Pre-trained joblib artifacts (classifier, regressor, forecaster)
├── DEPLOY.md            # Production deployment guide (Render/Railway + Vercel)
├── render.yaml          # Render Blueprint configuration
└── requirements.txt     # Pinned Python dependencies
```

---

## 4. Local Setup Instructions

Pre-trained model artifacts (`models/*.joblib`) and normalized datasets (`data/processed/`) are included so the application boots immediately with no retraining required.

### Prerequisites
- **Python 3.11+**
- **Node.js 18+** and `npm`

### 1. Configure Environment Variables (Optional for Local Run)
AgriSense runs out of the box using deterministic narrative synthesis, Open-Meteo live weather, and coordinate/OSM fallbacks. Copy the example templates if you want to enable Google Maps or Gemini API keys:

**PowerShell (Windows):**
```powershell
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

**bash (macOS / Linux):**
```bash
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

> Never commit real `.env` files or API keys to Git. All `.env` and `*.env.local` files are excluded by `.gitignore`.

### 2. Start the Backend (FastAPI)

**PowerShell (Windows):**
```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn backend.api.main:app --reload --port 8000
```

**bash (macOS / Linux):**
```bash
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn backend.api.main:app --reload --port 8000
```

Verify the API is healthy at `http://127.0.0.1:8000/health` (interactive docs at `http://127.0.0.1:8000/docs`).

### 3. Start the Frontend (React + Vite)
Open a second terminal from the repository root:

```bash
cd frontend
npm install
npm run dev
```

Open **`http://localhost:5173`** in your browser. By default in development, the frontend talks to `http://localhost:8000` (override via `VITE_API_BASE_URL` in `frontend/.env`).

### Production Build Check
```bash
cd frontend
npm run build
```

---

## 5. Made By

- **Name:** Aniket Singh
- **College:** VIT-AP University (Integrated M.Tech)
- **Email:** [anistar575@gmail.com](mailto:anistar575@gmail.com)
- **LinkedIn:** [linkedin.com/in/aniket-singh-a04177358](https://www.linkedin.com/in/aniket-singh-a04177358)

---

*If you found AgriSense helpful or inspiring for your own agritech or agentic AI project, feel free to star the repository or reach out on LinkedIn!*
