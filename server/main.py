"""Meu Personal Crono HTTP application. Run uvicorn server.main:app --port 80."""
# FastAPI Depends/Body defaults are declaration markers, not mutable data.
# ruff: noqa: B008

import os
import secrets
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse

from fastapi import Body, Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session as DBSession

from integration import backup, backup_router
from integration import router as integration_router

from .auth import (
    COOKIE,
    current_user,
    hash_password,
    require_admin,
    session_expiry,
    token_hash,
    verify_password,
)
from .database import Base, SessionLocal, engine, get_db
from .models import (
    Adjustment,
    Athlete,
    Audit,
    Category,
    Event,
    Publication,
    Read,
    Registration,
    Session,
    User,
    now,
)
from .schemas import (
    AthleteData,
    CategoryData,
    EventData,
    Login,
    ReadBatch,
    ReadData,
    RegistrationData,
    RegistrationPatch,
    ResultAdjustment,
    Review,
    UserCreate,
    UserPatch,
)
from .services import (
    add_reads,
    athlete_allowed,
    audit,
    calculate_results,
    data,
    event_data,
    latest_publication,
    normalize_tag,
    registration_data,
    require_event,
    result_data,
    source_hash,
    validate_category,
)


@asynccontextmanager
async def lifespan(app):
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        if not db.scalar(select(User.id).limit(1)):
            email, password = (
                os.getenv("ADMIN_EMAIL", ""),
                os.getenv("ADMIN_PASSWORD", ""),
            )
            if not email or len(password) < 12:
                raise RuntimeError(
                    "Configure ADMIN_EMAIL e ADMIN_PASSWORD com pelo menos 12 caracteres para criar o primeiro super admin"
                )
            db.add(
                User(
                    name=os.getenv("ADMIN_NAME", "Super administrador"),
                    email=email.lower(),
                    password_hash=hash_password(password),
                    role="super_admin",
                    event_ids=[],
                )
            )
            db.commit()
    if integration_router and hasattr(integration_router, "startup"):
        await integration_router.startup()
    if backup and hasattr(backup, "start_backup"):
        await backup.start_backup()
    yield
    if integration_router and hasattr(integration_router, "shutdown"):
        await integration_router.shutdown()
    if backup and hasattr(backup, "stop_backup"):
        await backup.stop_backup()


app = FastAPI(
    title="Meu Personal Crono",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/api/docs" if os.getenv("ENABLE_API_DOCS") == "true" else None,
    redoc_url=None,
    openapi_url="/api/openapi.json" if os.getenv("ENABLE_API_DOCS") == "true" else None,
)
if integration_router:
    app.include_router(integration_router.router)
if backup_router:
    app.include_router(backup_router.router)
attempts = defaultdict(deque)


@app.exception_handler(RequestValidationError)
async def validation_error(request, exception):
    # Pydantic's default response echoes input values, including CPF and passwords.
    return JSONResponse(
        {"detail": [{"loc": list(item["loc"]), "msg": item["msg"]} for item in exception.errors()]},
        status_code=422,
    )


def invalid_input(exception):
    if hasattr(exception, "errors"):
        return HTTPException(
            422,
            [{"loc": list(item["loc"]), "msg": item["msg"]} for item in exception.errors()],
        )
    return HTTPException(422, "Dados de entrada inválidos")


def rate_limit(request, bucket, limit, window=60):
    # Reverse proxy IP is trusted only when uvicorn is configured with its trusted proxy list.
    ip = request.client.host if request.client else "unknown"
    key = (bucket, ip)
    queue = attempts[key]
    clock = time.monotonic()
    while queue and queue[0] < clock - window:
        queue.popleft()
    if len(queue) >= limit:
        raise HTTPException(429, "Muitas tentativas. Aguarde alguns minutos.")
    queue.append(clock)
    if len(attempts) > 10000:
        for stale in list(attempts)[:5000]:
            if not attempts[stale] or attempts[stale][-1] < clock - 3600:
                attempts.pop(stale, None)


@app.middleware("http")
async def protections(request, call_next):
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        origin = request.headers.get("origin")
        allowed = {
            s.strip().rstrip("/") for s in os.getenv("APP_ORIGIN", "").split(",") if s.strip()
        }
        if origin:
            parsed = urlparse(origin)
            host = request.headers.get("host", "")
            if origin.rstrip("/") not in allowed and parsed.netloc != host:
                return JSONResponse(
                    {"detail": "Origem da requisição não autorizada"}, status_code=403
                )
        if request.headers.get("sec-fetch-site") == "cross-site":
            return JSONResponse({"detail": "Requisição externa bloqueada"}, status_code=403)
        length = request.headers.get("content-length")
        if length and int(length) > 50 * 1024 * 1024:
            return JSONResponse({"detail": "Arquivo excede 50 MB"}, status_code=413)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
    )
    if os.getenv("COOKIE_SECURE", "false").lower() == "true":
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(IntegrityError)
async def integrity_error(request, exception):
    return JSONResponse(
        {
            "detail": "Já existe um cadastro com esses dados. Confira CPF, número, tag ou endereço do evento."
        },
        status_code=409,
    )


