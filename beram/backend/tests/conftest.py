import os, tempfile
_d = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = f"sqlite:///{_d}/test.db"
os.environ["BCRYPT_ROUNDS"] = "4"
import pytest
from fastapi.testclient import TestClient
from app.db import Base, engine, SessionLocal
from app.main import app
from app.models import User, Store, Rider
from app.security import hash_password
from app import services


@pytest.fixture()
def db():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    services.CONFIG.update(w_distance=1.0, w_load=2.0, w_busy=1.5, max_active_orders=3)
    s = SessionLocal()
    s.add(User(email="admin@t.io", password_hash=hash_password("Admin@123"), name="Admin", role="ADMIN"))
    s.add_all([Store(name="S1", address="Addr one", lat=21.15, lng=79.08, phone="+917120000001"),
               Store(name="S2", address="Addr two", lat=21.10, lng=79.00, phone="+917120000002")])
    # rider1 is closest to S1, rider2 farther, rider3 offline-but-closest
    for i, (lat, lng, av) in enumerate([(21.151, 79.081, "AVAILABLE"), (21.20, 79.15, "AVAILABLE"), (21.1501, 79.0801, "OFFLINE")], 1):
        u = User(email=f"r{i}@t.io", password_hash=hash_password("Rider@123"), name=f"Rider {i}", role="RIDER")
        s.add_all([u, Rider(user=u, phone=f"+9199000000{i:02d}", vehicle_type="BIKE", vehicle_number=f"MH31 T {i}000",
                            availability=av, lat=lat, lng=lng)])
    s.commit()
    yield s
    s.close()


@pytest.fixture()
def client(db):
    return TestClient(app)


def login(client, email, pw):
    r = client.post("/api/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture()
def admin(client):
    return login(client, "admin@t.io", "Admin@123")


@pytest.fixture()
def rider1(client):
    return login(client, "r1@t.io", "Rider@123")


ORDER = {"store_id": 1, "customer_name": "Test Customer", "customer_phone": "+919800000000",
         "address": "12, Dharampeth, Nagpur", "lat": 21.14, "lng": 79.07,
         "items": [{"name": "Dosa", "qty": 2, "price": 100}]}


@pytest.fixture()
def new_order(client, admin):
    def make(**kw):
        r = client.post("/api/orders", json={**ORDER, **kw}, headers=admin)
        assert r.status_code == 201, r.text
        return r.json()
    return make
