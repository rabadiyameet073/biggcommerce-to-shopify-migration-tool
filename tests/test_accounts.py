"""Accounts, sessions, CSRF and per-merchant isolation."""
from tests.conftest import ORIGIN


def test_register_login_logout_and_me(merchant):
    m = merchant()
    assert m.get("/api/auth/me").json()["user"] is None
    user = m.register("Owner@Example.com")
    assert user["user"]["email"].lower() == "owner@example.com"
    assert m.get("/api/auth/me").json()["user"]["email"].lower() == "owner@example.com"
    assert m.logout().status_code == 200
    assert m.get("/api/auth/me").json()["user"] is None
    assert m.get("/api/projects").status_code == 401
    assert m.login("owner@example.com").status_code == 200
    assert m.get("/api/projects").status_code == 200


def test_password_is_hashed_with_argon2id(merchant, isolated_db):
    merchant().register("hash@example.com", "a long passphrase 1")
    doc = isolated_db.users.find_one({"email_normalized": "hash@example.com"})
    assert doc["password_hash"].startswith("$argon2id$")
    assert "a long passphrase 1" not in str(doc)


def test_duplicate_email_and_weak_password_rejected(merchant):
    m = merchant()
    m.register("dup@example.com")
    r = m.c.post("/api/auth/register", json={"email": "DUP@example.com", "password": "correct horse battery"}, headers={"Origin": ORIGIN})
    assert r.status_code == 409
    r = m.c.post("/api/auth/register", json={"email": "weak@example.com", "password": "short"}, headers={"Origin": ORIGIN})
    assert r.status_code == 422 or r.status_code == 400


def test_wrong_password_and_rate_limit(merchant):
    m = merchant()
    m.register("rl@example.com")
    m.logout()
    statuses = [m.login("rl@example.com", "wrong password!!").status_code for _ in range(12)]
    assert statuses[0] == 401
    assert 429 in statuses


def test_mutations_require_csrf_and_same_origin(merchant):
    m = merchant()
    m.register("csrf@example.com")
    assert m.c.post("/api/projects", json={"project_name": "x"}, headers={"Origin": ORIGIN}).status_code == 403
    assert m.c.post("/api/projects", json={"project_name": "x"},
                    headers={"Origin": "https://evil.example", "X-CSRF-Token": m.c.cookies.get("sm_csrf")}).status_code == 403
    assert m.post("/api/projects", {"project_name": "x"}).status_code == 201


def test_session_cookie_flags(merchant):
    m = merchant()
    r = m.c.post("/api/auth/register", json={"email": "flags@example.com", "password": "correct horse battery"}, headers={"Origin": ORIGIN})
    cookies = r.headers.get_list("set-cookie")
    session = next(c for c in cookies if c.startswith("sm_session="))
    assert "HttpOnly" in session and "SameSite=lax" in session.replace("Lax", "lax")
    assert r.headers["cache-control"] == "no-store"


def test_two_merchants_are_isolated(merchant):
    a, b = merchant(), merchant()
    a.register("a@example.com")
    b.register("b@example.com")
    pa = a.create_project("A's store")
    pb = b.create_project("B's store")
    assert [p["id"] for p in a.get("/api/projects").json()] == [pa["id"]]
    assert [p["id"] for p in b.get("/api/projects").json()] == [pb["id"]]
    # B cannot read, change, delete or run A's project even with its id.
    for method, url in [("get", f"/api/projects/{pa['id']}"), ("get", f"/api/projects/{pa['id']}/connections"),
                        ("get", f"/api/projects/{pa['id']}/migration/status"), ("get", f"/api/projects/{pa['id']}/runs"),
                        ("get", f"/api/projects/{pa['id']}/mappings"), ("delete", f"/api/projects/{pa['id']}")]:
        assert getattr(b, method)(url).status_code == 404, url
    assert b.patch(f"/api/projects/{pa['id']}", {"project_name": "pwned"}).status_code == 404
    assert b.post(f"/api/projects/{pa['id']}/migrate", {"confirmed": True}).status_code == 404
    assert a.get(f"/api/projects/{pa['id']}").json()["project_name"] == "A's store"


def test_owner_id_in_body_is_ignored(merchant, isolated_db):
    a = merchant()
    a.register("owner-a@example.com")
    r = a.post("/api/projects", {"project_name": "p", "owner_id": "someone-else"})
    assert r.status_code == 201
    doc = isolated_db.projects.find_one({"_id": r.json()["id"]})
    user = isolated_db.users.find_one({"email_normalized": "owner-a@example.com"})
    assert doc["owner_id"] == user["_id"]


def test_account_switch_in_same_browser_shows_no_stale_data(merchant):
    m = merchant()
    m.register("first@example.com")
    m.create_project("First's project")
    m.logout()
    m.register("second@example.com")
    assert m.get("/api/projects").json() == []


def test_unknown_api_route_is_json_404(merchant):
    r = merchant().get("/api/nope")
    assert r.status_code == 404
    assert r.headers["content-type"].startswith("application/json")


def test_database_unavailable_returns_503(merchant, monkeypatch):
    from backend import db as db_module
    from backend.db import DatabaseUnavailable

    m = merchant()
    m.register("dbdown@example.com")

    def broken():
        raise DatabaseUnavailable("down")
    monkeypatch.setattr("backend.main.get_db", broken)
    r = m.get("/api/projects")
    assert r.status_code == 503
    assert "temporarily unavailable" in r.text