def safe_user(user):
    return {
        k: getattr(user, k)
        for k in ("id", "name", "email", "role", "event_ids", "active", "created_at")
    }


@app.get("/api/health")
def health(db: DBSession = Depends(get_db)):
    db.execute(select(1))
    return {
        "status": "ok",
        "version": "1.0.0",
        "mode": "local" if engine.dialect.name == "sqlite" else "cloud",
        "time": now(),
    }


@app.post("/api/auth/login")
def login(body: Login, request: Request, response: Response, db: DBSession = Depends(get_db)):
    rate_limit(request, "login", 10, 300)
    user = db.scalar(select(User).where(User.email == str(body.email).lower()))
    if not user or not user.active or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "E-mail ou senha inválidos")
    token = secrets.token_urlsafe(48)
    db.execute(delete(Session).where(Session.expires_at < now()))
    db.add(Session(id=token_hash(token), user_id=user.id, expires_at=session_expiry()))
    audit(db, user, "auth.login")
    db.commit()
    response.set_cookie(
        COOKIE,
        token,
        httponly=True,
        secure=os.getenv("COOKIE_SECURE", "false").lower() == "true",
        samesite="lax",
        max_age=int(os.getenv("SESSION_HOURS", "12")) * 3600,
        path="/",
    )
    return {"user": safe_user(user)}


@app.get("/api/auth/me")
def me(user: User = Depends(current_user)):
    return safe_user(user)


@app.post("/api/auth/logout")
def logout(request: Request, response: Response, db: DBSession = Depends(get_db)):
    token = request.cookies.get(COOKIE)
    if token:
        db.execute(delete(Session).where(Session.id == token_hash(token)))
    db.commit()
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@app.get("/api/users")
def users(user=Depends(require_admin), db=Depends(get_db)):
    return [safe_user(u) for u in db.scalars(select(User).order_by(User.created_at))]


@app.post("/api/users", status_code=201)
def create_user(body: UserCreate, user=Depends(require_admin), db=Depends(get_db)):
    for event_id in body.event_ids:
        if not db.get(Event, event_id):
            raise HTTPException(422, "Evento inválido")
    values = body.model_dump(exclude={"password"})
    values["email"] = str(body.email).lower()
    result = User(**values, password_hash=hash_password(body.password))
    db.add(result)
    db.flush()
    audit(db, user, "users.create", detail={"user_id": result.id, "role": result.role})
    db.commit()
    return safe_user(result)


@app.patch("/api/users/{user_id}")
def update_user(user_id: str, body: UserPatch, user=Depends(require_admin), db=Depends(get_db)):
    result = db.get(User, user_id)
    if not result:
        raise HTTPException(404, "Usuário não encontrado")
    values = body.model_dump(exclude_unset=True)
    if result.id == user.id and (
        values.get("active") is False or ("role" in values and values["role"] != "super_admin")
    ):
        raise HTTPException(422, "Não é possível remover seu próprio acesso de super admin")
    for event_id in values.get("event_ids", []) or []:
        if not db.get(Event, event_id):
            raise HTTPException(422, "Evento inválido")
    if "password" in values:
        result.password_hash = hash_password(values.pop("password"))
        db.execute(delete(Session).where(Session.user_id == result.id))
    for key, value in values.items():
        if value is not None:
            setattr(result, key, value)
    if values.get("active") is False:
        db.execute(delete(Session).where(Session.user_id == result.id))
    audit(db, user, "users.update", detail={"user_id": result.id})
    db.commit()
    return safe_user(result)


def scoped_events(user):
    return (
        select(Event)
        if user.role == "super_admin"
        else select(Event).where(Event.id.in_(user.event_ids))
    )


@app.get("/api/dashboard")
def dashboard(user=Depends(current_user), db=Depends(get_db)):
    events = list(db.scalars(scoped_events(user).order_by(Event.date.desc())))
    ids = [e.id for e in events]
    reg_query = select(Registration).where(Registration.event_id.in_(ids))
    registrations = list(db.scalars(reg_query))
    athlete_count = (
        db.scalar(select(func.count()).select_from(Athlete))
        if user.role == "super_admin"
        else len({r.athlete_id for r in registrations})
    )
    recent_reads = list(
        db.scalars(
            select(Read).where(Read.event_id.in_(ids)).order_by(Read.created_at.desc()).limit(8)
        )
    )
    return {
        "events": len(events),
        "athletes": athlete_count,
        "registrations": len(registrations),
        "reads": db.scalar(select(func.count()).select_from(Read).where(Read.event_id.in_(ids))),
        "pending_results": sum(
            1 for e in events if e.start_time and not latest_publication(db, e.id, published=True)
        ),
        "active_events": sum(1 for e in events if e.status in ("open", "live")),
        "recent_events": [event_data(db, e) for e in events[:5]],
        "recent_reads": [data(r) for r in recent_reads],
    }


