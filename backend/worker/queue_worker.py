"""Vercel Queues push subscriber for migration batches.

Registered in pyproject.toml under [[tool.vercel.subscribers]]. Vercel compiles
it into a private, queue-triggered function: it is not reachable over public
HTTP, so only the queue service can invoke it. The message holds opaque ids;
ownership and credentials are resolved from MongoDB inside run_batch.
"""
from __future__ import annotations

import logging

from vercel.queue import Message, RetryAfter, subscribe

from backend.config import settings
from backend.worker.dispatch import handle_message

logger = logging.getLogger(__name__)


@subscribe(topic=settings.queue_topic, consumer_group="migration-worker", retry_after=30, max_attempts=20)
async def migration_batch(message: Message[dict]) -> None:
    outcome = await handle_message(message.payload or {})
    if outcome.get("result") == "busy":
        # Another worker holds the lease (or a crashed one has not expired yet).
        raise RetryAfter(max(5, int(outcome.get("delay") or 30)))
    logger.info("batch %s/%s -> %s", (message.payload or {}).get("run_id"), (message.payload or {}).get("seq"), outcome.get("result"))
