"""End-to-end migrations through the durable batch engine with fake providers."""
import dataclasses

import pytest

from backend.services import migration_engine
from backend.services.provider_errors import ProviderError
from backend.worker import dispatch
from tests.conftest import drain_queue


@pytest.fixture()
def small_batches(monkeypatch):
    # One page per batch: every page becomes its own queue message.
    monkeypatch.setattr(migration_engine, "settings", dataclasses.replace(migration_engine.settings, batch_time_budget=0))


def ready(merchant, email="run@example.com"):
    m = merchant()
    m.register(email)
    pid = m.create_project()["id"]
    r1, r2 = m.connect(pid)
    assert r1.status_code == 200 and r2.status_code == 200
    return m, pid


def start(m, pid, **body):
    r = m.post(f"/api/projects/{pid}/migrate", {"confirmed": True, **body})
    assert r.status_code == 202, r.text
    return r.json()["job_id"]


async def test_full_multi_page_migration(merchant, stores, small_batches):
    m, pid = ready(merchant)
    job = start(m, pid)
    results = await drain_queue()
    assert len(results) > 5  # many batches
    status = m.get(f"/api/projects/{pid}/migration/status").json()
    j = status["job"]
    assert j["status"] == "completed"
    assert (j["migrated_products"], j["total_products"]) == (5, 5)
    assert j["migrated_categories"] == 2 and j["migrated_customers"] == 3 and j["migrated_orders"] == 1
    sf = stores.sf["shpat_one"]
    assert len(sf.records["product"]) == 5 and len(sf.records["collection"]) == 2
    # Brand → vendor and category → collection membership.
    product = next(iter(sf.records["product"].values()))
    assert product["vendor"] == "Acme"
    assert product["collections"] == [next(iter(sf.records["collection"]))]
    # Orders link the migrated customer and never notify or change inventory.
    order = next(iter(sf.records["order"].values()))
    assert order["customer"]["toAssociate"]["id"] == next(iter(sf.records["customer"]))
    seqs = [l["seq"] for l in m.get(f"/api/projects/{pid}/runs/{job}/logs").json()["logs"]]
    assert seqs == sorted(seqs) and len(seqs) == len(set(seqs))
    assert m.get(f"/api/projects/{pid}").json()["status"] == "COMPLETE"


async def test_rerun_skips_already_migrated(merchant, stores):
    m, pid = ready(merchant)
    start(m, pid)
    await drain_queue()
    writes = stores.sf["shpat_one"].writes
    start(m, pid)
    await drain_queue()
    assert stores.sf["shpat_one"].writes == writes
    j = m.get(f"/api/projects/{pid}/migration/status").json()["job"]
    assert j["status"] == "completed" and j["total_skipped"] >= 11


async def test_zero_counts(merchant, stores):
    stores.bc["bc-token"].data = {k: [] for k in ("brands", "categories", "products", "customers", "orders")}
    m, pid = ready(merchant)
    start(m, pid)
    await drain_queue()
    j = m.get(f"/api/projects/{pid}/migration/status").json()["job"]
    assert j["status"] == "completed" and j["total_products"] == 0


async def test_partial_failure_is_reported(merchant, stores):
    stores.sf["shpat_one"].reject_titles = {"Product 2"}
    m, pid = ready(merchant)
    job = start(m, pid)
    await drain_queue()
    j = m.get(f"/api/projects/{pid}/migration/status").json()["job"]
    assert j["status"] == "completed_with_errors"
    assert j["total_errors"] == 1
    failed = m.get(f"/api/projects/{pid}/runs/{job}/items?outcome=failed").json()
    assert failed[0]["source_id"] == "102" and "invalid" in failed[0]["message"]


async def test_duplicate_message_is_harmless(merchant, stores, small_batches):
    m, pid = ready(merchant)
    start(m, pid)
    first = dispatch.SENT[0]
    dispatch.SENT.append(dict(first))  # the queue delivers the same message twice
    await drain_queue()
    assert len(stores.sf["shpat_one"].records["product"]) == 5
    assert m.get(f"/api/projects/{pid}/migration/status").json()["job"]["status"] == "completed"


async def test_crash_after_shopify_write_does_not_duplicate(merchant, stores):
    sf = stores.sf["shpat_one"]
    sf.crash_after_write_once = {"abc123:product:103"}
    m, pid = ready(merchant)
    job = start(m, pid)
    await drain_queue()
    assert len(sf.records["product"]) == 5  # recovered, not written twice
    logs = m.get(f"/api/projects/{pid}/runs/{job}/logs").json()["logs"]
    assert any("Recovered product 103" in l["message"] for l in logs)
    assert m.get(f"/api/projects/{pid}/migration/status").json()["job"]["status"] == "completed"