@app.get("/api/events")
def events(user=Depends(current_user), db=Depends(get_db)):
    return [event_data(db, e) for e in db.scalars(scoped_events(user).order_by(Event.date.desc()))]


@app.post("/api/events", status_code=201)
def create_event(body: EventData, user=Depends(require_admin), db=Depends(get_db)):
    event = Event(**body.model_dump(mode="json"))
    db.add(event)
    db.flush()
    audit(db, user, "events.create", event.id)
    db.commit()
    return event_data(db, event)


@app.get("/api/events/{event_id}")
def get_event(event_id: str, user=Depends(current_user), db=Depends(get_db)):
    return event_data(db, require_event(db, user, event_id))


@app.patch("/api/events/{event_id}")
def update_event(
    event_id: str,
    body: dict = Body(...),
    user=Depends(current_user),
    db=Depends(get_db),
):
    event = require_event(db, user, event_id)
    merged = {k: getattr(event, k) for k in EventData.model_fields}
    merged.update(body)
    try:
        values = EventData.model_validate(merged).model_dump(mode="json")
    except ValueError as exc:
        raise invalid_input(exc)
    for key, value in values.items():
        setattr(event, key, value)
    if "date" in body:
        for registration in db.scalars(
            select(Registration).where(Registration.event_id == event_id)
        ):
            validate_category(
                event,
                db.get(Category, registration.category_id),
                db.get(Athlete, registration.athlete_id),
            )
    audit(db, user, "events.update", event.id, {"fields": list(body)})
    db.commit()
    return event_data(db, event)


@app.get("/api/events/{event_id}/categories")
def categories(event_id: str, user=Depends(current_user), db=Depends(get_db)):
    require_event(db, user, event_id)
    return [
        data(c)
        for c in db.scalars(
            select(Category)
            .where(Category.event_id == event_id)
            .order_by(Category.min_age, Category.name)
        )
    ]


@app.post("/api/events/{event_id}/categories", status_code=201)
def create_category(
    event_id: str, body: CategoryData, user=Depends(current_user), db=Depends(get_db)
):
    require_event(db, user, event_id)
    category = Category(event_id=event_id, **body.model_dump())
    db.add(category)
    audit(db, user, "categories.create", event_id, {"name": body.name})
    db.commit()
    return data(category)


@app.patch("/api/events/{event_id}/categories/{category_id}")
def update_category(
    event_id: str,
    category_id: str,
    body: CategoryData,
    user=Depends(current_user),
    db=Depends(get_db),
):
    event = require_event(db, user, event_id)
    category = db.get(Category, category_id)
    if not category or category.event_id != event_id:
        raise HTTPException(404, "Categoria não encontrada")
    for key, value in body.model_dump().items():
        setattr(category, key, value)
    for registration in db.scalars(
        select(Registration).where(Registration.category_id == category_id)
    ):
        validate_category(event, category, db.get(Athlete, registration.athlete_id))
    audit(db, user, "categories.update", event_id)
    db.commit()
    return data(category)


@app.get("/api/athletes")
def athletes(q: str = "", user=Depends(current_user), db=Depends(get_db)):
    query = select(Athlete)
    if user.role != "super_admin":
        query = query.where(
            Athlete.id.in_(
                select(Registration.athlete_id).where(Registration.event_id.in_(user.event_ids))
            )
        )
    if q:
        query = query.where(
            Athlete.full_name.ilike(f"%{q[:160]}%") | Athlete.cpf.ilike(f"%{q[:160]}%")
        )
    return [data(a) for a in db.scalars(query.order_by(Athlete.full_name).limit(2000))]


@app.post("/api/athletes", status_code=201)
def create_athlete(body: AthleteData, user=Depends(require_admin), db=Depends(get_db)):
    athlete = Athlete(**body.model_dump(mode="json"))
    db.add(athlete)
    audit(db, user, "athletes.create")
    db.commit()
    return data(athlete)


@app.patch("/api/athletes/{athlete_id}")
def update_athlete(
    athlete_id: str, body: AthleteData, user=Depends(require_admin), db=Depends(get_db)
):
    athlete = db.get(Athlete, athlete_id)
    if not athlete:
        raise HTTPException(404, "Atleta não encontrado")
    for key, value in body.model_dump(mode="json").items():
        setattr(athlete, key, value)
    for registration in db.scalars(
        select(Registration).where(Registration.athlete_id == athlete_id)
    ):
        validate_category(
            db.get(Event, registration.event_id),
            db.get(Category, registration.category_id),
            athlete,
        )
    audit(db, user, "athletes.update", detail={"athlete_id": athlete_id})
    db.commit()
    return data(athlete)


