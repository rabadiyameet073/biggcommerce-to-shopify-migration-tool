"""Account routes and request authentication dependencies."""
from __future__ import annotations

import re
import secrets
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from backend.config import settings
from backend.db import get_db, new_id, utcnow
from backend import security
from backend.security import CSRF_COOKIE, CSRF_HEADER, SESSION_COOKIE

router = APIRouter(prefix="/api/auth", tags=["auth"])

EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$")
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


class Credentials(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=256)


class Registration(Credentials):
    name: str | None = Field(default=None, max_length=120)


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.headers.get("x-real-ip") or (request.client.host if request.client else "unknown")


def _set_auth_cookies(response: Response, token: str, csrf: str) -> None:
    max_age = settings.session_ttl_hours * 3600
    response.set_cookie(SESSION_COOKIE, token, max_age=max_age, httponly=True, secure=settings.cookie_secure,
                        samesite="lax", path="/")
    # Readable by the SPA so it can echo it in the X-CSRF-Token header (double submit,
    # and the server also checks it against a hash bound to the session).
    response.set_cookie(CSRF_COOKIE, csrf, max_age=max_age, httponly=False, secure=settings.cookie_secure,
                        samesite="strict", path="/")


def _clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/", secure=settings.cookie_secure, httponly=True, samesite="lax")
    response.delete_cookie(CSRF_COOKIE, path="/", secure=settings.cookie_secure, samesite="strict")


def _public_user(user: dict) -> dict:
    return {"id": user["_id"], "email": user["email"], "name": user.get("name") or ""}


def _origin_ok(request: Request) -> bool:
    origin = request.headers.get("origin") or request.headers.get("referer")
    if not origin:
        return True  # non-browser clients; the CSRF header is still required
    netloc = urlparse(origin).netloc
    allowed = {request.headers.get("host", "")}
    if settings.app_url:
        allowed.add(urlparse(settings.app_url).netloc)
    fwd_host = request.headers.get("x-forwarded-host")
    if fwd_host:
        allowed.add(fwd_host)
    return netloc in allowed


async def current_session(request: Request) -> dict | None:
    return security.lookup_session(request.cookies.get(SESSION_COOKIE))


async def require_user(request: Request) -> dict:
    """Verified session → user. Unsafe methods also need a matching CSRF token and same-origin."""
    session = security.lookup_session(request.cookies.get(SESSION_COOKIE))
    if not session:
        raise HTTPException(status_code=401, detail={"code": "SESSION_EXPIRED", "message": "Please sign in again."})
    if request.method not in SAFE_METHODS:
        if not _origin_ok(request):
            raise HTTPException(status_code=403, detail={"code": "BAD_ORIGIN", "message": "Cross-site request blocked."})
        if not security.csrf_matches(session, request.headers.get(CSRF_HEADER)):
            raise HTTPException(status_code=403, detail={"code": "CSRF", "message": "Your session token is out of date. Refresh the page and try again."})
    user = get_db().users.find_one({"_id": session["user_id"]})
    if not user:
        security.revoke_session(session["_id"])
        raise HTTPException(status_code=401, detail={"code": "SESSION_EXPIRED", "message": "Please sign in again."})
    request.state.session = session
    return user


@router.post("/register")
async def register(body: Registration, request: Request, response: Response):
    ip = client_ip(request)
    if security.rate_limited(f"register:{ip}", settings.register_rate_limit, 3600):
        raise HTTPException(status_code=429, detail="Too many sign-up attempts. Try again later.")
    email = security.normalize_email(body.email)
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    if len(body.password) < 10:
        raise HTTPException(status_code=422, detail="Use a password of at least 10 characters.")
    if body.password.lower() == email or body.password.isdigit():
        raise HTTPException(status_code=422, detail="Choose a less predictable password.")
    db = get_db()
    if db.users.find_one({"email_normalized": email}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="An account with this email already exists. Sign in instead.")
    user = {
        "_id": new_id(),
        "email": body.email.strip(),
        "email_normalized": email,
        "name": (body.name or "").strip(),
        "password_hash": security.hash_password(body.password),
        "created_at": utcnow(),
    }
    try:
        db.users.insert_one(user)
    except Exception:  # unique index race
        raise HTTPException(status_code=409, detail="An account with this email already exists. Sign in instead.")
    token, csrf, _ = security.create_session(user["_id"], request.headers.get("user-agent"))
    _set_auth_cookies(response, token, csrf)
    return {"user": _public_user(user)}


@router.post("/login")
async def login(body: Credentials, request: Request, response: Response):
    ip = client_ip(request)
    email = security.normalize_email(body.email)
    if security.rate_limited(f"login-ip:{ip}", settings.login_rate_limit * 3, 900) or \
            security.rate_limited(f"login-email:{email}", settings.login_rate_limit, 900):
        raise HTTPException(status_code=429, detail="Too many sign-in attempts. Wait 15 minutes and try again.")
    db = get_db()
    user = db.users.find_one({"email_normalized": email})
    if not security.verify_password(user.get("password_hash") if user else None, body.password):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    if security.needs_rehash(user["password_hash"]):
        db.users.update_one({"_id": user["_id"]}, {"$set": {"password_hash": security.hash_password(body.password)}})
    # Replace any session this browser already had (account switch).
    old = request.cookies.get(SESSION_COOKIE)
    old_session = security.lookup_session(old) if old else None
    if old_session:
        security.revoke_session(old_session["_id"])
    token, csrf, _ = security.create_session(user["_id"], request.headers.get("user-agent"))
    db.users.update_one({"_id": user["_id"]}, {"$set": {"last_login_at": utcnow()}})
    _set_auth_cookies(response, token, csrf)
    return {"user": _public_user(user)}


@router.post("/logout")
async def logout(request: Request, response: Response):
    session = security.lookup_session(request.cookies.get(SESSION_COOKIE))
    if session:
        if not security.csrf_matches(session, request.headers.get(CSRF_HEADER)):
            raise HTTPException(status_code=403, detail={"code": "CSRF", "message": "Refresh the page and try again."})
        security.revoke_session(session["_id"])
    _clear_auth_cookies(response)
    return {"ok": True}


@router.get("/me")
async def me(request: Request, response: Response):
    session = security.lookup_session(request.cookies.get(SESSION_COOKIE))
    if not session:
        _clear_auth_cookies(response)
        return {"user": None}
    user = get_db().users.find_one({"_id": session["user_id"]})
    if not user:
        security.revoke_session(session["_id"])
        _clear_auth_cookies(response)
        return {"user": None}
    if not request.cookies.get(CSRF_COOKIE) or not security.csrf_matches(session, request.cookies.get(CSRF_COOKIE)):
        csrf = secrets.token_urlsafe(24)
        get_db().sessions.update_one({"_id": session["_id"]}, {"$set": {"csrf_hash": security._token_hash(csrf)}})
        response.set_cookie(CSRF_COOKIE, csrf, max_age=settings.session_ttl_hours * 3600, httponly=False,
                            secure=settings.cookie_secure, samesite="strict", path="/")
    return {"user": _public_user(user), "session_expires_at": session["expires_at"].isoformat() + "Z"}
