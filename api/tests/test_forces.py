import json

from jocasta.forces import COUNTRIES, build, main, nuclear

PLACES = [
    {"id": "TST", "name": "Testland", "region": {"value": "Test Region"}},
    {"id": "IND", "name": "India", "region": {"value": "South Asia"}},
    {"id": "WLD", "name": "World", "region": {"value": "Aggregates"}},
]


def fake_fetch(url):
    if url == COUNTRIES:
        return PLACES
    if "MS.MIL.XPND.CD" in url:
        return [
            {"countryiso3code": "TST", "date": "2025", "value": 5.0},
            {"countryiso3code": "IND", "date": "2025", "value": 9.0},
            {"countryiso3code": "WLD", "date": "2025", "value": 99.0},
        ]
    if "MS.MIL.TOTL.P1" in url:
        return [{"countryiso3code": "TST", "date": "2020", "value": None}]
    return []


def test_nuclear_numbers_add_up():
    arsenals = nuclear()
    assert len(arsenals) == 9
    for a in arsenals.values():
        assert a["deployed"] + a["reserve"] <= a["stockpile"] + 15
        assert a["stockpile"] <= a["total"]
        assert set(a["delivery"]) <= {"land", "sea", "air"}


def test_build_skips_aggregates_and_empty_values():
    data = build(fake_fetch)
    by_iso = {c["iso3"]: c for c in data["countries"]}
    assert "WLD" not in by_iso
    assert "personnel" not in by_iso["TST"]
    assert by_iso["TST"]["spending_year"] == 2025


def test_biggest_spender_first_and_nuclear_attached():
    countries = build(fake_fetch)["countries"]
    assert countries[0]["iso3"] == "IND"
    assert countries[0]["nuclear"]["first_test"] == 1974
    # nuclear states without a spending figure still show up
    assert any(c["iso3"] == "PRK" for c in countries)


def test_main_writes_forces(tmp_path, monkeypatch):
    monkeypatch.setattr("jocasta.forces.get", fake_fetch)
    assert main([str(tmp_path)]) == 0
    assert json.loads((tmp_path / "forces.json").read_text())["nuclear_year"] == 2026
