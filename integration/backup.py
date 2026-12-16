"""Encrypted, consistent portable database snapshots with bounded retention.

The key must be kept outside the data volume. These snapshots complement an
independent off-site copy; a volume on the same host is not disaster recovery.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import re
import threading
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from cryptography.fernet import Fernet
from sqlalchemy import select

from server.database import Base, engine

_lock = threading.Lock()
_task: asyncio.Task | None = None
_last_error: str | None = None
_last_success: str | None = None
PATTERN = re.compile(r"^crono-\d{8}T\d{6}Z-[a-f0-9]{8}\.crono\.enc$")


def schema_hash() -> str:
    description = [
        (
            table.name,
            [
                (column.name, str(column.type), column.nullable, column.primary_key)
                for column in table.columns
            ],
        )
        for table in Base.metadata.sorted_tables
    ]
    return hashlib.sha256(
        json.dumps(description, separators=(",", ":")).encode()
    ).hexdigest()


def backup_dir() -> Path:
    directory = Path(os.getenv("BACKUP_DIR", "./data/backups")).resolve()
    directory.mkdir(parents=True, exist_ok=True)
    return directory


def backup_key() -> Fernet:
    key = os.getenv("BACKUP_ENCRYPTION_KEY", "")
    if not key:
        raise ValueError(
            "BACKUP_ENCRYPTION_KEY não configurada; gere uma chave Fernet e guarde uma cópia externa."
        )
    try:
        return Fernet(key.encode())
    except ValueError as exc:
        raise ValueError(
            "BACKUP_ENCRYPTION_KEY inválida; use uma chave Fernet de 44 caracteres."
        ) from exc


def files() -> list[dict]:
    directory = backup_dir()
    return [
        {
            "name": path.name,
            "size_bytes": path.stat().st_size,
            "created_at": datetime.fromtimestamp(
                path.stat().st_mtime, timezone.utc
            ).isoformat(),
        }
        for path in sorted(directory.glob("*.crono.enc"), reverse=True)
        if path.is_file() and not path.is_symlink() and PATTERN.fullmatch(path.name)
    ]


def status() -> dict:
    recent = files()
    latest = recent[0]["created_at"] if recent else None
    error = _last_error
    if not os.getenv("BACKUP_ENCRYPTION_KEY"):
        error = "BACKUP_ENCRYPTION_KEY não configurada."
    return {
        "configured": bool(os.getenv("BACKUP_ENCRYPTION_KEY")),
        "last_success_at": _last_success or latest,
        "last_error": error,
        "interval_hours": max(1, int(os.getenv("BACKUP_INTERVAL_HOURS", "6"))),
        "retention_days": max(1, int(os.getenv("BACKUP_RETENTION_DAYS", "14"))),
        "count": len(recent),
        "running": _lock.locked(),
    }


def create_backup() -> dict:
    global _last_error, _last_success
    if not _lock.acquire(blocking=False):
        raise ValueError("Um backup já está em andamento.")
    try:
        cipher = backup_key()
        now = datetime.now(timezone.utc)
        document = {
            "format": "personalcrono.backup",
            "version": 1,
            "schema_hash": schema_hash(),
            "created_at": now.isoformat(),
            "tables": {},
        }
        options = (
            {"isolation_level": "REPEATABLE READ"}
            if engine.dialect.name == "postgresql"
            else {}
        )
        with engine.connect().execution_options(**options) as connection:
            with connection.begin():
                if engine.dialect.name == "sqlite":
                    # sqlite3 legacy mode does not start a read transaction for SELECT.
                    connection.exec_driver_sql("BEGIN")
                elif engine.dialect.name == "postgresql":
                    connection.exec_driver_sql("SET TRANSACTION READ ONLY")
                for table in Base.metadata.sorted_tables:
                    if table.name == "sessions":
                        continue  # A restored database always requires a new login.
                    document["tables"][table.name] = [
                        dict(row)
                        for row in connection.execute(select(table)).mappings()
                    ]
        payload = json.dumps(
            document, ensure_ascii=False, separators=(",", ":")
        ).encode()
        encrypted = cipher.encrypt(payload)
        directory = backup_dir()
        filename = (
            f"crono-{now.strftime('%Y%m%dT%H%M%SZ')}-{uuid.uuid4().hex[:8]}.crono.enc"
        )
        destination = directory / filename
        temporary = directory / (filename + ".tmp")
        with temporary.open("xb") as stream:
            stream.write(encrypted)
            stream.flush()
            os.fsync(stream.fileno())
        try:
            temporary.chmod(0o600)
        except OSError:
            pass
        temporary.replace(destination)
        cutoff = now - timedelta(
            days=max(1, int(os.getenv("BACKUP_RETENTION_DAYS", "14")))
        )
        for old in directory.glob("*.crono.enc"):
            if (
                old == destination
                or old.is_symlink()
                or not PATTERN.fullmatch(old.name)
            ):
                continue
            resolved = old.resolve()
            if (
                resolved.parent == directory
                and datetime.fromtimestamp(old.stat().st_mtime, timezone.utc) < cutoff
            ):
                old.unlink()
        _last_success, _last_error = now.isoformat(), None
        return {
            "name": filename,
            "size_bytes": len(encrypted),
            "created_at": now.isoformat(),
        }
    except Exception as exc:
        _last_error = (
            str(exc)
            if isinstance(exc, ValueError)
            else "Falha ao criar backup. Confira volume persistente, espaço e banco de dados."
        )
        raise
    finally:
        _lock.release()


async def _run():
    while True:
        try:
            current = status()
            last = (
                datetime.fromisoformat(current["last_success_at"])
                if current["last_success_at"]
                else None
            )
            due = last is None or datetime.now(timezone.utc) - last >= timedelta(
                hours=current["interval_hours"]
            )
            if due:
                await asyncio.to_thread(create_backup)
        except Exception:
            pass  # Operator-visible safe status; retry in one minute.
        await asyncio.sleep(60)


async def start_backup():
    global _task
    if _task is None:
        _task = asyncio.create_task(_run())


async def stop_backup():
    global _task
    if _task:
        _task.cancel()
        try:
            await _task
        except asyncio.CancelledError:
            pass
        _task = None
