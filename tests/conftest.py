"""Shared fixtures: isolated in-memory MongoDB, fake providers, manual queue."""
from __future__ import annotations

import os

os.environ.setdefault("APP_ENV", "test")
os.environ.pop("VERCEL", None)

import mongomock
import pytest
from fastapi.testclient import TestClient

from backend import db as db_module
from backend import main
from backend.services import migration_engine
from backend.services.provider_errors import ProviderError
from backend.worker import dispatch

ORIGIN = "http://testserver"


# ─── Fake BigCommerce ───────────────────────────────────────────────────

class FakeBigCommerce:
    """In-memory BigCommerce store with small pages, so multi-page runs are exercised."""

    page_size = 2

    def __init__(self, store_hash="abc123", store_id="1001", data=None):
        self.store_hash = store_hash
        self.store_id = store_id
        self.client_id = "cid"
        self.access_token = "bc-token"
        self.data = data if data is not None else sample_catalog()
        self.fail_next_page: ProviderError | None = None
        self.reject_auth = False

    async def get_store_identity(self):
        if self.reject_auth:
            raise ProviderError("auth", "BigCommerce rejected the access token.")
        return {"store_id": self.store_id, "store_hash": self.store_hash, "name": f"Store {self.store_hash}",
                "domain": f"{self.store_hash}.example", "currency": "USD", "weight_units": "LBS"}

    async def get_counts(self):
        return {k: len(v) for k, v in self.data.items()}

    async def fetch_page(self, entity, page, filter_ids=None):
        if self.fail_next_page:
            exc, self.fail_next_page = self.fail_next_page, None
            raise exc
        items = self.data.get(entity, [])
        if filter_ids:
            wanted = {int(i) for i in filter_ids}
            items = [i for i in items if int(i["id"]) in wanted]
        start = (page - 1) * self.page_size
        chunk = items[start:start + self.page_size]
        return chunk, start + self.page_size < len(items)

    async def get_products(self, max_items=5000):
        return self.data["products"][:max_items]

    async def get_products_page(self, page=1, limit=20):
        return {"data": self.data["products"][(page - 1) * limit: page * limit], "meta": {"total": len(self.data["products"])}}


def sample_catalog():
    return {
        "brands": [{"id": 1, "name": "Acme"}, {"id": 2, "name": "Globex"}, {"id": 3, "name": ""}],
        "categories": [{"id": 10, "name": "Shoes", "description": "", "custom_url": {"url": "/shoes/"}},
                       {"id": 11, "name": "Hats", "description": "", "custom_url": {"url": "/hats/"}}],
        "products": [
            {"id": 100 + n, "name": f"Product {n}", "sku": f"SKU-{n}", "price": 10 + n, "weight": 1, "brand_id": 1,
             "categories": [10], "is_visible": True, "description": "<p>x</p>", "custom_url": {"url": f"/product-{n}/"},
             "variants": [{"id": 500 + n, "sku": f"SKU-{n}", "price": 10 + n, "option_values": []}], "images": []}
            for n in range(5)
        ],
        "customers": [
            {"id": 200, "email": "ann@example.com", "first_name": "Ann", "last_name": "A", "addresses": []},
            {"id": 201, "email": "bob@example.com", "first_name": "Bob", "last_name": "B", "addresses": []},
            {"id": 202, "email": "cat@example.com", "first_name": "Cat", "last_name": "C", "addresses": []},
        ],
        "orders": [
            {"id": 300, "customer_id": 200, "status_id": 10, "currency_code": "USD", "total_inc_tax": "11.00",
             "date_created": "Tue, 01 Jan 2024 10:00:00 +0000", "billing_address": {"email": "ann@example.com"},
             "products": [{"name": "Product 1", "sku": "SKU-1", "quantity": 1, "base_price": "11.00"}]},
        ],
    }


# ─── Fake Shopify ───────────────────────────────────────────────────────

def _source_of(data: dict) -> str | None:
    for m in data.get("metafields") or []:
        if m.get("namespace") == "bc_migration":
            return m.get("value")
    return None


class FakeShopify:
    def __init__(self, shop="dest-one", shop_id="gid://shopify/Shop/1", token=None):
        self.store_name = shop
        self.access_token = token
        self.client_id = self.client_secret = None
        self.shop_id = shop_id
        self.records: dict[str, dict[str, dict]] = {"collection": {}, "product": {}, "customer": {}, "order": {}}
        self.writes = 0
        self.reject_titles: set[str] = set()
        self.crash_after_write_once: set[str] = set()   # source keys
        self.revoked = False

    def _check(self):
        if self.revoked:
            raise ProviderError("auth", "Shopify access token was revoked.")

    async def get_shop_identity(self):
        self._check()
        return {"shop_id": self.shop_id, "name": self.store_name, "domain": f"{self.store_name}.myshopify.com",
                "currency": "USD", "weight_unit": "POUNDS"}

    def _store(self, kind, data, key):
        self._check()
        gid = f"gid://shopify/{kind}/{len(self.records[kind]) + 1}"
        self.records[kind][gid] = {**data, "_source": key}
        self.writes += 1
        if key in self.crash_after_write_once:
            self.crash_after_write_once.discard(key)
            raise ProviderError("temporary", "Network connection lost after sending the request.")
        return gid

    def _find(self, kind, key, **match):
        for gid, rec in self.records[kind].items():
            if rec["_source"] == key and all(rec.get(k) == v for k, v in match.items() if v is not None):
                return gid
        return None

    async def create_collection(self, title, handle, description, key):
        return self._store("collection", {"title": title, "handle": handle}, key)

    async def find_collection(self, handle, key):
        return self._find("collection", key)

    async def set_product(self, data):
        if data.get("title") in self.reject_titles:
            raise ProviderError("validation", "Title is invalid.")
        return self._store("product", data, _source_of(data))

    async def find_product(self, handle, key):
        return self._find("product", key)

    async def create_customer(self, data):
        return self._store("customer", data, _source_of(data))

    async def find_customer(self, email):
        for gid, rec in self.records["customer"].items():
            if rec.get("email") == email:
                return {"id": gid, "source": rec["_source"]}
        return None

    async def find_customer_by_source(self, key, email=None):
        return self._find("customer", key)

    async def create_order(self, data):
        return self._store("order", data, _source_of(data))

    async def find_order(self, store_hash, sid, key):
        return self._find("order", key)


