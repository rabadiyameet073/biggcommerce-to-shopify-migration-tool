"""End-to-end checks of the local tool against fake stores."""

ALL = ["brands", "categories", "products", "customers", "orders"]


def migrate(client, pid, **body):
    res = client.post(f"/api/projects/{pid}/migrate", json=body)
    assert res.status_code == 200, res.text
    # TestClient runs the background job before returning, so the job is finished here.
    return client.get(f"/api/projects/{pid}/migration/status").json()


def test_full_migration_moves_everything_with_dependencies(client, project, shop):
    status = migrate(client, project, entities=ALL)
    job = status["status"], status["job"]
    assert status["status"] == "completed", status["logs"][-5:]
    assert [c["title"] for c in shop["collections"]] == ["Shoes", "Hats"]
    assert {p["title"]: p["vendor"] for p in shop["products"]} == {"Runner": "Acme", "Cap": "Globex", "Boot": "Acme"}
    assert len(shop["collects"]) == 4  # Boot is in two collections
    assert [c["email"] for c in shop["customers"]] == ["ann@example.com", "bob@example.com"]
    ann_id = shop["customers"][0]["id"]
    assert shop["orders"][0] == {"id": shop["orders"][0]["id"], "source": 9000, "customer_id": ann_id}
    j = status["job"]
    assert (j["total_products"], j["migrated_products"], j["total_errors"]) == (3, 3, 0)
    assert job


def test_running_again_creates_no_duplicates(client, project, shop):
    migrate(client, project, entities=ALL)
    before = {k: len(v) for k, v in shop.items() if isinstance(v, list)}
    status = migrate(client, project, entities=ALL)
    assert status["status"] == "completed"
    assert {k: len(v) for k, v in shop.items() if isinstance(v, list)} == before
    assert status["job"]["total_skipped"] == 2 + 3 + 2 + 2  # categories, products, customers, orders


def test_selected_products_get_their_collections(client, project, shop):
    status = migrate(client, project, entities=["products", "brands"], product_ids=[101])
    assert status["status"] == "completed"
    assert [p["title"] for p in shop["products"]] == ["Cap"]
    assert [c["title"] for c in shop["collections"]] == ["Hats"]  # created because Cap needs it
    assert status["job"]["total_products"] == 1


def test_selected_orders_bring_their_customer(client, project, shop):
    status = migrate(client, project, entities=["orders"], order_ids=[9001])
    assert status["status"] == "completed"
    assert [c["email"] for c in shop["customers"]] == ["bob@example.com"]
    assert shop["orders"][0]["customer_id"] == shop["customers"][0]["id"]
    # Migrating customers afterwards reuses Bob instead of failing on the duplicate email.
    status = migrate(client, project, entities=["customers"])
    assert [c["email"] for c in shop["customers"]] == ["bob@example.com", "ann@example.com"]
    assert status["job"]["total_errors"] == 0


def test_existing_shopify_customer_is_linked_not_duplicated(client, project, shop):
    shop["customers"].append({"id": 777, "email": "ann@example.com"})
    status = migrate(client, project, entities=["customers", "orders"])
    assert status["status"] == "completed"
    assert sum(c["email"] == "ann@example.com" for c in shop["customers"]) == 1
    assert shop["orders"][0]["customer_id"] == 777


def test_failed_record_is_reported_and_retried_next_run(client, project, shop):
    shop["reject_products"].add("Cap")
    status = migrate(client, project, entities=["products"])
    assert status["status"] == "completed"
    assert status["job"]["total_errors"] == 1
    assert any("Failed: product 'Cap'" in log["message"] and "title is invalid" in log["message"] for log in status["logs"])
    shop["reject_products"].clear()
    status = migrate(client, project, entities=["products"])
    assert [p["title"] for p in shop["products"]] == ["Runner", "Boot", "Cap"]
    assert status["job"]["total_errors"] == 0


def test_cannot_start_without_validated_connections(client, shop):
    pid = client.post("/api/projects", json={"project_name": "No stores"}).json()["id"]
    res = client.post(f"/api/projects/{pid}/migrate", json={"entities": ALL})
    assert res.status_code == 400


def test_bad_shopify_token_is_rejected_at_validation(client, shop):
    pid = client.post("/api/projects", json={"project_name": "Bad token"}).json()["id"]
    sf = client.post(f"/api/projects/{pid}/connections", json={
        "platform": "shopify", "sf_store_name": "test-shop", "sf_access_token": "shpat_wrong"}).json()
    result = client.post(f"/api/projects/{pid}/connections/{sf['id']}/validate").json()
    assert result["validation_status"] == "INVALID"
    assert "401" in result["error"]


def test_interrupted_job_does_not_block_project(client, project):
    from backend.database import SessionLocal
    from backend.models import MigrationJobModel
    db = SessionLocal()
    db.add(MigrationJobModel(project_id=project, status="running"))
    db.commit()
    db.close()
    assert client.post(f"/api/projects/{project}/migrate", json={"entities": ALL}).status_code == 400
    # Cancel clears it, after which a new run can start.
    assert client.post(f"/api/projects/{project}/migration/cancel").status_code == 200
    assert migrate(client, project, entities=["brands"])["status"] == "completed"
