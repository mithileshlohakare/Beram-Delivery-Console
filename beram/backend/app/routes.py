from datetime import timedelta
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import select, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
import re

from .db import get_db
from .models import User, Store, Rider, Order, OrderItem, StatusHistory, Assignment, now
from .security import (verify_password, hash_password, create_token, current_user, require_admin, require_rider)
from . import services as svc
from .services import DomainError, CONFIG, TRANSITIONS
from .simulator import simulator

router = APIRouter(prefix="/api")
PHONE = re.compile(r"^\+?[0-9]{10,13}$")


def check_phone(v: str) -> str:
    if not PHONE.match(v):
        raise ValueError("phone must be 10-13 digits")
    return v


# ============================ serializers ============================
def iso(d):
    return d.isoformat() if d else None


def store_out(s: Store):
    return dict(id=s.id, name=s.name, address=s.address, lat=s.lat, lng=s.lng, phone=s.phone,
                is_active=s.is_active, created_at=iso(s.created_at))


def rider_out(r: Rider):
    return dict(id=r.id, user_id=r.user_id, name=r.user.name, email=r.user.email, phone=r.phone,
                vehicle_type=r.vehicle_type, vehicle_number=r.vehicle_number, availability=r.availability,
                lat=r.lat, lng=r.lng, active_orders=r.active_orders, completed_deliveries=r.completed_deliveries,
                avg_delivery_min=r.avg_delivery_min, rating=r.rating, is_active=r.is_active)


def order_out(o: Order, detail=False):
    d = dict(id=o.id, code=f"ORD-{o.id:05d}", store_id=o.store_id, store_name=o.store.name,
             store_lat=o.store.lat, store_lng=o.store.lng,
             customer_name=o.customer_name, customer_phone=o.customer_phone, address=o.address,
             lat=o.lat, lng=o.lng, total_amount=o.total_amount, payment_status=o.payment_status,
             status=o.status, rider_id=o.rider_id, rider_name=o.rider.user.name if o.rider else None,
             eta=iso(o.eta), created_at=iso(o.created_at), updated_at=iso(o.updated_at),
             delivered_at=iso(o.delivered_at))
    if detail:
        d["items"] = [dict(name=i.name, qty=i.qty, price=i.price) for i in o.items]
        d["history"] = [dict(from_status=h.from_status, to_status=h.to_status, note=h.note,
                             changed_by=h.user.name if h.user else "System", created_at=iso(h.created_at)) for h in o.history]
        d["assignments"] = [dict(rider_id=a.rider_id, rider_name=a.rider.user.name, method=a.method, score=a.score,
                                 distance_km=a.distance_km, is_current=a.is_current, created_at=iso(a.created_at))
                            for a in o.assignments]
        d["allowed_next"] = sorted(t for t in TRANSITIONS[o.status] if t != "ASSIGNED")
        if o.rider:
            d["rider"] = dict(lat=o.rider.lat, lng=o.rider.lng, phone=o.rider.phone)
    return d


def page(db, q, serializer, page_no, size):
    total = db.scalar(select(func.count()).select_from(q.order_by(None).subquery()))
    rows = db.scalars(q.limit(size).offset((page_no - 1) * size)).all()
    return {"items": [serializer(r) for r in rows], "total": total, "page": page_no, "page_size": size}


def get_or_404(db, model, id_, name):
    obj = db.get(model, id_)
    if not obj:
        raise HTTPException(404, f"{name} not found")
    return obj


# ============================ auth ============================
class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