# ─── Fixtures ───────────────────────────────────────────────────────────

class Stores:
    """Registry the fake factories consult: one BigCommerce + Shopify per access token."""

    def __init__(self):
        self.bc: dict[str, FakeBigCommerce] = {}
        self.sf: dict[str, FakeShopify] = {}


@pytest.fixture()
def stores(monkeypatch):
    reg = Stores()
    reg.bc["bc-token"] = FakeBigCommerce()
    reg.bc["bc-token-2"] = FakeBigCommerce(store_hash="zzz999", store_id="2002")
    reg.sf["shpat_one"] = FakeShopify(token="shpat_one")
    reg.sf["shpat_two"] = FakeShopify(shop="dest-two", shop_id="gid://shopify/Shop/2", token="shpat_two")

    def bc_factory(store_hash, client_id, access_token, *a, **k):
        if access_token not in reg.bc:
            fake = FakeBigCommerce(store_hash=store_hash)
            fake.reject_auth = True
            return fake
        return reg.bc[access_token]

    def sf_factory(store_name, access_token=None, **k):
        if access_token not in reg.sf:
            fake = FakeShopify(shop=store_name)
            fake.revoked = True
            return fake
        return reg.sf[access_token]

    monkeypatch.setattr(main, "BigCommerceService", bc_factory)
    monkeypatch.setattr(main, "ShopifyService", sf_factory)
    monkeypatch.setattr(migration_engine, "CLIENT_FACTORY",
                        lambda creds: (reg.bc[creds["bc"]["access_token"]], reg.sf[creds["sf"]["access_token"]]))
    return reg


@pytest.fixture(autouse=True)
def isolated_db(monkeypatch):
    database = mongomock.MongoClient()["storemigrate_test"]
    db_module.set_database(database)
    monkeypatch.setattr(dispatch, "BACKEND", "manual")
    dispatch.SENT.clear()
    yield database
    dispatch.SENT.clear()
    db_module.set_database(None)


@pytest.fixture()
def client_factory():
    clients = []

    def make():
        c = TestClient(main.app, base_url=ORIGIN)
        clients.append(c)
        return c

    yield make
    for c in clients:
        c.close()


class Merchant:
    """A browser session for one person: cookies + CSRF header."""

    def __init__(self, client: TestClient):
        self.c = client

    @property
    def headers(self):
        return {"Origin": ORIGIN, "X-CSRF-Token": self.c.cookies.get("sm_csrf") or ""}

    def get(self, url, **kw):
        return self.c.get(url, **kw)

    def post(self, url, json=None, **kw):
        return self.c.post(url, json=json, headers={**self.headers, **kw.pop("headers", {})}, **kw)

    def put(self, url, json=None):
        return self.c.put(url, json=json, headers=self.headers)

    def patch(self, url, json=None):
        return self.c.patch(url, json=json, headers=self.headers)

    def delete(self, url):
        return self.c.delete(url, headers=self.headers)

    def register(self, email, password="correct horse battery"):
        r = self.c.post("/api/auth/register", json={"email": email, "password": password}, headers={"Origin": ORIGIN})
        assert r.status_code == 201 or r.status_code == 200, r.text
        return r.json()

    def login(self, email, password="correct horse battery"):
        return self.c.post("/api/auth/login", json={"email": email, "password": password}, headers={"Origin": ORIGIN})

    def logout(self):
        return self.post("/api/auth/logout")

    def create_project(self, name="My migration"):
        r = self.post("/api/projects", {"project_name": name})
        assert r.status_code == 201, r.text
        return r.json()

    def connect(self, pid, bc_token="bc-token", sf_token="shpat_one", store_hash="abc123", shop="dest-one"):
        r1 = self.post(f"/api/projects/{pid}/connections/bigcommerce",
                       {"store_hash": store_hash, "client_id": "cid", "access_token": bc_token})
        r2 = self.post(f"/api/projects/{pid}/connections/shopify",
                       {"shop": shop, "auth_method": "access_token", "access_token": sf_token})
        return r1, r2


@pytest.fixture()
def merchant(client_factory):
    def make():
        return Merchant(client_factory())
    return make


async def drain_queue(max_messages=500):
    """Deliver queued messages until the queue is empty (like the queue push subscriber)."""
    results = []
    n = 0
    while dispatch.SENT and n < max_messages:
        msg = dispatch.SENT.pop(0)
        results.append(await dispatch.handle_message({"run_id": msg["run_id"], "seq": msg["seq"]}))
        n += 1
    return results
