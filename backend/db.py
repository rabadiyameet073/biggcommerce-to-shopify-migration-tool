"""MongoDB access.

One process-wide client with a bounded pool is created lazily and reused by
warm serverless invocations. `MONGODB_URI=mongomock://` gives an in-memory
database for tests and quick local demos; it is refused in hosted environments.
"""
from __future__ import annotations

import datetime as dt
import logging
import secrets
import threading
from typing import Any

from pymongo import ASCENDING, DESCENDING, IndexModel
from pymongo.database import Database

from backend.config import settings

logger = logging.getLogger(__name__)

_lock = threading.Lock()
_client: Any = None
_db: Database | None = None
_indexes_ready = False


class DatabaseUnavailable(RuntimeError):
    """Raised when MongoDB cannot be reached or is not configured."""


def utcnow() -> dt.datetime:
    # Naive UTC keeps comparisons identical between pymongo and mongomock.
    return dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)


def new_id() -> str:
    return secrets.token_hex(12)


def _connect() -> Database:
    uri = settings.mongodb_uri
    if not uri:
        raise DatabaseUnavailable("MONGODB_URI is not configured.")
    if uri.startswith("mongomock://"):
        if settings.is_hosted:
            raise DatabaseUnavailable("The in-memory database cannot be used in hosted environments.")
        import mongomock

        client = mongomock.MongoClient()
    else:
        from pymongo import MongoClient

        client = MongoClient(
            uri,
            maxPoolSize=settings.mongodb_max_pool,
            minPoolSize=0,
            serverSelectionTimeoutMS=5000,
            connectTimeoutMS=5000,
            retryWrites=True,
            appname="storemigrate",
            tz_aware=False,
        )
    global _client
    _client = client
    return client[settings.mongodb_db]


def get_db() -> Database:
    global _db, _indexes_ready
    if _db is None:
        with _lock:
            if _db is None:
                _db = _connect()
    if not _indexes_ready:
        with _lock:
            if not _indexes_ready:
                try:
                    ensure_indexes(_db)
                    _indexes_ready = True
                except Exception as exc:  # pragma: no cover - surfaced as 503
                    raise DatabaseUnavailable(f"Database unavailable: {exc.__class__.__name__}") from exc
    return _db


def set_database(db: Database | None) -> None:
    """Swap the database (tests)."""
    global _db, _indexes_ready
    with _lock:
        _db = db
        _indexes_ready = False


def ensure_indexes(db: Database) -> None:
    db.users.create_indexes([IndexModel([("email_normalized", ASCENDING)], unique=True)])
    db.sessions.create_indexes([
        IndexModel([("token_hash", ASCENDING)], unique=True),
        IndexModel([("user_id", ASCENDING)]),
        IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=0),
    ])
    db.projects.create_indexes([IndexModel([("owner_id", ASCENDING), ("updated_at", DESCENDING)])])
    db.connections.create_indexes([
        IndexModel([("owner_id", ASCENDING), ("project_id", ASCENDING), ("platform", ASCENDING)], unique=True),
    ])
    db.credentials.create_indexes([
        IndexModel([("owner_id", ASCENDING), ("project_id", ASCENDING), ("platform", ASCENDING), ("scope", ASCENDING)]),
        IndexModel([("run_id", ASCENDING)]),
        IndexModel([("session_id", ASCENDING)]),
        IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=0),
    ])
    db.runs.create_indexes([
        IndexModel([("owner_id", ASCENDING), ("project_id", ASCENDING), ("created_at", DESCENDING)]),
        IndexModel([("status", ASCENDING), ("heartbeat_at", ASCENDING)]),
        IndexModel([("destination_key", ASCENDING), ("active", ASCENDING)]),
    ])
    db.run_items.create_indexes([
        IndexModel([("run_id", ASCENDING), ("entity", ASCENDING), ("source_id", ASCENDING)], unique=True),
        IndexModel([("run_id", ASCENDING), ("outcome", ASCENDING)]),
    ])
    db.item_mappings.create_indexes([
        IndexModel(
            [("owner_id", ASCENDING), ("project_id", ASCENDING), ("pair_key", ASCENDING), ("entity", ASCENDING), ("source_id", ASCENDING)],
            unique=True,
        ),
    ])
    db.logs.create_indexes([IndexModel([("run_id", ASCENDING), ("seq", ASCENDING)])])
    db.mapping_rules.create_indexes([IndexModel([("owner_id", ASCENDING), ("project_id", ASCENDING)])])
    db.oauth_states.create_indexes([
        IndexModel([("state_hash", ASCENDING)], unique=True),
        IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=0),
    ])
    db.rate_limits.create_indexes([
        IndexModel([("key", ASCENDING), ("window", ASCENDING)], unique=True),
        IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=0),
    ])