@router.post("/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    u = db.scalar(select(User).where(User.email == body.email.lower()))
    if not u or not verify_password(body.password, u.password_hash):
        raise HTTPException(401, "Invalid email or password")
    if not u.is_active:
        raise HTTPException(403, "Account disabled")
    return {"access_token": create_token(u), "user": dict(id=u.id, name=u.name, email=u.email, role=u.role)}


@router.get("/auth/me")
def me(u: User = Depends(current_user)):
    return dict(id=u.id, name=u.name, email=u.email, role=u.role)


# ============================ stores ============================
class StoreIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    address: str = Field(min_length=3, max_length=255)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    phone: str
    is_active: bool = True
    phone_ok = field_validator("phone")(check_phone)


@router.get("/stores")
def list_stores(search: str | None = None, active: bool | None = None, page_no: int = Query(1, alias="page", ge=1),
                page_size: int = Query(20, ge=1, le=200), db: Session = Depends(get_db), _: User = Depends(current_user)):
    q = select(Store).order_by(Store.id)
    if search:
        q = q.where(Store.name.ilike(f"%{search}%"))
    if active is not None:
        q = q.where(Store.is_active == active)
    return page(db, q, store_out, page_no, page_size)


@router.post("/stores", status_code=201)
def create_store(b: StoreIn, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    s = Store(**b.model_dump())
    db.add(s)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Store name already exists")
    return store_out(s)


@router.get("/stores/{id}")
def get_store(id: int, db: Session = Depends(get_db), _: User = Depends(current_user)):
    s = get_or_404(db, Store, id, "Store")
    out = store_out(s)
    out["order_count"] = db.scalar(select(func.count()).select_from(Order).where(Order.store_id == id))
    return out


@router.put("/stores/{id}")
def update_store(id: int, b: StoreIn, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    s = get_or_404(db, Store, id, "Store")
    for k, v in b.model_dump().items():
        setattr(s, k, v)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Store name already exists")
    return store_out(s)


@router.delete("/stores/{id}")
def deactivate_store(id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    s = get_or_404(db, Store, id, "Store")
    s.is_active = False  # soft delete keeps order history intact
    db.commit()
    return store_out(s)


# ============================ riders ============================
class RiderIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str
    password: str | None = Field(default=None, min_length=6)
    vehicle_type: Literal["BIKE", "SCOOTER", "BICYCLE", "EV"] = "BIKE"
    vehicle_number: str = Field(min_length=4, max_length=30)
    availability: Literal["AVAILABLE", "BUSY", "OFFLINE"] = "AVAILABLE"
    lat: float = Field(default=21.1458, ge=-90, le=90)
    lng: float = Field(default=79.0882, ge=-180, le=180)
    phone_ok = field_validator("phone")(check_phone)


@router.get("/riders")
def list_riders(search: str | None = None, availability: str | None = None, page_no: int = Query(1, alias="page", ge=1),
                page_size: int = Query(20, ge=1, le=200), sort: str = "id", db: Session = Depends(get_db),
                _: User = Depends(require_admin)):
    q = select(Rider).join(User, Rider.user_id == User.id)
    if search:
        q = q.where(or_(User.name.ilike(f"%{search}%"), User.email.ilike(f"%{search}%"), Rider.vehicle_number.ilike(f"%{search}%")))
    if availability:
        q = q.where(Rider.availability == availability)
    cols = {"id": Rider.id, "name": User.name, "active_orders": Rider.active_orders,
            "completed_deliveries": Rider.completed_deliveries, "rating": Rider.rating, "avg_delivery_min": Rider.avg_delivery_min}
    col = cols.get(sort.lstrip("-"), Rider.id)
    q = q.order_by(col.desc() if sort.startswith("-") else col.asc())
    return page(db, q, rider_out, page_no, page_size)


@router.post("/riders", status_code=201)
def create_rider(b: RiderIn, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    if not b.password:
        raise HTTPException(422, "password is required")
    u = User(email=b.email.lower(), password_hash=hash_password(b.password), name=b.name, role="RIDER")
    r = Rider(user=u, phone=b.phone, vehicle_type=b.vehicle_type, vehicle_number=b.vehicle_number,
              availability=b.availability, lat=b.lat, lng=b.lng)
    db.add_all([u, r])
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Email or vehicle number already in use")
    return rider_out(r)


@router.get("/riders/{id}")
def get_rider(id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    r = get_or_404(db, Rider, id, "Rider")
    out = rider_out(r)
    cur = db.scalars(select(Order).where(Order.rider_id == id, Order.status.in_(svc.ACTIVE)).order_by(Order.id.desc())).all()
    recent = db.scalars(select(Order).where(Order.rider_id == id, Order.status.in_(svc.TERMINAL)).order_by(Order.updated_at.desc()).limit(10)).all()
    out["current_orders"] = [order_out(o) for o in cur]
    out["recent_orders"] = [order_out(o) for o in recent]
    out["failed_deliveries"] = db.scalar(select(func.count()).select_from(Order).where(Order.rider_id == id, Order.status == "FAILED"))
    return out


@router.put("/riders/{id}")
def update_rider(id: int, b: RiderIn, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    r = get_or_404(db, Rider, id, "Rider")
    r.user.name, r.user.email = b.name, b.email.lower()
    if b.password:
        r.user.password_hash = hash_password(b.password)
    r.phone, r.vehicle_type, r.vehicle_number = b.phone, b.vehicle_type, b.vehicle_number
    r.availability, r.lat, r.lng = b.availability, b.lat, b.lng
    svc.refresh_availability(r)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Email or vehicle number already in use")
    return rider_out(r)


@router.delete("/riders/{id}")
def disable_rider(id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    r = get_or_404(db, Rider, id, "Rider")
    if r.active_orders > 0:
        raise HTTPException(409, "Rider has active deliveries; reassign them first")
    r.is_active, r.availability, r.user.is_active = False, "OFFLINE", False
    db.commit()
    return rider_out(r)


# ============================ orders ============================
class ItemIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    qty: int = Field(ge=1, le=100)
    price: float = Field(gt=0)


class OrderIn(BaseModel):
    store_id: int
    customer_name: str = Field(min_length=2, max_length=120)
    customer_phone: str
    address: str = Field(min_length=5, max_length=255)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    items: list[ItemIn] = Field(min_length=1)
    payment_status: Literal["PAID", "UNPAID"] = "UNPAID"
    auto_assign: bool = False
    phone_ok = field_validator("customer_phone")(check_phone)


class OrderUpdate(BaseModel):
    customer_name: str = Field(min_length=2, max_length=120)
    customer_phone: str
    address: str = Field(min_length=5, max_length=255)
    payment_status: Literal["PAID", "UNPAID", "REFUNDED"]
    phone_ok = field_validator("customer_phone")(check_phone)


class StatusIn(BaseModel):
    status: str
    note: str | None = None


class AssignIn(BaseModel):
    rider_id: int | None = None


@router.get("/orders")
def list_orders(status: str | None = None, store_id: int | None = None, rider_id: int | None = None,
                search: str | None = None, sort: str = "-created_at", page_no: int = Query(1, alias="page", ge=1),
                page_size: int = Query(20, ge=1, le=200), db: Session = Depends(get_db), _: User = Depends(require_admin)):
    q = select(Order)
    if status:
        q = q.where(Order.status == status)
    if store_id:
        q = q.where(Order.store_id == store_id)
    if rider_id:
        q = q.where(Order.rider_id == rider_id)
    if search:
        conds = [Order.customer_name.ilike(f"%{search}%"), Order.customer_phone.ilike(f"%{search}%"), Order.address.ilike(f"%{search}%")]
        digits = re.sub(r"\D", "", search)
        if digits and (search.upper().startswith(("ORD", "#")) or search.isdigit()):
            conds.append(Order.id == int(digits))
        q = q.where(or_(*conds))
    cols = {"id": Order.id, "created_at": Order.created_at, "total_amount": Order.total_amount,
            "status": Order.status, "customer_name": Order.customer_name}
    col = cols.get(sort.lstrip("-"), Order.created_at)
    q = q.order_by(col.desc() if sort.startswith("-") else col.asc(), Order.id.desc())
    return page(db, q, order_out, page_no, page_size)


@router.post("/orders", status_code=201)
def create_order(b: OrderIn, db: Session = Depends(get_db), u: User = Depends(require_admin)):
    store = get_or_404(db, Store, b.store_id, "Store")
    if not store.is_active:
        raise HTTPException(409, "Store is inactive")
    o = Order(store_id=store.id, customer_name=b.customer_name, customer_phone=b.customer_phone, address=b.address,
              lat=b.lat, lng=b.lng, payment_status=b.payment_status, status="PENDING",
              total_amount=round(sum(i.qty * i.price for i in b.items), 2),
              items=[OrderItem(**i.model_dump()) for i in b.items])
    db.add(o)
    db.flush()
    svc.log(db, o, None, "PENDING", u.id, "Order created")
    if b.auto_assign:
        try:
            svc.assign(db, o.id, None, u.id, "AUTO")
        except DomainError:
            pass  # stays PENDING; admin can retry
    db.commit()
    return order_out(o, True)


@router.get("/orders/{id}")
def get_order(id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return order_out(get_or_404(db, Order, id, "Order"), True)


@router.put("/orders/{id}")
def update_order(id: int, b: OrderUpdate, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    o = get_or_404(db, Order, id, "Order")
    if o.status in svc.TERMINAL:
        raise HTTPException(409, "Finished orders cannot be edited")
    o.customer_name, o.customer_phone, o.address, o.payment_status = b.customer_name, b.customer_phone, b.address, b.payment_status
    db.commit()
    return order_out(o, True)


def _do_assign(db, id, rider_id, user, method):
    try:
        order, rider, score, dist = svc.assign(db, id, rider_id, user.id, method)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise DomainError("Order was assigned concurrently", 409, "double_assignment")
    except Exception:
        db.rollback()
        raise
    return {"order": order_out(order, True), "rider": rider_out(rider), "score": score, "distance_km": dist}


@router.post("/orders/{id}/assign")
def manual_assign(id: int, b: AssignIn, db: Session = Depends(get_db), u: User = Depends(require_admin)):
    if not b.rider_id:
        raise HTTPException(422, "rider_id is required")
    return _do_assign(db, id, b.rider_id, u, "MANUAL")


@router.post("/orders/{id}/auto-assign")
def auto_assign(id: int, db: Session = Depends(get_db), u: User = Depends(require_admin)):
    return _do_assign(db, id, None, u, "AUTO")


@router.post("/orders/{id}/reassign")
def reassign(id: int, b: AssignIn, db: Session = Depends(get_db), u: User = Depends(require_admin)):
    return _do_assign(db, id, b.rider_id, u, "MANUAL" if b.rider_id else "AUTO")


@router.post("/orders/{id}/status")
def set_status(id: int, b: StatusIn, db: Session = Depends(get_db), u: User = Depends(require_admin)):
    o = get_or_404(db, Order, id, "Order")
    if b.status not in TRANSITIONS:
        raise HTTPException(422, f"Unknown status {b.status}")
    svc.change_status(db, o, b.status, u.id, b.note)
    db.commit()
    return order_out(o, True)


# ============================ rider portal ============================
def my_rider(db: Session, u: User) -> Rider:
    r = db.scalar(select(Rider).where(Rider.user_id == u.id))
    if not r or not r.is_active:
        raise HTTPException(403, "Rider profile not found or disabled")
    return r


def my_order(db, u, id) -> Order:
    r = my_rider(db, u)
    o = get_or_404(db, Order, id, "Order")
    if o.rider_id != r.id:
        raise HTTPException(403, "This order is not assigned to you")
    return o


@router.get("/rider/dashboard")
def rider_dashboard(db: Session = Depends(get_db), u: User = Depends(require_rider)):
    r = my_rider(db, u)
    today = now().replace(hour=0, minute=0, second=0, microsecond=0)
    active = db.scalars(select(Order).where(Order.rider_id == r.id, Order.status.in_(svc.ACTIVE)).order_by(Order.id)).all()
    done_today = db.scalar(select(func.count()).select_from(Order).where(Order.rider_id == r.id, Order.status == "DELIVERED", Order.delivered_at >= today))
    return {"rider": rider_out(r), "active_orders": [order_out(o) for o in active], "delivered_today": done_today,
            "stats": {"completed": r.completed_deliveries, "avg_delivery_min": r.avg_delivery_min, "rating": r.rating, "active": r.active_orders}}


@router.get("/rider/orders")
def rider_orders(scope: Literal["active", "history", "all"] = "active", page_no: int = Query(1, alias="page", ge=1),
                 page_size: int = Query(20, ge=1, le=100), db: Session = Depends(get_db), u: User = Depends(require_rider)):
    r = my_rider(db, u)
    q = select(Order).where(Order.rider_id == r.id)
    if scope == "active":
        q = q.where(Order.status.in_(svc.ACTIVE))
    elif scope == "history":
        q = q.where(Order.status.in_(svc.TERMINAL))
    return page(db, q.order_by(Order.updated_at.desc()), order_out, page_no, page_size)


@router.get("/rider/orders/{id}")
def rider_order(id: int, db: Session = Depends(get_db), u: User = Depends(require_rider)):
    return order_out(my_order(db, u, id), True)


@router.post("/rider/orders/{id}/accept")
def rider_accept(id: int, db: Session = Depends(get_db), u: User = Depends(require_rider)):
    o = my_order(db, u, id)
    if o.status != "ASSIGNED":
        raise HTTPException(409, f"Order is {o.status}; only ASSIGNED orders can be accepted")
    svc.change_status(db, o, "ACCEPTED", u.id, "Accepted by rider", rider_only=True)
    db.commit()
    return order_out(o, True)


@router.post("/rider/orders/{id}/status")
def rider_status(id: int, b: StatusIn, db: Session = Depends(get_db), u: User = Depends(require_rider)):
    o = my_order(db, u, id)
    if b.status not in TRANSITIONS:
        raise HTTPException(422, f"Unknown status {b.status}")
    svc.change_status(db, o, b.status, u.id, b.note, rider_only=True)
    db.commit()
    return order_out(o, True)


# ============================ admin: dashboard / analytics / settings ============================
@router.get("/admin/dashboard")
def dashboard(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    by_status = dict(db.execute(select(Order.status, func.count()).group_by(Order.status)).all())
    total = sum(by_status.values())
    rc = dict(db.execute(select(Rider.availability, func.count()).where(Rider.is_active.is_(True)).group_by(Rider.availability)).all())
    since = now() - timedelta(days=13)
    orders = db.execute(select(Order.created_at, Order.status).where(Order.created_at >= since)).all()
    trend = {}
    for i in range(14):
        trend[(since + timedelta(days=i)).strftime("%Y-%m-%d")] = {"orders": 0, "delivered": 0}
    for c, s in orders:
        k = c.strftime("%Y-%m-%d")
        if k in trend:
            trend[k]["orders"] += 1
            trend[k]["delivered"] += s == "DELIVERED"
    top = db.scalars(select(Rider).where(Rider.is_active.is_(True)).order_by(Rider.completed_deliveries.desc()).limit(6)).all()
    recent = db.scalars(select(Order).order_by(Order.created_at.desc(), Order.id.desc()).limit(8)).all()
    return {
        "cards": {"total_orders": total, "pending_orders": by_status.get("PENDING", 0),
                  "active_deliveries": sum(by_status.get(s, 0) for s in svc.ACTIVE),
                  "completed_deliveries": by_status.get("DELIVERED", 0), "failed_deliveries": by_status.get("FAILED", 0),
                  "available_riders": rc.get("AVAILABLE", 0), "busy_riders": rc.get("BUSY", 0), "offline_riders": rc.get("OFFLINE", 0)},
        "status_distribution": [{"status": k, "count": v} for k, v in sorted(by_status.items())],
        "order_trend": [{"date": k, **v} for k, v in trend.items()],
        "rider_performance": [{"name": r.user.name, "completed": r.completed_deliveries, "avg_min": r.avg_delivery_min} for r in top],
        "recent_orders": [order_out(o) for o in recent],
        "simulation": simulator.status(),
    }


@router.get("/admin/analytics")
def analytics(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    daily = {}
    for c, amt, s in db.execute(select(Order.created_at, Order.total_amount, Order.status)):
        k = c.strftime("%Y-%m-%d")
        d = daily.setdefault(k, {"date": k, "orders": 0, "revenue": 0.0})
        d["orders"] += 1
        if s == "DELIVERED":
            d["revenue"] += amt
    stores = db.execute(select(Store.name, func.count(Order.id), func.coalesce(func.sum(Order.total_amount), 0))
                        .join(Order, Order.store_id == Store.id, isouter=True).group_by(Store.id, Store.name)).all()
    riders = db.scalars(select(Rider).order_by(Rider.completed_deliveries.desc())).all()
    total = db.scalar(select(func.count()).select_from(Order)) or 0
    delivered = db.scalar(select(func.count()).select_from(Order).where(Order.status == "DELIVERED")) or 0
    failed = db.scalar(select(func.count()).select_from(Order).where(Order.status.in_(["FAILED", "CANCELLED"]))) or 0
    avg = db.scalar(select(func.avg(Rider.avg_delivery_min)).where(Rider.completed_deliveries > 0))
    return {"daily": [daily[k] for k in sorted(daily)][-30:],
            "by_store": [{"store": n, "orders": c, "revenue": round(float(r), 2)} for n, c, r in stores],
            "rider_performance": [{"name": r.user.name, "completed": r.completed_deliveries, "avg_min": r.avg_delivery_min, "rating": r.rating} for r in riders],
            "summary": {"delivery_rate": round(delivered / total * 100, 1) if total else 0,
                        "failure_rate": round(failed / total * 100, 1) if total else 0,
                        "avg_delivery_min": round(avg or 0, 1)}}


class SettingsIn(BaseModel):
    w_distance: float = Field(ge=0, le=100)
    w_load: float = Field(ge=0, le=100)
    w_busy: float = Field(ge=0, le=100)
    max_active_orders: int = Field(ge=1, le=20)


@router.get("/admin/settings")
def get_settings(_: User = Depends(require_admin)):
    return {k: CONFIG[k] for k in ("w_distance", "w_load", "w_busy", "max_active_orders")}


@router.put("/admin/settings")
def put_settings(b: SettingsIn, _: User = Depends(require_admin)):
    CONFIG.update(b.model_dump())
    return get_settings()


# ============================ simulation ============================
class SimStart(BaseModel):
    interval_seconds: float = Field(default=3.0, ge=0.5, le=60)
    auto_assign: bool = True


@router.post("/simulation/start")
def sim_start(b: SimStart | None = None, _: User = Depends(require_admin)):
    b = b or SimStart()
    simulator.start(b.interval_seconds, b.auto_assign)
    return simulator.status()


@router.post("/simulation/stop")
def sim_stop(_: User = Depends(require_admin)):
    simulator.stop()
    return simulator.status()


@router.get("/simulation/status")
def sim_status(_: User = Depends(require_admin)):
    return simulator.status()
