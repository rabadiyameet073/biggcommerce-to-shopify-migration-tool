"""Durable, resumable BigCommerce → Shopify migration engine.

A run is processed as a chain of bounded batches. Each batch:
  1. atomically claims the run (matching `seq`, expired or empty lease),
  2. resolves the run's job-scoped credentials server-side,
  3. processes BigCommerce pages in stage order until its time budget ends,
  4. records every item in `run_items` (unique per run/entity/source id) and
     every Shopify record in `item_mappings` (unique per owner/project/store
     pair/entity/source id), so replays never double count or duplicate,
  5. checkpoints the cursor, bumps `seq`, releases the lease and asks the
     dispatcher to schedule the next batch.

An item is marked `in_flight` before its Shopify write. If a worker dies after
Shopify accepted the write but before the id was saved, the next attempt finds
the in-flight marker and looks the record up in Shopify (source metafield,
handle, email or order tag) before creating anything. When the outcome cannot
be proven the item is flagged for review instead of being created twice.
"""
from __future__ import annotations

import datetime as dt
import logging
import secrets
import time
from typing import Any, Callable

from pymongo import ReturnDocument

from backend.config import settings
from backend.db import get_db, utcnow
from backend.security import decrypt_secret
from backend.services.bigcommerce_service import BigCommerceService
from backend.services.provider_errors import ProviderError
from backend.services.shopify_mapping import (
    WEIGHT_UNITS,
    build_customer_input,
    build_order_input,
    build_product_input,
    handle_for,
)
from backend.services.shopify_service import ShopifyService

logger = logging.getLogger(__name__)

STAGES = ["brands", "categories", "products", "customers", "orders"]
ENTITY_SINGULAR = {"brands": "brand", "categories": "category", "products": "product", "customers": "customer", "orders": "order"}
TERMINAL = {"completed", "completed_with_errors", "failed", "cancelled"}
ACTIVE = {"queued", "running"}
MAX_ITEM_ATTEMPTS = 3

# Outcomes stored on run_items
OUT_CREATED = "created"        # new record written to Shopify
OUT_LINKED = "linked"          # matched an existing Shopify record (no duplicate written)
OUT_ALREADY = "already_migrated"  # mapped by an earlier run of this project
OUT_MAPPED = "mapped"          # brands: recorded for vendor names, nothing written
OUT_SKIPPED = "skipped"
OUT_FAILED = "failed"          # permanent validation failure
OUT_REVIEW = "needs_review"    # outcome could not be proven; not retried automatically


def _default_clients(creds: dict) -> tuple[BigCommerceService, ShopifyService]:
    bc = BigCommerceService(creds["bc"]["store_hash"], creds["bc"].get("client_id", ""), creds["bc"]["access_token"])
    sf_creds = creds["sf"]
    sf = ShopifyService(
        sf_creds["shop"],
        sf_creds.get("access_token"),
        client_id=sf_creds.get("client_id"),
        client_secret=sf_creds.get("client_secret"),
    )
    return bc, sf


# Tests replace this with fakes.
CLIENT_FACTORY: Callable[[dict], tuple[Any, Any]] = _default_clients


class PauseRun(Exception):
    def __init__(self, reason: str, message: str):
        super().__init__(message)
        self.reason = reason
        self.message = message


class RetryBatch(Exception):
    """A temporary failure: stop this batch, keep the checkpoint, try again later."""

    def __init__(self, message: str, delay: float = 30.0):
        super().__init__(message)
        self.message = message
        self.delay = delay


# ─── Logging ────────────────────────────────────────────────────────────

def log(run_id: str, level: str, message: str) -> None:
    db = get_db()
    run = db.runs.find_one_and_update({"_id": run_id}, {"$inc": {"log_seq": 1}}, projection={"log_seq": 1, "owner_id": 1},
                                      return_document=ReturnDocument.AFTER)
    if not run:
        return
    db.logs.insert_one({
        "run_id": run_id,
        "owner_id": run.get("owner_id"),
        "seq": run["log_seq"],
        "timestamp": utcnow(),
        "level": level,
        "message": message[:1000],
    })
    getattr(logger, {"ERROR": "error", "WARNING": "warning"}.get(level, "info"))("run %s: %s", run_id, message[:200])


