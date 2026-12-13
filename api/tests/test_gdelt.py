import zipfile
from datetime import UTC, datetime
from pathlib import Path

from jocasta.claim import Relation
from jocasta.event import Category, Confidence, PlacePrecision
from jocasta.importers.gdelt import (
    cached,
    import_rows,
    main,
    open_lines,
    read_rows,
    to_records,
)
from jocasta.store import Store

SAMPLE = Path(__file__).parent / "data" / "gdelt_sample.CSV"
NOW = datetime(2026, 12, 13, tzinfo=UTC)


def rows():
    return list(read_rows(open_lines(SAMPLE)))


def test_only_recent_events_on_the_ground_with_a_place_are_kept():
    assert [r[0] for r in rows()] == ["1001", "1002", "1006"]


def test_row_becomes_an_unverified_mention():
    event, claim, link = to_records(rows()[0], NOW)
    assert event.title == "Fighting reported in Example City, Testland"
    assert event.category is Category.CONFLICT
    assert event.confidence is Confidence.UNVERIFIED
    assert event.place.precision is PlacePrecision.CITY
    assert (event.place.lat, event.place.lon) == (12.3, 45.7)
    assert claim.source_id == "gdelt"
    assert str(claim.url) == "https://example.org/news/1"
    assert link.relation is Relation.MENTIONS


def test_protest_and_broken_url():
    event, claim, _ = to_records(rows()[1], NOW)
    assert event.category is Category.PROTEST
    assert event.place.precision is PlacePrecision.COUNTRY
    assert claim.url is None


def test_slot_time_never_runs_ahead_of_retrieval():
    early = datetime(2026, 12, 12, 10, tzinfo=UTC)
    _, claim, _ = to_records(rows()[0], early)
    assert claim.published_at == early


def test_reports_of_the_same_incident_become_one_event():
    first, _, _ = to_records(rows()[0], NOW)
    again, claim, link = to_records(rows()[2], NOW)
    assert again.event_id == first.event_id
    assert link.event_id == first.event_id and link.claim_id == claim.id


def test_import_twice_adds_nothing_new():
    with Store() as store:
        assert import_rows(store, rows(), NOW) == (2, 1, 0)
        assert import_rows(store, rows(), NOW) == (0, 0, 3)
        event_id = to_records(rows()[0], NOW)[0].event_id
        assert len(store.links_for(event_id)) == 2
        assert [s.id for s in store.list_sources(in_use=True)] == ["gdelt"]


def test_main_reads_local_zip(tmp_path, monkeypatch, capsys):
    packed = tmp_path / "20261212101500.export.CSV.zip"
    with zipfile.ZipFile(packed, "w") as archive:
        archive.write(SAMPLE, "20261212101500.export.CSV")
    monkeypatch.setenv("JOCASTA_DB", str(tmp_path / "x.db"))
    assert main([str(packed)]) == 0
    assert "added 2 events, merged 1" in capsys.readouterr().out


def test_cached_keeps_recent_files_and_drops_old(tmp_path):
    for name in ["20261201000000", "20261212000000", "20261212001500"]:
        (tmp_path / f"{name}.export.CSV.zip").write_bytes(b"")
    kept = cached(tmp_path, 7, now=NOW)
    assert [p.name[:14] for p in kept] == ["20261212000000", "20261212001500"]
    assert not (tmp_path / "20261201000000.export.CSV.zip").exists()
