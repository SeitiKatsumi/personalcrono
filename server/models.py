import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


def uid():
    return str(uuid.uuid4())


def now():
    return datetime.now(UTC).isoformat()


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(Text)
    role: Mapped[str] = mapped_column(String(30), default="event_manager")
    event_ids: Mapped[list] = mapped_column(JSON, default=list)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[str] = mapped_column(String(40), default=now)


class Session(Base):
    __tablename__ = "sessions"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires_at: Mapped[str] = mapped_column(String(40))


class Event(Base):
    __tablename__ = "events"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(160))
    slug: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    description: Mapped[str] = mapped_column(Text, default="")
    location: Mapped[str] = mapped_column(String(200), default="")
    date: Mapped[str] = mapped_column(String(10))
    registration_open: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(20), default="draft")
    distance_km: Mapped[float] = mapped_column(Float, default=5)
    start_time: Mapped[str | None] = mapped_column(String(40), nullable=True)
    hero_url: Mapped[str] = mapped_column(Text, default="")
    organizer_name: Mapped[str] = mapped_column(String(160), default="")
    contact_email: Mapped[str] = mapped_column(String(254), default="")
    contact_whatsapp: Mapped[str] = mapped_column(String(16), default="")
    regulation_url: Mapped[str] = mapped_column(Text, default="")
    min_read_interval_seconds: Mapped[int] = mapped_column(Integer, default=10)
    timing_mode: Mapped[str] = mapped_column(String(20), default="gun")
    finish_reader: Mapped[str] = mapped_column(String(100), default="")
    start_reader: Mapped[str] = mapped_column(String(100), default="")
    created_at: Mapped[str] = mapped_column(String(40), default=now)


class Category(Base):
    __tablename__ = "categories"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    event_id: Mapped[str] = mapped_column(ForeignKey("events.id"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    sex: Mapped[str] = mapped_column(String(4), default="ALL")
    min_age: Mapped[int] = mapped_column(Integer, default=0)
    max_age: Mapped[int] = mapped_column(Integer, default=120)
    __table_args__ = (UniqueConstraint("event_id", "name"),)


class Athlete(Base):
    __tablename__ = "athletes"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    cpf: Mapped[str] = mapped_column(String(11), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(160))
    whatsapp: Mapped[str] = mapped_column(String(16))
    email: Mapped[str] = mapped_column(String(254))
    birth_date: Mapped[str] = mapped_column(String(10))
    sex: Mapped[str] = mapped_column(String(1))
    team: Mapped[str] = mapped_column(String(120))
    category: Mapped[str] = mapped_column(String(100), default="")
    created_at: Mapped[str] = mapped_column(String(40), default=now)


class Registration(Base):
    __tablename__ = "registrations"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    event_id: Mapped[str] = mapped_column(ForeignKey("events.id"), index=True)
    athlete_id: Mapped[str] = mapped_column(ForeignKey("athletes.id"), index=True)
    category_id: Mapped[str] = mapped_column(ForeignKey("categories.id"))
    bib: Mapped[str | None] = mapped_column(String(30), nullable=True)
    tag: Mapped[str | None] = mapped_column(String(128), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="confirmed")
    consent_at: Mapped[str | None] = mapped_column(String(40), nullable=True)
    created_at: Mapped[str] = mapped_column(String(40), default=now)
    __table_args__ = (
        UniqueConstraint("event_id", "athlete_id"),
        UniqueConstraint("event_id", "bib"),
        UniqueConstraint("event_id", "tag"),
    )


class Read(Base):
    __tablename__ = "reads"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    event_id: Mapped[str] = mapped_column(ForeignKey("events.id"), index=True)
    tag: Mapped[str] = mapped_column(String(128), index=True)
    timestamp: Mapped[str] = mapped_column(String(40), index=True)
    reader: Mapped[str] = mapped_column(String(100), default="")
    antenna: Mapped[str] = mapped_column(String(100), default="")
    external_id: Mapped[str] = mapped_column(String(200))
    raw_json: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[str] = mapped_column(String(40), default=now)
    __table_args__ = (
        UniqueConstraint("event_id", "external_id"),
        Index("ix_event_tag_time", "event_id", "tag", "timestamp"),
    )


class Adjustment(Base):
    __tablename__ = "adjustments"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    registration_id: Mapped[str] = mapped_column(ForeignKey("registrations.id"), unique=True)
    status: Mapped[str] = mapped_column(String(20))
    gross_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    net_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reason: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[str] = mapped_column(String(40), default=now)


class Publication(Base):
    __tablename__ = "publications"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    event_id: Mapped[str] = mapped_column(ForeignKey("events.id"), index=True)
    revision: Mapped[int] = mapped_column(Integer)
    rows: Mapped[list] = mapped_column(JSON)
    source_hash: Mapped[str] = mapped_column(String(64))
    review_reason: Mapped[str] = mapped_column(Text)
    approved_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
    approved_at: Mapped[str] = mapped_column(String(40), default=now)
    published_at: Mapped[str | None] = mapped_column(String(40), nullable=True)
    __table_args__ = (UniqueConstraint("event_id", "revision"),)


class Audit(Base):
    __tablename__ = "audit"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    action: Mapped[str] = mapped_column(String(100))
    event_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[str] = mapped_column(String(40), default=now, index=True)