def register(db, event, body, public=False, user=None):
    if public and (not event.registration_open or event.status == "draft"):
        raise HTTPException(409, "Inscrições encerradas")
    if public and not body.consent:
        raise HTTPException(422, "É necessário aceitar a política de privacidade")
    if public and body.athlete_id:
        raise HTTPException(422, "Informe os dados completos do atleta")
    if body.athlete_id:
        athlete = db.get(Athlete, body.athlete_id)
        if user and not athlete_allowed(db, user, body.athlete_id):
            raise HTTPException(403, "Atleta fora do seu escopo")
        if not athlete:
            raise HTTPException(404, "Atleta não encontrado")
    else:
        values = body.athlete.model_dump(mode="json")
        athlete = db.scalar(select(Athlete).where(Athlete.cpf == values["cpf"]))
        if athlete:
            if public or (user and user.role != "super_admin"):
                same = (
                    athlete.email.lower() == values["email"].lower()
                    and athlete.birth_date == values["birth_date"]
                    and athlete.full_name.casefold() == values["full_name"].casefold()
                )
                if not same:
                    raise HTTPException(
                        409,
                        "Não foi possível concluir o cadastro. Consulte a organização do evento.",
                    )
        else:
            athlete = Athlete(**values)
            db.add(athlete)
            db.flush()
    category = db.get(Category, body.category_id)
    validate_category(event, category, athlete)
    if db.scalar(
        select(Registration.id).where(
            Registration.event_id == event.id, Registration.athlete_id == athlete.id
        )
    ):
        raise HTTPException(409, "Atleta já inscrito neste evento")
    registration = Registration(
        event_id=event.id,
        athlete_id=athlete.id,
        category_id=category.id,
        bib=None if public else body.bib or None,
        tag=None if public else normalize_tag(body.tag),
        consent_at=now() if body.consent else None,
    )
    db.add(registration)
    db.flush()
    audit(
        db,
        user,
        "registrations.create",
        event.id,
        {"registration_id": registration.id, "public": public},
    )
    return registration


@app.get("/api/events/{event_id}/registrations")
def registrations(event_id: str, user=Depends(current_user), db=Depends(get_db)):
    require_event(db, user, event_id)
    return [
        registration_data(db, r)
        for r in db.scalars(
            select(Registration)
            .where(Registration.event_id == event_id)
            .order_by(Registration.created_at.desc())
        )
    ]


@app.post("/api/events/{event_id}/registrations", status_code=201)
def create_registration(
    event_id: str,
    body: RegistrationData,
    user=Depends(current_user),
    db=Depends(get_db),
):
    event = require_event(db, user, event_id)
    registration = register(db, event, body, user=user)
    db.commit()
    return registration_data(db, registration)


@app.patch("/api/events/{event_id}/registrations/{registration_id}")
def update_registration(
    event_id: str,
    registration_id: str,
    body: RegistrationPatch,
    user=Depends(current_user),
    db=Depends(get_db),
):
    event = require_event(db, user, event_id)
    registration = db.get(Registration, registration_id)
    if not registration or registration.event_id != event_id:
        raise HTTPException(404, "Inscrição não encontrada")
    values = body.model_dump(exclude_unset=True)
    if "category_id" in values:
        validate_category(
            event,
            db.get(Category, values["category_id"]),
            db.get(Athlete, registration.athlete_id),
        )
    if "tag" in values:
        values["tag"] = normalize_tag(values["tag"])
    if "bib" in values:
        values["bib"] = values["bib"] or None
    for key, value in values.items():
        setattr(registration, key, value)
    audit(
        db,
        user,
        "registrations.update",
        event_id,
        {"registration_id": registration_id, "fields": list(values)},
    )
    db.commit()
    return registration_data(db, registration)


@app.get("/api/events/{event_id}/reads")
def reads(event_id: str, limit: int = 500, user=Depends(current_user), db=Depends(get_db)):
    require_event(db, user, event_id)
    return [
        data(r)
        for r in db.scalars(
            select(Read)
            .where(Read.event_id == event_id)
            .order_by(Read.timestamp.desc())
            .limit(min(max(limit, 1), 5000))
        )
    ]


