import json
from datetime import UTC, datetime
from pathlib import Path

from jocasta.export import export, main
from jocasta.importers.ucdp import import_rows, read_rows
from jocasta.store import Store

SAMPLE = Path(__file__).parent / "data" / "ged_sample.csv"
NOW = datetime(2026, 11, 30, tzinfo=UTC)


def filled(tmp_path):
    store = Store(tmp_path / "x.db")
    with SAMPLE.open(newline="", encoding="utf-8") as lines:
        import_rows(store, read_rows(lines), NOW)
    return store


def test_export_writes_months_and_index(tmp_path):
    store = filled(tmp_path)
    index = export(store, tmp_path / "out")
    files = sorted(p.name for p in (tmp_path / "out").iterdir())
    assert "index.json" in files
    assert len(files) == 2 * len(index["months"]) + 1
    assert sum(index["months"].values()) == index["count"] == len(store.list_events())
    month, count = next(iter(index["months"].items()))
    rows = json.loads((tmp_path / "out" / f"events-{month}.json").read_text())
    assert len(rows) == count
    assert all(r["started_at"].startswith(month) for r in rows)
    assert {"event_id", "title", "place", "started_at"} <= rows[0].keys()
    assert [s["id"] for s in index["sources"]] == ["ucdp-ged"]
    detail = json.loads((tmp_path / "out" / f"evidence-{month}.json").read_text())
    first = detail[rows[0]["event_id"]]
    assert first["evidence"][0]["claim"]["source_id"] == "ucdp-ged"
    assert (
        first["evidence"][0]["link"]["claim_id"] == first["evidence"][0]["claim"]["id"]
    )
    assert "history" not in first


def test_empty_store_exports_empty_index(tmp_path):
    index = export(Store(tmp_path / "x.db"), tmp_path / "out")
    assert index == {
        "first": None,
        "last": None,
        "count": 0,
        "months": {},
        "sources": [],
    }


def test_main_reads_db_from_env(tmp_path, monkeypatch, capsys):
    filled(tmp_path).db.close()
    monkeypatch.setenv("JOCASTA_DB", str(tmp_path / "x.db"))
    assert main([str(tmp_path / "out")]) == 0
    assert "wrote" in capsys.readouterr().out
