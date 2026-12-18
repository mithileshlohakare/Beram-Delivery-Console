"""Repeatable seed: `python -m app.seed` (drops & recreates all tables, fixed RNG seed)."""
import random
from datetime import timedelta
from .db import Base, engine, SessionLocal
from .models import User, Store, Rider, Order, OrderItem, StatusHistory, Assignment, now
from .security import hash_password
from .services import haversine_km, ACTIVE, CONFIG

STORES = [
    ("BERAM Sitabuldi", "Sitabuldi Main Rd, Nagpur", 21.1498, 79.0806, "+917120000001"),
    ("BERAM Dharampeth", "Dharampeth, Nagpur", 21.1350, 79.0650, "+917120000002"),
    ("BERAM Sadar", "Sadar, Nagpur", 21.1630, 79.0850, "+917120000003"),
    ("BERAM Manish Nagar", "Manish Nagar, Nagpur", 21.0950, 79.0620, "+917120000004"),
    ("BERAM Wardha Road", "Wardha Road, Nagpur", 21.1100, 79.0500, "+917120000005"),
]
AREAS = ["Dharampeth", "Sitabuldi", "Sadar", "Manish Nagar", "Ramdaspeth", "Laxmi Nagar", "Bajaj Nagar", "Pratap Nagar",
         "Trimurti Nagar", "Civil Lines", "Mankapur", "Itwari", "Gandhibagh", "Nandanvan", "Hingna Road"]
FIRST = ["Aarav", "Vivaan", "Aditya", "Sai", "Ishaan", "Ananya", "Diya", "Kavya", "Riya", "Meera", "Rohan", "Neha", "Pooja", "Amit", "Sneha"]
LAST = ["Deshmukh", "Patil", "Joshi", "Kulkarni", "Wankhede", "Bhoyar", "Gadkari", "Thakre", "Meshram", "Raut", "Sharma", "Pande"]
FOOD = [("Paneer Tikka Pizza", 349), ("Veg Biryani", 229), ("Masala Dosa", 129), ("Cold Coffee", 99), ("Chicken Roll", 179),
        ("Butter Naan", 45), ("Dal Tadka", 189), ("Gulab Jamun", 79), ("Burger Combo", 249), ("Pav Bhaji", 149)]
BASE = (21.1458, 79.0882)


