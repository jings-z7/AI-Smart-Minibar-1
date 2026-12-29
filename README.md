# AI Smart Minibar

Smart hospitality minibar platform with multi-tenant FastAPI backend and Cloudflare Workers frontend/demo API.

## Project Structure

- `backend/` — FastAPI + SQLAlchemy + RBAC/MFA/OTP authentication & hospitality models (`app/main.py` entrypoint).
- `frontend/` — Cloudflare Workers static UI + `/api/v1/*` simulation API (`wrangler.jsonc`, `src/worker.js`, `public/`).
- `infra/` — Infrastructure configs (ESPHome, Mosquitto, Nginx).

## Quick Start (Backend)

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate  # or source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

## Quick Start (Cloudflare Workers Frontend)

```bash
cd frontend
npx wrangler deploy
```

Live Demo: https://ai-smart-minibar-1.mandy073334.workers.dev 


