"""Race domain: registration eligibility, immutable reads and reviewed snapshots."""

import hashlib
import json
from datetime import UTC, date, datetime

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from .models import (
    Adjustment,
    Athlete,
    Audit,
    Category,
    Event,
    Publication,
    Read,
    Registration,
)
from .schemas import ReadData


def data(obj):
    return {column.name: getattr(obj, column.name) for column in obj.__table__.columns}


def audit(db, user, action, event_id=None, detail=None):
    db.add(
        Audit(
            user_id=user.id if user else None,
            action=action,
            event_id=event_id,
            detail=detail or {},
        )
    )


def require_event(db, user, event_id):
    event = db.get(Event, event_id)
    if not event:
        raise HTTPException(404, "Evento não encontrado")
    if user.role != "super_admin" and event_id not in user.event_ids:
        raise HTTPException(403, "Sem acesso a este evento")
    return event


def event_data(db, event):
    result = data(event)
    result["categories"] = [
        data(c)
        for c in db.scalars(
            select(Category)
            .where(Category.event_id == event.id)
            .order_by(Category.min_age, Category.name)
        )
    ]
    result["registrations_count"] = db.scalar(
        select(func.count())
        .select_from(Registration)
        .where(Registration.event_id == event.id, Registration.status != "cancelled")
    )
    publication = latest_publication(db, event.id, published=True)
    result["results_published"] = bool(publication)
    return result


def athlete_allowed(db, user, athlete_id):
    if user.role == "super_admin":
        return True
    return bool(
        db.scalar(
            select(Registration.id)
            .where(
                Registration.athlete_id == athlete_id,
                Registration.event_id.in_(user.event_ids),
            )
            .limit(1)
        )
    )


def registration_data(db, registration, public=False):
    result = data(registration)
    athlete = db.get(Athlete, registration.athlete_id)
    category = db.get(Category, registration.category_id)
    if public:
        return {
            "id": registration.id,
            "bib": registration.bib,
            "full_name": athlete.full_name,
            "team": athlete.team,
            "category": category.name,
            "sex": athlete.sex,
            "status": registration.status,
        }
    result["athlete"] = data(athlete)
    result["category"] = data(category)
    result["full_name"] = athlete.full_name
    result["team"] = athlete.team
    return result


def validate_category(event, category, athlete):
    if not category or category.event_id != event.id:
        raise HTTPException(422, "Categoria não pertence ao evento")
    birth = date.fromisoformat(athlete.birth_date)
    day = date.fromisoformat(event.date)
    age = day.year - birth.year - ((day.month, day.day) < (birth.month, birth.day))
    if not category.min_age <= age <= category.max_age:
        raise HTTPException(
            422,
            f"Atleta fora da faixa de {category.min_age} a {category.max_age} anos na data do evento",
        )
    if category.sex != "ALL" and category.sex != athlete.sex:
        raise HTTPException(422, "Sexo do atleta incompatível com a categoria")


def normalize_tag(value):
    return value.strip().upper() if value and value.strip() else None


def add_reads(db, event, reads, commit=True):
    # sqlite3 legacy transaction mode does not BEGIN on SELECT. Without this,
    # releasing the first SAVEPOINT would commit reads before the durable cursor.
    connection = db.connection()
    if (
        connection.dialect.name == "sqlite"
        and not connection.connection.driver_connection.in_transaction
    ):
        connection.exec_driver_sql("BEGIN")
    imported = duplicates = unmatched = 0
    tags = set(
        db.scalars(
            select(Registration.tag).where(
                Registration.event_id == event.id, Registration.tag.is_not(None)
            )
        )
    )
    for raw in reads:
        item = ReadData.model_validate(raw).model_dump(mode="json")
        item["tag"] = normalize_tag(item["tag"])
        fingerprint = hashlib.sha256(
            f"{item['tag']}|{item['timestamp']}|{item['reader']}|{item['antenna']}".encode()
        ).hexdigest()
        item["external_id"] = item["external_id"] or fingerprint
        exists = db.scalar(
            select(Read.id)
            .where(Read.event_id == event.id, Read.external_id == item["external_id"])
            .limit(1)
        )
        if exists:
            duplicates += 1
            continue
        try:
            with db.begin_nested():
                db.add(Read(event_id=event.id, **item))
                db.flush()
            imported += 1
            if item["tag"] not in tags:
                unmatched += 1
        except IntegrityError:
            duplicates += 1
    if commit:
        db.commit()
    return {"imported": imported, "duplicates": duplicates, "unmatched": unmatched}


def moment(value):
    return datetime.fromisoformat(value).astimezone(UTC)


def format_time(ms):
    if ms is None:
        return "—"
    seconds, millis = divmod(ms, 1000)
    hours, seconds = divmod(seconds, 3600)
    minutes, seconds = divmod(seconds, 60)
    return f"{hours:02}:{minutes:02}:{seconds:02}.{millis:03}"


