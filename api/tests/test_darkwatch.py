import json

from jocasta.darkwatch import km, run, slim, step

NOW = 1_800_000_000.0


def plane(lat=30.0, lon=40.0, alt=30000, gs=450, nic=8, seen=NOW):
    return {
        "lat": lat,
        "lon": lon,
        "alt": alt,
        "gs": gs,
        "track": 90,
        "type": "K35R",
        "desc": "Tanker",
        "callsign": "TEST01",
        "nic": nic,
        "seen": seen,
    }


def lookup_with(others):
    return lambda path: {"ac": [{}] * others}


def no_sleep(monkeypatch):
    monkeypatch.setattr("jocasta.darkwatch.time.sleep", lambda s: None)


def test_flying_aircraft_vanishing_under_coverage_goes_dark(monkeypatch):
    no_sleep(monkeypatch)
    state = {"aircraft": {"abc": plane(seen=NOW - 900)}}
    events = step(state, {}, NOW, lookup_with(5))
    assert [e["kind"] for e in events] == ["dark"]
    assert state["aircraft"]["abc"]["dark"]


def test_out_of_coverage_is_not_dark(monkeypatch):
    no_sleep(monkeypatch)
    state = {"aircraft": {"abc": plane(seen=NOW - 900)}}
    assert step(state, {}, NOW, lookup_with(0)) == []
    assert state["aircraft"]["abc"]["lost"]


def test_landing_aircraft_is_just_forgotten(monkeypatch):
    no_sleep(monkeypatch)
    state = {"aircraft": {"abc": plane(alt=800, gs=140, seen=NOW - 900)}}
    assert step(state, {}, NOW, lookup_with(5)) == []
    assert "abc" not in state["aircraft"]


def test_coming_back_reports_gap_and_flags_impossible_jumps():
    gone = {**plane(seen=NOW - 3600), "dark": True}
    state = {"aircraft": {"abc": gone}}
    far = plane(lat=60.0, lon=40.0, seen=NOW)
    events = step(state, {"abc": far}, NOW, lookup_with(5))
    assert events[0]["kind"] == "back"
    assert events[0]["gap_min"] == 60
    assert events[0]["moved_km"] > 3000
    assert events[0]["jump"] is True


def test_gps_drop_mid_flight_counts_once():
    state = {"aircraft": {"abc": plane(nic=8, seen=NOW - 900)}}
    events = step(state, {"abc": plane(nic=0)}, NOW, lookup_with(5))
    assert [e["kind"] for e in events] == ["gps"]
    assert step(state, {"abc": plane(nic=0)}, NOW + 900, lookup_with(5)) == []


def test_always_zero_transponder_is_ignored():
    state = {"aircraft": {"abc": plane(nic=0, seen=NOW - 900)}}
    assert step(state, {"abc": plane(nic=0)}, NOW, lookup_with(5)) == []


def test_slim_skips_no_position_and_feed_rounds(tmp_path):
    assert slim({"hex": "x"}, NOW) is None
    raw = {
        "hex": "abc",
        "lat": 30.123,
        "lon": 40.987,
        "alt_baro": 30000,
        "gs": 400,
        "t": "K35R",
        "desc": "Tanker",
        "flight": "TEST01 ",
        "r": "12-3456",
        "nic": 8,
    }
    run(tmp_path, fetcher=lambda path: {"ac": [raw]})
    state = json.loads((tmp_path / "state.json").read_text())
    feed = json.loads((tmp_path / "darkwatch.json").read_text())
    assert feed["watching"] == 1
    assert "12-3456" not in (tmp_path / "darkwatch.json").read_text()
    assert state["aircraft"]["abc"]["callsign"] == "TEST01"
    assert feed["jamming"] == []


def test_events_carry_the_address_country(monkeypatch):
    no_sleep(monkeypatch)
    state = {
        "aircraft": {"ae1234": {**plane(seen=NOW - 900), "country": "United States"}}
    }
    events = step(state, {}, NOW, lookup_with(5))
    assert events[0]["country"] == "United States"
    assert (
        slim({"hex": "43c123", "lat": 1, "lon": 2}, NOW)["country"] == "United Kingdom"
    )


def test_km():
    assert round(km({"lat": 0, "lon": 0}, {"lat": 0, "lon": 1})) == 111
