"""The real Shopify client against a mocked HTTP layer (no network, no real store)."""
import json
import urllib.parse

import httpx
import pytest

from backend.services import shopify_service
from backend.services.shopify_service import ShopifyService


@pytest.fixture
def shopify_http(monkeypatch):
    calls = {"exchanges": 0, "requests": []}
    real_client = httpx.AsyncClient

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/admin/oauth/access_token":
            form = dict(urllib.parse.parse_qsl(request.content.decode()))
            calls["exchanges"] += 1
            if form == {"grant_type": "client_credentials", "client_id": "cid", "client_secret": "shpss_right"}:
                return httpx.Response(200, json={"access_token": f"tok{calls['exchanges']}", "expires_in": 86399})
            return httpx.Response(400, json={"error": "invalid_client"})
        calls["requests"].append((request.method, request.url.path, request.headers.get("X-Shopify-Access-Token"),
                                  json.loads(request.content) if request.content else None))
        if request.url.path.endswith("/shop.json"):
            return httpx.Response(200, json={"shop": {"name": "Test", "domain": "t.myshopify.com"}})
        if request.url.path.endswith("/orders.json"):
            return httpx.Response(201, json={"order": {"id": 55}})
        if request.url.path.endswith("/customers.json"):
            if calls.get("rate_limit_once"):
                calls["rate_limit_once"] = False
                return httpx.Response(429, headers={"Retry-After": "0"})
            return httpx.Response(422, json={"errors": {"email": ["has already been taken"]}})
        return httpx.Response(404)

    monkeypatch.setattr(shopify_service.httpx, "AsyncClient",
                        lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw))

    async def no_sleep(*_a, **_k):
        return None

    monkeypatch.setattr(shopify_service.asyncio, "sleep", no_sleep)
    shopify_service._token_cache.clear()
    return calls


async def test_client_id_and_secret_are_exchanged_for_a_token(shopify_http):
    sf = ShopifyService("my-shop", "cc:cid:shpss_right")
    assert not sf.is_client_secret()
    assert await sf.test_connection()
    assert shopify_http["requests"][0][2] == "tok1"
    # A second client (e.g. the migration job) reuses the cached token.
    sf2 = ShopifyService("my-shop.myshopify.com", "cc:cid:shpss_right")
    await sf2.test_connection()
    assert shopify_http["exchanges"] == 1
    assert shopify_http["requests"][1][2] == "tok1"


async def test_wrong_client_secret_gives_clear_error(shopify_http):
    sf = ShopifyService("my-shop", "cc:cid:shpss_wrong")
    with pytest.raises(ValueError, match="rejected the Client ID / Client secret"):
        await sf.test_connection()


async def test_plain_access_token_still_works(shopify_http):
    sf = ShopifyService("my-shop", "shpat_abc")
    assert await sf.test_connection()
    assert shopify_http["exchanges"] == 0
    assert shopify_http["requests"][0][2] == "shpat_abc"


async def test_order_payload_is_safe(shopify_http):
    sf = ShopifyService("my-shop", "shpat_abc")
    order = {"id": 9, "status_id": 10, "total_inc_tax": "12.00", "date_created": "Tue, 20 Nov 2012 00:00:00 +0000",
             "billing_address": {"email": "ann@example.com"}, "products": []}
    assert await sf.create_order(order, customer_id=7) == 55
    body = shopify_http["requests"][0][3]["order"]
    assert body["send_receipt"] is False and body["send_fulfillment_receipt"] is False
    assert body["inventory_behaviour"] == "bypass"
    assert body["customer"] == {"id": 7}
    assert body["processed_at"].startswith("2012-11-20")


async def test_rate_limit_is_retried_and_errors_are_readable(shopify_http):
    shopify_http["rate_limit_once"] = True
    sf = ShopifyService("my-shop", "shpat_abc")
    assert await sf.create_customer({"id": 1, "email": "ann@example.com", "addresses": []}) is None
    assert len(shopify_http["requests"]) == 2  # 429 then the real answer
    assert sf.last_error == "HTTP 422: email has already been taken"
