import threading
from concurrent.futures import ThreadPoolExecutor
from sqlalchemy import select, func
from app import services as svc
from app.db import SessionLocal
from app.models import Order, Rider, Assignment
from app.simulator import simulator
from app.seed import seed
from tests.conftest import login


# ---------- auth & RBAC ----------
def test_login_and_me(client, admin):
    r = client.get("/api/auth/me", headers=admin)
    assert r.status_code == 200 and r.json()["role"] == "ADMIN"


def test_bad_login(client):
    assert client.post("/api/auth/login", json={"email": "admin@t.io", "password": "nope"}).status_code == 401


def test_requires_token(client):
    assert client.get("/api/orders").status_code == 401


def test_rider_cannot_use_admin_routes(client, rider1):
    assert client.get("/api/orders", headers=rider1).status_code == 403
    assert client.get("/api/admin/dashboard", headers=rider1).status_code == 403


def test_admin_cannot_use_rider_routes(client, admin):
    assert client.get("/api/rider/dashboard", headers=admin).status_code == 403


# ---------- orders ----------
def test_create_order_total_and_history(client, new_order):
    o = new_order()
    assert o["status"] == "PENDING" and o["total_amount"] == 200
    assert o["history"][0]["to_status"] == "PENDING"


def test_order_validation(client, admin):
    r = client.post("/api/orders", json={"store_id": 1}, headers=admin)
    assert r.status_code == 422 and r.json()["error"]["code"] == "validation_error"


def test_invalid_transition_rejected(client, admin, new_order):
    o = new_order()
    r = client.post(f"/api/orders/{o['id']}/status", json={"status": "DELIVERED"}, headers=admin)
    assert r.status_code == 409 and r.json()["error"]["code"] == "invalid_transition"


def test_cannot_set_assigned_via_status_api(client, admin, new_order):
    o = new_order()
    assert client.post(f"/api/orders/{o['id']}/status", json={"status": "ASSIGNED"}, headers=admin).status_code == 422


def test_full_lifecycle_by_rider(client, admin, rider1, new_order, db):
    o = new_order()
    r = client.post(f"/api/orders/{o['id']}/assign", json={"rider_id": 1}, headers=admin)
    assert r.status_code == 200
    assert client.post(f"/api/rider/orders/{o['id']}/accept", headers=rider1).status_code == 200
    for s in ["PICKED_UP", "IN_TRANSIT", "DELIVERED"]:
        assert client.post(f"/api/rider/orders/{o['id']}/status", json={"status": s}, headers=rider1).status_code == 200
    final = client.get(f"/api/orders/{o['id']}", headers=admin).json()
    assert final["status"] == "DELIVERED"
    assert [h["to_status"] for h in final["history"]] == ["PENDING", "ASSIGNED", "ACCEPTED", "PICKED_UP", "IN_TRANSIT", "DELIVERED"]
    assert final["history"][2]["changed_by"] == "Rider 1"   # who performed the update is recorded
    rd = client.get("/api/riders/1", headers=admin).json()
    assert rd["completed_deliveries"] == 1 and rd["active_orders"] == 0 and rd["availability"] == "AVAILABLE"


def test_rider_cannot_cancel_or_touch_others(client, admin, rider1, new_order):
    o = new_order()
    client.post(f"/api/orders/{o['id']}/assign", json={"rider_id": 1}, headers=admin)
    assert client.post(f"/api/rider/orders/{o['id']}/status", json={"status": "CANCELLED"}, headers=rider1).status_code in (403, 409)
    o2 = new_order()
    client.post(f"/api/orders/{o2['id']}/assign", json={"rider_id": 2}, headers=admin)
    assert client.get(f"/api/rider/orders/{o2['id']}", headers=rider1).status_code == 403


# ---------- haversine ----------
def test_haversine():
    assert svc.haversine_km(21.1458, 79.0882, 21.1458, 79.0882) == 0
    # Nagpur -> Mumbai is ~ 686 km (great circle)
    d = svc.haversine_km(21.1458, 79.0882, 19.0760, 72.8777)
    assert 680 < d < 700
    assert abs(svc.haversine_km(0, 0, 0, 1) - 111.19) < 0.1