@app.post("/api/events/{event_id}/reads")
def create_reads(
    event_id: str,
    body: ReadBatch | ReadData,
    user=Depends(current_user),
    db=Depends(get_db),
):
    event = require_event(db, user, event_id)
    values = (
        [r.model_dump(mode="json") for r in body.reads]
        if isinstance(body, ReadBatch)
        else [body.model_dump(mode="json")]
    )
    result = add_reads(db, event, values, commit=False)
    audit(db, user, "reads.import", event_id, result)
    db.commit()
    return result


@app.get("/api/events/{event_id}/results")
def results(event_id: str, user=Depends(current_user), db=Depends(get_db)):
    return result_data(db, require_event(db, user, event_id))


@app.put("/api/events/{event_id}/results/{registration_id}")
def adjust(
    event_id: str,
    registration_id: str,
    body: ResultAdjustment,
    user=Depends(current_user),
    db=Depends(get_db),
):
    event = require_event(db, user, event_id)
    if event.timing_mode == "chip" and body.status == "finished" and body.net_ms is None:
        raise HTTPException(422, "Informe o tempo líquido para ajuste no modo chip")
    registration = db.get(Registration, registration_id)
    if not registration or registration.event_id != event_id:
        raise HTTPException(404, "Inscrição não encontrada")
    adjustment = db.scalar(select(Adjustment).where(Adjustment.registration_id == registration_id))
    if not adjustment:
        adjustment = Adjustment(registration_id=registration_id, **body.model_dump())
        db.add(adjustment)
    else:
        for key, value in body.model_dump().items():
            setattr(adjustment, key, value)
        adjustment.updated_at = now()
    audit(
        db,
        user,
        "results.adjust",
        event_id,
        {"registration_id": registration_id, "reason": body.reason},
    )
    db.commit()
    return result_data(db, event)


@app.post("/api/events/{event_id}/approve")
def approve(event_id: str, body: Review, user=Depends(current_user), db=Depends(get_db)):
    event = require_event(db, user, event_id)
    if not event.start_time:
        raise HTTPException(422, "Defina a largada antes de aprovar")
    if not event.finish_reader:
        raise HTTPException(422, "Configure a antena de chegada antes de aprovar")
    if event.timing_mode == "chip" and (
        not event.start_reader or event.start_reader == event.finish_reader
    ):
        raise HTTPException(422, "Configure antenas distintas para largada e chegada")
    rows = calculate_results(db, event)
    if not rows:
        raise HTTPException(422, "Não há resultados para aprovar")
    if any(r["status"] == "pending" for r in rows):
        raise HTTPException(
            422,
            "Revise atletas sem chegada: ajuste para DNS, DNF ou DSQ antes de aprovar",
        )
    if any(
        r["status"] == "finished"
        and (r["gross_ms"] is None or (event.timing_mode == "chip" and r["net_ms"] is None))
        for r in rows
    ):
        raise HTTPException(
            422,
            "Revise tempos bruto e líquido dos atletas finalizados antes de aprovar",
        )
    previous = latest_publication(db, event_id)
    publication = Publication(
        event_id=event_id,
        revision=previous.revision + 1 if previous else 1,
        rows=rows,
        source_hash=source_hash(rows),
        review_reason=body.review_reason,
        approved_by=user.id,
    )
    db.add(publication)
    audit(
        db,
        user,
        "results.approve",
        event_id,
        {"revision": publication.revision, "reason": body.review_reason},
    )
    db.commit()
    return result_data(db, event)


@app.post("/api/events/{event_id}/publish")
def publish(event_id: str, user=Depends(current_user), db=Depends(get_db)):
    event = require_event(db, user, event_id)
    publication = latest_publication(db, event_id)
    if not publication or publication.source_hash != source_hash(calculate_results(db, event)):
        raise HTTPException(409, "Aprove a versão atual dos resultados antes de publicar")
    if not publication.published_at:
        publication.published_at = now()
        audit(db, user, "results.publish", event_id, {"revision": publication.revision})
        db.commit()
    return result_data(db, event)


def public_event(db, slug):
    event = db.scalar(select(Event).where(Event.slug == slug, Event.status != "draft"))
    if not event:
        raise HTTPException(404, "Evento não encontrado")
    return event


@app.get("/api/public/events")
def public_events(db=Depends(get_db)):
    return [
        event_data(db, e)
        for e in db.scalars(select(Event).where(Event.status != "draft").order_by(Event.date))
    ]


@app.get("/api/public/events/{slug}")
def get_public_event(slug: str, db=Depends(get_db)):
    return event_data(db, public_event(db, slug))


@app.get("/api/public/events/{slug}/registrations")
def public_registrations(slug: str, db=Depends(get_db)):
    event = public_event(db, slug)
    return [
        registration_data(db, r, public=True)
        for r in db.scalars(
            select(Registration)
            .where(Registration.event_id == event.id, Registration.status != "cancelled")
            .order_by(Registration.bib, Registration.created_at)
        )
    ]


