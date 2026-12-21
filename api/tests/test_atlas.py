import json

from jocasta.atlas import build, main, to_place

BASE = {
    "item": "http://www.wikidata.org/entity/Q1",
    "itemLabel": "Example Air Base",
    "type": "http://www.wikidata.org/entity/Q695850",
    "countryLabel": "Testland",
    "coord": "Point(45.678912 12.345678)",
}


def fake_run(sparql):
    if "Q695850" in sparql:
        # same item twice under two types, plus one without a usable label
        return [BASE, BASE, {**BASE, "item": ".../Q2", "itemLabel": "Q2"}]
    if "Q79883" in sparql:
        return [
            {
                "item": "http://www.wikidata.org/entity/Q79883",
                "itemLabel": "Strait of Hormuz",
                "coord": "Point(56.25 26.57)",
            }
        ]
    return []


def test_place_is_rounded_to_about_a_kilometre():
    place = to_place(BASE, "aviation", "Air base")
    assert (place["lat"], place["lon"]) == (12.35, 45.68)
    assert place["wikidata"] == "Q1"


def test_other_globes_and_unlabelled_items_are_skipped():
    assert (
        to_place({**BASE, "coord": "<http://x/Q405> Point(1 2)"}, "sites", "x") is None
    )
    assert to_place({**BASE, "itemLabel": "Q1"}, "sites", "x") is None


def test_build_dedupes_and_adds_chokepoints():
    places = build(fake_run)
    assert [(p["layer"], p["kind"]) for p in places] == [
        ("aviation", "Air base"),
        ("maritime", "Chokepoint"),
    ]


def test_main_writes_atlas(tmp_path, monkeypatch):
    monkeypatch.setattr("jocasta.atlas.query", fake_run)
    assert main([str(tmp_path)]) == 0
    assert len(json.loads((tmp_path / "atlas.json").read_text())) == 2


def test_energy_sites_skip_ones_that_are_not_running():
    seen = {}

    def run(sparql):
        if "Q134447" in sparql:
            seen["energy"] = sparql
            return [
                {
                    **BASE,
                    "item": "http://www.wikidata.org/entity/Q3",
                    "itemLabel": "Example Nuclear Plant",
                    "type": "http://www.wikidata.org/entity/Q134447",
                }
            ]
        if "Q695850" in sparql:
            seen["aviation"] = sparql
        return []

    places = build(run)
    assert [(p["layer"], p["kind"]) for p in places] == [
        ("energy", "Nuclear power plant")
    ]
    # decommissioned sites drop out of energy only, bases keep their query
    assert "wd:Q11639308" in seen["energy"]
    assert "P5817" not in seen["aviation"]
