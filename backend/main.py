"""StoreMigrate API: BigCommerce → Shopify migrations for many merchants.

Every project route derives the owner from the verified session and filters
by `owner_id`. Store secrets are accepted once, encrypted server-side and
never returned to the browser.
"""
from __future__ import annotations

import csv
import datetime as dt
import hashlib
import hmac
import io
import logging
import os
import re
import secrets
import urllib.parse
from contextlib import asynccontextmanager
from typing import Any, Literal

import httpx
from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, StreamingResponse
from pydantic import BaseModel, Field
from starlette.exceptions import HTTPException as StarletteHTTPException

from backend import security
from backend.auth import require_user, router as auth_router
from backend.config import settings
from backend.db import DatabaseUnavailable, get_db, new_id, utcnow
from backend.security import decrypt_secret, encrypt_secret
from backend.services.bigcommerce_service import BigCommerceService
from backend.services.migration_engine import STAGES, TERMINAL, delete_run_credentials, log as run_log
from backend.services.provider_errors import ProviderError
from backend.services.shopify_service import ShopifyService, validate_shop_domain
from backend.worker import dispatch as dispatcher

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield


app = FastAPI(title="StoreMigrate — BigCommerce to Shopify", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(auth_router)


# ═══ Cross-cutting: security headers, JSON errors ═══════════════════════

@app.middleware("http")
async def security_headers(request: Request, call_next):
    try:
        response = await call_next(request)
    except DatabaseUnavailable:
        response = JSONResponse({"detail": {"code": "DB_UNAVAILABLE", "message": "The service is temporarily unavailable. Your data is safe; try again shortly."}}, status_code=503)
    if request.url.path.startswith("/api/"):
        # Private, per-user data: never cache in shared caches or the browser.
        response.headers["Cache-Control"] = "no-store"
        response.headers["Vary"] = "Cookie"
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "same-origin")
    response.headers.setdefault("X-Frame-Options", "DENY")
    if settings.cookie_secure:
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response


@app.exception_handler(DatabaseUnavailable)
async def db_unavailable(_: Request, __: DatabaseUnavailable):
    return JSONResponse({"detail": {"code": "DB_UNAVAILABLE", "message": "The service is temporarily unavailable. Your data is safe; try again shortly."}}, status_code=503)


@app.exception_handler(StarletteHTTPException)
async def http_error(request: Request, exc: StarletteHTTPException):
    if exc.status_code == 404 and not request.url.path.startswith("/api/") and request.method == "GET":
        index = _frontend_index()
        if index:
            return FileResponse(index, headers={"Cache-Control": "no-cache"})
    return JSONResponse({"detail": exc.detail}, status_code=exc.status_code, headers=getattr(exc, "headers", None))


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError):
    first = (exc.errors() or [{}])[0]
    where = ".".join(str(p) for p in first.get("loc", []) if p not in ("body",))
    return JSONResponse({"detail": f"Invalid {where or 'request'}: {first.get('msg', 'check the values')}"}, status_code=422)


def provider_http_error(exc: ProviderError) -> HTTPException:
    status = {"auth": 400, "permission": 400, "not_found": 400, "config": 422, "validation": 400,
              "throttled": 503, "temporary": 503}.get(exc.kind, 400)
    return HTTPException(status_code=status, detail={"code": f"PROVIDER_{exc.kind.upper()}", "message": exc.message})


def iso(value: Any) -> str | None:
    if isinstance(value, dt.datetime):
        return value.replace(microsecond=0).isoformat() + "Z"
    return value


# ═══ Health ═════════════════════════════════════════════════════════════

@app.get("/api/health")
def health():
    try:
        get_db().command("ping")
        db_ok = True
    except Exception:
        db_ok = False
    return JSONResponse({"ok": db_ok, "database": "up" if db_ok else "down", "queue": settings.queue_backend,
                         "shopify_api_version": settings.shopify_api_version, "oauth": settings.oauth_enabled},
                        status_code=200 if db_ok else 503)


# ═══ Ownership helpers ══════════════════════════════════════════════════

def owned_project(project_id: str, user: dict) -> dict:
    project = get_db().projects.find_one({"_id": project_id, "owner_id": user["_id"]})
    if not project:
        # Same answer whether it does not exist or belongs to someone else.
        raise HTTPException(status_code=404, detail="Project not found.")
    return project


def owned_run(project: dict, run_id: str) -> dict:
    run = get_db().runs.find_one({"_id": run_id, "project_id": project["_id"], "owner_id": project["owner_id"]})
    if not run:
        raise HTTPException(status_code=404, detail="Migration job not found.")
    return run


def touch(project_id: str, **fields) -> None:
    get_db().projects.update_one({"_id": project_id}, {"$set": {"updated_at": utcnow(), **fields}})


# ═══ Projects ═══════════════════════════════════════════════════════════

class ProjectCreate(BaseModel):
    project_name: str = Field(min_length=1, max_length=120)
    notes: str | None = Field(default=None, max_length=4000)
    timezone: str = "UTC"
    source_currency: str = "USD"
    destination_currency: str = "USD"


class ProjectUpdate(BaseModel):
    project_name: str | None = Field(default=None, min_length=1, max_length=120)
    notes: str | None = Field(default=None, max_length=4000)


def project_view(p: dict, latest_run: dict | None = None, include_runs: bool = False) -> dict:
    pair = p.get("store_pair") or {}
    view = {
        "id": p["_id"],
        "project_name": p["project_name"],
        "project_code": p.get("project_code"),
        "source_platform": "bigcommerce",
        "destination_platform": "shopify",
        "timezone": p.get("timezone", "UTC"),
        "source_currency": p.get("source_currency", "USD"),
        "destination_currency": p.get("destination_currency", "USD"),
        "status": p.get("status", "DRAFT"),
        "selected_modules": p.get("selected_modules") or [],
        "notes": p.get("notes"),
        "created_at": iso(p.get("created_at")),
        "updated_at": iso(p.get("updated_at")),
        "source_store": {"store_hash": (pair.get("bc") or {}).get("store_hash"), "name": (pair.get("bc") or {}).get("name")} if pair.get("bc") else None,
        "destination_store": {"domain": (pair.get("sf") or {}).get("domain"), "name": (pair.get("sf") or {}).get("name")} if pair.get("sf") else None,
        "source_counts": p.get("source_counts"),
        "counts_fetched_at": iso(p.get("counts_fetched_at")),
    }
    if latest_run is not None:
        view["latest_job"] = run_view(latest_run) if latest_run else None
    return view


