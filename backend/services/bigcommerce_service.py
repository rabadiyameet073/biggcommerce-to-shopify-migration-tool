"""BigCommerce REST client (V2 orders/store, V3 catalog/customers).

Hosts are fixed server-side (api.bigcommerce.com); the merchant supplies only
a validated store hash. Redirects are never followed, so credentials cannot
leak to another host. 429 responses are retried after the reset interval the
API reports; network errors and 5xx use bounded backoff with jitter.
"""
from __future__ import annotations

import logging
import re
from typing import Any

import httpx

from backend.services.provider_errors import ProviderError, backoff_sleep

logger = logging.getLogger(__name__)

STORE_HASH_RE = re.compile(r"^[a-z0-9]{4,32}$")
API_HOST = "https://api.bigcommerce.com"
MAX_ATTEMPTS = 5

# Page sizes used by the migration engine. Products are heavier (variants,
# images, custom fields), so they use smaller pages.
PAGE_SIZES = {"brands": 50, "categories": 50, "products": 25, "customers": 50, "orders": 25}


def normalize_store_hash(value: str | None) -> str:
    raw = (value or "").strip().lower()
    # Accept a pasted API path such as https://api.bigcommerce.com/stores/abc123/v3/
    m = re.search(r"/stores/([a-z0-9]+)", raw)
    if m:
        raw = m.group(1)
    if raw.startswith("store-"):
        raw = raw[len("store-"):].split(".")[0]
    if not STORE_HASH_RE.match(raw):
        raise ProviderError("config", "Store hash must be the short code from your API path, e.g. abc123xyz.")
    return raw


