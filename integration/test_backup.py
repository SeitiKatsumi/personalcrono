"""A restore drill verifies encryption, integrity and session invalidation."""

import importlib
import json

from cryptography.fernet import Fernet
from sqlalchemy import create_engine, insert, select

from integration import backup, router
from server import models
from server.database import Base


def test_encrypted_snapshot_restores_data_and_pauses_connectors(tmp_path, monkeypatch):
    key = Fernet.generate_key().decode()
    monkeypatch.setenv("BACKUP_ENCRYPTION_KEY", key)
    monkeypatch.setenv("BACKUP_DIR", str(tmp_path / "backups"))
    source = create_engine("sqlite:///" + str(tmp_path / "source.db"))
    Base.metadata.create_all(source)
    with source.begin() as connection:
        connection.execute(
            insert(models.User),
            {
                "id": "u",
                "name": "Super Admin",
                "email": "admin@example.com",
                "password_hash": "scrypt$test",
                "role": "super_admin",
                "event_ids": [],
                "active": True,
            },
        )
        connection.execute(
            insert(models.Session),
            {"id": "session-secret", "user_id": "u", "expires_at": "2027-01-01"},
        )
        connection.execute(
            insert(models.Event),
            {"id": "e", "name": "Corrida", "slug": "corrida", "date": "2026-12-16"},
        )
        connection.execute(
            insert(router.Connector),
            {
                "event_id": "e",
                "base_url": "https://reader.example",
                "token_ciphertext": "already-encrypted",
                "device_id": "box",
                "enabled": True,
                "cursor": 184467,
            },
        )
    monkeypatch.setattr(backup, "engine", source)
    metadata = backup.create_backup()
    path = tmp_path / "backups" / metadata["name"]
    assert b"admin@example.com" not in path.read_bytes()
    decoded = json.loads(Fernet(key.encode()).decrypt(path.read_bytes()))
    assert "sessions" not in decoded["tables"]
    assert decoded["schema_hash"] == backup.schema_hash()
    destination = create_engine("sqlite:///" + str(tmp_path / "restored.db"))
    restore_module = importlib.import_module("scripts.restore")
    monkeypatch.setattr(restore_module, "engine", destination)
    restored = restore_module.restore(path)
    assert restored["rows"]["events"] == 1
    with destination.connect() as connection:
        assert connection.scalar(select(router.Connector.enabled)) is False
        assert connection.scalar(select(models.Session.id)) is None
        assert connection.scalar(select(router.Connector.cursor)) == 184467
    try:
        restore_module.restore(path)
        assert False, "Non-empty destinations must be refused"
    except ValueError as exc:
        assert "vazio" in str(exc)
    monkeypatch.setenv("BACKUP_ENCRYPTION_KEY", Fernet.generate_key().decode())
    try:
        restore_module.restore(path, replace=True)
        assert False, "Wrong keys must fail before any mutation"
    except ValueError as exc:
        assert "Chave incorreta" in str(exc)
    with destination.connect() as connection:
        assert connection.scalar(select(models.Event.name)) == "Corrida"
