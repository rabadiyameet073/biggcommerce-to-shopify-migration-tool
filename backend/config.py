"""Central configuration, read once from the environment.

Every secret comes from the environment (Vercel project settings in hosted
environments, a git-ignored `.env` file locally). Nothing here has a usable
production default for a secret: production refuses to start without them.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field

from dotenv import load_dotenv

load_dotenv()


def _bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except (TypeError, ValueError):
        return default


@dataclass(frozen=True)
class Settings:
    # Runtime environment: "development", "preview" or "production".
    # VERCEL_ENV is set automatically on Vercel.
    env: str = field(default_factory=lambda: os.environ.get("VERCEL_ENV") or os.environ.get("APP_ENV", "development"))

    mongodb_uri: str = field(default_factory=lambda: os.environ.get("MONGODB_URI", ""))
    mongodb_db: str = field(default_factory=lambda: os.environ.get("MONGODB_DB", "storemigrate"))
    mongodb_max_pool: int = field(default_factory=lambda: _int("MONGODB_MAX_POOL_SIZE", 10))

    # Comma-separated Fernet keys. The first encrypts; all decrypt (rotation).
    encryption_keys: str = field(default_factory=lambda: os.environ.get("CREDENTIALS_ENCRYPTION_KEYS", ""))

    # Public origin of the app, e.g. https://storemigrate.vercel.app
    app_url: str = field(default_factory=lambda: os.environ.get("APP_URL", "").rstrip("/"))

    session_ttl_hours: int = field(default_factory=lambda: _int("SESSION_TTL_HOURS", 12))
    # How long a job may keep using store credentials after it was started.
    job_credential_ttl_hours: int = field(default_factory=lambda: _int("JOB_CREDENTIAL_TTL_HOURS", 72))

    cookie_secure: bool = field(default_factory=lambda: _bool("COOKIE_SECURE", bool(os.environ.get("VERCEL"))))

    # "vercel" (Vercel Queues) or "inline" (in-process loop for local development and tests).
    queue_backend: str = field(default_factory=lambda: os.environ.get("QUEUE_BACKEND", "vercel" if os.environ.get("VERCEL") else "inline"))
    queue_topic: str = field(default_factory=lambda: os.environ.get("QUEUE_TOPIC", "migration-batches"))
    # Seconds of work one worker invocation may do before checkpointing and scheduling the next batch.
    batch_time_budget: int = field(default_factory=lambda: _int("BATCH_TIME_BUDGET_SECONDS", 45))
    lease_seconds: int = field(default_factory=lambda: _int("RUN_LEASE_SECONDS", 120))

    cron_secret: str = field(default_factory=lambda: os.environ.get("CRON_SECRET", ""))

    shopify_api_version: str = field(default_factory=lambda: os.environ.get("SHOPIFY_API_VERSION", "2026-10"))
    shopify_client_id: str = field(default_factory=lambda: os.environ.get("SHOPIFY_CLIENT_ID", ""))
    shopify_client_secret: str = field(default_factory=lambda: os.environ.get("SHOPIFY_CLIENT_SECRET", ""))
    shopify_scopes: str = field(
        default_factory=lambda: os.environ.get(
            "SHOPIFY_SCOPES",
            "read_products,write_products,read_customers,write_customers,read_orders,write_orders,"
            "read_inventory,write_inventory,read_publications,write_publications",
        )
    )

    login_rate_limit: int = field(default_factory=lambda: _int("LOGIN_RATE_LIMIT_PER_15M", 10))
    register_rate_limit: int = field(default_factory=lambda: _int("REGISTER_RATE_LIMIT_PER_HOUR", 10))

    @property
    def is_hosted(self) -> bool:
        return self.env in {"preview", "production"}

    @property
    def oauth_enabled(self) -> bool:
        return bool(self.shopify_client_id and self.shopify_client_secret and self.app_url)


settings = Settings()