# ---------- assignment ----------
def test_auto_assign_picks_closest_eligible_and_skips_offline(client, admin, new_order):
    o = new_order()
    r = client.post(f"/api/orders/{o['id']}/auto-assign", headers=admin)
    assert r.status_code == 200
    body = r.json()
    assert body["rider"]["id"] == 1                      # rider 3 is closer but OFFLINE
    assert body["order"]["status"] == "ASSIGNED" and body["distance_km"] < 1
    assert body["rider"]["active_orders"] == 1 and body["rider"]["availability"] == "BUSY"
    assert body["order"]["assignments"][0]["method"] == "AUTO"


def test_auto_assign_respects_load_weight(client, admin, new_order):
    # rider1 already has 3 active -> at limit -> excluded, rider2 must win despite distance
    for _ in range(3):
        o = new_order()
        client.post(f"/api/orders/{o['id']}/assign", json={"rider_id": 1}, headers=admin)
    o = new_order()
    r = client.post(f"/api/orders/{o['id']}/auto-assign", headers=admin)
    assert r.json()["rider"]["id"] == 2


def test_no_eligible_rider(client, admin, new_order):
    client.put("/api/riders/2", headers=admin, json={"name": "Rider 2", "email": "r2@t.io", "phone": "+919900000002",
               "vehicle_type": "BIKE", "vehicle_number": "MH31 T 2000", "availability": "OFFLINE", "lat": 21.2, "lng": 79.15})
    client.put("/api/riders/1", headers=admin, json={"name": "Rider 1", "email": "r1@t.io", "phone": "+919900000001",
               "vehicle_type": "BIKE", "vehicle_number": "MH31 T 1000", "availability": "OFFLINE", "lat": 21.2, "lng": 79.15})
    o = new_order()
    r = client.post(f"/api/orders/{o['id']}/auto-assign", headers=admin)
    assert r.status_code == 409 and r.json()["error"]["code"] == "no_eligible_rider"
    assert client.get(f"/api/orders/{o['id']}", headers=admin).json()["status"] == "PENDING"


def test_double_assignment_prevented(client, admin, new_order):
    o = new_order()
    assert client.post(f"/api/orders/{o['id']}/auto-assign", headers=admin).status_code == 200
    # a second *first-assignment* attempt through the engine is a reassign, never a duplicate current assignment
    r = client.post(f"/api/orders/{o['id']}/assign", json={"rider_id": 1}, headers=admin)
    assert r.status_code == 409 and r.json()["error"]["code"] == "same_rider"
    s = SessionLocal()
    assert s.scalar(select(func.count()).select_from(Assignment).where(Assignment.order_id == o["id"], Assignment.is_current)) == 1
    s.close()


def test_db_constraint_blocks_two_current_assignments(db, client, new_order):
    from sqlalchemy.exc import IntegrityError
    o = new_order()
    db.add(Assignment(order_id=o["id"], rider_id=1, method="MANUAL", is_current=True))
    db.commit()
    db.add(Assignment(order_id=o["id"], rider_id=2, method="MANUAL", is_current=True))
    try:
        db.commit()
        assert False, "unique index should have rejected this"
    except IntegrityError:
        db.rollback()