async def test_worker_restart_resumes_from_checkpoint(merchant, stores, small_batches, isolated_db):
    m, pid = ready(merchant)
    job = start(m, pid)
    await dispatch.handle_message(dispatch.SENT.pop(0))
    # The next message is lost and the worker dies holding a lease.
    dispatch.SENT.clear()
    import datetime as dt
    past = migration_engine.utcnow() - dt.timedelta(hours=1)
    isolated_db.runs.update_one({"_id": job}, {"$set": {"lease_owner": "dead", "lease_expires": past, "heartbeat_at": past}})
    assert await dispatch.recover_stalled() == 1
    await drain_queue()
    assert m.get(f"/api/projects/{pid}/migration/status").json()["job"]["status"] == "completed"
    assert len(stores.sf["shpat_one"].records["product"]) == 5


async def test_closed_browser_job_continues_after_logout(merchant, stores):
    m, pid = ready(merchant, "leaver@example.com")
    start(m, pid)
    m.logout()  # session credentials deleted; the job has its own
    await drain_queue()
    d = merchant()
    d.login("leaver@example.com")
    assert d.get(f"/api/projects/{pid}/migration/status").json()["job"]["status"] == "completed"


async def test_revoked_access_pauses_and_resume_requires_reconnect(merchant, stores, small_batches, isolated_db):
    m, pid = ready(merchant)
    job = start(m, pid)
    await dispatch.handle_message(dispatch.SENT.pop(0))
    stores.sf["shpat_one"].revoked = True
    await drain_queue()
    j = m.get(f"/api/projects/{pid}/migration/status").json()["job"]
    assert j["status"] == "paused" and j["pause_reason"] == "reconnect_required"
    stores.sf["shpat_one"].revoked = False
    r = m.post(f"/api/projects/{pid}/runs/{job}/resume")
    assert r.status_code == 202, r.text
    await drain_queue()
    assert m.get(f"/api/projects/{pid}/migration/status").json()["job"]["status"] == "completed"
    assert len(stores.sf["shpat_one"].records["product"]) == 5
    assert isolated_db.credentials.count_documents({"scope": "run"}) == 0


async def test_disconnect_stops_running_job(merchant, stores, small_batches):
    m, pid = ready(merchant)
    start(m, pid)
    await dispatch.handle_message(dispatch.SENT.pop(0))
    m.delete(f"/api/projects/{pid}/connections/shopify")
    await drain_queue()
    assert m.get(f"/api/projects/{pid}/migration/status").json()["job"]["status"] == "paused"


async def test_rate_limit_retries_with_backoff(merchant, stores):
    stores.bc["bc-token"].fail_next_page = ProviderError("throttled", "Rate limited", retry_after=5)
    m, pid = ready(merchant)
    start(m, pid)
    out = await drain_queue()
    assert out[0]["result"] == "continue" and out[0]["delay"] >= 5
    assert m.get(f"/api/projects/{pid}/migration/status").json()["job"]["status"] == "completed"


async def test_duplicate_start_and_shared_destination_blocked(merchant, stores):
    m, pid = ready(merchant)
    start(m, pid)
    assert m.post(f"/api/projects/{pid}/migrate", {"confirmed": True}).status_code == 409
    # A second merchant connecting the same Shopify store cannot write concurrently.
    o = merchant()
    o.register("other@example.com")
    opid = o.create_project()["id"]
    o.connect(opid)
    r = o.post(f"/api/projects/{opid}/migrate", {"confirmed": True})
    assert r.status_code == 409
    await drain_queue()
    assert o.post(f"/api/projects/{opid}/migrate", {"confirmed": True}).status_code == 202


async def test_start_requires_confirmation(merchant, stores):
    m, pid = ready(merchant)
    assert m.post(f"/api/projects/{pid}/migrate", {}).status_code == 422


async def test_cancel(merchant, stores, small_batches):
    m, pid = ready(merchant)
    start(m, pid)
    await dispatch.handle_message(dispatch.SENT.pop(0))
    assert m.post(f"/api/projects/{pid}/migration/cancel").status_code == 200
    await drain_queue()
    assert m.get(f"/api/projects/{pid}/migration/status").json()["job"]["status"] == "cancelled"
    assert m.post(f"/api/projects/{pid}/migrate", {"confirmed": True}).status_code == 202


async def test_selected_records_only(merchant, stores):
    m, pid = ready(merchant)
    start(m, pid, entities=["products"], product_ids=[101, 103])
    await drain_queue()
    assert len(stores.sf["shpat_one"].records["product"]) == 2


async def test_recover_endpoint_requires_cron_secret(merchant):
    assert merchant().get("/api/internal/recover").status_code == 401


async def test_queue_payload_has_only_opaque_ids(merchant, stores):
    m, pid = ready(merchant)
    start(m, pid)
    assert set(dispatch.SENT[0]) == {"run_id", "seq", "delay"}