# ─── Counters (derived from run_items, so replays cannot inflate them) ──

def recount(run_id: str) -> dict:
    db = get_db()
    counts: dict[str, dict[str, int]] = {}
    for row in db.run_items.aggregate([
        {"$match": {"run_id": run_id}},
        {"$group": {"_id": {"entity": "$entity", "outcome": "$outcome"}, "n": {"$sum": 1}}},
    ]):
        ent, outcome = row["_id"]["entity"], row["_id"]["outcome"]
        counts.setdefault(ent, {})[outcome] = row["n"]
    db.runs.update_one({"_id": run_id}, {"$set": {"counts": counts}})
    return counts


def _record_item(run_id: str, entity: str, source_id: str, outcome: str, *, message: str | None = None, destination_id: str | None = None) -> None:
    get_db().run_items.update_one(
        {"run_id": run_id, "entity": entity, "source_id": source_id},
        {"$set": {"outcome": outcome, "message": message, "destination_id": destination_id, "updated_at": utcnow()}},
        upsert=True,
    )


# ─── Claiming & releasing ───────────────────────────────────────────────

def claim(run_id: str, seq: int, worker_id: str) -> tuple[str, dict | None]:
    """Returns ("claimed", run) | ("busy", run) | ("stale", run|None)."""
    db = get_db()
    now = utcnow()
    run = db.runs.find_one_and_update(
        {
            "_id": run_id,
            "seq": seq,
            "status": {"$in": list(ACTIVE)},
            "$or": [{"lease_expires": None}, {"lease_expires": {"$lte": now}}],
        },
        {"$set": {
            "status": "running",
            "lease_owner": worker_id,
            "lease_expires": now + dt.timedelta(seconds=settings.lease_seconds),
            "heartbeat_at": now,
            "dispatch_pending": False,
        }, "$inc": {"batches": 1}},
        return_document=ReturnDocument.AFTER,
    )
    if run:
        if not run.get("started_at"):
            db.runs.update_one({"_id": run_id}, {"$set": {"started_at": now}})
        return "claimed", run
    current = db.runs.find_one({"_id": run_id})
    if current and current.get("seq") == seq and current.get("status") in ACTIVE:
        return "busy", current
    return "stale", current


def _extend_lease(run_id: str, worker_id: str) -> dict:
    now = utcnow()
    run = get_db().runs.find_one_and_update(
        {"_id": run_id, "lease_owner": worker_id},
        {"$set": {"lease_expires": now + dt.timedelta(seconds=settings.lease_seconds), "heartbeat_at": now}},
        return_document=ReturnDocument.AFTER,
    )
    if not run:
        raise RetryBatch("Lost the run lease to another worker.", delay=0)
    return run


def _release(run_id: str, worker_id: str, update: dict, bump_seq: bool) -> int | None:
    db = get_db()
    inc: dict = {"seq": 1} if bump_seq else {}
    upd: dict = {"$set": {**update, "lease_owner": None, "lease_expires": None, "heartbeat_at": utcnow()}}
    if inc:
        upd["$inc"] = inc
    run = db.runs.find_one_and_update({"_id": run_id, "lease_owner": worker_id}, upd, return_document=ReturnDocument.AFTER)
    return run["seq"] if run else None


# ─── Credentials ────────────────────────────────────────────────────────

