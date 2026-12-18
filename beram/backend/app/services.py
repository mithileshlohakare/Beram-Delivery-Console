"""Business logic: status machine, Haversine, auto-assignment, simulation tick."""
import math
from datetime import timedelta
from sqlalchemy import select
from sqlalchemy.orm import Session
from .models import Order, Rider, Assignment, StatusHistory, RiderLocation, now


class DomainError(Exception):
    def __init__(self, message: str, status: int = 400, code: str = "bad_request"):
        self.message, self.status, self.code = message, status, code


# ---------------- configuration (editable from the admin Settings page) ----------------
CONFIG = {
    "w_distance": 1.0,   # score points per km between rider and store
    "w_load": 2.0,       # score points per active order already carried
    "w_busy": 1.5,       # flat penalty when rider is BUSY (vs AVAILABLE)
    "max_active_orders": 3,
    "speed_kmh": 25.0,   # used for ETA
    "prep_minutes": 5.0,
}

# ---------------- order status machine ----------------
ACTIVE = {"ASSIGNED", "ACCEPTED", "PICKED_UP", "IN_TRANSIT"}
TERMINAL = {"DELIVERED", "CANCELLED", "FAILED"}
TRANSITIONS = {
    "PENDING": {"ASSIGNED", "CANCELLED"},
    "ASSIGNED": {"ACCEPTED", "CANCELLED"},
    "ACCEPTED": {"PICKED_UP", "CANCELLED", "FAILED"},
    "PICKED_UP": {"IN_TRANSIT", "FAILED"},
    "IN_TRANSIT": {"DELIVERED", "FAILED"},
    "DELIVERED": set(), "CANCELLED": set(), "FAILED": set(),
}
RIDER_ALLOWED = {"ACCEPTED", "PICKED_UP", "IN_TRANSIT", "DELIVERED", "FAILED"}
# ASSIGNED is entered only through the assignment engine, never via the status API.
MANUAL_STATUS_BLOCKED = {"ASSIGNED"}


def haversine_km(lat1, lng1, lat2, lng2) -> float:
    r = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def refresh_availability(rider: Rider):
    """Keep availability consistent with workload (OFFLINE is set manually and never overridden)."""
    if rider.availability == "OFFLINE":
        return
    rider.availability = "BUSY" if rider.active_orders > 0 else "AVAILABLE"


def log(db: Session, order: Order, frm, to, user_id, note=None):
    db.add(StatusHistory(order_id=order.id, from_status=frm, to_status=to, changed_by=user_id, note=note))


def change_status(db: Session, order: Order, new: str, user_id: int | None, note: str | None = None, rider_only=False):
    if new in MANUAL_STATUS_BLOCKED:
        raise DomainError("ASSIGNED can only be set by assigning a rider", 422, "invalid_transition")
    if new not in TRANSITIONS.get(order.status, set()):
        raise DomainError(f"Invalid transition {order.status} -> {new}", 409, "invalid_transition")
    if rider_only and new not in RIDER_ALLOWED:
        raise DomainError(f"Riders cannot set status {new}", 403, "forbidden_transition")
    old = order.status
    order.status = new
    log(db, order, old, new, user_id, note)
    if new in TERMINAL:
        rider = order.rider
        if rider:
            rider.active_orders = max(0, rider.active_orders - 1)
            if new == "DELIVERED":
                order.delivered_at = now()
                minutes = (order.delivered_at - order.created_at).total_seconds() / 60
                n = rider.completed_deliveries
                rider.avg_delivery_min = round((rider.avg_delivery_min * n + minutes) / (n + 1), 2)
                rider.completed_deliveries = n + 1
            refresh_availability(rider)
        for a in order.assignments:
            a.is_current = False if new != "DELIVERED" else a.is_current
        order.eta = None if new != "DELIVERED" else order.eta
    return order


# ---------------- assignment engine ----------------
def eligible_riders(db: Session, exclude_rider_id: int | None = None):
    q = select(Rider).where(Rider.is_active.is_(True), Rider.availability != "OFFLINE",
                            Rider.active_orders < CONFIG["max_active_orders"])
    if exclude_rider_id:
        q = q.where(Rider.id != exclude_rider_id)
    return db.scalars(q).all()


def score_rider(rider: Rider, store) -> tuple[float, float]:
    """score = w_distance*km(rider->store) + w_load*active_orders + w_busy*(BUSY). LOWER is better."""
    d = haversine_km(rider.lat, rider.lng, store.lat, store.lng)
    s = CONFIG["w_distance"] * d + CONFIG["w_load"] * rider.active_orders + (CONFIG["w_busy"] if rider.availability == "BUSY" else 0)
    return round(s, 4), round(d, 3)


def pick_best(db: Session, order: Order, exclude_rider_id: int | None = None):
    ranked = []
    for r in eligible_riders(db, exclude_rider_id):
        s, d = score_rider(r, order.store)
        ranked.append((s, r.id, r, d))   # r.id breaks ties deterministically
    if not ranked:
        raise DomainError("No eligible rider available (all offline or at capacity)", 409, "no_eligible_rider")
    ranked.sort(key=lambda t: (t[0], t[1]))
    s, _, rider, d = ranked[0]
    return rider, s, d


