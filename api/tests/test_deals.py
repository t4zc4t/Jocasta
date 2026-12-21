import io
import json
from datetime import date

import pytest

from jocasta import deals

NOTES = """Transfers of major conventional arms from All countries  to All countries .
A '?' in a column indicates uncertain data.
Source: SIPRI Arms Transfers Database (c) SIPRI.
"""
HEADER = (
    "Recipient,Supplier,Year of order, ,Number ordered, ,Weapon designation,"
    "Weapon description,Deliveries in the Year Range, ,Year(s) of delivery,"
    "status,Comments,SIPRI TIV per unit,SIPRI TIV for total order,"
    "SIPRI TIV of delivered weapons"
)
ROWS = [
    "Albania,France,2025,,1,,Ground Master-400,air-search radar,,,,New,"
    "Delivery planned 2026,13,13,0",
    "Albania,United States,2022,,50,?,FGM-148 Javelin,anti-tank missile,25,?,2025,"
    "New,Part of deal,0.03,1.5,0.75",
    "Viet Nam,United States,2022,?,1,,Hamilton,patrol ship,1,,2025,Second hand,"
    "Second-hand; aid,54,54,54",
]


def register(rows=ROWS):
    return NOTES + HEADER + "\n" + "\n".join(rows) + "\n"


def test_parse_skips_the_notes_and_keeps_no_comments():
    found = deals.parse(register())
    assert len(found) == 3
    javelin = found[1]
    assert javelin["supplier"] == "United States"
    assert javelin["number"] == 50
    assert javelin["delivered"] == 25
    assert javelin["uncertain"] is True
    assert javelin["tiv_delivered"] == 0.75
    assert "comments" not in javelin
    assert found[0]["delivered"] == 0


def test_summary_ranks_by_what_was_delivered():
    data = deals.summarise(2025, deals.parse(register()))
    assert data["year"] == 2025
    assert data["credit"] == deals.CREDIT
    assert data["deals"][0]["weapon"] == "Hamilton"
    assert data["suppliers"][0] == {"name": "United States", "tiv": 54.8, "deals": 2}
    assert [r["name"] for r in data["recipients"]] == ["Viet Nam", "Albania"]


def test_unpublished_year_falls_back_and_cache_is_used(tmp_path):
    asked = []

    def fetcher(year):
        asked.append(year)
        if year == 2026:
            # open deals only, nothing delivered yet
            return register(ROWS[:1])
        return register()

    year, found = deals.latest(tmp_path, date(2027, 2, 1), fetcher)
    assert year == 2025
    assert asked == [2026, 2025]
    assert not (tmp_path / "register-2026.csv").exists()

    asked.clear()
    year, _ = deals.latest(tmp_path, date(2027, 2, 1), fetcher)
    assert year == 2025
    assert asked == [2026]


def test_nothing_found_stops_the_job(tmp_path):
    def fetcher(year):
        raise OSError("down")

    with pytest.raises(SystemExit):
        deals.latest(tmp_path, date(2027, 2, 1), fetcher)


def test_main_writes_deals(tmp_path, monkeypatch):
    monkeypatch.setattr(deals, "fetch", lambda year: register())
    monkeypatch.setattr(
        deals,
        "latest",
        lambda cache, today, fetcher=None: (2025, deals.parse(register())),
    )
    assert deals.main([str(tmp_path / "out"), "--cache", str(tmp_path / "c")]) == 0
    data = json.loads((tmp_path / "out" / "deals.json").read_text())
    assert data["year"] == 2025
    assert len(data["deals"]) == 3


def test_fetch_reads_the_windows_encoding(monkeypatch):
    from base64 import b64encode

    text = register(
        ["Chile,Spain,2024,,1,,C-295,transport aircraft ±,1,,2025,New,x,5,5,5"]
    )
    payload = json.dumps({"bytes": b64encode(text.encode("cp1252")).decode()})

    class Reply(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

    monkeypatch.setattr(
        deals.urllib.request, "urlopen", lambda *a, **k: Reply(payload.encode())
    )
    found = deals.parse(deals.fetch(2025))
    assert found[0]["kind"] == "transport aircraft ±"