def calculate_results(db, event):
    registrations = list(
        db.scalars(
            select(Registration).where(
                Registration.event_id == event.id, Registration.status != "cancelled"
            )
        )
    )
    athlete_ids = [r.athlete_id for r in registrations]
    registration_ids = [r.id for r in registrations]
    athletes = {a.id: a for a in db.scalars(select(Athlete).where(Athlete.id.in_(athlete_ids)))}
    categories = {
        c.id: c for c in db.scalars(select(Category).where(Category.event_id == event.id))
    }
    adjustments = {
        a.registration_id: a
        for a in db.scalars(
            select(Adjustment).where(Adjustment.registration_id.in_(registration_ids))
        )
    }
    reads_by_tag = {}
    for read in db.scalars(
        select(Read).where(Read.event_id == event.id).order_by(Read.timestamp, Read.id)
    ):
        reads_by_tag.setdefault(read.tag, []).append(read)
    start = moment(event.start_time) if event.start_time else None
    rows = []
    for registration in registrations:
        athlete = athletes[registration.athlete_id]
        category = categories[registration.category_id]
        gross = net = None
        state = "pending"
        tags = reads_by_tag.get(registration.tag, [])
        chip_start = None
        finish = None
        issues = []
        if not registration.tag:
            issues.append("tag_nao_atribuida")
        if not start:
            issues.append("largada_nao_definida")
        if not event.finish_reader:
            issues.append("antena_chegada_nao_definida")
        if event.timing_mode == "chip" and (
            not event.start_reader or event.start_reader == event.finish_reader
        ):
            issues.append("antenas_largada_chegada_invalidas")
        if (
            start
            and event.finish_reader
            and not (
                event.timing_mode == "chip"
                and (not event.start_reader or event.start_reader == event.finish_reader)
            )
        ):
            for read in tags:
                at = moment(read.timestamp)
                if at < start:
                    continue
                if (
                    event.timing_mode == "chip"
                    and event.start_reader
                    and read.reader == event.start_reader
                    and chip_start is None
                ):
                    chip_start = at
                    continue
                if event.finish_reader and read.reader != event.finish_reader:
                    continue
                baseline = chip_start if event.timing_mode == "chip" else start
                if baseline and (at - baseline).total_seconds() >= event.min_read_interval_seconds:
                    finish = at
                    break
            if event.timing_mode == "chip" and not chip_start:
                issues.append("sem_leitura_largada")
            if not finish:
                issues.append("sem_leitura_chegada")
            if finish:
                gross = round((finish - start).total_seconds() * 1000)
                net = round((finish - (chip_start or start)).total_seconds() * 1000)
                state = "finished"
        adjustment = adjustments.get(registration.id)
        if adjustment:
            state, gross, net = (
                adjustment.status,
                adjustment.gross_ms,
                adjustment.net_ms,
            )
        rows.append(
            {
                "registration_id": registration.id,
                "bib": registration.bib,
                "tag": registration.tag,
                "full_name": athlete.full_name,
                "team": athlete.team,
                "sex": athlete.sex,
                "category": category.name,
                "category_id": category.id,
                "gross_ms": gross,
                "net_ms": net,
                "time": format_time(net if event.timing_mode == "chip" else gross),
                "status": state,
                "position": None,
                "category_position": None,
                "adjusted": bool(adjustment),
                "sex_position": None,
                "finish_time": finish.isoformat() if finish else None,
                "issues": issues,
            }
        )

    def score(row):
        return row["net_ms"] if event.timing_mode == "chip" else row["gross_ms"]

    rows.sort(
        key=lambda row: (
            0 if row["status"] == "finished" and score(row) is not None else 1,
            score(row) if score(row) is not None else 10**15,
            str(row["bib"] or ""),
            row["full_name"],
        )
    )
    previous, rank = None, 0
    category_counts, category_previous, category_ranks = {}, {}, {}
    sex_counts, sex_previous, sex_ranks = {}, {}, {}
    for i, row in enumerate(
        [r for r in rows if r["status"] == "finished" and score(r) is not None], 1
    ):
        if previous != score(row):
            rank = i
        previous = score(row)
        row["position"] = rank
        cat = row["category_id"]
        category_counts[cat] = category_counts.get(cat, 0) + 1
        if category_previous.get(cat) != score(row):
            category_ranks[cat] = category_counts[cat]
        category_previous[cat] = score(row)
        row["category_position"] = category_ranks[cat]
        sex = row["sex"]
        sex_counts[sex] = sex_counts.get(sex, 0) + 1
        if sex_previous.get(sex) != score(row):
            sex_ranks[sex] = sex_counts[sex]
        sex_previous[sex] = score(row)
        row["sex_position"] = sex_ranks[sex]
    return rows


def source_hash(rows):
    return hashlib.sha256(json.dumps(rows, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def latest_publication(db, event_id, published=False):
    query = select(Publication).where(Publication.event_id == event_id)
    if published:
        query = query.where(Publication.published_at.is_not(None))
    return db.scalar(query.order_by(Publication.revision.desc()).limit(1))


def result_data(db, event):
    rows = calculate_results(db, event)
    latest = latest_publication(db, event.id)
    approved = bool(latest and latest.source_hash == source_hash(rows))
    published = latest_publication(db, event.id, published=True)
    return {
        "rows": rows,
        "approved": approved,
        "published": bool(published),
        "revision": latest.revision if latest else 0,
        "approved_at": latest.approved_at if approved else None,
        "published_at": published.published_at if published else None,
        "unmatched_reads": db.scalar(
            select(func.count())
            .select_from(Read)
            .where(
                Read.event_id == event.id,
                ~Read.tag.in_(
                    select(Registration.tag).where(
                        Registration.event_id == event.id, Registration.tag.is_not(None)
                    )
                ),
            )
        )
        or 0,
    }
