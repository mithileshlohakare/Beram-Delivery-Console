# BERAM Delivery Management Console

Admin + rider portals for managing stores, riders, orders, automatic rider assignment and a backend-driven delivery simulation.
**How to run: see [STEP.md](STEP.md).**

## Architecture
```
frontend/ (Next.js App Router, TS, Tailwind, Recharts)  --REST/JWT-->  backend/ (FastAPI, SQLAlchemy)  --> SQLite | PostgreSQL
```
* `backend/app/models.py` – users, stores, riders, orders, order_items, order_status_history, rider_assignments, rider_locations
* `backend/app/services.py` – status machine, Haversine, assignment engine, simulation tick
* `backend/app/simulator.py` – background thread started/stopped by admin API
* `backend/app/routes.py` – all REST endpoints (`/api/...`), docs at `/docs`
* `backend/app/seed.py` – repeatable seed (5 stores, 10 riders, 200 orders around Nagpur)

## Order lifecycle (validated server-side)
`PENDING → ASSIGNED → ACCEPTED → PICKED_UP → IN_TRANSIT → DELIVERED`, plus `CANCELLED` (before pickup) and `FAILED` (after acceptance).
`ASSIGNED` can only be reached through the assignment engine. Every change is written to `order_status_history` with the acting user (NULL = simulation).
Riders may only set ACCEPTED / PICKED_UP / IN_TRANSIT / DELIVERED / FAILED on their own orders.

## Auto-assignment algorithm
1. Eligible = active, not `OFFLINE`, `active_orders < max_active_orders` (default 3).
2. `score = w_distance·haversine_km(rider, store) + w_load·active_orders + w_busy·[BUSY]` (defaults 1.0 / 2.0 / 1.5), **lowest wins**, ties by rider id (deterministic).
3. Weights and the limit are editable at runtime (Admin → Settings).
4. Assignment is one DB transaction: `SELECT … FOR UPDATE` on order and rider, re-validation after the lock, then insert assignment, update order
   (status, rider, ETA) and rider workload/availability.
5. Double-assignment protection: row locks + status re-check + **partial unique index** (one `is_current` assignment per order).
6. No eligible rider → `409 no_eligible_rider`, order stays `PENDING`.
7. Reassignment releases the old rider's workload, keeps full assignment history.

## Simulation
`POST /api/simulation/start {interval_seconds, auto_assign}` starts a backend thread; each tick (deterministic): auto-assigns pending orders,
ASSIGNED→ACCEPTED, rider moves 50% of the remaining distance to the store (→PICKED_UP when <0.3 km), →IN_TRANSIT, then moves 35% per tick to the customer
updating ETA, →DELIVERED on arrival (rider stats updated, location logged in `rider_locations`). The frontend only polls.

## Notes / scope
* Compact build: tables are created on startup (`create_all`); **Alembic migrations are not included**.
* Assignment settings are kept in memory (reset on restart); simulation state is per-process (run one backend instance).
* Shadcn UI was not used — Tailwind components are hand-written in `frontend/components/ui.tsx`.

## Screenshots / Demo video
_Add after running locally._