def test_concurrent_assign_only_one_wins(client, admin, new_order):
    o = new_order()
    results = []

    def go(rid):
        s = SessionLocal()
        try:
            svc.assign(s, o["id"], rid, None, "MANUAL")
            s.commit()
            results.append("ok")
        except Exception as e:
            s.rollback()
            results.append(type(e).__name__)
        finally:
            s.close()
    ts = [threading.Thread(target=go, args=(i,)) for i in (1, 2)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    s = SessionLocal()
    assert s.scalar(select(func.count()).select_from(Assignment).where(Assignment.order_id == o["id"], Assignment.is_current)) == 1
    s.close()


def test_reassign_moves_workload_and_keeps_history(client, admin, new_order):
    o = new_order()
    client.post(f"/api/orders/{o['id']}/assign", json={"rider_id": 1}, headers=admin)
    r = client.post(f"/api/orders/{o['id']}/reassign", json={"rider_id": 2}, headers=admin)
    assert r.status_code == 200
    assert client.get("/api/riders/1", headers=admin).json()["active_orders"] == 0
    assert client.get("/api/riders/2", headers=admin).json()["active_orders"] == 1
    a = r.json()["order"]["assignments"]
    assert len(a) == 2 and [x["is_current"] for x in a] == [False, True]


def test_cancel_frees_rider(client, admin, new_order):
    o = new_order()
    client.post(f"/api/orders/{o['id']}/assign", json={"rider_id": 1}, headers=admin)
    assert client.post(f"/api/orders/{o['id']}/status", json={"status": "CANCELLED"}, headers=admin).status_code == 200
    rd = client.get("/api/riders/1", headers=admin).json()
    assert rd["active_orders"] == 0 and rd["availability"] == "AVAILABLE"


# ---------- simulation ----------
def test_simulation_delivers_order_and_moves_rider(client, admin, new_order, db):
    o = new_order(auto_assign=True)
    assert o["status"] == "ASSIGNED"
    start = db.get(Rider, o["rider_id"])
    start_pos = (start.lat, start.lng)
    seen = []
    for _ in range(60):
        s = SessionLocal()
        svc.simulation_tick(s)
        seen.append(s.get(Order, o["id"]).status)
        s.close()
        if seen[-1] == "DELIVERED":
            break
    assert seen[-1] == "DELIVERED"
    assert ["ACCEPTED", "PICKED_UP", "IN_TRANSIT", "DELIVERED"] == [x for i, x in enumerate(seen) if i == 0 or x != seen[i - 1]][-4:]
    s = SessionLocal()
    r = s.get(Rider, o["rider_id"])
    assert abs(r.lat - ORDER_LAT) < 1e-6 and (r.lat, r.lng) != start_pos
    assert r.completed_deliveries == 1 and r.active_orders == 0
    s.close()


ORDER_LAT = 21.14


def test_simulation_assigns_pending_orders(client, admin, new_order):
    o = new_order()
    s = SessionLocal()
    stats = svc.simulation_tick(s)
    assert stats["assigned"] == 1
    assert s.get(Order, o["id"]).status in ("ASSIGNED", "ACCEPTED")
    s.close()


def test_simulation_start_stop_api(client, admin):
    r = client.post("/api/simulation/start", json={"interval_seconds": 0.5}, headers=admin)
    assert r.json()["running"] is True
    assert client.get("/api/simulation/status", headers=admin).json()["running"] is True
    assert client.post("/api/simulation/stop", headers=admin).json()["running"] is False


# ---------- dashboard / seed ----------
def test_dashboard_stats_match_data(client, admin, new_order, db):
    new_order(); new_order()
    o = new_order()
    client.post(f"/api/orders/{o['id']}/assign", json={"rider_id": 1}, headers=admin)
    c = client.get("/api/admin/dashboard", headers=admin).json()["cards"]
    assert c["total_orders"] == 3 and c["pending_orders"] == 2 and c["active_deliveries"] == 1
    assert c["busy_riders"] == 1 and c["available_riders"] == 1 and c["offline_riders"] == 1


def test_seed_counts_and_demo_logins(client, db):
    from app.db import Base, engine
    Base.metadata.drop_all(engine); Base.metadata.create_all(engine)
    s = SessionLocal(); seed(s); s.close()
    assert login(client, "admin@beram.demo", "Admin@123")
    h = login(client, "rider1@beram.demo", "Rider@123")
    assert client.get("/api/rider/dashboard", headers=h).status_code == 200
    s = SessionLocal()
    assert s.scalar(select(func.count()).select_from(Order)) == 200
    assert s.scalar(select(func.count()).select_from(Rider)) == 10
    # no rider exceeds limit, and counters equal real active orders
    for r in s.scalars(select(Rider)):
        real = s.scalar(select(func.count()).select_from(Order).where(Order.rider_id == r.id, Order.status.in_(svc.ACTIVE)))
        assert r.active_orders == real
    s.close()
    a = login(client, "admin@beram.demo", "Admin@123")
    assert client.get("/api/admin/analytics", headers=a).status_code == 200
