"""Meaningful regression checks for race integrity, access and offline replay."""

import copy
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from server.auth import hash_password
from server.database import Base, get_db
from server.main import app, attempts
from server.models import User

PASSWORD = "A-strong-test-password-2027"


@pytest.fixture
def client(tmp_path):
    engine = create_engine(
        "sqlite:///" + str(tmp_path / "test.db"),
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(engine, expire_on_commit=False)
    with factory() as db:
        db.add(
            User(
                name="Super Admin",
                email="admin@example.com",
                password_hash=hash_password(PASSWORD),
                role="super_admin",
                event_ids=[],
            )
        )
        db.commit()

    def override():
        with factory() as db:
            yield db

    app.dependency_overrides[get_db] = override
    attempts.clear()
    test_client = TestClient(app)
    response = test_client.post(
        "/api/auth/login", json={"email": "admin@example.com", "password": PASSWORD}
    )
    assert response.status_code == 200
    yield test_client
    test_client.close()
    app.dependency_overrides.clear()
    engine.dispose()


def event(client, slug="corrida", **kwargs):
    body = {
        "name": "Corrida Teste",
        "slug": slug,
        "date": "2027-01-10",
        "status": "open",
        "registration_open": True,
        "location": "São Paulo",
        "start_time": "2027-01-10T10:00:00Z",
        "finish_reader": "1:2",
    }
    body.update(kwargs)
    response = client.post("/api/events", json=body)
    assert response.status_code == 201, response.text
    return response.json()


def category(client, e):
    response = client.post(
        f"/api/events/{e['id']}/categories",
        json={"name": "Adulto", "sex": "ALL", "min_age": 18, "max_age": 60},
    )
    assert response.status_code == 201, response.text
    return response.json()


def athlete():
    return {
        "cpf": "529.982.247-25",
        "full_name": "Atleta Teste",
        "email": "atleta@example.com",
        "whatsapp": "11999999999",
        "birth_date": "1990-01-01",
        "sex": "M",
        "team": "Equipe Teste",
    }


def registration(client, e, c):
    response = client.post(
        f"/api/events/{e['id']}/registrations",
        json={
            "athlete": athlete(),
            "category_id": c["id"],
            "bib": "101",
            "tag": "abc123",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def read(client, e, external="r1", stamp="2027-01-10T10:20:00Z", reader="1:2"):
    return client.post(
        f"/api/events/{e['id']}/reads",
        json={
            "tag": "abc123",
            "timestamp": stamp,
            "reader": reader,
            "external_id": external,
        },
    )


def test_cpf_and_age_eligibility_are_validated(client):
    person = athlete()
    person["cpf"] = "11111111111"
    assert client.post("/api/athletes", json=person).status_code == 422
    e = event(client)
    c = category(client, e)
    person = athlete()
    person["birth_date"] = "2020-01-01"
    assert (
        client.post(
            f"/api/events/{e['id']}/registrations",
            json={"athlete": person, "category_id": c["id"]},
        ).status_code
        == 422
    )


def test_read_replay_and_explicit_finish_mapping(client):
    e = event(client)
    c = category(client, e)
    registration(client, e, c)
    assert read(client, e, "start", "2027-01-10T10:00:30Z", "1:1").json()["imported"] == 1
    assert client.get(f"/api/events/{e['id']}/results").json()["rows"][0]["status"] == "pending"
    assert read(client, e).json()["imported"] == 1
    assert read(client, e).json()["duplicates"] == 1
    result = client.get(f"/api/events/{e['id']}/results").json()["rows"][0]
    assert result["gross_ms"] == 1_200_000
    assert result["position"] == 1
    assert result["time"] == "00:20:00.000"


def test_publication_requires_review_and_freezes_exact_snapshot(client):
    e = event(client)
    c = category(client, e)
    r = registration(client, e, c)
    assert client.post(f"/api/events/{e['id']}/publish").status_code == 409
    assert (
        client.post(
            f"/api/events/{e['id']}/approve",
            json={"review_reason": "Conferência final"},
        ).status_code
        == 422
    )
    read(client, e)
    assert (
        client.post(
            f"/api/events/{e['id']}/approve",
            json={"review_reason": "Conferência final"},
        ).status_code
        == 200
    )
    assert client.get("/api/public/events/corrida/results").json()["published"] is False
    assert client.post(f"/api/events/{e['id']}/publish").status_code == 200
    public = client.get("/api/public/events/corrida/results").json()
    assert public["rows"][0]["gross_ms"] == 1_200_000
    assert "tag" not in public["rows"][0]
    assert "cpf" not in public["rows"][0]
    assert (
        client.put(
            f"/api/events/{e['id']}/results/{r['id']}",
            json={
                "status": "finished",
                "gross_ms": 1_300_000,
                "net_ms": 1_300_000,
                "reason": "Conferência manual de vídeo",
            },
        ).status_code
        == 200
    )
    assert client.post(f"/api/events/{e['id']}/publish").status_code == 409
    assert (
        client.get("/api/public/events/corrida/results").json()["rows"][0]["gross_ms"] == 1_200_000
    )


def test_manager_cannot_access_other_event_or_global_personal_data(client):
    e = event(client)
    other = event(client, "outra-corrida")
    c = category(client, e)
    registration(client, e, c)
    response = client.post(
        "/api/users",
        json={
            "name": "Gerente Teste",
            "email": "manager@example.com",
            "password": PASSWORD,
            "role": "event_manager",
            "event_ids": [e["id"]],
        },
    )
    assert response.status_code == 201, response.text
    client.post("/api/auth/logout")
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "manager@example.com", "password": PASSWORD},
        ).status_code
        == 200
    )
    assert len(client.get("/api/events").json()) == 1
    assert client.get(f"/api/events/{other['id']}").status_code == 403
    assert client.get("/api/users").status_code == 403
    assert client.post("/api/athletes", json=athlete()).status_code == 403
    assert len(client.get("/api/athletes").json()) == 1
    assert client.get(f"/api/events/{other['id']}/integration").status_code == 403