def compute_eta(rider: Rider, order: Order):
    to_store = haversine_km(rider.lat, rider.lng, order.store.lat, order.store.lng)
    to_cust = haversine_km(order.store.lat, order.store.lng, order.lat, order.lng)
    mins = CONFIG["prep_minutes"] + (to_store + to_cust) / CONFIG["speed_kmh"] * 60
    return now() + timedelta(minutes=mins)


def assign(db: Session, order_id: int, rider_id: int | None, user_id: int | None, method: str):
    """Transactional assignment. rider_id=None -> auto pick. Handles first assignment and reassignment.
    Concurrency: row locks (SELECT ... FOR UPDATE on PostgreSQL) on order + rider, status re-check
    after the lock, and a partial UNIQUE index guaranteeing one current assignment per order."""
    order = db.execute(select(Order).where(Order.id == order_id).with_for_update()).scalar_one_or_none()
    if not order:
        raise DomainError("Order not found", 404, "not_found")
    reassign = order.status in ("ASSIGNED", "ACCEPTED")
    if order.status != "PENDING" and not reassign:
        raise DomainError(f"Order is {order.status}; cannot assign", 409, "not_assignable")
    if reassign and method == "AUTO":
        method = "REASSIGN"
    old_rider_id = order.rider_id if reassign else None

    score = dist = None
    if rider_id is None:
        rider, score, dist = pick_best(db, order, exclude_rider_id=old_rider_id)
        rider = db.execute(select(Rider).where(Rider.id == rider.id).with_for_update()).scalar_one()
    else:
        rider = db.execute(select(Rider).where(Rider.id == rider_id).with_for_update()).scalar_one_or_none()
        if not rider:
            raise DomainError("Rider not found", 404, "not_found")
        if rider.id == old_rider_id:
            raise DomainError("Order is already assigned to this rider", 409, "same_rider")
        score, dist = score_rider(rider, order.store)
    # re-validate after lock (another request may have changed the rider)
    if not rider.is_active or rider.availability == "OFFLINE":
        raise DomainError("Rider is offline or disabled", 409, "rider_unavailable")
    if rider.active_orders >= CONFIG["max_active_orders"]:
        raise DomainError("Rider has reached the active delivery limit", 409, "rider_at_capacity")

    if reassign:
        old = db.get(Rider, old_rider_id)
        if old:
            old.active_orders = max(0, old.active_orders - 1)
            refresh_availability(old)
        for a in order.assignments:
            a.is_current = False
        db.flush()  # free the unique slot before inserting the new current assignment
    db.add(Assignment(order_id=order.id, rider_id=rider.id, assigned_by=user_id, method=method,
                      score=score, distance_km=dist, is_current=True))
    old_status = order.status
    order.rider_id = rider.id
    order.status = "ASSIGNED"
    order.eta = compute_eta(rider, order)
    rider.active_orders += 1
    refresh_availability(rider)
    log(db, order, old_status, "ASSIGNED", user_id, f"{method} -> rider #{rider.id}")
    db.flush()
    db.expire(order, ["assignments", "history"])  # reload collections that were added via db.add
    return order, rider, score, dist


# ---------------- simulation ----------------
ARRIVE_KM = 0.3
STORE_STEP = 0.5     # fraction of remaining distance covered per tick toward store
CUSTOMER_STEP = 0.35


def _move(db, rider, lat, lng, frac):
    rider.lat += (lat - rider.lat) * frac
    rider.lng += (lng - rider.lng) * frac
    db.add(RiderLocation(rider_id=rider.id, lat=rider.lat, lng=rider.lng))


def simulation_tick(db: Session, auto_assign: bool = True) -> dict:
    """One deterministic step of the world. Called by the background thread (or directly in tests)."""
    stats = {"assigned": 0, "advanced": 0}
    if auto_assign:
        for o in db.scalars(select(Order).where(Order.status == "PENDING").order_by(Order.id).limit(20)).all():
            try:
                assign(db, o.id, None, None, "AUTO")
                stats["assigned"] += 1
            except DomainError:
                break
    for o in db.scalars(select(Order).where(Order.status.in_(ACTIVE)).order_by(Order.id)).all():
        r = o.rider
        if not r:
            continue
        if o.status == "ASSIGNED":
            change_status(db, o, "ACCEPTED", None, "simulation")
        elif o.status == "ACCEPTED":
            _move(db, r, o.store.lat, o.store.lng, STORE_STEP)
            if haversine_km(r.lat, r.lng, o.store.lat, o.store.lng) < ARRIVE_KM:
                r.lat, r.lng = o.store.lat, o.store.lng
                change_status(db, o, "PICKED_UP", None, "simulation")
        elif o.status == "PICKED_UP":
            change_status(db, o, "IN_TRANSIT", None, "simulation")
        elif o.status == "IN_TRANSIT":
            _move(db, r, o.lat, o.lng, CUSTOMER_STEP)
            left = haversine_km(r.lat, r.lng, o.lat, o.lng)
            o.eta = now() + timedelta(minutes=left / CONFIG["speed_kmh"] * 60)
            if left < ARRIVE_KM:
                r.lat, r.lng = o.lat, o.lng
                change_status(db, o, "DELIVERED", None, "simulation")
        stats["advanced"] += 1
    db.commit()
    return stats
