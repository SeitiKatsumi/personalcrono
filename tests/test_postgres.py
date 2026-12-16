"""CI parity against a disposable PostgreSQL database, isolated in its own schema.

Set TEST_POSTGRES_URL to a dedicated database whose name contains ``test`` or
``ci``. No existing schema or database is dropped, cleared, or modified.
"""

import os
import subprocess
import sys
from pathlib import Path

import pytest
from cryptography.fernet import Fernet


@pytest.mark.skipif(not os.getenv("TEST_POSTGRES_URL"), reason="TEST_POSTGRES_URL não configurada")
def test_postgres_race_publication_and_encrypted_backup(tmp_path):
    environment = {
        **os.environ,
        "DATABASE_URL": os.environ["TEST_POSTGRES_URL"],
        "ADMIN_EMAIL": "postgres-ci@example.com",
        "ADMIN_PASSWORD": "isolated-postgres-test-2027",
        "SECRET_KEY": Fernet.generate_key().decode(),
        "BACKUP_ENCRYPTION_KEY": Fernet.generate_key().decode(),
        "BACKUP_DIR": str(tmp_path / "postgres-backups"),
        "COOKIE_SECURE": "false",
        "APP_ORIGIN": "http://testserver",
        "ENABLE_API_DOCS": "false",
    }
    script = r"""
import json
import os
import time
import uuid
from pathlib import Path
from sqlalchemy import create_engine, inspect
from sqlalchemy.engine import make_url
from cryptography.fernet import Fernet

url = make_url(os.environ["DATABASE_URL"])
assert url.get_backend_name() in {"postgresql", "postgres"}, "TEST_POSTGRES_URL deve apontar para PostgreSQL"
assert any(marker in (url.database or "").lower() for marker in ("test", "ci")), "Use banco descartável com test ou ci no nome"
url = url.set(drivername="postgresql+psycopg")
schema = "crono_smoke_" + uuid.uuid4().hex
bootstrap = create_engine(url, pool_pre_ping=True)
with bootstrap.begin() as connection:
    connection.exec_driver_sql('CREATE SCHEMA "' + schema + '"')
bootstrap.dispose()
# This process imports server.database only after setting its isolated search_path.
query = dict(url.query)
query["options"] = "-csearch_path=" + schema
os.environ["DATABASE_URL"] = url.set(query=query).render_as_string(hide_password=False)

from fastapi.testclient import TestClient
from server.main import app
from server.database import engine
from server.models import Base
assert inspect(engine).get_table_names() == []

def ok(response, status=200):
    assert response.status_code == status, f"HTTP inesperado {response.status_code}: {response.text}"
    return response.json()

with TestClient(app) as client:
    assert ok(client.get("/api/health"))["mode"] == "cloud"
    ok(client.post("/api/auth/login", json={"email":"postgres-ci@example.com","password":"isolated-postgres-test-2027"}))
    event = ok(client.post("/api/events", json={"name":"Corrida PostgreSQL CI","slug":"postgres-ci","date":"2027-01-10",
        "status":"open","registration_open":True,"start_time":"2027-01-10T10:00:00Z","finish_reader":"1:2"}), 201)
    eid = event["id"]
    category = ok(client.post(f"/api/events/{eid}/categories", json={"name":"Adulto","sex":"ALL","min_age":18,"max_age":60}), 201)
    registration = ok(client.post(f"/api/events/{eid}/registrations", json={"athlete":{"cpf":"52998224725","full_name":"Atleta PostgreSQL",
        "email":"atleta-ci@example.com","whatsapp":"11999999999","birth_date":"1990-01-01","sex":"M","team":"Equipe CI"},
        "category_id":category["id"],"bib":"101","tag":"PG-CI-01"}), 201)
    assert client.post(f"/api/events/{eid}/publish").status_code == 409
    read = {"tag":"PG-CI-01","timestamp":"2027-01-10T10:20:00Z","reader":"1:2","external_id":"pg-ci-read-1"}
    assert ok(client.post(f"/api/events/{eid}/reads", json=read))["imported"] == 1
    assert ok(client.post(f"/api/events/{eid}/reads", json=read))["duplicates"] == 1
    result = ok(client.get(f"/api/events/{eid}/results"))
    assert result["rows"][0]["gross_ms"] == 1200000
    assert result["rows"][0]["position"] == 1
    ok(client.post(f"/api/events/{eid}/approve", json={"review_reason":"Conferência de paridade PostgreSQL"}))
    ok(client.post(f"/api/events/{eid}/publish"))
    public = ok(client.get("/api/public/events/postgres-ci/results"))
    assert public["published"] is True and public["rows"][0]["gross_ms"] == 1200000
    assert "tag" not in public["rows"][0]
    package = ok(client.get(f"/api/events/{eid}/export"))
    assert ok(client.post(f"/api/events/{eid}/sync", json=package))["duplicates"] == 1
    for _ in range(100):
        status = ok(client.get("/api/backups/status"))
        if not status["running"] and status["count"]: break
        time.sleep(0.05)
    snapshot = ok(client.post("/api/backups"))
    payload = json.loads(Fernet(os.environ["BACKUP_ENCRYPTION_KEY"].encode()).decrypt(
        (Path(os.environ["BACKUP_DIR"]) / snapshot["name"]).read_bytes()))
    tables = payload["tables"]
    assert "sessions" not in tables
    assert len(tables["events"]) == len(tables["reads"]) == len(tables["publications"]) == 1
    assert tables["publications"][0]["rows"][0]["gross_ms"] == 1200000
    assert tables["publications"][0]["published_at"] is not None
    assert ok(client.get("/api/audit"))
engine.dispose()
print("postgres=ok registration=ok dedup=ok ranking=ok publication=ok encrypted_backup=ok")
"""
    result = subprocess.run(
        [sys.executable, "-c", script],
        env=environment,
        cwd=Path(__file__).resolve().parents[1],
        capture_output=True,
        text=True,
        timeout=90,
        check=False,
    )
    # Do not echo the environment or the connection URL in test output.
    assert result.returncode == 0, result.stderr
    assert "encrypted_backup=ok" in result.stdout