@app.post("/api/public/events/{slug}/registrations", status_code=201)
def public_register(slug: str, body: RegistrationData, request: Request, db=Depends(get_db)):
    rate_limit(request, "registration", 10, 600)
    event = public_event(db, slug)
    registration = register(db, event, body, public=True)
    db.commit()
    return {
        "id": registration.id,
        "status": "confirmed",
        "message": "Inscrição realizada com sucesso",
    }


@app.get("/api/public/events/{slug}/results")
def public_results(slug: str, db=Depends(get_db)):
    event = public_event(db, slug)
    publication = latest_publication(db, event.id, published=True)
    if not publication:
        return {"rows": [], "published": False, "revision": 0, "published_at": None}
    rows = [
        {k: v for k, v in row.items() if k not in {"tag", "registration_id", "category_id"}}
        for row in publication.rows
    ]
    return {
        "rows": rows,
        "published": True,
        "revision": publication.revision,
        "published_at": publication.published_at,
    }


@app.get("/api/audit")
def audit_log(limit: int = 200, user=Depends(require_admin), db=Depends(get_db)):
    return [
        data(row)
        for row in db.scalars(
            select(Audit).order_by(Audit.created_at.desc()).limit(min(max(limit, 1), 2000))
        )
    ]


def portable_package(db, event):
    registrations = list(db.scalars(select(Registration).where(Registration.event_id == event.id)))
    athlete_ids = list({r.athlete_id for r in registrations})
    return {
        "format": "meupersonal-crono",
        "version": 1,
        "exported_at": now(),
        "event": data(event),
        "categories": [
            data(c) for c in db.scalars(select(Category).where(Category.event_id == event.id))
        ],
        "athletes": [
            data(a) for a in db.scalars(select(Athlete).where(Athlete.id.in_(athlete_ids)))
        ],
        "registrations": [data(r) for r in registrations],
        "adjustments": [
            data(a)
            for a in db.scalars(
                select(Adjustment).where(
                    Adjustment.registration_id.in_([r.id for r in registrations])
                )
            )
        ],
        "reads": [
            data(r)
            for r in db.scalars(
                select(Read).where(Read.event_id == event.id).order_by(Read.timestamp)
            )
        ],
    }


@app.get("/api/events/{event_id}/export")
def export_event(event_id: str, user=Depends(current_user), db=Depends(get_db)):
    event = require_event(db, user, event_id)
    audit(db, user, "offline.export", event_id)
    db.commit()
    return JSONResponse(
        portable_package(db, event),
        headers={"Content-Disposition": f'attachment; filename="evento-{event.slug}.json"'},
    )


def checked_id(value):
    import uuid

    try:
        return str(uuid.UUID(str(value)))
    except (ValueError, TypeError, AttributeError):
        raise HTTPException(422, "Identificador de pacote inválido")