def seed(db, n_orders=200, rng_seed=42, bcrypt_once=True):
    rnd = random.Random(rng_seed)
    admin_pw, rider_pw = hash_password("Admin@123"), hash_password("Rider@123")
    db.add(User(email="admin@beram.demo", password_hash=admin_pw, name="BERAM Admin", role="ADMIN"))
    stores = [Store(name=n, address=a, lat=la, lng=lo, phone=p) for n, a, la, lo, p in STORES]
    db.add_all(stores)
    avail = ["AVAILABLE"] * 5 + ["BUSY"] * 3 + ["OFFLINE"] * 2
    riders = []
    for i in range(1, 11):
        u = User(email=f"rider{i}@beram.demo", password_hash=rider_pw, name=f"{rnd.choice(FIRST)} {rnd.choice(LAST)}", role="RIDER")
        r = Rider(user=u, phone=f"+9199000000{i:02d}", vehicle_type=rnd.choice(["BIKE", "SCOOTER", "EV"]),
                  vehicle_number=f"MH31 AB {1000 + i}", availability="AVAILABLE",
                  lat=BASE[0] + rnd.uniform(-0.05, 0.05), lng=BASE[1] + rnd.uniform(-0.05, 0.05),
                  rating=round(rnd.uniform(3.9, 5.0), 1))
        riders.append(r)
        db.add_all([u, r])
    db.flush()

    # status mix: mostly history (delivered), some live, some pending / failed / cancelled
    mix = ["DELIVERED"] * 125 + ["PENDING"] * 20 + ["ASSIGNED"] * 4 + ["ACCEPTED"] * 3 + ["PICKED_UP"] * 2 + ["IN_TRANSIT"] * 4 \
        + ["CANCELLED"] * 14 + ["FAILED"] * 16
    mix = (mix + ["DELIVERED"] * n_orders)[:n_orders]
    rnd.shuffle(mix)
    online = [r for i, r in enumerate(riders) if avail[i] != "OFFLINE"]
    totals = {r.id: [0, 0.0] for r in riders}
    for idx, status in enumerate(mix):
        store = rnd.choice(stores)
        age_min = rnd.uniform(5, 60) if status in ACTIVE | {"PENDING"} else rnd.uniform(60, 14 * 24 * 60)
        created = now() - timedelta(minutes=age_min)
        lat, lng = BASE[0] + rnd.uniform(-0.08, 0.08), BASE[1] + rnd.uniform(-0.08, 0.08)
        items = [OrderItem(name=f, qty=rnd.randint(1, 3), price=p) for f, p in rnd.sample(FOOD, rnd.randint(1, 3))]
        total = round(sum(i.qty * i.price for i in items) + 30, 2)
        o = Order(store_id=store.id, customer_name=f"{rnd.choice(FIRST)} {rnd.choice(LAST)}",
                  customer_phone=f"+9198{rnd.randint(10000000, 99999999)}", address=f"{rnd.randint(1, 120)}, {rnd.choice(AREAS)}, Nagpur",
                  lat=lat, lng=lng, total_amount=total, status=status, items=items, created_at=created, updated_at=created,
                  payment_status="PAID" if status == "DELIVERED" or rnd.random() < .5 else "UNPAID")
        if status == "CANCELLED" and rnd.random() < .3:
            o.payment_status = "REFUNDED"
        db.add(o)
        db.flush()
        path = {"PENDING": ["PENDING"], "ASSIGNED": ["PENDING", "ASSIGNED"],
                "ACCEPTED": ["PENDING", "ASSIGNED", "ACCEPTED"], "PICKED_UP": ["PENDING", "ASSIGNED", "ACCEPTED", "PICKED_UP"],
                "IN_TRANSIT": ["PENDING", "ASSIGNED", "ACCEPTED", "PICKED_UP", "IN_TRANSIT"],
                "DELIVERED": ["PENDING", "ASSIGNED", "ACCEPTED", "PICKED_UP", "IN_TRANSIT", "DELIVERED"],
                "FAILED": ["PENDING", "ASSIGNED", "ACCEPTED", "PICKED_UP", "IN_TRANSIT", "FAILED"],
                "CANCELLED": ["PENDING", "CANCELLED"]}[status]
        t, prev = created, None
        for st in path:
            db.add(StatusHistory(order_id=o.id, from_status=prev, to_status=st, changed_by=None, note="seed", created_at=t))
            prev, t = st, t + timedelta(minutes=rnd.uniform(3, 9))
        o.updated_at = t
        if len(path) > 1 and "ASSIGNED" in path:
            pool = [r for r in online[-5:] if r.active_orders < CONFIG["max_active_orders"]]
            rider = rnd.choice(pool) if status in ACTIVE else rnd.choice(riders)
            o.rider_id = rider.id
            d = haversine_km(rider.lat, rider.lng, store.lat, store.lng)
            db.add(Assignment(order_id=o.id, rider_id=rider.id, method="AUTO", score=round(d + 1.5, 3), distance_km=round(d, 3),
                              is_current=status not in ("CANCELLED", "FAILED"), created_at=created + timedelta(minutes=2)))
            o.eta = now() + timedelta(minutes=rnd.randint(8, 35)) if status in ACTIVE else None
            if status in ACTIVE:
                rider.active_orders += 1
            if status == "DELIVERED":
                o.delivered_at = t
                totals[rider.id][0] += 1
                totals[rider.id][1] += (t - created).total_seconds() / 60
    for i, r in enumerate(riders):
        n, mins = totals[r.id]
        r.completed_deliveries, r.avg_delivery_min = n, round(mins / n, 2) if n else 0
        r.availability = avail[i]
        if r.active_orders > 0 and r.availability == "OFFLINE":
            r.availability = "BUSY"
        elif r.active_orders > 0:
            r.availability = "BUSY"
        elif r.availability == "BUSY":
            r.availability = "AVAILABLE"  # BUSY is derived from workload
    db.commit()


def run():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        seed(db)
    print("Seeded: 1 admin, 10 riders, 5 stores, 200 orders. Demo logins are in README.md")


if __name__ == "__main__":
    run()
