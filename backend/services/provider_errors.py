"""Typed provider failures shared by the BigCommerce and Shopify clients."""
from __future__ import annotations

import asyncio
import random


class ProviderError(Exception):
    """A failure talking to a commerce provider.

    kind:
      auth        credentials rejected or revoked (401)
      permission  credentials lack a scope (403)
      not_found   store or resource missing (404)
      throttled   rate limit still exceeded after bounded retries
      temporary   network error, timeout or 5xx after bounded retries
      validation  the provider rejected the payload (permanent for this item)
      config      bad input on our side (e.g. invalid store identifier)
    """

    def __init__(self, kind: str, message: str, *, status: int | None = None, retry_after: float | None = None):
        super().__init__(message)
        self.kind = kind
        self.message = message
        self.status = status
        self.retry_after = retry_after

    @property
    def is_temporary(self) -> bool:
        return self.kind in {"throttled", "temporary"}

    @property
    def needs_reconnect(self) -> bool:
        return self.kind in {"auth", "permission"}


async def backoff_sleep(attempt: int, retry_after: float | None = None, cap: float = 20.0) -> None:
    """Bounded exponential backoff with full jitter, honouring Retry-After."""
    if retry_after is not None and retry_after > 0:
        delay = min(cap, retry_after)
    else:
        delay = random.uniform(0, min(cap, 0.5 * (2 ** attempt)))
    await asyncio.sleep(delay)