def import_package(db, package, user, event=None):
    if package.get("format") != "meupersonal-crono" or package.get("version") != 1:
        raise HTTPException(422, "Formato de pacote não suportado")
    lists = {
        k: package.get(k, [])
        for k in ("categories", "athletes", "registrations", "adjustments", "reads")
    }
    if any(not isinstance(value, list) or len(value) > 100000 for value in lists.values()):
        raise HTTPException(422, "Pacote inválido ou muito grande")
    if any(not isinstance(item, dict) for value in lists.values() for item in value):
        raise HTTPException(422, "Itens do pacote devem ser objetos")
    referenced_athletes = {row.get("athlete_id") for row in lists["registrations"]}
    if any(row.get("id") not in referenced_athletes for row in lists["athletes"]):
        raise HTTPException(422, "Pacote contém atleta sem inscrição no evento")
    event_id = checked_id(package.get("event", {}).get("id"))
    if event and event_id != event.id:
        raise HTTPException(422, "Pacote pertence a outro evento")
    if not event:
        event = db.get(Event, event_id)
        if not event:
            event_values = {
                key: value
                for key, value in package["event"].items()
                if key in EventData.model_fields
            }
            try:
                values = EventData.model_validate(event_values).model_dump(mode="json")
            except ValueError as exc:
                raise invalid_input(exc)
            event = Event(id=event_id, **values)
            db.add(event)
            db.flush()
    # A changed local start clock must never be silently paired with the cloud clock.
    race_fields = (
        "date",
        "distance_km",
        "start_time",
        "timing_mode",
        "start_reader",
        "finish_reader",
        "min_read_interval_seconds",
    )
    try:
        incoming_event = EventData.model_validate(
            {k: v for k, v in package["event"].items() if k in EventData.model_fields}
        ).model_dump(mode="json")
        persisted_event = EventData.model_validate(
            {k: getattr(event, k) for k in EventData.model_fields}
        ).model_dump(mode="json")
    except ValueError as exc:
        raise invalid_input(exc)
    conflicts = [key for key in race_fields if incoming_event[key] != persisted_event[key]]
    if conflicts:
        raise HTTPException(
            409,
            "Configuração de cronometragem divergente ("
            + ", ".join(conflicts)
            + "). Copie a largada, data e antenas do posto local para o evento de destino antes de sincronizar.",
        )
    category_added = athlete_added = registration_added = 0
    for raw in lists["categories"]:
        category_id = checked_id(raw.get("id"))
        if raw.get("event_id") != event_id:
            raise HTTPException(422, "Categoria de outro evento")
        try:
            values = CategoryData.model_validate(
                {k: v for k, v in raw.items() if k in CategoryData.model_fields}
            ).model_dump()
        except ValueError as exc:
            raise invalid_input(exc)
        existing = db.get(Category, category_id)
        if existing and (
            existing.event_id != event_id
            or any(getattr(existing, key) != value for key, value in values.items())
        ):
            raise HTTPException(
                409,
                "Categoria alterada desde a exportação. Atualize o pacote antes de sincronizar",
            )
        if not existing:
            db.add(Category(id=category_id, event_id=event_id, **values))
            category_added += 1
    db.flush()
    athlete_map = {}
    for raw in lists["athletes"]:
        incoming_id = checked_id(raw.get("id"))
        try:
            values = AthleteData.model_validate(
                {k: v for k, v in raw.items() if k in AthleteData.model_fields}
            ).model_dump(mode="json")
        except ValueError as exc:
            raise invalid_input(exc)
        existing = db.scalar(select(Athlete).where(Athlete.cpf == values["cpf"]))
        if existing:
            if (
                existing.birth_date != values["birth_date"]
                or existing.full_name.casefold() != values["full_name"].casefold()
            ):
                raise HTTPException(
                    409,
                    "Atleta com dados divergentes. Revise a base antes de sincronizar",
                )
            if user.role != "super_admin" and existing.email.lower() != values["email"].lower():
                raise HTTPException(
                    409,
                    "Não foi possível associar o atleta. Consulte o super admin para revisar os dados",
                )
            athlete_map[incoming_id] = existing.id
        else:
            if db.get(Athlete, incoming_id):
                raise HTTPException(409, "Conflito no identificador do atleta")
            db.add(Athlete(id=incoming_id, **values))
            athlete_map[incoming_id] = incoming_id
            athlete_added += 1
    db.flush()
    registration_map = {}
    for raw in lists["registrations"]:
        registration_id = checked_id(raw.get("id"))
        if raw.get("event_id") != event_id:
            raise HTTPException(422, "Inscrição de outro evento")
        athlete_id = athlete_map.get(raw.get("athlete_id"))
        if not athlete_id:
            raise HTTPException(422, "Atleta ausente no pacote")
        category = db.get(Category, raw.get("category_id"))
        validate_category(event, category, db.get(Athlete, athlete_id))
        tag = normalize_tag(raw.get("tag"))
        bib = str(raw["bib"]) if raw.get("bib") else None
        if (tag and len(tag) > 128) or (bib and len(bib) > 30):
            raise HTTPException(422, "Tag ou número inválido")
        existing = db.scalar(
            select(Registration).where(
                Registration.event_id == event_id, Registration.athlete_id == athlete_id
            )
        )
        if existing:
            if (
                existing.category_id != category.id
                or existing.tag != tag
                or existing.bib != bib
                or existing.status != raw.get("status", "confirmed")
            ):
                raise HTTPException(
                    409,
                    "Inscrição alterada nos dois ambientes. Resolva número, tag, categoria e status antes de sincronizar",
                )
            registration_map[registration_id] = existing.id
        else:
            if db.get(Registration, registration_id):
                raise HTTPException(409, "Conflito no identificador da inscrição")
            if raw.get("status", "confirmed") not in ("confirmed", "cancelled"):
                raise HTTPException(422, "Status inválido")
            consent_at = raw.get("consent_at")
            if consent_at:
                try:
                    consent_at = datetime.fromisoformat(consent_at).isoformat()
                except ValueError:
                    raise HTTPException(422, "Consentimento inválido")
            db.add(
                Registration(
                    id=registration_id,
                    event_id=event_id,
                    athlete_id=athlete_id,
                    category_id=category.id,
                    bib=bib,
                    tag=tag,
                    status=raw.get("status", "confirmed"),
                    consent_at=consent_at,
                )
            )
            registration_map[registration_id] = registration_id
            registration_added += 1
    db.flush()
    adjustments_added = 0
    for raw in lists["adjustments"]:
        registration_id = registration_map.get(raw.get("registration_id"))
        if not registration_id:
            raise HTTPException(422, "Ajuste sem inscrição no pacote")
        try:
            values = ResultAdjustment.model_validate(
                {k: v for k, v in raw.items() if k in ResultAdjustment.model_fields}
            ).model_dump()
        except ValueError as exc:
            raise invalid_input(exc)
        if (
            event.timing_mode == "chip"
            and values["status"] == "finished"
            and values["net_ms"] is None
        ):
            raise HTTPException(422, "Ajuste do pacote sem tempo líquido no modo chip")
        existing = db.scalar(
            select(Adjustment).where(Adjustment.registration_id == registration_id)
        )
        if existing:
            if any(getattr(existing, key) != value for key, value in values.items()):
                raise HTTPException(
                    409,
                    "Ajuste de resultado divergente. Confira tempos e DNS/DNF/DSQ nos dois ambientes antes de sincronizar",
                )
        else:
            db.add(Adjustment(registration_id=registration_id, **values))
            adjustments_added += 1
    db.flush()
    try:
        clean_reads = [
            ReadData.model_validate(
                {k: v for k, v in raw.items() if k in ReadData.model_fields}
            ).model_dump(mode="json")
            for raw in lists["reads"]
        ]
    except ValueError as exc:
        raise invalid_input(exc)
    counts = add_reads(db, event, clean_reads, commit=False)
    counts.update(
        {
            "event_id": event_id,
            "categories_added": category_added,
            "athletes_added": athlete_added,
            "registrations_added": registration_added,
            "adjustments_added": adjustments_added,
        }
    )
    audit(db, user, "offline.import", event_id, counts)
    return counts