def load_run_credentials(run: dict) -> dict:
    db = get_db()
    now = utcnow()
    out: dict = {}
    for platform in ("bigcommerce", "shopify"):
        doc = db.credentials.find_one({"scope": "run", "run_id": run["_id"], "platform": platform})
        if not doc or doc.get("expires_at") and doc["expires_at"] <= now:
            name = "BigCommerce" if platform == "bigcommerce" else "Shopify"
            raise PauseRun("reconnect_required", f"{name} access for this job was revoked or expired. Reconnect {name} and resume.")
        secret = decrypt_secret(doc["secret"])
        if secret is None:
            raise PauseRun("reconnect_required", "Stored store credentials could not be decrypted. Reconnect both stores and resume.")
        out["bc" if platform == "bigcommerce" else "sf"] = secret
    return out


def delete_run_credentials(run_id: str) -> None:
    get_db().credentials.delete_many({"scope": "run", "run_id": run_id})


# ─── Mappings ───────────────────────────────────────────────────────────

def _mapping_key(run: dict, entity: str, source_id: str) -> dict:
    return {"owner_id": run["owner_id"], "project_id": run["project_id"], "pair_key": run["pair_key"],
            "entity": entity, "source_id": source_id}


def _destination_map(run: dict, entity: str) -> dict[str, str]:
    rows = get_db().item_mappings.find(
        {"owner_id": run["owner_id"], "project_id": run["project_id"], "pair_key": run["pair_key"], "entity": entity, "state": "done"},
        {"source_id": 1, "destination_id": 1, "destination_value": 1},
    )
    return {r["source_id"]: (r.get("destination_value") or r.get("destination_id")) for r in rows}


# ─── Per-entity handlers ────────────────────────────────────────────────

class BatchContext:
    def __init__(self, run: dict, bc: Any, sf: Any, worker_id: str):
        self.run = run
        self.bc = bc
        self.sf = sf
        self.worker_id = worker_id
        self.store_hash = run["source_identity"]["store_hash"]
        self._brands: dict | None = None
        self._collections: dict | None = None
        self._customers: dict | None = None
        self._rules: list | None = None

    def source_key(self, entity: str, source_id: str) -> str:
        return f"{self.store_hash}:{ENTITY_SINGULAR[entity]}:{source_id}"

    @property
    def brands(self) -> dict:
        if self._brands is None:
            self._brands = _destination_map(self.run, "brands")
        return self._brands

    @property
    def collections(self) -> dict:
        if self._collections is None:
            self._collections = _destination_map(self.run, "categories")
        return self._collections

    @property
    def customers(self) -> dict:
        if self._customers is None:
            self._customers = _destination_map(self.run, "customers")
        return self._customers

    @property
    def rules(self) -> list:
        if self._rules is None:
            self._rules = list(get_db().mapping_rules.find({"owner_id": self.run["owner_id"], "project_id": self.run["project_id"]}))
        return self._rules


async def _lookup(ctx: BatchContext, entity: str, item: dict, mapping: dict | None) -> str | None:
    """Find a Shopify record previously written for this source item."""
    sid = str(item["id"])
    key = ctx.source_key(entity, sid)
    if entity == "categories":
        for handle in {(mapping or {}).get("handle"), handle_for(item, item.get("name") or sid)} - {None}:
            found = await ctx.sf.find_collection(handle, key)
            if found:
                return found
        return None
    if entity == "products":
        for handle in {(mapping or {}).get("handle"), handle_for(item, item.get("name") or sid)} - {None}:
            found = await ctx.sf.find_product(handle, key)
            if found:
                return found
        return None
    if entity == "customers":
        return await ctx.sf.find_customer_by_source(key, (item.get("email") or "").strip() or None)
    if entity == "orders":
        return await ctx.sf.find_order(ctx.store_hash, sid, key)
    return None


