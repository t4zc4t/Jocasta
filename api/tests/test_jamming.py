from jocasta import jamming
from jocasta.icao import country

NOW = 1_800_000_000.0


def ac(hex_id, lat=33.2, lon=35.6, nacp=10, alt=30000, **extra):
    return {
        "hex": hex_id,
        "lat": lat,
        "lon": lon,
        "nac_p": nacp,
        "alt_baro": alt,
        **extra,
    }


def test_icao_blocks_pick_the_smallest_match():
    assert country("ae1234") == "United States"
    assert country("3c6444") == "Germany"
    assert country("789123") == "Hong Kong"
    assert country("780123") == "China"
    assert country("~ae1234") == "United States"
    assert country("zzz") == ""


def test_tally_counts_each_aircraft_once_and_skips_ground():
    state = {}
    crowd = [
        ac("a"),
        ac("a"),
        ac("b", nacp=3),
        ac("c", alt="ground"),
        ac("e", alt=4000, nacp=0),
        ac("d", nacp=None),
    ]
    jamming.tally(state, crowd, NOW)
    assert jamming.totals(state) == {"33,35": (2, 1)}


def test_zones_need_enough_reports_and_use_gpsjam_bands():
    state = {}
    jamming.tally(
        state,
        [ac(f"g{i}") for i in range(18)] + [ac("x", nacp=0), ac("y", nacp=0)],
        NOW,
    )
    jamming.tally(
        state, [ac(f"q{i}", lat=10.5, lon=10.5, nacp=0) for i in range(3)], NOW
    )
    zones = jamming.zones(state)
    assert [(z["lat"], z["lon"], z["level"]) for z in zones] == [(33, 35, "high")]
    assert zones[0]["share"] == 0.1


def test_military_flagged_aircraft_are_left_out():
    state = {}
    jamming.tally(state, [ac("m", nacp=0, dbFlags=1), ac("n", dbFlags=0)], NOW)
    assert jamming.totals(state) == {"33,35": (1, 0)}


def test_old_hours_drop_out():
    state = {}
    jamming.tally(state, [ac("a", nacp=0)], NOW - 30 * 3600)
    jamming.prune(state, NOW)
    assert state["jam"] == {}


def test_pick_prefers_lost_fixes_and_skips_neighbours():
    military = [
        ac("m1", lat=56.1, lon=20.1, gpsOkBefore=NOW - 60),
        ac("m2", lat=56.9, lon=21.2, gpsOkBefore=NOW - 60),
        ac("m3", lat=40.0, lon=-75.0),
    ]
    chosen = jamming.pick({}, military, [])
    assert chosen[0] in ("56,20", "56,21")
    assert len([c for c in chosen if c.startswith("56,")]) == 1
    assert "40,-75" in chosen


def test_sample_tallies_lookups(monkeypatch):
    monkeypatch.setattr("jocasta.jamming.time.sleep", lambda s: None)
    state = {}
    seen = []

    def lookup(path):
        seen.append(path)
        return {"ac": [ac("a", nacp=2), ac("b")]}

    assert jamming.sample(state, ["33,35"], lookup, NOW) == 2
    assert seen == ["/v3/lat/33.5/lon/35.5/dist/250"]
    assert jamming.totals(state)["33,35"] == (2, 1)


def test_one_poor_fix_is_not_a_zone():
    state = {}
    jamming.tally(state, [ac(f"g{i}") for i in range(29)] + [ac("x", nacp=0)], NOW)
    assert jamming.zones(state) == []


def test_pick_takes_turns_on_known_areas():
    state = {}
    busy = [ac(f"m{i}", lat=-40.0 + i * 5, lon=-60.0 + i * 5) for i in range(4)]
    for i, key in enumerate(["0,-160", "10,-150", "20,-140", "-10,-170"]):
        state.setdefault("jam", {})[key] = {f"p{i}": [0, 1]}
    first = jamming.pick(state, busy, [])
    second = jamming.pick(state, busy, [])
    assert first[4:6] == jamming.KNOWN_AREAS[:2]
    assert second[4:6] == jamming.KNOWN_AREAS[2:4]