@app.get("/api/projects")
def list_projects(user: dict = Depends(require_user)):
    db = get_db()
    projects = list(db.projects.find({"owner_id": user["_id"]}).sort("updated_at", -1).limit(200))
    out = []
    for p in projects:
        latest = db.runs.find_one({"owner_id": user["_id"], "project_id": p["_id"]}, sort=[("created_at", -1)])
        out.append(project_view(p, latest or False))
    return out


@app.post("/api/projects", status_code=201)
def create_project(body: ProjectCreate, user: dict = Depends(require_user)):
    now = utcnow()
    doc = {
        "_id": new_id(),
        "owner_id": user["_id"],
        "project_name": body.project_name.strip(),
        "project_code": f"PRJ-{secrets.token_hex(3).upper()}",
        "notes": body.notes,
        "timezone": body.timezone,
        "source_currency": body.source_currency,
        "destination_currency": body.destination_currency,
        "status": "DRAFT",
        "selected_modules": ["brands", "categories", "products", "customers", "orders"],
        "lifecycle_status": {},
        "store_pair": {},
        "active_run_id": None,
        "created_at": now,
        "updated_at": now,
    }
    get_db().projects.insert_one(doc)
    return project_view(doc, False)


@app.get("/api/projects/{project_id}")
def get_project(project_id: str, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    latest = get_db().runs.find_one({"owner_id": user["_id"], "project_id": p["_id"]}, sort=[("created_at", -1)])
    return project_view(p, latest or False)


@app.patch("/api/projects/{project_id}")
def update_project(project_id: str, body: ProjectUpdate, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    changes = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None}
    if changes:
        touch(p["_id"], **changes)
    return get_project(project_id, user)


@app.delete("/api/projects/{project_id}")
def delete_project(project_id: str, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    db = get_db()
    if db.runs.find_one({"project_id": p["_id"], "owner_id": user["_id"], "status": {"$in": ["queued", "running"]}}):
        raise HTTPException(status_code=409, detail="Cancel the running migration before deleting this project.")
    run_ids = [r["_id"] for r in db.runs.find({"project_id": p["_id"], "owner_id": user["_id"]}, {"_id": 1})]
    q = {"owner_id": user["_id"], "project_id": p["_id"]}
    db.credentials.delete_many(q)
    db.connections.delete_many(q)
    db.item_mappings.delete_many(q)
    db.mapping_rules.delete_many(q)
    if run_ids:
        db.logs.delete_many({"run_id": {"$in": run_ids}})
        db.run_items.delete_many({"run_id": {"$in": run_ids}})
        db.runs.delete_many({"_id": {"$in": run_ids}})
    db.projects.delete_one({"_id": p["_id"], "owner_id": user["_id"]})
    return {"message": "Project deleted."}


# ═══ Connections ════════════════════════════════════════════════════════

class BigCommerceConnect(BaseModel):
    store_hash: str = Field(max_length=200)
    client_id: str | None = Field(default="", max_length=200)
    access_token: str = Field(min_length=1, max_length=500)


class ShopifyConnect(BaseModel):
    shop: str = Field(max_length=200)
    auth_method: Literal["access_token", "client_credentials"] = "access_token"
    access_token: str | None = Field(default=None, max_length=500)
    client_id: str | None = Field(default=None, max_length=200)
    client_secret: str | None = Field(default=None, max_length=500)


def _session_credentials(user: dict, project_id: str, platform: str, session: dict) -> dict | None:
    doc = get_db().credentials.find_one({
        "owner_id": user["_id"], "project_id": project_id, "platform": platform,
        "scope": "session", "session_id": session["_id"],
    })
    if not doc or doc["expires_at"] <= utcnow():
        return None
    return decrypt_secret(doc["secret"])


def connection_view(conn: dict | None, has_live_credentials: bool, platform: str) -> dict:
    if not conn:
        return {"platform": platform, "status": "NOT_CONNECTED", "validation_status": "NOT_TESTED"}
    validated = conn.get("validation_status") == "VALID"
    if validated and has_live_credentials:
        status = "CONNECTED"
    elif validated or conn.get("identity"):
        status = "RECONNECT_REQUIRED"
    elif conn.get("validation_status") == "INVALID":
        status = "INVALID"
    else:
        status = "NOT_CONNECTED"
    ident = conn.get("identity") or {}
    return {
        "platform": platform,
        "status": status,
        # Kept for components that read the legacy field.
        "validation_status": "VALID" if status == "CONNECTED" else ("INVALID" if status == "INVALID" else "NOT_TESTED"),
        "auth_method": conn.get("auth_method"),
        "store_hash": ident.get("store_hash"),
        "shop": ident.get("domain") if platform == "shopify" else None,
        "store_name": ident.get("name"),
        "store_domain": ident.get("domain"),
        "validation_error": conn.get("validation_error"),
        "last_validated_at": iso(conn.get("last_validated_at")),
        "capabilities": conn.get("capabilities") or {},
    }


@app.get("/api/projects/{project_id}/connections")
def get_connections(project_id: str, request: Request, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    session = request.state.session
    db = get_db()
    out = {}
    for platform in ("bigcommerce", "shopify"):
        conn = db.connections.find_one({"owner_id": user["_id"], "project_id": p["_id"], "platform": platform})
        live = _session_credentials(user, p["_id"], platform, session) is not None
        out[platform] = connection_view(conn, live, platform)
    return out


def _pair_key(pair: dict) -> str | None:
    if pair.get("bc") and pair.get("sf"):
        return f"bc:{pair['bc']['store_id']}|sf:{pair['sf']['shop_id']}"
    return None


def _bind_store(project: dict, platform: str, identity: dict) -> None:
    """Pin the project to one store per side. A different store cannot reuse old mappings."""
    db = get_db()
    side = "bc" if platform == "bigcommerce" else "sf"
    id_field = "store_id" if side == "bc" else "shop_id"
    current = (project.get("store_pair") or {}).get(side)
    if current and current.get(id_field) != identity[id_field]:
        has_history = db.runs.find_one({"project_id": project["_id"], "owner_id": project["owner_id"]}, {"_id": 1}) or \
            db.item_mappings.find_one({"project_id": project["_id"], "owner_id": project["owner_id"]}, {"_id": 1})
        if has_history:
            name = "BigCommerce" if side == "bc" else "Shopify"
            raise HTTPException(status_code=409, detail={
                "code": "STORE_MISMATCH",
                "message": f"This project is tied to a different {name} store ({current.get('store_hash') or current.get('domain')}). "
                           f"Its migration history and record mappings cannot be reused for another store. Create a new project for this store.",
            })
    pair = dict(project.get("store_pair") or {})
    pair[side] = {id_field: identity[id_field], **{k: identity.get(k) for k in ("store_hash", "domain", "name")}}
    update: dict = {"store_pair": pair, "pair_key": _pair_key(pair)}
    if project.get("status") in (None, "DRAFT"):
        update["status"] = "CONNECTION_PENDING"
    touch(project["_id"], **update)
    project.update(update)


def _save_connection(user: dict, project: dict, session: dict, platform: str, identity: dict, secret: dict,
                     auth_method: str, capabilities: dict) -> None:
    db = get_db()
    now = utcnow()
    q = {"owner_id": user["_id"], "project_id": project["_id"], "platform": platform}
    db.connections.update_one(q, {
        "$set": {"identity": identity, "auth_method": auth_method, "validation_status": "VALID", "validation_error": None,
                 "last_validated_at": now, "capabilities": capabilities, "updated_at": now},
        "$setOnInsert": {"_id": new_id(), "created_at": now},
    }, upsert=True)
    db.credentials.delete_many({**q, "scope": "session"})
    db.credentials.insert_one({
        "_id": new_id(), **q, "scope": "session", "session_id": session["_id"],
        "secret": encrypt_secret(secret), "created_at": now, "expires_at": session["expires_at"],
    })
    both = db.connections.count_documents({"owner_id": user["_id"], "project_id": project["_id"], "validation_status": "VALID"})
    if both >= 2 and project.get("status") in ("DRAFT", "CONNECTION_PENDING", "BLOCKED"):
        touch(project["_id"], status="CONNECTION_VALIDATED")


def _record_failure(user: dict, project: dict, platform: str, message: str) -> None:
    now = utcnow()
    get_db().connections.update_one(
        {"owner_id": user["_id"], "project_id": project["_id"], "platform": platform},
        {"$set": {"validation_status": "INVALID", "validation_error": message, "last_validated_at": now, "updated_at": now},
         "$setOnInsert": {"_id": new_id(), "created_at": now}},
        upsert=True,
    )


@app.post("/api/projects/{project_id}/connections/bigcommerce")
async def connect_bigcommerce(project_id: str, body: BigCommerceConnect, request: Request, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    try:
        bc = BigCommerceService(body.store_hash, body.client_id or "", body.access_token)
        identity = await bc.get_store_identity()
        counts = await bc.get_counts()
    except ProviderError as exc:
        _record_failure(user, p, "bigcommerce", exc.message)
        raise provider_http_error(exc)
    _bind_store(p, "bigcommerce", identity)
    secret = {"store_hash": bc.store_hash, "client_id": bc.client_id, "access_token": bc.access_token}
    caps = {k: "AVAILABLE" for k in ("products", "categories", "brands", "customers", "orders")}
    _save_connection(user, p, request.state.session, "bigcommerce", identity, secret, "api_account", caps)
    touch(p["_id"], source_counts=counts, counts_fetched_at=utcnow())
    return {"connection": connection_view(get_db().connections.find_one({"owner_id": user["_id"], "project_id": p["_id"], "platform": "bigcommerce"}), True, "bigcommerce"),
            "counts": counts}


@app.post("/api/projects/{project_id}/connections/shopify")
async def connect_shopify(project_id: str, body: ShopifyConnect, request: Request, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    try:
        if body.auth_method == "client_credentials":
            sf = ShopifyService(body.shop, client_id=body.client_id, client_secret=body.client_secret)
            secret = {"shop": sf.store_name, "client_id": sf.client_id, "client_secret": sf.client_secret}
        else:
            sf = ShopifyService(body.shop, body.access_token)
            secret = {"shop": sf.store_name, "access_token": sf.access_token}
        identity = await sf.get_shop_identity()
    except ProviderError as exc:
        _record_failure(user, p, "shopify", exc.message)
        raise provider_http_error(exc)
    _bind_store(p, "shopify", identity)
    caps = {k: "AVAILABLE" for k in ("products", "collections", "customers", "orders")}
    _save_connection(user, p, request.state.session, "shopify", identity, secret, body.auth_method, caps)
    return {"connection": connection_view(get_db().connections.find_one({"owner_id": user["_id"], "project_id": p["_id"], "platform": "shopify"}), True, "shopify")}


@app.delete("/api/projects/{project_id}/connections/{platform}")
def disconnect(project_id: str, platform: Literal["bigcommerce", "shopify"], user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    db = get_db()
    q = {"owner_id": user["_id"], "project_id": p["_id"], "platform": platform}
    # Revokes this project's access everywhere, including running jobs: they stop at the next item boundary.
    removed = db.credentials.delete_many(q).deleted_count
    db.connections.update_one(q, {"$set": {"validation_status": "DISCONNECTED", "updated_at": utcnow()}})
    for run in db.runs.find({"owner_id": user["_id"], "project_id": p["_id"], "status": {"$in": ["queued", "running"]}}, {"_id": 1}):
        run_log(run["_id"], "WARNING", f"{'BigCommerce' if platform == 'bigcommerce' else 'Shopify'} was disconnected by the owner; the job will pause.")
    if p.get("status") in ("CONNECTION_VALIDATED",):
        touch(p["_id"], status="CONNECTION_PENDING")
    return {"message": "Disconnected.", "revoked_credentials": removed}


# ─── Shopify OAuth (platform app with public distribution) ─────────────

def _verify_shopify_hmac(params: dict[str, str]) -> bool:
    given = params.get("hmac", "")
    msg = "&".join(f"{k}={v}" for k, v in sorted((k, v) for k, v in params.items() if k not in ("hmac", "signature")))
    digest = hmac.new(settings.shopify_client_secret.encode(), msg.encode(), hashlib.sha256).hexdigest()
    return bool(given) and hmac.compare_digest(digest, given)


@app.get("/api/projects/{project_id}/shopify/oauth/start")
def shopify_oauth_start(project_id: str, request: Request, shop: str = Query(...), user: dict = Depends(require_user)):
    if not settings.oauth_enabled:
        raise HTTPException(status_code=400, detail="Shopify OAuth is not configured on this server. Use an access token or client credentials.")
    p = owned_project(project_id, user)
    try:
        shop_domain = validate_shop_domain(shop)
    except ProviderError as exc:
        raise provider_http_error(exc)
    state = secrets.token_urlsafe(24)
    get_db().oauth_states.insert_one({
        "_id": new_id(), "state_hash": hashlib.sha256(state.encode()).hexdigest(), "owner_id": user["_id"],
        "project_id": p["_id"], "session_id": request.state.session["_id"], "shop": shop_domain,
        "expires_at": utcnow() + dt.timedelta(minutes=10),
    })
    redirect_uri = f"{settings.app_url}/api/shopify/callback"
    qs = urllib.parse.urlencode({"client_id": settings.shopify_client_id, "scope": settings.shopify_scopes,
                                 "redirect_uri": redirect_uri, "state": state})
    return RedirectResponse(f"https://{shop_domain}/admin/oauth/authorize?{qs}", status_code=302)


@app.get("/api/shopify/callback")
async def shopify_oauth_callback(request: Request):
    params = dict(request.query_params)
    if not settings.oauth_enabled or not _verify_shopify_hmac(params):
        raise HTTPException(status_code=400, detail="Invalid Shopify callback signature.")
    db = get_db()
    state_doc = db.oauth_states.find_one_and_delete({"state_hash": hashlib.sha256(params.get("state", "").encode()).hexdigest()})
    if not state_doc or state_doc["expires_at"] <= utcnow():
        raise HTTPException(status_code=400, detail="This Shopify authorization link has expired. Start again from your project.")
    try:
        shop = validate_shop_domain(params.get("shop"))
    except ProviderError as exc:
        raise provider_http_error(exc)
    if shop != state_doc["shop"]:
        raise HTTPException(status_code=400, detail="The Shopify store does not match the one you started connecting.")
    session = security.lookup_session(request.cookies.get(security.SESSION_COOKIE))
    if not session or session["_id"] != state_doc["session_id"]:
        return RedirectResponse(f"/signin?next=/projects/{state_doc['project_id']}", status_code=302)
    user = db.users.find_one({"_id": state_doc["owner_id"]})
    project = db.projects.find_one({"_id": state_doc["project_id"], "owner_id": state_doc["owner_id"]})
    if not user or not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    async with httpx.AsyncClient(timeout=15.0, follow_redirects=False) as client:
        res = await client.post(f"https://{shop}/admin/oauth/access_token",
                                json={"client_id": settings.shopify_client_id, "client_secret": settings.shopify_client_secret,
                                      "code": params.get("code", "")})
    if res.status_code != 200 or not res.json().get("access_token"):
        return RedirectResponse(f"/projects/{project['_id']}?shopify=error", status_code=302)
    token = res.json()["access_token"]
    try:
        sf = ShopifyService(shop, token)
        identity = await sf.get_shop_identity()
        _bind_store(project, "shopify", identity)
    except (ProviderError, HTTPException):
        return RedirectResponse(f"/projects/{project['_id']}?shopify=mismatch", status_code=302)
    _save_connection(user, project, session, "shopify", identity, {"shop": shop, "access_token": token}, "oauth",
                     {k: "AVAILABLE" for k in ("products", "collections", "customers", "orders")})
    return RedirectResponse(f"/projects/{project['_id']}?shopify=connected", status_code=302)


# ═══ Modules, lifecycle and mapping rules ═══════════════════════════════

MODULE_REGISTRY = {
    "brands": {"label": "Brands", "hard_deps": [], "recommended_deps": [], "description": "Brand → Vendor mapping", "supported": True},
    "categories": {"label": "Categories & Collections", "hard_deps": [], "recommended_deps": [], "description": "Category → Collection conversion", "supported": True},
    "products": {"label": "Products", "hard_deps": [], "recommended_deps": ["brands", "categories"], "description": "Products with options, variants and images", "supported": True},
    "customers": {"label": "Customers", "hard_deps": [], "recommended_deps": [], "description": "Customer profiles & addresses", "supported": True},
    "orders": {"label": "Orders", "hard_deps": [], "recommended_deps": ["customers", "products"], "description": "Historical orders with line items", "supported": True},
}

DEFAULT_PRODUCT_MAPPINGS = [
    ("Name", "DIRECT", "title"), ("Description", "DIRECT", "body_html"), ("Brand", "DIRECT", "vendor"),
    ("Categories", "DIRECT", "collections"), ("SKU", "DIRECT", "sku"), ("Price", "DIRECT", "price"),
    ("Sale Price", "DIRECT", "sale_price"), ("Retail Price", "DIRECT", "compare_at_price"), ("UPC/GTIN", "DIRECT", "barcode"),
    ("Weight", "DIRECT", "weight"), ("Width", "METAFIELD", "custom.width"), ("Height", "METAFIELD", "custom.height"),
    ("Depth", "METAFIELD", "custom.depth"), ("Warranty", "METAFIELD", "custom.warranty"),
    ("Availability text", "METAFIELD", "custom.availability"), ("Search Keywords", "TAG", "search_keywords"),
    ("Page Title", "DIRECT", "seo_title"), ("Meta Description", "DIRECT", "seo_description"),
]

LIFECYCLE = [
    (1, "Connect", "Connect and verify the BigCommerce source and Shopify destination."),
    (2, "Audit", "Fetch real record counts from BigCommerce."),
    (3, "Select scope", "Choose which record types to move."),
    (4, "Export", "Optionally download a CSV snapshot of BigCommerce products."),
    (5, "Normalize", "Records are read page by page and converted to Shopify inputs."),
    (6, "Map", "Review field mapping rules (metafields, tags, direct fields)."),
    (7, "Validate", "Shopify validates each record; rejected records are listed with the reason."),
    (8, "Dry run", "Review scope, store identities and side effects before starting."),
    (9, "Test migration", "Optionally migrate a few selected records first from the data browser."),
    (10, "Full migration", "Run the full migration in dependency order."),
    (11, "Delta migration", "Run again later: already migrated records are skipped."),
    (12, "Cutover", "Freeze the source store, run a final pass and point your domain to Shopify."),
    (13, "Reconciliation", "Compare counts and review failures and records needing review."),
    (14, "Archive", "Disconnect both stores to revoke stored access."),
]


@app.get("/api/modules")
def get_modules(user: dict = Depends(require_user)):
    return MODULE_REGISTRY


class ModulesBody(BaseModel):
    modules: list[str]


@app.put("/api/projects/{project_id}/modules")
def update_modules(project_id: str, body: ModulesBody, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    selected = [k for k in STAGES if k in set(body.modules)]
    touch(p["_id"], selected_modules=selected)
    return {"selected": selected, "warnings": [], "message": f"Selected {len(selected)} record type{'s' if len(selected) != 1 else ''}"}


@app.get("/api/projects/{project_id}/lifecycle")
def get_lifecycle(project_id: str, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    db = get_db()
    q = {"owner_id": user["_id"], "project_id": p["_id"]}
    connected = db.connections.count_documents({**q, "validation_status": "VALID"}) >= 2
    ran = db.runs.find_one({**q, "status": {"$in": ["completed", "completed_with_errors"]}}, {"_id": 1}) is not None
    overrides = p.get("lifecycle_status") or {}
    has_scope = bool(p.get("selected_modules"))
    has_counts = bool(p.get("source_counts"))
    out = []
    prev_done = True
    for pid, name, desc in LIFECYCLE:
        if overrides.get(str(pid)) == "COMPLETE" or (ran and pid <= 10):
            status = "COMPLETE"
        elif pid == 1:
            status = "COMPLETE" if connected else "ACTION_REQUIRED"
        elif pid == 2:
            status = "COMPLETE" if has_counts else ("ACTION_REQUIRED" if connected else "LOCKED")
        elif pid == 3:
            status = "COMPLETE" if has_scope and connected else ("ACTION_REQUIRED" if connected else "LOCKED")
        else:
            status = "PENDING" if prev_done else "LOCKED"
        prev_done = status == "COMPLETE"
        out.append({"id": pid, "name": name, "description": desc, "status": status})
    return out


@app.post("/api/projects/{project_id}/lifecycle/advance/{phase_id}")
def advance_lifecycle(project_id: str, phase_id: int, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    if not 1 <= phase_id <= len(LIFECYCLE):
        raise HTTPException(status_code=422, detail="Unknown phase.")
    lifecycle = dict(p.get("lifecycle_status") or {})
    lifecycle[str(phase_id)] = "COMPLETE"
    status = p.get("status")
    if phase_id == 14:
        status = "ARCHIVED"
    touch(p["_id"], lifecycle_status=lifecycle, status=status)
    return {"message": f"Phase {phase_id} marked as complete.", "lifecycle_status": lifecycle, "project_status": status}


class MappingRuleUpdate(BaseModel):
    destination_type: Literal["DIRECT", "TAG", "METAFIELD", "METAOBJECT", "EXCLUDED", "MANUAL_REVIEW"]
    destination_field: str | None = Field(default=None, max_length=200)
    mapping_status: str | None = None


def _rule_view(r: dict) -> dict:
    return {"id": r["_id"], "project_id": r["project_id"], "entity_type": r["entity_type"], "source_field": r["source_field"],
            "destination_type": r["destination_type"], "destination_field": r.get("destination_field"),
            "mapping_status": r.get("mapping_status", "approved")}


def _seed_rules(user: dict, project: dict) -> list[dict]:
    now = utcnow()
    docs = [{"_id": new_id(), "owner_id": user["_id"], "project_id": project["_id"], "entity_type": "product",
             "source_field": s, "destination_type": t, "destination_field": f, "mapping_status": "approved",
             "created_at": now, "updated_at": now} for s, t, f in DEFAULT_PRODUCT_MAPPINGS]
    get_db().mapping_rules.insert_many(docs)
    return docs


@app.get("/api/projects/{project_id}/mappings")
def get_mappings(project_id: str, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    rules = list(get_db().mapping_rules.find({"owner_id": user["_id"], "project_id": p["_id"]}))
    return [_rule_view(r) for r in (rules or _seed_rules(user, p))]


@app.put("/api/projects/{project_id}/mappings/{mapping_id}")
def update_mapping(project_id: str, mapping_id: str, body: MappingRuleUpdate, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    db = get_db()
    res = db.mapping_rules.update_one(
        {"_id": mapping_id, "owner_id": user["_id"], "project_id": p["_id"]},
        {"$set": {"destination_type": body.destination_type, "destination_field": body.destination_field,
                  "mapping_status": body.mapping_status or "approved", "updated_at": utcnow()}},
    )
    if not res.matched_count:
        raise HTTPException(status_code=404, detail="Mapping rule not found.")
    return _rule_view(db.mapping_rules.find_one({"_id": mapping_id}))


@app.post("/api/projects/{project_id}/mappings/reset")
def reset_mappings(project_id: str, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    get_db().mapping_rules.delete_many({"owner_id": user["_id"], "project_id": p["_id"]})
    _seed_rules(user, p)
    return {"message": "Mappings reset to defaults."}


# ═══ Live store access (requires this session's connection) ═════════════

def live_bigcommerce(user: dict, project: dict, request: Request) -> BigCommerceService:
    secret = _session_credentials(user, project["_id"], "bigcommerce", request.state.session)
    if not secret:
        raise HTTPException(status_code=409, detail={"code": "RECONNECT_BIGCOMMERCE", "message": "Reconnect BigCommerce to read live store data."})
    return BigCommerceService(secret["store_hash"], secret.get("client_id", ""), secret["access_token"])


@app.get("/api/projects/{project_id}/stats")
async def project_stats(project_id: str, request: Request, refresh: bool = False, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    db = get_db()
    session = request.state.session
    bc_live = _session_credentials(user, p["_id"], "bigcommerce", session) is not None
    sf_live = _session_credentials(user, p["_id"], "shopify", session) is not None
    counts = p.get("source_counts")
    counts_live = False
    if bc_live and (refresh or not counts):
        try:
            counts = await live_bigcommerce(user, p, request).get_counts()
            touch(p["_id"], source_counts=counts, counts_fetched_at=utcnow())
            counts_live = True
        except ProviderError as exc:
            if exc.needs_reconnect:
                db.credentials.delete_many({"owner_id": user["_id"], "project_id": p["_id"], "platform": "bigcommerce", "scope": "session"})
                bc_live = False
    latest = db.runs.find_one({"owner_id": user["_id"], "project_id": p["_id"]}, sort=[("created_at", -1)])
    return {"source_counts": counts or {}, "counts_live": counts_live, "counts_fetched_at": iso(p.get("counts_fetched_at")),
            "bc_connected": bc_live, "sf_connected": sf_live, "latest_job": run_view(latest) if latest else None}


PREVIEW_METHODS = {"products": "get_products_page", "categories": "get_categories_page", "brands": "get_brands_page",
                   "customers": "get_customers_page", "orders": "get_orders_page", "product_variants": "get_variants_page",
                   "inventory": "get_inventory_page"}


@app.get("/api/projects/{project_id}/preview/{entity}")
async def preview(project_id: str, entity: str, request: Request, page: int = Query(1, ge=1, le=10000),
                  limit: int = Query(20, ge=1, le=100), user: dict = Depends(require_user)):
    if entity not in PREVIEW_METHODS:
        raise HTTPException(status_code=404, detail="Unknown record type.")
    p = owned_project(project_id, user)
    bc = live_bigcommerce(user, p, request)
    try:
        return await getattr(bc, PREVIEW_METHODS[entity])(page=page, limit=limit)
    except ProviderError as exc:
        raise provider_http_error(exc)


@app.get("/api/projects/{project_id}/export/csv")
async def export_csv(project_id: str, request: Request, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    bc = live_bigcommerce(user, p, request)
    try:
        products = await bc.get_products(max_items=2000)
    except ProviderError as exc:
        raise provider_http_error(exc)
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Product ID", "Name", "SKU", "Type", "Price", "Cost Price", "Retail Price", "Sale Price", "Weight", "Description",
                "Categories (IDs)", "Brand ID", "Inventory Level", "Is Visible", "Date Created", "Date Modified",
                "Images (URLs)", "Variants (SKUs)", "Custom Fields (Name:Value)"])

    def cell(v: Any) -> Any:
        # Neutralise spreadsheet formula injection.
        return f"'{v}" if isinstance(v, str) and v[:1] in ("=", "+", "-", "@") else v

    for prod in products:
        w.writerow([cell(x) for x in [
            prod.get("id"), prod.get("name", ""), prod.get("sku", ""), prod.get("type", ""), prod.get("price", 0),
            prod.get("cost_price", 0), prod.get("retail_price", 0), prod.get("sale_price", 0), prod.get("weight", 0),
            prod.get("description", ""), ",".join(str(c) for c in prod.get("categories") or []), prod.get("brand_id"),
            prod.get("inventory_level", 0), prod.get("is_visible", True), prod.get("date_created", ""), prod.get("date_modified", ""),
            ",".join(filter(None, ((i.get("url_zoom") or i.get("url_standard")) for i in prod.get("images") or []))),
            ",".join(filter(None, (v.get("sku") for v in prod.get("variants") or []))),
            ";".join(f"{c.get('name')}:{c.get('value')}" for c in prod.get("custom_fields") or [] if c.get("name")),
        ]])
    name = re.sub(r"[^A-Za-z0-9_-]+", "_", p["project_name"]).strip("_") or "project"
    return StreamingResponse(io.BytesIO(out.getvalue().encode("utf-8")), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="{name}_bigcommerce_products.csv"'})


# ═══ Migration runs ═════════════════════════════════════════════════════

STATUS_TO_LEGACY = {"queued": "pending"}
COUNT_KEYS = {"brands": "brands", "categories": "categories", "products": "products", "customers": "customers", "orders": "orders"}


def run_view(run: dict) -> dict:
    counts = run.get("counts") or {}
    totals = run.get("totals") or {}
    view: dict[str, Any] = {
        "id": run["_id"],
        "status": STATUS_TO_LEGACY.get(run["status"], run["status"]),
        "run_type": run.get("run_type", "full"),
        "stages": run.get("stages", []),
        "stage_index": run.get("stage_index", 0),
        "current_stage": run["stages"][run["stage_index"]] if run.get("stage_index", 0) < len(run.get("stages", [])) else None,
        "created_at": iso(run.get("created_at")),
        "started_at": iso(run.get("started_at")),
        "completed_at": iso(run.get("finished_at")),
        "heartbeat_at": iso(run.get("heartbeat_at")),
        "pause_reason": run.get("pause_reason") if run["status"] == "paused" else None,
        "error": run.get("error"),
        "last_error": run.get("last_error") if run["status"] == "running" else None,
        "totals_known": bool(totals),
        "counts": counts,
        "source_store": (run.get("source_identity") or {}).get("store_hash"),
        "destination_store": (run.get("destination_identity") or {}).get("domain"),
    }
    errors = warnings = skipped = 0
    for ent in STAGES:
        c = counts.get(ent, {})
        processed = sum(c.values())
        view[f"total_{ent}"] = totals.get(ent, 0)
        view[f"migrated_{ent}"] = processed
        errors += c.get("failed", 0)
        warnings += c.get("needs_review", 0) + c.get("linked", 0)
        skipped += c.get("already_migrated", 0) + c.get("skipped", 0)
    view.update(total_errors=errors, total_warnings=warnings, total_skipped=skipped)
    return view


class MigrationRequest(BaseModel):
    entities: list[str] = Field(default_factory=lambda: list(STAGES))
    product_ids: list[int] | None = None
    category_ids: list[int] | None = None
    customer_ids: list[int] | None = None
    order_ids: list[int] | None = None
    confirmed: bool = False


async def _verify_live_connections(user: dict, project: dict, request: Request) -> tuple[dict, dict, dict, dict]:
    """Re-check both stores right now and confirm they are still the project's stores."""
    session = request.state.session
    bc_secret = _session_credentials(user, project["_id"], "bigcommerce", session)
    sf_secret = _session_credentials(user, project["_id"], "shopify", session)
    missing = [n for n, s in (("BigCommerce", bc_secret), ("Shopify", sf_secret)) if not s]
    if missing:
        raise HTTPException(status_code=409, detail={"code": "RECONNECT_REQUIRED",
                                                     "message": f"Reconnect {' and '.join(missing)} before starting store operations."})
    try:
        bc_ident = await BigCommerceService(bc_secret["store_hash"], bc_secret.get("client_id", ""), bc_secret["access_token"]).get_store_identity()
        sf = ShopifyService(sf_secret["shop"], sf_secret.get("access_token"), client_id=sf_secret.get("client_id"), client_secret=sf_secret.get("client_secret"))
        sf_ident = await sf.get_shop_identity()
    except ProviderError as exc:
        raise provider_http_error(exc)
    pair = project.get("store_pair") or {}
    if (pair.get("bc") or {}).get("store_id") != bc_ident["store_id"] or (pair.get("sf") or {}).get("shop_id") != sf_ident["shop_id"]:
        raise HTTPException(status_code=409, detail={"code": "STORE_MISMATCH", "message": "The connected stores no longer match this project. Create a new project for a different store pair."})
    return bc_secret, sf_secret, bc_ident, sf_ident


def _copy_credentials_to_run(user: dict, project: dict, run_id: str, bc_secret: dict, sf_secret: dict) -> None:
    db = get_db()
    now = utcnow()
    expires = now + dt.timedelta(hours=settings.job_credential_ttl_hours)
    for platform, secret in (("bigcommerce", bc_secret), ("shopify", sf_secret)):
        db.credentials.insert_one({"_id": new_id(), "owner_id": user["_id"], "project_id": project["_id"], "platform": platform,
                                   "scope": "run", "run_id": run_id, "secret": encrypt_secret(secret),
                                   "created_at": now, "expires_at": expires})


def _acquire_project_lock(project: dict, run_id: str) -> None:
    db = get_db()
    locked = db.projects.find_one_and_update({"_id": project["_id"], "owner_id": project["owner_id"], "active_run_id": None},
                                             {"$set": {"active_run_id": run_id}})
    if not locked:
        active = db.runs.find_one({"_id": project.get("active_run_id")}) if project.get("active_run_id") else None
        if active and active["status"] in ("queued", "running"):
            raise HTTPException(status_code=409, detail="A migration is already running for this project.")
        # The lock points at a finished run: take it over atomically.
        if not db.projects.find_one_and_update({"_id": project["_id"], "active_run_id": project.get("active_run_id")},
                                               {"$set": {"active_run_id": run_id}}):
            raise HTTPException(status_code=409, detail="A migration is already starting for this project.")


def _release_project_lock(project_id: str, run_id: str) -> None:
    get_db().projects.update_one({"_id": project_id, "active_run_id": run_id}, {"$set": {"active_run_id": None}})


@app.post("/api/projects/{project_id}/migrate", status_code=202)
async def start_migration(project_id: str, body: MigrationRequest, request: Request, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    if not body.confirmed:
        raise HTTPException(status_code=422, detail="Review the scope and confirm before starting.")
    stages = [s for s in STAGES if s in set(body.entities)]
    if not stages:
        raise HTTPException(status_code=422, detail="Select at least one record type to migrate.")
    db = get_db()
    bc_secret, sf_secret, bc_ident, sf_ident = await _verify_live_connections(user, p, request)

    if db.runs.find_one({"destination_key": sf_ident["shop_id"], "active": True}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="Another migration is currently writing to this Shopify store. Wait for it to finish.")

    run_id = new_id()
    _acquire_project_lock(p, run_id)
    filters = {k: v for k, v in {"products": body.product_ids, "categories": body.category_ids,
                                  "customers": body.customer_ids, "orders": body.order_ids}.items() if v}
    now = utcnow()
    run = {
        "_id": run_id, "owner_id": user["_id"], "project_id": p["_id"],
        "pair_key": _pair_key(p["store_pair"]), "destination_key": sf_ident["shop_id"],
        "source_identity": bc_ident,
        "destination_identity": sf_ident,
        "status": "queued", "active": True, "run_type": "selected" if filters else "full",
        "stages": stages, "stage_index": 0, "page": 1, "filters": filters,
        "seq": 0, "log_seq": 0, "batches": 0, "lease_owner": None, "lease_expires": None,
        "heartbeat_at": now, "created_at": now, "counts": {}, "totals": None, "cancel_requested": False,
    }
    try:
        db.runs.insert_one(run)
        _copy_credentials_to_run(user, p, run_id, bc_secret, sf_secret)
    except Exception:
        _release_project_lock(p["_id"], run_id)
        raise
    touch(p["_id"], status="FULL_RUNNING", selected_modules=stages if not filters else p.get("selected_modules"))
    run_log(run_id, "INFO", f"Job queued by owner. Source {bc_ident['store_hash']} → destination {sf_ident['domain']}.")
    warning = None
    try:
        await dispatcher.dispatch(run_id, 0)
    except dispatcher.DispatchError:
        warning = "The job is saved but the worker could not be scheduled yet. It will start automatically when the queue recovers."
    return {"job_id": run_id, "status": "pending", "project_id": p["_id"], "warning": warning}


@app.get("/api/projects/{project_id}/migration/status")
async def migration_status(project_id: str, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    db = get_db()
    run = db.runs.find_one({"owner_id": user["_id"], "project_id": p["_id"]}, sort=[("created_at", -1)])
    if not run:
        return {"status": "idle", "job": None, "logs": []}
    if run["status"] in ("queued", "running") and settings.queue_backend != "manual":
        # Server-side self-healing: if the worker vanished, schedule it again via the queue.
        stale = utcnow() - dt.timedelta(seconds=max(settings.lease_seconds, settings.batch_time_budget) * 2)
        if run.get("dispatch_pending") or (run.get("heartbeat_at") and run["heartbeat_at"] < stale and
                                           (not run.get("lease_expires") or run["lease_expires"] <= utcnow())):
            await dispatcher.recover_stalled(limit=5)
    if run["status"] in TERMINAL or run["status"] == "paused":
        _release_project_lock(p["_id"], run["_id"])
    logs = list(db.logs.find({"run_id": run["_id"]}).sort("seq", -1).limit(50))
    logs.reverse()
    return {"status": STATUS_TO_LEGACY.get(run["status"], run["status"]), "job": run_view(run),
            "logs": [_log_view(l) for l in logs], "server_time": iso(utcnow())}


def _log_view(l: dict) -> dict:
    return {"id": l["seq"], "seq": l["seq"], "timestamp": iso(l["timestamp"]), "level": l["level"], "message": l["message"]}


@app.get("/api/projects/{project_id}/runs")
def list_runs(project_id: str, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    runs = get_db().runs.find({"owner_id": user["_id"], "project_id": p["_id"]}).sort("created_at", -1).limit(50)
    return [run_view(r) for r in runs]


@app.get("/api/projects/{project_id}/runs/{run_id}")
def get_run(project_id: str, run_id: str, user: dict = Depends(require_user)):
    return run_view(owned_run(owned_project(project_id, user), run_id))


@app.get("/api/projects/{project_id}/runs/{run_id}/logs")
def run_logs(project_id: str, run_id: str, after: int = Query(0, ge=0), limit: int = Query(200, ge=1, le=500),
             user: dict = Depends(require_user)):
    run = owned_run(owned_project(project_id, user), run_id)
    logs = list(get_db().logs.find({"run_id": run["_id"], "seq": {"$gt": after}}).sort("seq", 1).limit(limit))
    return {"logs": [_log_view(l) for l in logs], "next_after": logs[-1]["seq"] if logs else after,
            "has_more": len(logs) == limit}


@app.get("/api/projects/{project_id}/runs/{run_id}/items")
def run_items(project_id: str, run_id: str, outcome: str = Query("failed"), limit: int = Query(100, ge=1, le=500),
              user: dict = Depends(require_user)):
    run = owned_run(owned_project(project_id, user), run_id)
    rows = get_db().run_items.find({"run_id": run["_id"], "outcome": outcome}).limit(limit)
    return [{"entity": r["entity"], "source_id": r["source_id"], "outcome": r["outcome"], "message": r.get("message"),
             "destination_id": r.get("destination_id")} for r in rows]


@app.post("/api/projects/{project_id}/runs/{run_id}/cancel")
@app.post("/api/projects/{project_id}/migration/cancel")
def cancel_run(project_id: str, request: Request, run_id: str | None = None, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    db = get_db()
    run = owned_run(p, run_id) if run_id else db.runs.find_one(
        {"owner_id": user["_id"], "project_id": p["_id"], "status": {"$in": ["queued", "running", "paused"]}}, sort=[("created_at", -1)])
    if not run or run["status"] in TERMINAL:
        raise HTTPException(status_code=400, detail="No active migration to cancel.")
    if run["status"] == "paused" or (run["status"] == "queued" and not run.get("lease_owner")):
        db.runs.update_one({"_id": run["_id"]}, {"$set": {"status": "cancelled", "cancel_requested": True, "active": False,
                                                          "finished_at": utcnow()}, "$inc": {"seq": 1}})
        delete_run_credentials(run["_id"])
        _release_project_lock(p["_id"], run["_id"])
        run_log(run["_id"], "WARNING", "Migration was cancelled before more records were written.")
    else:
        db.runs.update_one({"_id": run["_id"]}, {"$set": {"cancel_requested": True}})
        run_log(run["_id"], "WARNING", "Cancellation requested; stopping after the current record.")
    return {"message": "Cancellation request submitted."}


@app.post("/api/projects/{project_id}/runs/{run_id}/resume", status_code=202)
async def resume_run(project_id: str, run_id: str, request: Request, user: dict = Depends(require_user)):
    p = owned_project(project_id, user)
    run = owned_run(p, run_id)
    if run["status"] not in ("paused", "failed"):
        raise HTTPException(status_code=409, detail="Only paused or stopped jobs can be resumed.")
    bc_secret, sf_secret, bc_ident, sf_ident = await _verify_live_connections(user, p, request)
    if run.get("pair_key") != _pair_key(p.get("store_pair") or {}) or run.get("destination_key") != sf_ident["shop_id"]:
        raise HTTPException(status_code=409, detail={"code": "STORE_MISMATCH", "message": "These stores differ from the ones this job started with."})
    db = get_db()
    if db.runs.find_one({"destination_key": sf_ident["shop_id"], "active": True, "_id": {"$ne": run_id}}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="Another migration is currently writing to this Shopify store.")
    _acquire_project_lock(p, run_id)
    delete_run_credentials(run_id)
    _copy_credentials_to_run(user, p, run_id, bc_secret, sf_secret)
    updated = db.runs.find_one_and_update(
        {"_id": run_id, "status": {"$in": ["paused", "failed"]}},
        {"$set": {"status": "queued", "active": True, "pause_reason": None, "error": None, "retry_streak": 0,
                  "cancel_requested": False, "finished_at": None, "lease_owner": None, "lease_expires": None,
                  "heartbeat_at": utcnow()}, "$inc": {"seq": 1}},
        return_document=True,
    )
    if not updated:
        raise HTTPException(status_code=409, detail="This job changed state; refresh and try again.")
    touch(p["_id"], status="FULL_RUNNING")
    run_log(run_id, "INFO", "Resumed by owner from the last checkpoint. Already migrated records will be skipped.")
    try:
        await dispatcher.dispatch(run_id, updated["seq"])
    except dispatcher.DispatchError:
        pass
    return {"job_id": run_id, "status": "pending"}


# ═══ Internal: scheduled recovery sweep ═════════════════════════════════

@app.api_route("/api/internal/recover", methods=["GET", "POST"])
async def recover(request: Request):
    secret = settings.cron_secret
    if not secret or not hmac.compare_digest(request.headers.get("authorization", ""), f"Bearer {secret}"):
        return JSONResponse({"detail": "Unauthorized"}, status_code=401)
    n = await dispatcher.recover_stalled()
    return {"redispatched": n}


# ═══ Frontend (local production mode; on Vercel the CDN serves /public) ══

_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _frontend_index() -> str | None:
    for candidate in (os.path.join(_ROOT, "public", "index.html"), os.path.join(_ROOT, "frontend", "dist", "index.html")):
        if os.path.exists(candidate):
            return candidate
    return None


@app.api_route("/api/{rest:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
def api_not_found(rest: str):
    raise HTTPException(status_code=404, detail="API route not found.")


if not os.environ.get("VERCEL"):
    _index = _frontend_index()
    if _index:
        from fastapi.staticfiles import StaticFiles

        _dist = os.path.dirname(_index)
        if os.path.isdir(os.path.join(_dist, "assets")):
            app.mount("/assets", StaticFiles(directory=os.path.join(_dist, "assets")), name="assets")

        @app.get("/{rest:path}", include_in_schema=False)
        def spa(rest: str):
            candidate = os.path.normpath(os.path.join(_dist, rest))
            if rest and candidate.startswith(_dist) and os.path.isfile(candidate):
                return FileResponse(candidate)
            return FileResponse(_index, headers={"Cache-Control": "no-cache"})
