"""Shopify GraphQL Admin API adapter.

Replaces the REST 2024-04 implementation. The REST Admin API is legacy and
new public apps must use GraphQL, so every write goes through GraphQL on a
supported, configurable API version (SHOPIFY_API_VERSION, default 2026-10).

Authorization options, all resolved server-side:
  * an Admin API access token from an existing custom app (shpat_...)
  * a Dev Dashboard app's client ID + secret (client credentials grant,
    24-hour tokens refreshed automatically) for stores in the same org
  * the platform's OAuth app (offline token from /api/shopify/callback)

Every created record carries a `bc_migration.source_id` metafield so a retry
after an uncertain write can find what Shopify already accepted.
"""
from __future__ import annotations

import logging
import re
import time
from typing import Any

import httpx

from backend.config import settings
from backend.services.provider_errors import ProviderError, backoff_sleep
from backend.services.shopify_mapping import SOURCE_KEY, SOURCE_NAMESPACE, order_tag

logger = logging.getLogger(__name__)

SHOP_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,60}\.myshopify\.com$")
MAX_ATTEMPTS = 6


def clean_shopify_store_name(store_name: str | None) -> str:
    """Normalise user input to `<name>.myshopify.com` and validate it."""
    value = (store_name or "").strip().lower()
    value = re.sub(r"^https?://", "", value).split("/")[0].split("?")[0].strip(".")
    if value.startswith("admin.shopify.com"):
        value = ""
    if value and not value.endswith(".myshopify.com"):
        value = f"{value}.myshopify.com"
    return value


def validate_shop_domain(store_name: str | None) -> str:
    shop = clean_shopify_store_name(store_name)
    if not SHOP_RE.match(shop):
        raise ProviderError("config", "Enter your store's myshopify.com domain, e.g. my-store.myshopify.com.")
    return shop


async def exchange_client_credentials(shop: str, client_id: str, client_secret: str, transport=None) -> tuple[str, float]:
    """Client credentials grant for Dev Dashboard apps. Returns (token, expires_at_epoch)."""
    shop = validate_shop_domain(shop)
    async with httpx.AsyncClient(timeout=15.0, follow_redirects=False, transport=transport) as client:
        try:
            res = await client.post(
                f"https://{shop}/admin/oauth/access_token",
                data={"grant_type": "client_credentials", "client_id": client_id, "client_secret": client_secret},
            )
        except (httpx.TimeoutException, httpx.NetworkError) as exc:
            raise ProviderError("temporary", "Shopify did not respond to the token request.") from exc
    if res.status_code != 200:
        detail = ""
        try:
            detail = res.json().get("error_description") or res.json().get("error") or ""
        except ValueError:
            pass
        if "shop_not_permitted" in detail:
            raise ProviderError("permission", "Client credentials only work for stores in the same Shopify organization as the app. Use an access token or OAuth instead.")
        raise ProviderError("auth", "Shopify rejected the client ID or secret.", status=res.status_code)
    body = res.json()
    return body["access_token"], time.time() + float(body.get("expires_in", 86399)) - 300


