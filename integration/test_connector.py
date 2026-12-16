"""The durable cursor must follow a committed batch, including SQLite offline."""

import pytest
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker

from integration import router
from integration.egix import EgixError, parse_page
from server.database import Base
from server.models import Event, Read


@pytest.fixture
def station(tmp_path, monkeypatch):
    engine = create_engine("sqlite:///" + str(tmp_path / "station.db"))
    Base.metadata.create_all(engine)
    factory = sessionmaker(engine, expire_on_commit=False)
    monkeypatch.setattr(router, "SessionLocal", factory)
    monkeypatch.setenv("SECRET_KEY", "a-unique-secret-key-for-connector-unit-tests")
    monkeypatch.delenv("EGIX_SECRET_KEY", raising=False)
    with factory() as db:
        db.add(Event(id="event", name="Corrida", slug="corrida", date="2026-12-04"))
        db.flush()
        db.add(
            router.Connector(
                event_id="event",
                base_url="https://reader.example",
                token_ciphertext=router._encrypt("token-must-never-be-returned"),
                device_id="box",
                cursor=0,
            )
        )
        db.commit()
    yield factory
    engine.dispose()


def page():
    return parse_page(
        {
            "reads": [
                {
                    "seq": 1,
                    "readAt": "2026-12-04T15:00:01.250Z",
                    "readerId": 1,
                    "antenna": 2,
                    "epc": "E28011700000020A1B2C3D4E",
                    "count": 3,
                }
            ],
            "next": 1,
            "lastSeq": 1,
            "hasMore": False,
        },
        0,
        "box",
    )


def test_ack_only_after_batch_and_cursor_are_durable(station, monkeypatch):
    seen = []

    class Client:
        def __init__(self, *args):
            pass

        def fetch(self, *args):
            return page()

        def close(self):
            pass

        def ack(self, consumer, cursor):
            with station() as db:
                seen.append(
                    (
                        db.scalar(select(func.count()).select_from(Read)),
                        db.get(router.Connector, "event").cursor,
                    )
                )
            raise EgixError("Falha simulada na confirmação")

    monkeypatch.setattr(router, "EgixClient", Client)
    result = router.poll_event("event")
    assert result["imported"] == 1 and result["cursor"] == 1
    assert seen == [(1, 1)]
    assert "Leituras salvas" in result["last_error"]
    with station() as db:
        status = router._status(db.get(router.Connector, "event"))
        assert "token-must-never-be-returned" not in str(status)
        assert db.scalar(select(Read.raw_json))["seq"] == 1


def test_failed_batch_rolls_back_rows_and_cursor_before_ack(station, monkeypatch):
    acknowledged = []

    class Client:
        def __init__(self, *args):
            pass

        def fetch(self, *args):
            return page()

        def close(self):
            pass

        def ack(self, *args):
            acknowledged.append(args)

    monkeypatch.setattr(router, "EgixClient", Client)
    real_add = router.add_reads

    def interrupted(db, event, reads, commit):
        real_add(db, event, reads, commit=commit)
        raise EgixError("Interrupção simulada antes do commit")

    monkeypatch.setattr(router, "add_reads", interrupted)
    with pytest.raises(EgixError):
        router.poll_event("event")
    assert acknowledged == []
    with station() as db:
        assert db.get(router.Connector, "event").cursor == 0
        assert db.scalar(select(func.count()).select_from(Read)) == 0
