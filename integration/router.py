"""Event-scoped, durable EGIX polling with an encrypted credential store."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import os
import re
import threading
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from cryptography.fernet import Fernet, InvalidToken
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import BigInteger, Boolean, ForeignKey, Integer, String, Text, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from server.auth import current_user
from server.database import Base, SessionLocal, get_db
from server.models import Event, User, now
from server.services import add_reads, audit, require_event

from .egix import (
    EgixClient,
    EgixError,
    certificate_fingerprint,
    validate_base_url,
    validate_consumer,
)


class Connector(Base):
    __tablename__ = "egix_connectors"
    event_id: Mapped[str] = mapped_column(ForeignKey("events.id"), primary_key=True)
    base_url: Mapped[str] = mapped_column(String(500))
    token_ciphertext: Mapped[str] = mapped_column(Text)
    ca_ciphertext: Mapped[str] = mapped_column(Text, default="")
    consumer_name: Mapped[str] = mapped_column(String(40), default="personalcrono")
    device_id: Mapped[str] = mapped_column(String(80))
    reader: Mapped[int | None] = mapped_column(Integer, nullable=True)
    antenna: Mapped[int | None] = mapped_column(Integer, nullable=True)
    poll_interval_seconds: Mapped[int] = mapped_column(Integer, default=2)
    cursor: Mapped[int] = mapped_column(BigInteger, default=0)
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    last_poll_at: Mapped[str | None] = mapped_column(String(40), nullable=True)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    imported_total: Mapped[int] = mapped_column(Integer, default=0)


class ConfigInput(BaseModel):
    base_url: str = Field(max_length=500)
    token: str | None = Field(default=None, max_length=4096)
    ca_certificate: str | None = Field(default=None, max_length=20000)
    consumer_name: str = "personalcrono"
    device_id: str = Field(min_length=1, max_length=80)
    reader: int | None = Field(default=None, ge=1, le=100000)
    antenna: int | None = Field(default=None, ge=1, le=64)
    poll_interval_seconds: int = Field(default=2, ge=1, le=60)
    reset_cursor: bool = False


router = APIRouter(prefix="/api/events/{event_id}/integration", tags=["EGIX RFID"])
_locks: dict[str, threading.Lock] = {}
_worker: asyncio.Task | None = None
_stop_event: asyncio.Event | None = None


def _cipher() -> Fernet:
    secret = os.getenv("EGIX_SECRET_KEY") or os.getenv("SECRET_KEY", "")
    if len(secret) < 32:
        raise EgixError(
            "Configure SECRET_KEY persistente com pelo menos 32 caracteres no servidor."
        )
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(secret.encode()).digest()))


def _encrypt(value: str) -> str:
    return _cipher().encrypt(value.encode()).decode() if value else ""


def _decrypt(value: str) -> str:
    try:
        return _cipher().decrypt(value.encode()).decode() if value else ""
    except InvalidToken as exc:
        raise EgixError(
            "A chave de integração mudou. Restaure SECRET_KEY ou recadastre o token."
        ) from exc


def _status(config: Connector | None) -> dict:
    if config is None:
        return {
            "configured": False,
            "running": False,
            "cursor": 0,
            "has_token": False,
            "last_poll_at": None,
            "last_error": None,
            "imported_total": 0,
        }
    return {
        "configured": True,
        "running": config.enabled,
        "base_url": config.base_url,
        "consumer_name": config.consumer_name,
        "device_id": config.device_id,
        "reader": config.reader,
        "antenna": config.antenna,
        "poll_interval_seconds": config.poll_interval_seconds,
        "cursor": config.cursor,
        "has_token": bool(config.token_ciphertext),
        "has_ca_certificate": bool(config.ca_ciphertext),
        "last_poll_at": config.last_poll_at,
        "last_error": config.last_error,
        "imported_total": config.imported_total,
    }


@router.get("")
def get_config(
    event_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)
):
    require_event(db, user, event_id)
    return _status(db.get(Connector, event_id))


@router.put("")
def save_config(
    event_id: str,
    body: ConfigInput,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    require_event(db, user, event_id)
    with _locks.setdefault(event_id, threading.Lock()):
        try:
            base_url = validate_base_url(body.base_url)
            validate_consumer(body.consumer_name)
            if not re.fullmatch(r"[a-zA-Z0-9_-]{1,80}", body.device_id):
                raise EgixError(
                    "Identificador do equipamento: use letras, números, hífen e sublinhado."
                )
            config = db.get(Connector, event_id)
            if config and config.enabled:
                raise HTTPException(409, "Pause a coleta antes de alterar a conexão.")
            if (
                config
                and config.cursor
                and not body.reset_cursor
                and (config.base_url != base_url or config.device_id != body.device_id)
            ):
                raise HTTPException(
                    409,
                    "Troca de origem exige reset_cursor explícito; exporte os dados antes de continuar.",
                )
            if not config:
                if not body.token:
                    raise EgixError(
                        "Informe o token do consumidor criado no middleware."
                    )
                config = Connector(
                    event_id=event_id,
                    base_url=base_url,
                    device_id=body.device_id,
                    token_ciphertext="",
                )
                db.add(config)
            if body.token:
                if "\r" in body.token or "\n" in body.token:
                    raise EgixError("Token inválido.")
                config.token_ciphertext = _encrypt(body.token)
            if body.ca_certificate is not None:
                if body.ca_certificate:
                    certificate_fingerprint(body.ca_certificate)
                config.ca_ciphertext = _encrypt(body.ca_certificate)
            config.base_url, config.consumer_name, config.device_id = (
                base_url,
                body.consumer_name,
                body.device_id,
            )
            config.reader, config.antenna = body.reader, body.antenna
            config.poll_interval_seconds = body.poll_interval_seconds
            if body.reset_cursor:
                config.cursor = 0
            config.last_error = None
            audit(
                db,
                user,
                "integration.configure",
                event_id,
                {"reset_cursor": body.reset_cursor},
            )
            db.commit()
            return _status(config)
        except EgixError as exc:
            db.rollback()
            raise HTTPException(422, str(exc)) from exc


@router.post("/start")
def start(
    event_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)
):
    require_event(db, user, event_id)
    config = db.get(Connector, event_id)
    if not config:
        raise HTTPException(422, "Configure a conexão antes de iniciar.")
    config.enabled = True
    audit(db, user, "integration.start", event_id)
    db.commit()
    return _status(config)


@router.post("/stop")
def stop(
    event_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)
):
    require_event(db, user, event_id)
    with _locks.setdefault(event_id, threading.Lock()):
        config = db.get(Connector, event_id)
        if config:
            config.enabled = False
            audit(db, user, "integration.stop", event_id)
            db.commit()
        return _status(config)


def poll_event(event_id: str) -> dict:
    lock = _locks.setdefault(event_id, threading.Lock())
    if not lock.acquire(blocking=False):
        return {"busy": True, "imported": 0}
    client = None
    try:
        with SessionLocal() as db:
            config, event = db.get(Connector, event_id), db.get(Event, event_id)
            if not config or not event:
                raise EgixError("Conexão não configurada.")
            try:
                client = EgixClient(
                    config.base_url,
                    _decrypt(config.token_ciphertext),
                    _decrypt(config.ca_ciphertext),
                )
                # Event-day bound keeps unrelated historic EPC detections out of this race.
                since = (
                    datetime.fromisoformat(event.date)
                    .replace(tzinfo=ZoneInfo("America/Sao_Paulo"))
                    .isoformat()
                )
                page = client.fetch(
                    config.cursor,
                    config.device_id,
                    config.reader,
                    config.antenna,
                    since,
                )
                result = add_reads(db, event, page.reads, commit=False)
                config.cursor = page.next_cursor
                config.last_poll_at, config.last_error = now(), None
                config.imported_total += result.get("imported", 0)
                db.commit()  # Reads and cursor are durable together before remote acknowledgement.
                try:
                    client.ack(
                        config.consumer_name, min(page.next_cursor, page.last_seq)
                    )
                except EgixError as exc:
                    config.last_error = (
                        "Leituras salvas; confirmação pendente no middleware. "
                        + str(exc)
                    )
                    db.commit()
                return {
                    **result,
                    "cursor": config.cursor,
                    "has_more": page.has_more,
                    "last_error": config.last_error,
                }
            except EgixError as exc:
                db.rollback()
                config = db.get(Connector, event_id)
                config.last_poll_at, config.last_error = now(), str(exc)
                db.commit()
                raise
    finally:
        if client:
            client.close()
        lock.release()


@router.post("/poll")
def poll(
    event_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)
):
    require_event(db, user, event_id)
    try:
        return poll_event(event_id)
    except EgixError as exc:
        raise HTTPException(502, str(exc)) from exc


def _due_events() -> list[str]:
    with SessionLocal() as db:
        result = []
        for config in db.scalars(select(Connector).where(Connector.enabled.is_(True))):
            if (
                not config.last_poll_at
                or (
                    datetime.now(timezone.utc)
                    - datetime.fromisoformat(config.last_poll_at)
                ).total_seconds()
                >= config.poll_interval_seconds
            ):
                result.append(config.event_id)
        return result


async def _run():
    while not _stop_event.is_set():
        try:
            for event_id in await asyncio.to_thread(_due_events):
                if _stop_event.is_set():
                    break
                try:
                    result = await asyncio.to_thread(poll_event, event_id)
                    # Drain a backlog without waiting an entire polling interval, bounded per tick.
                    for _ in range(9):
                        if not result.get("has_more") or _stop_event.is_set():
                            break
                        result = await asyncio.to_thread(poll_event, event_id)
                except Exception:
                    # Safe details are persisted by poll_event; other DB failures retry next cycle.
                    continue
        except Exception:
            pass
        try:
            await asyncio.wait_for(_stop_event.wait(), timeout=1)
        except asyncio.TimeoutError:
            pass


async def startup():
    global _worker, _stop_event
    if _worker is None:
        _stop_event = asyncio.Event()
        _worker = asyncio.create_task(_run())


async def shutdown():
    global _worker, _stop_event
    if _worker:
        _stop_event.set()
        try:
            await asyncio.wait_for(asyncio.shield(_worker), timeout=25)
        except asyncio.TimeoutError:
            _worker.cancel()
            try:
                await _worker
            except asyncio.CancelledError:
                pass
        _worker = None
        _stop_event = None