async def _write(ctx: BatchContext, entity: str, item: dict, mapping_doc: dict) -> tuple[str, str, dict]:
    """Create the Shopify record. Returns (outcome, destination_id, extra mapping fields)."""
    sid = str(item["id"])
    key = ctx.source_key(entity, sid)
    db = get_db()

    if entity == "categories":
        handle = handle_for(item, item.get("name") or sid)
        try:
            gid = await ctx.sf.create_collection(item.get("name") or handle, handle, item.get("description") or "", key)
        except ProviderError as exc:
            if exc.kind == "validation" and "handle" in exc.message.lower():
                handle = f"{handle}-{sid}"
                db.item_mappings.update_one({"_id": mapping_doc["_id"]}, {"$set": {"handle": handle}})
                gid = await ctx.sf.create_collection(item.get("name") or handle, handle, item.get("description") or "", key)
            else:
                raise
        return OUT_CREATED, gid, {"handle": handle}

    if entity == "products":
        handle = handle_for(item, item.get("name") or sid)
        vendor = ctx.brands.get(str(item.get("brand_id"))) if item.get("brand_id") else ""
        collection_ids = [ctx.collections[str(c)] for c in item.get("categories") or [] if str(c) in ctx.collections]
        unit = WEIGHT_UNITS.get(str(ctx.run["source_identity"].get("weight_units") or "").lower(), "POUNDS")

        def build(h: str) -> dict:
            return build_product_input(item, vendor=vendor or "", collection_ids=collection_ids, mapping_rules=ctx.rules,
                                       source_key=key, handle=h, weight_unit=unit)
        try:
            gid = await ctx.sf.set_product(build(handle))
        except ProviderError as exc:
            if exc.kind == "validation" and "handle" in exc.message.lower():
                handle = f"{handle}-{sid}"
                db.item_mappings.update_one({"_id": mapping_doc["_id"]}, {"$set": {"handle": handle}})
                gid = await ctx.sf.set_product(build(handle))
            else:
                raise
        return OUT_CREATED, gid, {"handle": handle}

    if entity == "customers":
        email = (item.get("email") or "").strip()
        if email:
            existing = await ctx.sf.find_customer(email)
            if existing:
                # Same email already in Shopify: link to it instead of failing or duplicating.
                return (OUT_CREATED if existing.get("source") == key else OUT_LINKED), existing["id"], {}
        try:
            gid = await ctx.sf.create_customer(build_customer_input(item, source_key=key))
        except ProviderError as exc:
            if exc.kind == "validation" and "phone" in exc.message.lower():
                gid = await ctx.sf.create_customer(build_customer_input(item, source_key=key, include_phone=False))
            else:
                raise
        return OUT_CREATED, gid, {}

    if entity == "orders":
        cust = ctx.customers.get(str(item.get("customer_id"))) if item.get("customer_id") else None
        gid = await ctx.sf.create_order(build_order_input(item, customer_gid=cust, source_key=key, store_hash=ctx.store_hash))
        return OUT_CREATED, gid, {}

    raise ProviderError("config", f"Unsupported entity {entity}")