class BigCommerceService:
    def __init__(self, store_hash: str, client_id: str, access_token: str, *, transport: httpx.AsyncBaseTransport | None = None):
        self.store_hash = normalize_store_hash(store_hash)
        self.client_id = (client_id or "").strip()
        self.access_token = (access_token or "").strip()
        if not self.access_token:
            raise ProviderError("config", "BigCommerce access token is required.")
        self.base_url = f"{API_HOST}/stores/{self.store_hash}"
        self.headers = {
            "X-Auth-Token": self.access_token,
            "Accept": "application/json",
            "Content-Type": "application/json",
        }
        if self.client_id:
            self.headers["X-Auth-Client"] = self.client_id
        self._transport = transport

    def _client(self, timeout: float = 20.0) -> httpx.AsyncClient:
        return httpx.AsyncClient(timeout=timeout, follow_redirects=False, transport=self._transport)

    async def _get(self, path: str, params: dict | None = None, *, client: httpx.AsyncClient | None = None) -> Any:
        own = client is None
        client = client or self._client()
        try:
            for attempt in range(MAX_ATTEMPTS):
                try:
                    res = await client.get(f"{self.base_url}{path}", params=params, headers=self.headers)
                except (httpx.TimeoutException, httpx.NetworkError) as exc:
                    if attempt == MAX_ATTEMPTS - 1:
                        raise ProviderError("temporary", f"BigCommerce did not respond ({exc.__class__.__name__}).") from exc
                    await backoff_sleep(attempt)
                    continue
                if res.status_code == 429:
                    reset_ms = res.headers.get("X-Rate-Limit-Time-Reset-Ms")
                    wait = float(reset_ms) / 1000 if reset_ms and reset_ms.isdigit() else None
                    if attempt == MAX_ATTEMPTS - 1:
                        raise ProviderError("throttled", "BigCommerce rate limit reached.", status=429, retry_after=wait)
                    await backoff_sleep(attempt, wait)
                    continue
                if res.status_code >= 500:
                    if attempt == MAX_ATTEMPTS - 1:
                        raise ProviderError("temporary", f"BigCommerce returned HTTP {res.status_code}.", status=res.status_code)
                    await backoff_sleep(attempt)
                    continue
                if res.status_code == 204:
                    return None
                if res.status_code == 401:
                    raise ProviderError("auth", "BigCommerce rejected the access token. Check the token or create a new API account.", status=401)
                if res.status_code == 403:
                    raise ProviderError("permission", "The BigCommerce API account is missing a required read scope (Products, Customers, Orders, Information & Settings).", status=403)
                if res.status_code == 404:
                    raise ProviderError("not_found", "BigCommerce store or resource not found. Check the store hash.", status=404)
                if 300 <= res.status_code < 400:
                    raise ProviderError("config", "BigCommerce answered with an unexpected redirect.", status=res.status_code)
                if res.status_code >= 400:
                    raise ProviderError("validation", f"BigCommerce returned HTTP {res.status_code}.", status=res.status_code)
                return res.json()
        finally:
            if own:
                await client.aclose()
        raise ProviderError("temporary", "BigCommerce request failed.")

    # ─── Identity & counts ───────────────────────────────────────────

    async def get_store_identity(self) -> dict:
        """Immutable store identity used to stop a project being pointed at another store."""
        data = await self._get("/v2/store")
        return {
            "store_id": str(data.get("id") or self.store_hash),
            "store_hash": self.store_hash,
            "name": data.get("name") or self.store_hash,
            "domain": data.get("domain") or f"store-{self.store_hash}.mybigcommerce.com",
            "currency": data.get("currency"),
            "weight_units": data.get("weight_units"),
        }

    async def test_connection(self) -> bool:
        await self._get("/v3/catalog/products", {"limit": 1})
        return True

    async def get_counts(self) -> dict[str, int]:
        counts = {k: 0 for k in ("products", "categories", "brands", "customers", "orders", "product_variants", "inventory")}
        async with self._client(15.0) as client:
            for key, path in (
                ("products", "/v3/catalog/products"),
                ("categories", "/v3/catalog/categories"),
                ("brands", "/v3/catalog/brands"),
                ("customers", "/v3/customers"),
                ("product_variants", "/v3/catalog/variants"),
            ):
                body = await self._get(path, {"limit": 1}, client=client)
                counts[key] = int(((body or {}).get("meta") or {}).get("pagination", {}).get("total", 0))
            body = await self._get("/v2/orders/count", client=client)
            counts["orders"] = int((body or {}).get("count", 0))
        counts["inventory"] = counts["product_variants"]
        return counts

    # ─── Engine paging ───────────────────────────────────────────────

    async def fetch_page(self, entity: str, page: int, filter_ids: list[int] | None = None) -> tuple[list[dict], bool]:
        """One page of full records for the migration engine. Returns (items, has_more)."""
        limit = PAGE_SIZES[entity]
        params: dict[str, Any] = {"page": page, "limit": limit}
        if filter_ids:
            params["id:in"] = ",".join(str(i) for i in filter_ids)
        async with self._client(30.0) as client:
            if entity == "orders":
                if filter_ids:
                    # V2 orders has no id:in filter: fetch the selected orders one by one, a page at a time.
                    chunk = sorted(filter_ids)[(page - 1) * limit: page * limit]
                    data = []
                    for oid in chunk:
                        try:
                            data.append(await self._get(f"/v2/orders/{int(oid)}", client=client))
                        except ProviderError as exc:
                            if exc.kind != "not_found":
                                raise
                else:
                    orders_params = {"page": page, "limit": limit, "sort": "id:asc"}
                    data = await self._get("/v2/orders", orders_params, client=client) or []
                if not isinstance(data, list):
                    data = []
                for order in data:
                    items = await self._get(f"/v2/orders/{order['id']}/products", client=client)
                    order["products"] = items if isinstance(items, list) else []
                if filter_ids:
                    return data, page * limit < len(filter_ids)
                return data, len(data) >= limit
            if entity == "products":
                params["include"] = "images,variants,custom_fields"
                path = "/v3/catalog/products"
            elif entity == "customers":
                params["include"] = "addresses"
                path = "/v3/customers"
            elif entity == "categories":
                path = "/v3/catalog/categories"
            elif entity == "brands":
                path = "/v3/catalog/brands"
            else:
                raise ProviderError("config", f"Unsupported entity {entity}")
            body = await self._get(path, params, client=client) or {}
        items = body.get("data") or []
        pagination = (body.get("meta") or {}).get("pagination") or {}
        total_pages = pagination.get("total_pages")
        has_more = page < total_pages if total_pages is not None else len(items) >= limit
        return items, has_more

    async def get_products(self, max_items: int = 5000) -> list[dict]:
        products: list[dict] = []
        page = 1
        while len(products) < max_items:
            items, more = await self.fetch_page("products", page)
            products.extend(items)
            if not more:
                break
            page += 1
        return products[:max_items]

    # ─── Preview pages (data browser) ────────────────────────────────

    async def _preview(self, path: str, page: int, limit: int, params: dict | None = None) -> tuple[list, int, int]:
        q = {"page": page, "limit": limit, **(params or {})}
        body = await self._get(path, q) or {}
        pagination = (body.get("meta") or {}).get("pagination") or {}
        return body.get("data") or [], int(pagination.get("total", 0)), int(pagination.get("total_pages", 1) or 1)

    async def get_products_page(self, page: int = 1, limit: int = 20) -> dict:
        items, total, pages = await self._preview("/v3/catalog/products", page, limit, {"include": "images,variants"})
        data = [{
            "id": p.get("id"), "name": p.get("name", ""), "sku": p.get("sku", ""), "price": p.get("price", 0),
            "weight": p.get("weight", 0), "type": p.get("type", ""), "is_visible": p.get("is_visible", True),
            "categories": p.get("categories", []), "brand_id": p.get("brand_id"),
            "variants_count": len(p.get("variants") or []), "images_count": len(p.get("images") or []),
            "thumbnail": (p.get("images") or [{}])[0].get("url_thumbnail") if p.get("images") else None,
            "inventory_level": p.get("inventory_level", 0), "date_created": p.get("date_created", ""),
        } for p in items]
        return {"data": data, "total": total, "page": page, "limit": limit, "total_pages": pages}

    async def get_categories_page(self, page: int = 1, limit: int = 20) -> dict:
        items, total, pages = await self._preview("/v3/catalog/categories", page, limit)
        data = [{
            "id": c.get("id"), "name": c.get("name", ""), "parent_id": c.get("parent_id", 0),
            "description": c.get("description", ""), "is_visible": c.get("is_visible", True),
            "sort_order": c.get("sort_order", 0), "url": (c.get("custom_url") or {}).get("url", ""),
        } for c in items]
        return {"data": data, "total": total, "page": page, "limit": limit, "total_pages": pages}

    async def get_brands_page(self, page: int = 1, limit: int = 20) -> dict:
        items, total, pages = await self._preview("/v3/catalog/brands", page, limit)
        data = [{"id": b.get("id"), "name": b.get("name", ""), "image_url": b.get("image_url", ""),
                 "search_keywords": b.get("search_keywords", "")} for b in items]
        return {"data": data, "total": total, "page": page, "limit": limit, "total_pages": pages}

    async def get_customers_page(self, page: int = 1, limit: int = 20) -> dict:
        items, total, pages = await self._preview("/v3/customers", page, limit)
        data = [{
            "id": c.get("id"), "first_name": c.get("first_name", ""), "last_name": c.get("last_name", ""),
            "email": c.get("email", ""), "phone": c.get("phone", ""), "company": c.get("company", ""),
            "date_created": c.get("date_created", ""),
            "orders_count": (c.get("orders") or {}).get("total", 0) if isinstance(c.get("orders"), dict) else 0,
        } for c in items]
        return {"data": data, "total": total, "page": page, "limit": limit, "total_pages": pages}

    async def get_orders_page(self, page: int = 1, limit: int = 20) -> dict:
        async with self._client() as client:
            data = await self._get("/v2/orders", {"page": page, "limit": limit}, client=client) or []
            count = await self._get("/v2/orders/count", client=client) or {}
        if not isinstance(data, list):
            data = []
        total = int(count.get("count", len(data)))
        items = [{
            "id": o.get("id"), "status": o.get("status", ""), "status_id": o.get("status_id", 0),
            "date_created": o.get("date_created", ""), "total_inc_tax": o.get("total_inc_tax", "0.00"),
            "total_ex_tax": o.get("total_ex_tax", "0.00"), "items_total": o.get("items_total", 0),
            "currency_code": o.get("currency_code", "USD"), "payment_method": o.get("payment_method", ""),
            "customer_id": o.get("customer_id"),
            "billing_first_name": (o.get("billing_address") or {}).get("first_name", ""),
            "billing_last_name": (o.get("billing_address") or {}).get("last_name", ""),
            "billing_email": (o.get("billing_address") or {}).get("email", ""),
        } for o in data]
        return {"data": items, "total": total, "page": page, "limit": limit, "total_pages": max(1, (total + limit - 1) // limit)}

    async def get_variants_page(self, page: int = 1, limit: int = 20) -> dict:
        items, total, pages = await self._preview("/v3/catalog/variants", page, limit)
        data = [{"id": v.get("id"), "product_id": v.get("product_id"), "sku": v.get("sku", ""),
                 "price": v.get("price") or v.get("calculated_price") or 0.0,
                 "inventory_level": v.get("inventory_level", 0), "image_url": v.get("image_url", "")} for v in items]
        return {"data": data, "total": total, "page": page, "limit": limit, "total_pages": pages}

    async def get_inventory_page(self, page: int = 1, limit: int = 20) -> dict:
        items, total, pages = await self._preview("/v3/catalog/variants", page, limit)
        data = [{"id": v.get("id"), "product_id": v.get("product_id"), "sku": v.get("sku", ""),
                 "inventory_level": v.get("inventory_level", 0),
                 "inventory_warning_level": v.get("inventory_warning_level", 0),
                 "bin_picking_number": v.get("bin_picking_number", "")} for v in items]
        return {"data": data, "total": total, "page": page, "limit": limit, "total_pages": pages}
