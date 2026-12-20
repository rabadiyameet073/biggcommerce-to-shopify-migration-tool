"""Test setup: a throwaway SQLite file and fake BigCommerce/Shopify stores.

No test ever talks to a real store.
"""
import os
import pathlib
import tempfile

_TMP = pathlib.Path(tempfile.mkdtemp(prefix="bc2sf-test-"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'test.db').as_posix()}"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from backend import main  # noqa: E402
from backend.database import Base, engine  # noqa: E402
from backend.services import migration_service  # noqa: E402


class FakeBigCommerce:
    data = {}

    def __init__(self, store_hash, client_id, access_token):
        self.store_hash, self.access_token = store_hash, access_token

    async def test_connection(self):
        return self.access_token == "bc-good-token"

    async def get_counts(self):
        return {k: len(v) for k, v in self.data.items()}

    async def get_brands(self):
        return list(self.data["brands"])

    async def get_categories(self):
        return list(self.data["categories"])

    async def get_products(self):
        return list(self.data["products"])

    async def get_customers(self):
        return list(self.data["customers"])

    async def get_orders(self):
        return list(self.data["orders"])


class FakeShopify:
    store = None  # shared record store for the current test

    def __init__(self, store_name, access_token):
        self.store_name = store_name if store_name.endswith(".myshopify.com") else f"{store_name}.myshopify.com"
        self.access_token = access_token
        self.last_error = None

    def is_mock(self):
        return False

    def is_client_secret(self):
        return self.access_token.startswith("shpss_")

    def validate_credentials(self):
        if self.is_client_secret():
            raise ValueError("client secret")

    async def test_connection(self):
        if self.access_token != "shpat_good":
            raise ValueError("Shopify unauthorized (HTTP 401).")
        return True

    def _new(self, kind, record):
        s = FakeShopify.store
        s["next_id"] += 1
        record["id"] = s["next_id"]
        s[kind].append(record)
        return record["id"]

    async def create_custom_collection(self, title):
        return self._new("collections", {"title": title})

    async def create_product(self, product, brands, rules=None):
        if product["name"] in FakeShopify.store["reject_products"]:
            self.last_error = "HTTP 422: title is invalid"
            return None
        return self._new("products", {"title": product["name"], "vendor": brands.get(product.get("brand_id"), "")})

    async def add_product_to_collection(self, product_id, collection_id):
        FakeShopify.store["collects"].append((product_id, collection_id))
        return True

    async def create_customer(self, customer):
        if any(c["email"] == customer["email"] for c in FakeShopify.store["customers"]):
            self.last_error = "HTTP 422: email has already been taken"
            return None
        return self._new("customers", {"email": customer["email"]})

    async def find_customer_by_email(self, email):
        for c in FakeShopify.store["customers"]:
            if c["email"] == email:
                return c["id"]
        return None

    async def create_order(self, order, customer_id=None):
        return self._new("orders", {"source": order["id"], "customer_id": customer_id})


def sample_data():
    return {
        "brands": [{"id": 1, "name": "Acme"}, {"id": 2, "name": "Globex"}],
        "categories": [{"id": 10, "name": "Shoes"}, {"id": 11, "name": "Hats"}],
        "products": [
            {"id": 100, "name": "Runner", "brand_id": 1, "categories": [10]},
            {"id": 101, "name": "Cap", "brand_id": 2, "categories": [11]},
            {"id": 102, "name": "Boot", "brand_id": 1, "categories": [10, 11]},
        ],
        "customers": [
            {"id": 500, "email": "ann@example.com", "first_name": "Ann", "last_name": "A"},
            {"id": 501, "email": "bob@example.com", "first_name": "Bob", "last_name": "B"},
        ],
        "orders": [
            {"id": 9000, "customer_id": 500, "products": []},
            {"id": 9001, "customer_id": 501, "products": []},
        ],
    }


@pytest.fixture
def shop(monkeypatch):
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    FakeBigCommerce.data = sample_data()
    FakeShopify.store = {"next_id": 0, "collections": [], "products": [], "collects": [],
                         "customers": [], "orders": [], "reject_products": set()}
    for mod in (main, migration_service):
        monkeypatch.setattr(mod, "BigCommerceService", FakeBigCommerce)
        monkeypatch.setattr(mod, "ShopifyService", FakeShopify)

    async def no_sleep(*_a, **_k):
        return None

    monkeypatch.setattr(migration_service.asyncio, "sleep", no_sleep)
    return FakeShopify.store


@pytest.fixture
def client(shop):
    return TestClient(main.app)


@pytest.fixture
def project(client):
    """A project with both stores connected and validated."""
    pid = client.post("/api/projects", json={"project_name": "Test store move"}).json()["id"]
    bc = client.post(f"/api/projects/{pid}/connections", json={
        "platform": "bigcommerce", "bc_store_hash": "abc123", "bc_client_id": "cid", "bc_access_token": "bc-good-token"}).json()
    sf = client.post(f"/api/projects/{pid}/connections", json={
        "platform": "shopify", "sf_store_name": "test-shop", "sf_access_token": "shpat_good"}).json()
    assert client.post(f"/api/projects/{pid}/connections/{bc['id']}/validate").json()["validation_status"] == "VALID"
    assert client.post(f"/api/projects/{pid}/connections/{sf['id']}/validate").json()["validation_status"] == "VALID"
    return pid
