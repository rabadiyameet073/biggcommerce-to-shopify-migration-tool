"""Passwords, sessions, CSRF, rate limits and credential encryption."""
from __future__ import annotations

import datetime as dt
import hashlib
import hmac
import json
import logging
import secrets
from typing import Any

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from cryptography.fernet import Fernet, InvalidToken, MultiFernet

from backend.config import settings
from backend.db import get_db, new_id, utcnow

logger = logging.getLogger(__name__)

SESSION_COOKIE = "sm_session"
CSRF_COOKIE = "sm_csrf"
CSRF_HEADER = "x-csrf-token"

# argon2-cffi defaults to Argon2id with RFC 9106 low-memory parameters.
_hasher = PasswordHasher()
# Used to keep login timing similar for unknown emails.
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(16))


# ─── Passwords ──────────────────────────────────────────────────────────

def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(stored_hash: str | None, password: str) -> bool:
    try:
        return _hasher.verify(stored_hash or _DUMMY_HASH, password) and stored_hash is not None
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_rehash(stored_hash: str) -> bool:
    try:
        return _hasher.check_needs_rehash(stored_hash)
    except InvalidHashError:
        return True


def normalize_email(email: str) -> str:
    return email.strip().lower()


# ─── Sessions ───────────────────────────────────────────────────────────

def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_session(user_id: str, user_agent: str | None = None) -> tuple[str, str, dict]:
    """Returns (session_token, csrf_token, session_doc)."""
    token = secrets.token_urlsafe(32)
    csrf = secrets.token_urlsafe(24)
    now = utcnow()
    doc = {
        "_id": new_id(),
        "user_id": user_id,
        "token_hash": _token_hash(token),
        "csrf_hash": _token_hash(csrf),
        "created_at": now,
        "last_seen_at": now,
        "expires_at": now + dt.timedelta(hours=settings.session_ttl_hours),
        "user_agent": (user_agent or "")[:200],
    }
    get_db().sessions.insert_one(doc)
    return token, csrf, doc


def lookup_session(token: str | None) -> dict | None:
    if not token:
        return None
    db = get_db()
    doc = db.sessions.find_one({"token_hash": _token_hash(token)})
    if not doc:
        return None
    now = utcnow()
    # TTL indexes are lazy; enforce expiry in code too.
    if doc["expires_at"] <= now:
        revoke_session(doc["_id"])
        return None
    if (now - doc.get("last_seen_at", now)).total_seconds() > 300:
        db.sessions.update_one({"_id": doc["_id"]}, {"$set": {"last_seen_at": now}})
    return doc


def csrf_matches(session: dict, presented: str | None) -> bool:
    if not presented:
        return False
    return hmac.compare_digest(session.get("csrf_hash", ""), _token_hash(presented))


def revoke_session(session_id: str) -> None:
    """Invalidate a session and delete the store credentials bound to it.

    Credentials copied to an active job (scope "run") are kept so the job can
    finish after logout; they expire on their own schedule.
    """
    db = get_db()
    db.sessions.delete_one({"_id": session_id})
    db.credentials.delete_many({"scope": "session", "session_id": session_id})


def revoke_all_sessions(user_id: str) -> None:
    db = get_db()
    ids = [s["_id"] for s in db.sessions.find({"user_id": user_id}, {"_id": 1})]
    for sid in ids:
        revoke_session(sid)


# ─── Rate limiting (fixed window, MongoDB-backed so it holds across instances) ──

def rate_limited(key: str, limit: int, window_seconds: int) -> bool:
    """Count one attempt; True when the caller exceeded `limit` in the window."""
    now = utcnow()
    window = int(now.timestamp() // window_seconds)
    doc = get_db().rate_limits.find_one_and_update(
        {"key": key, "window": window},
        {
            "$inc": {"count": 1},
            "$setOnInsert": {"expires_at": now + dt.timedelta(seconds=window_seconds * 2)},
        },
        upsert=True,
        return_document=True,
    )
    return (doc or {}).get("count", 1) > limit


# ─── Credential encryption ──────────────────────────────────────────────

_fernet: MultiFernet | None = None


def _get_fernet() -> MultiFernet:
    global _fernet
    if _fernet is None:
        keys = [k.strip() for k in settings.encryption_keys.split(",") if k.strip()]
        if not keys:
            if settings.is_hosted:
                raise RuntimeError("CREDENTIALS_ENCRYPTION_KEYS must be set in hosted environments.")
            logger.warning(
                "CREDENTIALS_ENCRYPTION_KEYS is not set: using a temporary key. "
                "Saved store connections will need reconnecting after a restart."
            )
            keys = [Fernet.generate_key().decode()]
        _fernet = MultiFernet([Fernet(k.encode()) for k in keys])
    return _fernet


def encrypt_secret(data: dict[str, Any]) -> str:
    return _get_fernet().encrypt(json.dumps(data).encode()).decode()


def decrypt_secret(token: str) -> dict[str, Any] | None:
    try:
        return json.loads(_get_fernet().decrypt(token.encode()))
    except (InvalidToken, ValueError):
        return None


def reset_crypto_for_tests() -> None:
    global _fernet
    _fernet = None
