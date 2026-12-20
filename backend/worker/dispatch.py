"""Schedules migration batches.

Backends:
  vercel  Vercel Queues (durable, at-least-once). Messages carry only opaque
          ids: {"run_id", "seq"}. The worker resolves everything else from
          MongoDB, scoped to the run's owner.
  inline  An asyncio task in this process. Local development only; it does
          not survive a restart (the recovery sweep picks the run up again).
  manual  Messages are appended to `SENT` and processed by tests.
"""
from __future__ import annotations

import asyncio
import datetime as dt
import logging

from backend.config import settings
from backend.db import get_db, utcnow

logger = logging.getLogger(__name__)

BACKEND = settings.queue_backend
SENT: list[dict] = []
_inline_tasks: set[asyncio.Task] = set()


class DispatchError(RuntimeError):
    pass


async def dispatch(run_id: str, seq: int, delay: float = 0) -> None:
    payload = {"run_id": run_id, "seq": seq}
    try:
        if BACKEND == "vercel":
            from vercel.queue import send

            await send(
                settings.queue_topic,
                payload,
                idempotency_key=f"{run_id}:{seq}",
                delay=int(delay) if delay else None,
                retention=dt.timedelta(days=1),
            )
        elif BACKEND == "inline":
            task = asyncio.get_running_loop().create_task(_inline(run_id, seq, delay))
            _inline_tasks.add(task)
            task.add_done_callback(_inline_tasks.discard)
        else:
            SENT.append({**payload, "delay": delay})
    except Exception as exc:
        # Leave a marker; the recovery sweep re-dispatches. The run itself is safe in MongoDB.
        get_db().runs.update_one({"_id": run_id}, {"$set": {"dispatch_pending": True}})
        logger.error("dispatch failed for run %s: %s", run_id, exc.__class__.__name__)
        raise DispatchError("Could not schedule the migration worker.") from exc


async def _inline(run_id: str, seq: int, delay: float) -> None:
    if delay:
        await asyncio.sleep(delay)
    try:
        await handle_message({"run_id": run_id, "seq": seq})
    except Exception:  # pragma: no cover
        logger.exception("inline worker crashed for run %s", run_id)


async def handle_message(payload: dict) -> dict:
    """Process one queue message and schedule the follow-up batch."""
    from backend.services.migration_engine import run_batch

    run_id = str(payload.get("run_id") or "")
    try:
        seq = int(payload.get("seq"))
    except (TypeError, ValueError):
        return {"result": "stale"}
    if not run_id:
        return {"result": "stale"}
    outcome = await run_batch(run_id, seq)
    if outcome.get("result") == "continue" and outcome.get("seq") is not None:
        await dispatch(run_id, outcome["seq"], outcome.get("delay") or 0)
    return outcome


async def recover_stalled(limit: int = 20) -> int:
    """Re-dispatch runs whose worker vanished (expired lease, no recent heartbeat)
    or whose follow-up dispatch failed. Safe to call repeatedly: the claim only
    succeeds for the current `seq`, and queue sends are idempotent per seq."""
    db = get_db()
    now = utcnow()
    stale_before = now - dt.timedelta(seconds=max(settings.lease_seconds, settings.batch_time_budget) * 2)
    cursor = db.runs.find({
        "status": {"$in": ["queued", "running"]},
        "$or": [
            {"dispatch_pending": True},
            {"lease_expires": {"$lte": now}, "heartbeat_at": {"$lte": stale_before}},
            {"lease_expires": None, "heartbeat_at": {"$lte": stale_before}},
        ],
    }).limit(limit)
    count = 0
    for run in cursor:
        db.runs.update_one({"_id": run["_id"]}, {"$set": {"heartbeat_at": now, "dispatch_pending": False}})
        try:
            await dispatch(run["_id"], run["seq"])
            count += 1
        except DispatchError:
            pass
    return count