async def process_item(ctx: BatchContext, entity: str, item: dict) -> str:
    db = get_db()
    run = ctx.run
    sid = str(item.get("id"))
    done_item = db.run_items.find_one({"run_id": run["_id"], "entity": entity, "source_id": sid})
    if done_item and done_item.get("outcome") not in {None, "pending"}:
        return done_item["outcome"]

    key = _mapping_key(run, entity, sid)

    if entity == "brands":
        name = (item.get("name") or "").strip()
        db.item_mappings.update_one(key, {"$set": {"state": "done", "destination_value": name, "updated_at": utcnow(),
                                                   "last_run_id": run["_id"]}}, upsert=True)
        outcome = OUT_MAPPED if name else OUT_SKIPPED
        _record_item(run["_id"], entity, sid, outcome)
        return outcome

    mapping = db.item_mappings.find_one(key)
    if mapping and mapping.get("state") == "done":
        _record_item(run["_id"], entity, sid, OUT_ALREADY, destination_id=mapping.get("destination_id"))
        return OUT_ALREADY
    if mapping and mapping.get("state") == "needs_review":
        # Never auto-create something Shopify may already have; a person must check it first.
        _record_item(run["_id"], entity, sid, OUT_REVIEW, message=mapping.get("error"))
        return OUT_REVIEW
    if mapping and mapping.get("state") == "failed" and mapping.get("last_run_id") == run["_id"]:
        _record_item(run["_id"], entity, sid, OUT_FAILED, message=mapping.get("error"))
        return OUT_FAILED

    if mapping and mapping.get("state") == "in_flight":
        # A previous attempt may have been accepted by Shopify. Reconcile before writing.
        try:
            found = await _lookup(ctx, entity, item, mapping)
        except ProviderError as exc:
            if exc.needs_reconnect:
                raise PauseRun("reconnect_required", f"Shopify access failed: {exc.message}")
            if (mapping.get("attempts") or 0) >= MAX_ITEM_ATTEMPTS:
                return _flag_review(run, entity, sid, key, "Could not confirm whether Shopify accepted an earlier write.")
            raise RetryBatch(f"Shopify lookup failed temporarily ({exc.message}).")
        if found:
            db.item_mappings.update_one(key, {"$set": {"state": "done", "destination_id": found, "updated_at": utcnow(),
                                                       "last_run_id": run["_id"], "recovered": True}})
            _record_item(run["_id"], entity, sid, OUT_CREATED, destination_id=found, message="Recovered after an interrupted write")
            log(run["_id"], "INFO", f"Recovered {ENTITY_SINGULAR[entity]} {sid}: Shopify already had it, no duplicate created.")
            return OUT_CREATED
        if (mapping.get("attempts") or 0) >= MAX_ITEM_ATTEMPTS:
            return _flag_review(run, entity, sid, key, "Repeated interrupted writes; check Shopify for this record.")

    mapping = db.item_mappings.find_one_and_update(
        key,
        {"$set": {"state": "in_flight", "last_run_id": run["_id"], "updated_at": utcnow()},
         "$inc": {"attempts": 1}, "$setOnInsert": {"created_at": utcnow()}},
        upsert=True, return_document=ReturnDocument.AFTER,
    )
    try:
        outcome, dest, extra = await _write(ctx, entity, item, mapping)
    except ProviderError as exc:
        if exc.needs_reconnect:
            raise PauseRun("reconnect_required", f"Shopify access failed: {exc.message}")
        if exc.is_temporary:
            # The write may or may not have landed; the in-flight marker makes the next attempt reconcile.
            raise RetryBatch(f"Shopify was temporarily unavailable ({exc.message}).", delay=exc.retry_after or 30)
        db.item_mappings.update_one(key, {"$set": {"state": "failed", "error": exc.message, "updated_at": utcnow()}})
        _record_item(run["_id"], entity, sid, OUT_FAILED, message=exc.message)
        log(run["_id"], "ERROR", f"{ENTITY_SINGULAR[entity].capitalize()} {sid} was rejected by Shopify: {exc.message}")
        return OUT_FAILED

    db.item_mappings.update_one(key, {"$set": {"state": "done", "destination_id": dest, "error": None, "updated_at": utcnow(), **extra}})
    if entity == "categories" and ctx._collections is not None:
        ctx._collections[sid] = dest
    if entity == "customers" and ctx._customers is not None:
        ctx._customers[sid] = dest
    _record_item(run["_id"], entity, sid, outcome, destination_id=dest)
    if outcome == OUT_LINKED:
        log(run["_id"], "WARNING", f"Customer {sid} matched an existing Shopify customer with the same email; linked instead of creating a duplicate.")
    return outcome


def _flag_review(run: dict, entity: str, sid: str, key: dict, message: str) -> str:
    get_db().item_mappings.update_one(key, {"$set": {"state": "needs_review", "error": message, "updated_at": utcnow()}})
    _record_item(run["_id"], entity, sid, OUT_REVIEW, message=message)
    log(run["_id"], "WARNING", f"{ENTITY_SINGULAR[entity].capitalize()} {sid} needs review: {message}")
    return OUT_REVIEW


# ─── Batch driver ───────────────────────────────────────────────────────

