"""Store connections: secrets stay server-side, reconnect after login, store pair locking."""


def setup_project(merchant, email="conn@example.com"):
    m = merchant()
    m.register(email)
    return m, m.create_project()["id"]


def test_connect_validates_and_never_returns_secrets(merchant, stores, isolated_db):
    m, pid = setup_project(merchant)
    r1, r2 = m.connect(pid)
    assert r1.status_code == 200, r1.text
    assert r2.status_code == 200, r2.text
    assert r1.json()["counts"]["products"] == 5
    conns = m.get(f"/api/projects/{pid}/connections")
    body = conns.text
    assert conns.json()["bigcommerce"]["status"] == "CONNECTED"
    assert conns.json()["shopify"]["status"] == "CONNECTED"
    assert "bc-token" not in body and "shpat_one" not in body
    # Stored encrypted, never in plain text.
    for doc in isolated_db.credentials.find():
        assert "bc-token" not in doc["secret"] and "shpat_one" not in doc["secret"]
    assert isolated_db.projects.find_one({"_id": pid})["status"] == "CONNECTION_VALIDATED"


def test_invalid_credentials_give_actionable_error(merchant, stores):
    m, pid = setup_project(merchant)
    r = m.post(f"/api/projects/{pid}/connections/bigcommerce", {"store_hash": "abc123", "access_token": "wrong"})
    assert r.status_code == 400
    assert "rejected" in r.json()["detail"]["message"]
    assert m.get(f"/api/projects/{pid}/connections").json()["bigcommerce"]["status"] == "INVALID"


def test_new_login_requires_reconnect_but_keeps_history(merchant, stores):
    m, pid = setup_project(merchant, "return@example.com")
    m.connect(pid)
    m.logout()
    # New device / new session.
    d = merchant()
    assert d.login("return@example.com").status_code == 200
    projects = d.get("/api/projects").json()
    assert [p["id"] for p in projects] == [pid]
    assert projects[0]["source_store"]["store_hash"] == "abc123"
    conns = d.get(f"/api/projects/{pid}/connections").json()
    assert conns["bigcommerce"]["status"] == "RECONNECT_REQUIRED"
    assert conns["shopify"]["status"] == "RECONNECT_REQUIRED"
    r = d.post(f"/api/projects/{pid}/migrate", {"confirmed": True})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "RECONNECT_REQUIRED"
    r = d.get(f"/api/projects/{pid}/preview/products")
    assert r.status_code == 409
    d.connect(pid)
    assert d.get(f"/api/projects/{pid}/connections").json()["bigcommerce"]["status"] == "CONNECTED"


def test_page_refresh_keeps_connection(merchant, stores):
    m, pid = setup_project(merchant)
    m.connect(pid)
    # A refresh is just another request with the same cookies.
    assert m.get(f"/api/projects/{pid}/connections").json()["shopify"]["status"] == "CONNECTED"


def test_different_store_blocked_once_project_has_history(merchant, stores, isolated_db):
    m, pid = setup_project(merchant)
    m.connect(pid)
    isolated_db.item_mappings.insert_one({"owner_id": isolated_db.projects.find_one({"_id": pid})["owner_id"],
                                          "project_id": pid, "pair_key": "x", "entity": "products", "source_id": "1"})
    r = m.post(f"/api/projects/{pid}/connections/bigcommerce",
               {"store_hash": "zzz999", "client_id": "cid", "access_token": "bc-token-2"})
    assert r.status_code == 409
    assert r.json()["detail"]["code"] == "STORE_MISMATCH"
    r = m.post(f"/api/projects/{pid}/connections/shopify", {"shop": "dest-two", "access_token": "shpat_two"})
    assert r.status_code == 409


def test_different_store_allowed_before_any_history(merchant, stores):
    m, pid = setup_project(merchant)
    m.connect(pid)
    r = m.post(f"/api/projects/{pid}/connections/bigcommerce",
               {"store_hash": "zzz999", "client_id": "cid", "access_token": "bc-token-2"})
    assert r.status_code == 200


def test_disconnect_revokes_credentials(merchant, stores, isolated_db):
    m, pid = setup_project(merchant)
    m.connect(pid)
    assert m.delete(f"/api/projects/{pid}/connections/shopify").status_code == 200
    assert isolated_db.credentials.count_documents({"project_id": pid, "platform": "shopify"}) == 0
    assert m.get(f"/api/projects/{pid}/connections").json()["shopify"]["status"] != "CONNECTED"


def test_logout_deletes_session_credentials(merchant, stores, isolated_db):
    m, pid = setup_project(merchant)
    m.connect(pid)
    assert isolated_db.credentials.count_documents({"scope": "session"}) == 2
    m.logout()
    assert isolated_db.credentials.count_documents({"scope": "session"}) == 0


def test_shopify_admin_secret_rejected(merchant, stores):
    from backend import main
    from backend.services.shopify_service import ShopifyService

    m, pid = setup_project(merchant)
    main.ShopifyService = ShopifyService  # real validation (monkeypatch restores afterwards)
    r = m.post(f"/api/projects/{pid}/connections/shopify", {"shop": "dest-one", "access_token": "shpss_abc"})
    assert r.status_code in (400, 422)