@app.post("/api/offline/import")
def offline_import(body: dict = Body(...), user=Depends(require_admin), db=Depends(get_db)):
    result = import_package(db, body, user)
    db.commit()
    return result


@app.post("/api/events/{event_id}/sync")
def sync_event(
    event_id: str,
    body: dict = Body(...),
    user=Depends(current_user),
    db=Depends(get_db),
):
    event = require_event(db, user, event_id)
    if body.get("format") == "meupersonal-crono":
        result = import_package(db, body, user, event=event)
    else:
        if set(body) - {"reads"}:
            raise HTTPException(422, "Envie pacote de evento ou objeto reads")
        try:
            reads = ReadBatch.model_validate(body)
        except ValueError as exc:
            raise invalid_input(exc)
        result = add_reads(
            db, event, [r.model_dump(mode="json") for r in reads.reads], commit=False
        )
        audit(db, user, "offline.sync", event_id, result)
    db.commit()
    return result


DIST = Path(__file__).resolve().parent.parent / "dist"
if (DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

DOCUMENTS = {
    "SUPER_ADMIN.md",
    "OPERACAO_OFFLINE.md",
    "API_RFID.md",
    "BACKUP_E_RECUPERACAO.md",
    "BACKUP_EXTERNO.md",
    "ESTACAO_LOCAL.md",
    "SOLICITACAO_FORNECEDOR.md",
    "DEPLOYMENT.md",
    "PWA.md",
}


@app.get("/docs/{filename}")
def operational_document(filename: str, user=Depends(current_user)):
    if filename not in DOCUMENTS:
        raise HTTPException(404, "Documento não encontrado")
    document = Path(__file__).resolve().parent.parent / "docs" / filename
    if not document.is_file():
        raise HTTPException(404, "Documento não encontrado")
    return FileResponse(
        document,
        media_type="text/plain; charset=utf-8",
        headers={"Cache-Control": "no-store"},
    )


@app.get("/{path:path}")
def spa(path: str):
    if path == "api" or path.startswith("api/"):
        raise HTTPException(404, "Rota não encontrada")
    if any(part.startswith(".") for part in path.split("/")):
        raise HTTPException(404, "Arquivo não encontrado")
    candidate = (DIST / path).resolve()
    if candidate.is_relative_to(DIST.resolve()) and candidate.is_file():
        if path == "index.html":
            return FileResponse(candidate, headers={"Cache-Control": "no-cache"})
        if path == "manifest.webmanifest":
            return FileResponse(
                candidate,
                media_type="application/manifest+json",
                headers={"Cache-Control": "no-cache"},
            )
        if path == "sw.js":
            return FileResponse(
                candidate,
                media_type="application/javascript",
                headers={"Cache-Control": "no-cache", "Service-Worker-Allowed": "/"},
            )
        return FileResponse(candidate)
    # Missing installation resources must never become successful HTML responses.
    if (
        candidate.suffix
        or path in {"assets", "icons", "fonts"}
        or path.startswith(("assets/", "icons/", "fonts/"))
    ):
        raise HTTPException(404, "Arquivo não encontrado")
    if (DIST / "index.html").is_file():
        return FileResponse(DIST / "index.html", headers={"Cache-Control": "no-cache"})
    raise HTTPException(404, "Interface ainda não compilada")