async def _init_totals(run: dict, bc: Any) -> None:
    if run.get("totals"):
        return
    filters = run.get("filters") or {}
    log(run["_id"], "INFO", "Fetching record counts from BigCommerce...")
    counts = await bc.get_counts()
    totals = {s: (len(filters[s]) if filters.get(s) else int(counts.get(s, 0))) for s in run["stages"]}
    get_db().runs.update_one({"_id": run["_id"]}, {"$set": {"totals": totals}})
    run["totals"] = totals
    summary = ", ".join(f"{totals[s]} {s}" for s in run["stages"])
    log(run["_id"], "INFO", f"Discovered items: {summary}.")


def _is_cancel_requested(run_id: str) -> bool:
    doc = get_db().runs.find_one({"_id": run_id}, {"cancel_requested": 1, "status": 1})
    return not doc or bool(doc.get("cancel_requested"))


async def run_batch(run_id: str, seq: int, *, worker_id: str | None = None, time_budget: float | None = None) -> dict:
    """Process one bounded batch. Returns {"result": ..., "seq": next_seq, "delay": seconds}."""
    worker_id = worker_id or secrets.token_hex(6)
    state, run = claim(run_id, seq, worker_id)
    if state != "claimed":
        remaining = 0.0
        if state == "busy" and run and run.get("lease_expires"):
            remaining = max(1.0, (run["lease_expires"] - utcnow()).total_seconds())
        return {"result": state, "delay": remaining}

    db = get_db()
    budget = time_budget if time_budget is not None else settings.batch_time_budget
    deadline = time.monotonic() + budget
    try:
        if run.get("cancel_requested"):
            return _finish_cancelled(run, worker_id)
        creds = load_run_credentials(run)
        bc, sf = CLIENT_FACTORY(creds)
        if run.get("batches", 1) == 1:
            log(run_id, "INFO", f"Starting migration job {run_id}. Stages: {', '.join(run['stages'])}.")
        await _init_totals(run, bc)
        ctx = BatchContext(run, bc, sf, worker_id)

        first_page = True
        while first_page or time.monotonic() < deadline:  # always make progress: at least one page per batch
            first_page = False
            stage_index = run.get("stage_index", 0)
            if stage_index >= len(run["stages"]):
                return _finish(run, worker_id)
            stage = run["stages"][stage_index]
            page = run.get("page", 1)
            if page == 1 and not run.get("stage_logged") == stage:
                log(run_id, "INFO", f"Stage {stage_index + 1}/{len(run['stages'])}: {stage}.")
                db.runs.update_one({"_id": run_id}, {"$set": {"stage_logged": stage}})
                run["stage_logged"] = stage
            filters = (run.get("filters") or {}).get(stage)
            try:
                items, has_more = await bc.fetch_page(stage, page, filters)
            except ProviderError as exc:
                if exc.needs_reconnect:
                    raise PauseRun("reconnect_required", f"BigCommerce access failed: {exc.message}")
                if exc.is_temporary:
                    raise RetryBatch(f"BigCommerce was temporarily unavailable ({exc.message}).", delay=exc.retry_after or 30)
                raise

            for item in items:
                if _is_cancel_requested(run_id):
                    return _finish_cancelled(run, worker_id)
                await process_item(ctx, stage, item)
            recount(run_id)

            # Checkpoint: the page is fully recorded.
            if has_more and items:
                upd = {"page": page + 1, "retry_streak": 0}
            else:
                upd = {"stage_index": stage_index + 1, "page": 1, "retry_streak": 0}
                log(run_id, "INFO", f"Finished {stage}.")
            db.runs.update_one({"_id": run_id, "lease_owner": worker_id}, {"$set": upd})
            run.update(upd)
            run = {**run, **_extend_lease(run_id, worker_id)}

        if run.get("stage_index", 0) >= len(run["stages"]):
            return _finish(run, worker_id)
        next_seq = _release(run_id, worker_id, {"status": "running"}, bump_seq=True)
        return {"result": "continue", "seq": next_seq, "delay": 0}

    except PauseRun as p:
        recount(run_id)
        _release(run_id, worker_id, {"status": "paused", "pause_reason": p.reason, "error": {"kind": p.reason, "message": p.message}, "active": False}, bump_seq=True)
        log(run_id, "WARNING", f"Migration paused: {p.message}")
        _unlock_project(run)
        return {"result": "paused"}
    except RetryBatch as r:
        recount(run_id)
        attempts = (run.get("retry_streak") or 0) + 1
        if attempts > 8:
            return _fail(run, worker_id, f"Giving up after repeated temporary failures: {r.message}")
        next_seq = _release(run_id, worker_id, {"status": "running", "retry_streak": attempts, "last_error": r.message}, bump_seq=True)
        log(run_id, "WARNING", f"{r.message} Will retry automatically.")
        delay = min(300.0, max(r.delay, 15.0 * attempts))
        return {"result": "continue", "seq": next_seq, "delay": delay}
    except ProviderError as exc:
        return _fail(run, worker_id, exc.message)
    except Exception as exc:  # unexpected bug: fail visibly, keep checkpoint for a manual resume
        logger.exception("run %s crashed", run_id)
        return _fail(run, worker_id, f"Unexpected error ({exc.__class__.__name__}). Progress is saved; you can resume.")


