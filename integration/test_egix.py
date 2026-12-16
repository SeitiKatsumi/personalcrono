"""Protocol fixtures reproduced from the public EGIX consultation documentation."""

import pytest

from .egix import EgixError, parse_page, validate_base_url

READ = {
    "seq": 120035,
    "readAt": "2026-12-04T15:00:01.250Z",
    "readerId": 1,
    "antenna": 2,
    "epc": "E28011700000020A1B2C3D4E",
    "rssi": -55.4,
    "count": 3,
}


def test_documented_page_preserves_milliseconds_and_source():
    page = parse_page(
        {"reads": [READ], "next": 120035, "lastSeq": 120410, "hasMore": True},
        120034,
        "finish-box",
    )
    assert page.reads[0]["external_id"] == "egix:finish-box:120035"
    assert page.reads[0]["timestamp"] == "2026-12-04T15:00:01.250+00:00"
    assert page.reads[0]["reader"] == "1:2"
    assert page.reads[0]["raw_json"] == READ
    assert page.next_cursor == 120035 and page.has_more


def test_filtered_empty_page_advances_to_documented_next_cursor():
    page = parse_page(
        {"reads": [], "next": 150, "lastSeq": 200, "hasMore": True}, 100, "finish-box"
    )
    assert page.next_cursor == 150 and page.reads == []


@pytest.mark.parametrize(
    "payload",
    [
        {"reads": [READ], "next": 120034, "lastSeq": 120410, "hasMore": False},
        {"reads": [READ, READ], "next": 120035, "lastSeq": 120410, "hasMore": False},
        {
            "reads": [{**READ, "readAt": "2026-12-04T15:00:01"}],
            "next": 120035,
            "lastSeq": 120410,
            "hasMore": False,
        },
        {"reads": [], "next": 120034, "lastSeq": 120410, "hasMore": True},
        {"reads": [], "next": "120035", "lastSeq": 120410, "hasMore": False},
        {"reads": [], "next": 120035, "lastSeq": 120410, "hasMore": "false"},
        {
            "reads": [{**READ, "seq": 120035.5}],
            "next": 120036,
            "lastSeq": 120410,
            "hasMore": False,
        },
        {"reads": [READ], "next": 120035, "lastSeq": 120034, "hasMore": False},
    ],
)
def test_bad_pages_never_produce_a_new_cursor(payload):
    with pytest.raises(EgixError):
        parse_page(payload, 120034, "finish-box")


def test_unknown_fields_ignored_and_negative_utc_offset_normalized():
    page = parse_page(
        {
            "reads": [
                {**READ, "future": "ignored", "readAt": "2026-12-04T12:00:01.250-03:00"}
            ],
            "next": 120035,
            "lastSeq": 120035,
            "hasMore": False,
        },
        120034,
        "box",
    )
    assert page.reads[0]["timestamp"].endswith("15:00:01.250+00:00")
    assert page.reads[0]["raw_json"]["future"] == "ignored"


def test_unlisted_destinations_and_url_credentials_rejected(monkeypatch):
    monkeypatch.setenv("EGIX_ALLOWED_HOSTS", "allowed.example:443")
    for url in (
        "https://169.254.169.254",
        "https://other.example",
        "https://user:pass@allowed.example",
        "https://allowed.example/path",
    ):
        with pytest.raises(EgixError):
            validate_base_url(url)