def test_public_registration_redacts_contacts_and_does_not_mutate_existing_cpf(client):
    e = event(client)
    c = category(client, e)
    registration(client, e, c)
    another = event(client, "segunda-corrida")
    second_category = category(client, another)
    person = athlete()
    person["email"] = "attacker@example.com"
    assert (
        client.post(
            "/api/public/events/segunda-corrida/registrations",
            json={
                "athlete": person,
                "category_id": second_category["id"],
                "consent": True,
            },
        ).status_code
        == 409
    )
    assert client.get("/api/athletes").json()[0]["email"] == "atleta@example.com"
    public = client.get("/api/public/events/corrida/registrations").json()[0]
    assert not {"cpf", "email", "whatsapp", "birth_date", "tag", "athlete"} & public.keys()
    assert (
        client.post(
            "/api/public/events/segunda-corrida/registrations",
            json={
                "athlete": athlete(),
                "category_id": second_category["id"],
                "consent": True,
            },
        ).status_code
        == 201
    )


def test_chip_timing_requires_distinct_mapped_start_and_finish(client):
    e = event(client, timing_mode="chip", start_reader="1:1")
    c = category(client, e)
    registration(client, e, c)
    read(client, e, "s1", "2027-01-10T10:00:30Z", "1:1")
    read(client, e)
    row = client.get(f"/api/events/{e['id']}/results").json()["rows"][0]
    assert row["gross_ms"] == 1_200_000
    assert row["net_ms"] == 1_170_000
    assert client.patch(f"/api/events/{e['id']}", json={"start_reader": "1:2"}).status_code == 200
    assert client.get(f"/api/events/{e['id']}/results").json()["rows"][0]["status"] == "pending"


def test_offline_sync_is_idempotent_and_does_not_export_credentials(client):
    e = event(client)
    c = category(client, e)
    registration(client, e, c)
    read(client, e)
    package = client.get(f"/api/events/{e['id']}/export").json()
    assert not {"users", "sessions", "connectors", "publications"} & package.keys()
    for _ in range(2):
        response = client.post(f"/api/events/{e['id']}/sync", json=package)
        assert response.status_code == 200, response.text
        assert response.json()["registrations_added"] == 0
        assert response.json()["duplicates"] == 1
    bad = copy.deepcopy(package)
    bad["registrations"][0]["tag"] = "conflicting-tag"
    assert client.post(f"/api/events/{e['id']}/sync", json=bad).status_code == 409
    assert client.get(f"/api/events/{e['id']}/registrations").json()[0]["tag"] == "ABC123"


