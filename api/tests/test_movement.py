import json
from datetime import date, timedelta

import pytest

from jocasta.movement import CREDIT, fetch, main, summarise


def days(name, start, counts):
    return [
        {
            "date": f"{start + timedelta(days=i):%Y-%m-%d}",
            "portid": name.lower(),
            "portname": name,
            "n_total": n,
            "n_tanker": n // 2,
            "n_container": n // 4,
        }
        for i, n in enumerate(counts)
    ]


def test_last_week_is_compared_with_the_year():
    rows = days("Test Strait", date(2026, 1, 1), [10] * 93 + [20] * 7)
    point = summarise(rows)["chokepoints"][0]
    assert point["last"] == "2026-04-10"
    assert point["week"] == 20
    assert point["average"] == 10.7
    assert point["change"] == 87
    assert len(point["days"]) == 90


def test_only_the_last_year_counts():
    rows = days("Old Strait", date(2024, 1, 1), [1000] * 30 + [0] * 400 + [10] * 7)
    point = summarise(rows)["chokepoints"][0]
    assert point["average"] < 1


def test_busiest_first_and_credit():
    rows = days("Quiet", date(2026, 1, 1), [1] * 10) + days(
        "Busy", date(2026, 1, 1), [50] * 10
    )
    data = summarise(rows)
    assert [p["name"] for p in data["chokepoints"]] == ["Busy", "Quiet"]
    assert data["credit"] == CREDIT


def test_main_writes_movement(tmp_path, monkeypatch):
    rows = days("Test Strait", date(2026, 1, 1), [10] * 10)
    monkeypatch.setattr("jocasta.movement.fetch", lambda since: rows)
    assert main([str(tmp_path)]) == 0
    data = json.loads((tmp_path / "movement.json").read_text())
    assert data["chokepoints"][0]["name"] == "Test Strait"


class Reply:
    def __init__(self, body):
        self.body = json.dumps(body).encode()

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self, *args):
        return self.body


def test_busy_minute_is_retried(monkeypatch):
    replies = [
        {"error": {"code": 429, "message": "Too many requests"}},
        {"features": [{"attributes": {"portid": "a"}}]},
    ]
    monkeypatch.setattr(
        "jocasta.movement.urllib.request.urlopen",
        lambda url, timeout: Reply(replies.pop(0)),
    )
    waits = []
    assert fetch(date(2026, 1, 1), wait=waits.append) == [{"portid": "a"}]
    assert waits == [65]


def test_refused_query_is_an_error_not_an_empty_page(monkeypatch):
    monkeypatch.setattr(
        "jocasta.movement.urllib.request.urlopen",
        lambda url, timeout: Reply({"error": {"code": 400, "message": "bad"}}),
    )
    with pytest.raises(RuntimeError):
        fetch(date(2026, 1, 1), wait=lambda s: None)


def test_nothing_is_written_without_chokepoints(tmp_path, monkeypatch):
    monkeypatch.setattr("jocasta.movement.fetch", lambda since: [])
    with pytest.raises(SystemExit):
        main([str(tmp_path)])
    assert not (tmp_path / "movement.json").exists()
