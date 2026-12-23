# AgriSense Deployment Guide

This guide covers deploying **AgriSense** in production with:
- **Backend (FastAPI + XGBoost + LangGraph + statsmodels):** Render (via Blueprint or Docker) or Railway
- **Frontend (React + Vite + Tailwind + Google Maps):** Vercel
- **Maps & Geocoding Security:** Restricted Google Maps API keys

> **Pre-trained artifacts:** `models/*.joblib` (~2.4 MB) and `data/processed/*.csv` + `metadata_catalog.json` (~21.9 MB) are kept tracked in Git (see `.gitignore`) so the backend boots immediately without retraining. Raw datasets (`data/raw/`) and secrets (`.env`, `*.env.local`) remain gitignored.

---

## 1. Deploy the Backend (Render)

### Option A — One-Click Blueprint (`render.yaml`)
1. Push this repository to GitHub/GitLab.
2. Open [Render Dashboard](https://dashboard.render.com) → **New** → **Blueprint**.
3. Connect the repository; Render detects [`render.yaml`](render.yaml) automatically.
4. Set the secret environment variables in Render:
   - `GOOGLE_MAPS_API_KEY`: Server-side key with **Geocoding API** enabled (optional — coordinate fallback works without it).
   - `GOOGLE_API_KEY`: Gemini API key for LLM-polished summaries (optional — deterministic synthesis works without it).
   - `ALLOWED_ORIGINS`: Update after deploying Vercel to include your exact frontend domain, e.g.:
     ```text
     http://localhost:5173,https://your-agrisense.vercel.app,https://*.vercel.app
     ```
5. Click **Apply**. Render builds `backend/Dockerfile` and probes `GET /health`.

### Option B — Railway
1. Create a **New Project** → **Deploy from GitHub repo**.
2. Set the Dockerfile path to `backend/Dockerfile` (repository root as build context).
3. Configure the same environment variables (`ALLOWED_ORIGINS`, `GOOGLE_MAPS_API_KEY`, `GOOGLE_API_KEY`).
4. Set Healthcheck Path to `/health`.
5. Note your public HTTPS URL (e.g. `https://agrisense-api-production.up.railway.app`).

### Verify Backend Deployment
```bash
curl https://your-backend-url.onrender.com/health
# Expected: {"status":"ok","models_loaded":true,"datasets_ready":true}

curl https://your-backend-url.onrender.com/api/metadata | head -c 200
```

> **Free-tier cold starts:** Render's free web service sleeps after inactivity. The frontend API client (`frontend/src/lib/api.ts`) includes a 25s–45s timeout and friendly wake-up message automatically.

---

## 2. Deploy the Frontend (Vercel)

1. Open [Vercel](https://vercel.com/new) and import the same repository.
2. Set **Root Directory** to `frontend`.
3. Verify build settings:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Add **Environment Variables** in Vercel:
   - `VITE_API_BASE_URL` = `https://your-backend-url.onrender.com` *(no trailing slash)*
   - `VITE_GOOGLE_MAPS_API_KEY` = `<your browser Maps JS API key>` *(optional; fallback banner activates if omitted)*
   - `VITE_GOOGLE_MAPS_MAP_ID` = `DEMO_MAP_ID` *(or your custom Cloud Map ID)*
5. Click **Deploy**. Client-side SPA refreshes are handled by `frontend/vercel.json`.

### Post-Deploy CORS Update
Copy your live Vercel URL (e.g. `https://agrisense-web.vercel.app`) and add it to `ALLOWED_ORIGINS` on Render/Railway, then trigger a backend redeploy/restart.

---

## 3. Restrict Google Maps API Keys (Strongly Recommended)

Use **two separate keys** in [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials):

1. **Browser Key (`VITE_GOOGLE_MAPS_API_KEY` in Vercel):**
   - **Application restrictions:** `Websites (HTTP referrers)`
     - `http://localhost:5173/*`
     - `https://your-agrisense.vercel.app/*`
     - `https://*.vercel.app/*` *(optional, for preview deploys)*
   - **API restrictions:** Restrict to **Maps JavaScript API** and **Places API**.

2. **Server Key (`GOOGLE_MAPS_API_KEY` in Render/Railway):**
   - **Application restrictions:** `None` (or Render outbound IP list if on a static-IP plan).
   - **API restrictions:** Restrict strictly to **Geocoding API**.

Never commit real keys to Git or expose the server Geocoding key in `VITE_*` variables.

---

## 4. Local Production Verification Commands

```bash
# Backend (from repo root)
./venv/Scripts/python.exe -m uvicorn backend.api.main:app --host 0.0.0.0 --port 8000

# Frontend production build + preview
npm --prefix frontend run build
npm --prefix frontend run preview -- --port 4173
```