def _summary_status(counts: dict) -> str:
    bad = sum(c.get(OUT_FAILED, 0) + c.get(OUT_REVIEW, 0) for c in counts.values())
    return "completed_with_errors" if bad else "completed"


def _finish(run: dict, worker_id: str) -> dict:
    counts = recount(run["_id"])
    status = _summary_status(counts)
    _release(run["_id"], worker_id, {"status": status, "finished_at": utcnow(), "active": False, "error": None}, bump_seq=True)
    delete_run_credentials(run["_id"])
    log(run["_id"], "INFO", "Migration completed successfully! 🎉" if status == "completed"
        else "Migration finished with some records failed or needing review. See the results.")
    _advance_project(run, status)
    _unlock_project(run)
    return {"result": status}


def _finish_cancelled(run: dict, worker_id: str) -> dict:
    recount(run["_id"])
    _release(run["_id"], worker_id, {"status": "cancelled", "finished_at": utcnow(), "active": False}, bump_seq=True)
    delete_run_credentials(run["_id"])
    log(run["_id"], "WARNING", "Migration was cancelled. Records already written to Shopify remain there.")
    get_db().projects.update_one({"_id": run["project_id"]}, {"$set": {"status": "READY_FOR_FULL", "updated_at": utcnow()}})
    _unlock_project(run)
    return {"result": "cancelled"}


def _fail(run: dict, worker_id: str, message: str) -> dict:
    recount(run["_id"])
    _release(run["_id"], worker_id, {"status": "failed", "finished_at": utcnow(), "active": False,
                                     "error": {"kind": "failed", "message": message}}, bump_seq=True)
    delete_run_credentials(run["_id"])
    log(run["_id"], "ERROR", f"Migration stopped: {message}")
    get_db().projects.update_one({"_id": run["project_id"]}, {"$set": {"status": "BLOCKED", "updated_at": utcnow()}})
    _unlock_project(run)
    return {"result": "failed"}


def _unlock_project(run: dict) -> None:
    get_db().projects.update_one({"_id": run["project_id"], "active_run_id": run["_id"]}, {"$set": {"active_run_id": None}})


def _advance_project(run: dict, status: str) -> None:
    db = get_db()
    project = db.projects.find_one({"_id": run["project_id"]})
    if not project:
        return
    lifecycle = dict(project.get("lifecycle_status") or {})
    for p in range(1, 11):
        lifecycle[str(p)] = "COMPLETE"
    db.projects.update_one({"_id": run["project_id"]}, {"$set": {
        "status": "COMPLETE" if status == "completed" else "TEST_REVIEW",
        "lifecycle_status": lifecycle,
        "updated_at": utcnow(),
    }})