def test_csrf_and_session_expiration_boundaries(client):
    assert (
        client.post("/api/events", json={}, headers={"Origin": "https://evil.example"}).status_code
        == 403
    )
    client.post("/api/auth/logout")
    assert client.get("/api/events").status_code == 401
    assert client.get("/api/public/events").status_code == 200


@pytest.mark.parametrize("state", ["finished", "dnf"])
def test_offline_package_preserves_dnf_and_corrected_times(client, state):
    e = event(client)
    c = category(client, e)
    r = registration(client, e, c)
    adjustment = {
        "status": state,
        "gross_ms": 1_310_000 if state == "finished" else None,
        "net_ms": 1_300_000 if state == "finished" else None,
        "reason": "Correção da equipe de cronometragem",
    }
    assert (
        client.put(f"/api/events/{e['id']}/results/{r['id']}", json=adjustment).status_code == 200
    )
    package = client.get(f"/api/events/{e['id']}/export").json()
    assert package["adjustments"][0]["gross_ms"] == adjustment["gross_ms"]
    clone_id = str(uuid.uuid4())
    category_id = str(uuid.uuid4())
    registration_id = str(uuid.uuid4())
    package["event"].update(id=clone_id, slug="clone-offline")
    package["categories"][0].update(id=category_id, event_id=clone_id)
    package["registrations"][0].update(
        id=registration_id, event_id=clone_id, category_id=category_id
    )
    package["adjustments"][0]["registration_id"] = registration_id
    result = client.post("/api/offline/import", json=package)
    assert result.status_code == 200, result.text
    assert result.json()["adjustments_added"] == 1
    row = client.get(f"/api/events/{clone_id}/results").json()["rows"][0]
    assert (
        row["gross_ms"] == adjustment["gross_ms"]
        and row["net_ms"] == adjustment["net_ms"]
        and row["status"] == state
    )
    package["adjustments"][0].update(status="dns", gross_ms=None, net_ms=None)
    assert client.post(f"/api/events/{clone_id}/sync", json=package).status_code == 409


def test_offline_sync_rejects_different_race_start_without_changes(client):
    e = event(client)
    c = category(client, e)
    registration(client, e, c)
    package = client.get(f"/api/events/{e['id']}/export").json()
    package["event"]["start_time"] = "2027-01-10T10:00:05Z"
    response = client.post(f"/api/events/{e['id']}/sync", json=package)
    assert response.status_code == 409
    assert "start_time" in response.json()["detail"]
    assert client.get(f"/api/events/{e['id']}").json()["start_time"] == e["start_time"]


def test_validation_does_not_echo_private_input(client):
    person = athlete()
    person["cpf"] = "sensitive-invalid-cpf"
    response = client.post("/api/athletes", json=person)
    assert response.status_code == 422
    assert "sensitive-invalid-cpf" not in response.text
    assert client.get("/api/nonexistent").status_code == 404


def test_date_changes_keep_existing_age_eligibility_consistent(client):
    e = event(client)
    c = category(client, e)
    registration(client, e, c)
    response = client.patch(f"/api/events/{e['id']}", json={"date": "2055-01-10"})
    assert response.status_code == 422
    assert client.get(f"/api/events/{e['id']}").json()["date"] == "2027-01-10"


def test_chip_adjustments_require_net_time_before_approval(client):
    e = event(client, timing_mode="chip", start_reader="1:1")
    c = category(client, e)
    r = registration(client, e, c)
    response = client.put(
        f"/api/events/{e['id']}/results/{r['id']}",
        json={
            "status": "finished",
            "gross_ms": 1000000,
            "reason": "Correção manual sem tempo líquido",
        },
    )
    assert response.status_code == 422
    assert (
        client.post(
            f"/api/events/{e['id']}/approve",
            json={"review_reason": "Conferência final"},
        ).status_code
        == 422
    )


def test_operational_documents_require_session_and_whitelist(client):
    response = client.get("/docs/SUPER_ADMIN.md")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/plain")
    assert client.get("/docs/.env").status_code == 404
    assert client.get("/docs/other.md").status_code == 404
    client.post("/api/auth/logout")
    assert client.get("/docs/SUPER_ADMIN.md").status_code == 401
