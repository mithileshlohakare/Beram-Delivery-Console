# STEP.md — How to run the BERAM Delivery Management Console

Stack: **FastAPI + SQLAlchemy** (backend) · **Next.js 14 + Tailwind + Recharts** (frontend) · **SQLite (default) or PostgreSQL**.

Demo logins (created by the seed script)

| Role  | Email               | Password   |
|-------|---------------------|------------|
| Admin | admin@beram.demo    | Admin@123  |
| Rider | rider1@beram.demo   | Rider@123  |

(rider2 … rider10 @beram.demo use the same password. rider9/rider10 may be OFFLINE in the seed.)

---

## Option A — Run locally (no Docker, easiest) — needs Python 3.11+ and Node 18+

### 1. Backend (terminal 1)
```bash
cd backend
python -m venv .venv
# Windows:  .venv\Scripts\activate        Mac/Linux:  source .venv/bin/activate
pip install -r requirements.txt
python -m app.seed                         # creates beram.db with 5 stores, 10 riders, 200 orders
uvicorn app.main:app --reload --port 8000
```
Check: http://localhost:8000/health → `{"status":"ok"}` · API docs: http://localhost:8000/docs

### 2. Frontend (terminal 2)
```bash
cd frontend
cp .env.example .env.local                 # Windows: copy .env.example .env.local
npm install
npm run dev
```
Open **http://localhost:3000** and log in with the demo accounts above.

## Option B — Docker Compose (PostgreSQL + backend + frontend)
```bash
docker compose up --build
docker compose exec backend python -m app.seed     # seed once
```
Open http://localhost:3000 (API on :8000).

---

## Demo script (for the interview)
1. Log in as **Admin** → Dashboard shows live numbers from the API.
2. **Orders → New order** (tick "Auto-assign nearest rider") → open the order: see assignment score, distance, status timeline.
3. **Settings → Start simulation** (interval 2s). Watch the Dashboard/Orders: pending orders get assigned, riders move, statuses go
   ASSIGNED → ACCEPTED → PICKED_UP → IN_TRANSIT → DELIVERED. Stop it from the same page.
4. Open an order → **Reassign**, **Cancel**, try invalid actions (rejected by the backend with a clear message).
5. Log in as **Rider** (rider1) in another browser/incognito → accept and progress an order manually.
6. Change scoring weights in **Settings** and auto-assign again to see a different rider win.

## Run the tests
```bash
cd backend && pytest -q          # 25 tests: auth, RBAC, orders, transitions, assignment, double-assignment, haversine, simulation, dashboard, seed
```

## Re-seed (reset all data)
```bash
cd backend && python -m app.seed
```

## Deploy (short)
* **Database**: create a hosted PostgreSQL (Render/Railway/Neon) and copy its URL.
* **Backend (Render/Railway)**: root dir `backend`, Docker or `pip install -r requirements.txt` + start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
  Env vars: `DATABASE_URL`, `JWT_SECRET` (long random), `CORS_ORIGINS=https://<your-vercel-app>.vercel.app`.
  Tables are created on startup. Seed once from the service shell: `python -m app.seed`. Health check path: `/health`.
* **Frontend (Vercel)**: root dir `frontend`, env var `NEXT_PUBLIC_API_URL=https://<your-backend-url>`.

## Troubleshooting
* *Login says "Failed to fetch"* → backend not running, or `CORS_ORIGINS` doesn't include the frontend URL.
* *Port 8000 busy* → run uvicorn on another port and update `NEXT_PUBLIC_API_URL`, then restart `npm run dev`.
* *Want a clean DB* → delete `backend/beram.db` and run the seed again.