class ShopifyService:
    def __init__(
        self,
        store_name: str,
        access_token: str | None = None,
        *,
        client_id: str | None = None,
        client_secret: str | None = None,
        api_version: str | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        self.store_name = validate_shop_domain(store_name)
        self.access_token = (access_token or "").strip()
        self.client_id = (client_id or "").strip()
        self.client_secret = (client_secret or "").strip()
        self.api_version = api_version or settings.shopify_api_version
        self._transport = transport
        self._token_expires = float("inf") if self.access_token else 0.0
        self._online_store_publication: str | None | bool = None
        if self.access_token.startswith(("shpss_", "shpsb_")):
            raise ProviderError(
                "config",
                "That is a client secret (shpss_), not an Admin API access token. Enter the token that starts with shpat_, "
                "or choose 'Client ID and secret' instead.",
            )
        if not self.access_token and not (self.client_id and self.client_secret):
            raise ProviderError("config", "Provide an Admin API access token or a client ID and secret.")

    @property
    def endpoint(self) -> str:
        return f"https://{self.store_name}/admin/api/{self.api_version}/graphql.json"

    async def _token(self) -> str:
        if self.client_id and self.client_secret and time.time() >= self._token_expires:
            self.access_token, self._token_expires = await exchange_client_credentials(
                self.store_name, self.client_id, self.client_secret, transport=self._transport
            )
        return self.access_token

    async def graphql(self, query: str, variables: dict | None = None) -> dict:
        async with httpx.AsyncClient(timeout=30.0, follow_redirects=False, transport=self._transport) as client:
            for attempt in range(MAX_ATTEMPTS):
                token = await self._token()
                try:
                    res = await client.post(
                        self.endpoint,
                        json={"query": query, "variables": variables or {}},
                        headers={"X-Shopify-Access-Token": token, "Content-Type": "application/json"},
                    )
                except (httpx.TimeoutException, httpx.NetworkError) as exc:
                    # The write may have been accepted; callers reconcile before retrying writes.
                    raise ProviderError("temporary", f"Shopify did not respond ({exc.__class__.__name__}).") from exc
                if res.status_code == 429:
                    ra = res.headers.get("Retry-After")
                    if attempt == MAX_ATTEMPTS - 1:
                        raise ProviderError("throttled", "Shopify rate limit reached.", status=429)
                    await backoff_sleep(attempt, float(ra) if ra and ra.replace(".", "", 1).isdigit() else 2.0)
                    continue
                if res.status_code >= 500:
                    if attempt == MAX_ATTEMPTS - 1:
                        raise ProviderError("temporary", f"Shopify returned HTTP {res.status_code}.", status=res.status_code)
                    await backoff_sleep(attempt)
                    continue
                if res.status_code == 401:
                    if self.client_id and self.client_secret:
                        self._token_expires = 0
                        if attempt == 0:
                            continue
                    raise ProviderError("auth", "Shopify rejected the access token. It may have been revoked or expired.", status=401)
                if res.status_code in (402, 423):
                    raise ProviderError("permission", "This Shopify store is frozen, locked or unpaid.", status=res.status_code)
                if res.status_code == 403:
                    raise ProviderError("permission", "The Shopify app is missing a required access scope.", status=403)
                if res.status_code == 404:
                    raise ProviderError("not_found", f"Shopify store {self.store_name} was not found, or API version {self.api_version} is unavailable.", status=404)
                if 300 <= res.status_code < 400:
                    raise ProviderError("config", "Shopify answered with an unexpected redirect.", status=res.status_code)
                if res.status_code >= 400:
                    raise ProviderError("validation", f"Shopify returned HTTP {res.status_code}.", status=res.status_code)
                body = res.json()
                errors = body.get("errors")
                if errors:
                    codes = {((e.get("extensions") or {}).get("code") or "") for e in errors if isinstance(e, dict)}
                    if "THROTTLED" in codes:
                        if attempt == MAX_ATTEMPTS - 1:
                            raise ProviderError("throttled", "Shopify query cost limit reached.")
                        await backoff_sleep(attempt, self._throttle_wait(body))
                        continue
                    if "ACCESS_DENIED" in codes:
                        raise ProviderError("permission", "Shopify denied access: " + _first_message(errors))
                    raise ProviderError("validation", "Shopify GraphQL error: " + _first_message(errors))
                return body.get("data") or {}
        raise ProviderError("temporary", "Shopify request failed.")

    @staticmethod
    def _throttle_wait(body: dict) -> float:
        cost = (body.get("extensions") or {}).get("cost") or {}
        status = cost.get("throttleStatus") or {}
        need = float(cost.get("requestedQueryCost") or 50)
        have = float(status.get("currentlyAvailable") or 0)
        rate = float(status.get("restoreRate") or 50) or 50
        return max(1.0, (need - have) / rate)

    # ─── Identity ────────────────────────────────────────────────────

    async def get_shop_identity(self) -> dict:
        data = await self.graphql("query { shop { id name myshopifyDomain currencyCode weightUnit } }")
        shop = data.get("shop") or {}
        if not shop.get("id"):
            raise ProviderError("not_found", "Shopify did not return shop details.")
        return {
            "shop_id": shop["id"],
            "name": shop.get("name") or self.store_name,
            "domain": shop.get("myshopifyDomain") or self.store_name,
            "currency": shop.get("currencyCode"),
            "weight_unit": shop.get("weightUnit"),
        }

    async def test_connection(self) -> bool:
        await self.get_shop_identity()
        return True

    # ─── Lookups used for reconciliation ─────────────────────────────

    async def _find(self, connection: str, search: str, source_key: str | None) -> dict | None:
        q = (
            f"query($q: String!) {{ {connection}(first: 5, query: $q) {{ nodes {{ id "
            f"metafield(namespace: \"{SOURCE_NAMESPACE}\", key: \"{SOURCE_KEY}\") {{ value }} }} }} }}"
        )
        data = await self.graphql(q, {"q": search})
        nodes = ((data.get(connection) or {}).get("nodes")) or []
        if source_key is None:
            return nodes[0] if nodes else None
        for node in nodes:
            if ((node.get("metafield") or {}).get("value")) == source_key:
                return node
        return None

    async def find_product(self, handle: str, source_key: str) -> str | None:
        node = await self._find("products", f"handle:{handle}", source_key)
        return node["id"] if node else None

    async def find_collection(self, handle: str, source_key: str) -> str | None:
        node = await self._find("collections", f"handle:{handle}", source_key)
        return node["id"] if node else None

    async def find_customer(self, email: str) -> dict | None:
        """Any customer with this email; returns {id, migrated: bool}."""
        node = await self._find("customers", f'email:"{email}"', None)
        if not node:
            return None
        return {"id": node["id"], "source": (node.get("metafield") or {}).get("value")}

    async def find_customer_by_source(self, source_key: str, email: str | None) -> str | None:
        if not email:
            return None
        found = await self.find_customer(email)
        return found["id"] if found and found.get("source") == source_key else None

    async def find_order(self, store_hash: str, order_id: Any, source_key: str) -> str | None:
        node = await self._find("orders", f"tag:'{order_tag(store_hash, order_id)}'", source_key)
        return node["id"] if node else None

    # ─── Writes ──────────────────────────────────────────────────────

    async def create_collection(self, title: str, handle: str, description: str, source_key: str) -> str:
        data = await self.graphql(
            """mutation($input: CollectionInput!) {
                 collectionCreate(input: $input) { collection { id } userErrors { field message } }
               }""",
            {"input": {
                "title": title or handle,
                "handle": handle,
                "descriptionHtml": description or "",
                "metafields": [{"namespace": SOURCE_NAMESPACE, "key": SOURCE_KEY, "type": "single_line_text_field", "value": source_key}],
            }},
        )
        payload = data.get("collectionCreate") or {}
        _raise_user_errors(payload)
        gid = (payload.get("collection") or {}).get("id")
        if not gid:
            raise ProviderError("validation", "Shopify did not return the new collection.")
        await self.publish_to_online_store(gid)
        return gid

    async def set_product(self, product_input: dict) -> str:
        data = await self.graphql(
            """mutation($input: ProductSetInput!) {
                 productSet(input: $input, synchronous: true) { product { id } userErrors { field message code } }
               }""",
            {"input": product_input},
        )
        payload = data.get("productSet") or {}
        _raise_user_errors(payload)
        gid = (payload.get("product") or {}).get("id")
        if not gid:
            raise ProviderError("validation", "Shopify did not return the new product.")
        if product_input.get("status") == "ACTIVE":
            await self.publish_to_online_store(gid)
        return gid

    async def create_customer(self, customer_input: dict) -> str:
        data = await self.graphql(
            """mutation($input: CustomerInput!) {
                 customerCreate(input: $input) { customer { id } userErrors { field message } }
               }""",
            {"input": customer_input},
        )
        payload = data.get("customerCreate") or {}
        _raise_user_errors(payload)
        gid = (payload.get("customer") or {}).get("id")
        if not gid:
            raise ProviderError("validation", "Shopify did not return the new customer.")
        return gid

    async def create_order(self, order_input: dict) -> str:
        data = await self.graphql(
            """mutation($order: OrderCreateOrderInput!, $options: OrderCreateOptionsInput) {
                 orderCreate(order: $order, options: $options) { order { id } userErrors { field message } }
               }""",
            {
                "order": order_input,
                # Historical import: no receipts, no inventory movement.
                "options": {"sendReceipt": False, "sendFulfillmentReceipt": False, "inventoryBehaviour": "BYPASS"},
            },
        )
        payload = data.get("orderCreate") or {}
        _raise_user_errors(payload)
        gid = (payload.get("order") or {}).get("id")
        if not gid:
            raise ProviderError("validation", "Shopify did not return the new order.")
        return gid

    async def publish_to_online_store(self, gid: str) -> None:
        """Best effort, matching the old REST `published: true`. Needs read/write_publications."""
        if self._online_store_publication is False:
            return
        try:
            if self._online_store_publication is None:
                data = await self.graphql("query { publications(first: 25) { nodes { id name } } }")
                pubs = ((data.get("publications") or {}).get("nodes")) or []
                match = next((p["id"] for p in pubs if (p.get("name") or "").lower() == "online store"), None)
                self._online_store_publication = match or False
                if not match:
                    return
            await self.graphql(
                """mutation($id: ID!, $input: [PublicationInput!]!) {
                     publishablePublish(id: $id, input: $input) { userErrors { field message } }
                   }""",
                {"id": gid, "input": [{"publicationId": self._online_store_publication}]},
            )
        except ProviderError as exc:
            if exc.kind in {"permission", "validation"}:
                logger.info("Skipping Online Store publishing: %s", exc.message)
                self._online_store_publication = False
            else:
                raise


def _first_message(errors: list) -> str:
    for e in errors:
        if isinstance(e, dict) and e.get("message"):
            return str(e["message"])[:300]
    return "unknown error"


def _raise_user_errors(payload: dict) -> None:
    errs = payload.get("userErrors") or []
    if errs:
        msg = "; ".join(f"{'.'.join(map(str, e.get('field') or [])) or 'input'}: {e.get('message')}" for e in errs)[:500]
        raise ProviderError("validation", msg)
