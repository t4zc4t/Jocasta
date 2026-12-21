"""Build the strategic atlas: permanent, publicly documented places.

Pulls military bases, sea chokepoints and energy sites from Wikidata (CC0)
and writes one atlas.json for the map, civil airports and ports stay out:

    uv run python -m jocasta.atlas ../web/public/data

Only places with a coordinate on Wikidata and no end date are kept, so
closed bases drop out. Positions are rounded to two decimals (about 1 km).
Police and gendarmerie barracks, outposts, forward operating bases and
listening stations are left out on purpose: they're either not military
estate, not permanent, or too sensitive to map. Energy sites also drop out
when Wikidata says they aren't running (closed, planned, cancelled or still
being built).
"""

import argparse
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ENDPOINT = "https://query.wikidata.org/sparql"
AGENT = "JocastaAtlas/0.1 (https://github.com/t4zc4t/Jocasta)"

# layer on the map -> Wikidata classes that belong on it
LAYERS = {
    # air bases and other fixed points of air power
    "aviation": {
        "Q695850": "Air base",
        "Q7373622": "Air base",
        "Q1428515": "Air base",
        "Q130008763": "Air base",
        "Q92547605": "Air base",
        "Q1593547": "Army airfield",
        "Q6981985": "Naval air base",
        "Q71754457": "Naval air station",
        "Q129004351": "Naval air station",
        "Q6886923": "Naval air station",
        "Q133288241": "Military radar station",
    },
    # naval bases and the yards that build and repair navy ships
    "maritime": {
        "Q1324633": "Naval base",
        "Q141816817": "Naval base",
        "Q7619063": "Naval base",
        "Q55624858": "Naval station",
        "Q11637431": "Military port",
        "Q331367": "Submarine base",
        "Q452020": "Submarine pen",
        "Q1745026": "Naval arsenal",
        "Q4057902": "Naval dockyard",
        "Q7374547": "Naval dockyard",
    },
    # army bases and the rest of the fixed military estate
    "sites": {
        "Q245016": "Military base",
        "Q18691599": "Military installation",
        "Q2886620": "Military base",
        "Q136644356": "Military base",
        "Q85881832": "Military base",
        "Q141804315": "Military headquarters",
        "Q136558797": "Army base",
        "Q131263": "Barracks",
        "Q88556": "Garrison",
        "Q1198413": "Military camp",
        "Q5034013": "Cantonment",
        "Q2543279": "Cantonment",
        "Q21193688": "Missile base",
    },
    # power and fuel sites that are running now
    "energy": {
        "Q134447": "Nuclear power plant",
        "Q97377955": "Nuclear power plant",
        "Q4072211": "Nuclear power plant",
        "Q15709854": "LNG terminal",
        "Q3398676": "LNG terminal",
        "Q111522266": "LNG terminal",
        "Q30970384": "LNG terminal",
        "Q12353044": "Oil refinery",
        "Q1357601": "Offshore wind farm",
        "Q50688182": "Offshore wind farm",
    },
}

# states of use that mean a site isn't running
NOT_RUNNING = [
    "Q11639308",  # decommissioned
    "Q1938123",  # being decommissioned
    "Q811683",  # proposed
    "Q170584",  # project
    "Q87772960",  # postponed
    "Q30108381",  # cancelled
    "Q12377751",  # under construction
    "Q56651571",  # out of service
    "Q104664889",  # permanently closed
    "Q56556915",  # demolished or destroyed
]

# extra filters for layers that need them
_STOPPED = " ".join(f"wd:{q}" for q in NOT_RUNNING)
LAYER_FILTERS = {
    "energy": (
        "FILTER NOT EXISTS { ?item wdt:P5817 ?state. "
        f"VALUES ?state {{ {_STOPPED} }} }}"
    ),
}

# sea lanes that a lot of the world's trade squeezes through
CHOKEPOINTS = [
    "Q79883",  # Strait of Hormuz
    "Q48359",  # Strait of Malacca
    "Q83318",  # Bab-el-Mandeb
    "Q899",  # Suez Canal
    "Q7350",  # Panama Canal
    "Q35958",  # Bosporus
    "Q6514",  # Dardanelles
    "Q36124",  # Strait of Gibraltar
    "Q127031",  # Taiwan Strait
    "Q816210",  # Danish straits
    "Q159898",  # Strait of Dover
    "Q192790",  # Sunda Strait
    "Q745025",  # Lombok Strait
    "Q52052",  # Korea Strait
    "Q4092",  # Cape of Good Hope
]

PLACES = """
SELECT ?item ?itemLabel ?type ?countryLabel ?coord WHERE {{
  VALUES ?type {{ {types} }}
  ?item wdt:P31 ?type; wdt:P625 ?coord.
  FILTER NOT EXISTS {{ ?item wdt:P576 ?closed }}
  FILTER NOT EXISTS {{ ?item wdt:P582 ?ended }}
  {extra}
  OPTIONAL {{ ?item wdt:P17 ?country }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". }}
}}
"""

STRAITS = """
SELECT ?item ?itemLabel ?coord WHERE {{
  VALUES ?item {{ {items} }}
  ?item wdt:P625 ?coord.
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". }}
}}
"""


def query(sparql: str) -> list[dict[str, str]]:
    url = ENDPOINT + "?" + urllib.parse.urlencode({"query": sparql})
    request = urllib.request.Request(
        url,
        headers={"Accept": "application/sparql-results+json", "User-Agent": AGENT},
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        body = json.load(response)
    return [
        {k: v["value"] for k, v in row.items()} for row in body["results"]["bindings"]
    ]


def _qid(uri: str) -> str:
    return uri.rsplit("/", 1)[-1]


def _point(wkt: str) -> tuple[float, float] | None:
    # "Point(lon lat)", anything else (other globes, odd values) is skipped
    if not wkt.startswith("Point(") or "<" in wkt:
        return None
    lon, lat = wkt[6:-1].split()
    return round(float(lat), 2), round(float(lon), 2)


def to_place(row: dict[str, str], layer: str, kind: str) -> dict[str, object] | None:
    point = _point(row["coord"])
    name = row.get("itemLabel", "")
    qid = _qid(row["item"])
    # unlabelled items come back with their id as the label
    if point is None or not name or name == qid:
        return None
    return {
        "layer": layer,
        "kind": kind,
        "name": name[:120],
        "country": row.get("countryLabel", ""),
        "lat": point[0],
        "lon": point[1],
        "wikidata": qid,
    }


def build(run=None) -> list[dict[str, object]]:
    run = run or query
    places: dict[str, dict[str, object]] = {}
    for layer, types in LAYERS.items():
        values = " ".join(f"wd:{t}" for t in types)
        extra = LAYER_FILTERS.get(layer, "")
        for row in run(PLACES.format(types=values, extra=extra)):
            place = to_place(row, layer, types[_qid(row["type"])])
            # an item with two matching types only goes on the map once
            if place and place["wikidata"] not in places:
                places[str(place["wikidata"])] = place
    values = " ".join(f"wd:{q}" for q in CHOKEPOINTS)
    for row in run(STRAITS.format(items=values)):
        place = to_place(row, "maritime", "Chokepoint")
        if place:
            places[str(place["wikidata"])] = place
    return sorted(places.values(), key=lambda p: (p["layer"], p["name"]))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build the strategic atlas")
    parser.add_argument("out", type=Path, help="folder to write atlas.json into")
    args = parser.parse_args(argv)

    places = build()
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "atlas.json").write_text(
        json.dumps(places, separators=(",", ":"), ensure_ascii=False),
        encoding="utf-8",
    )
    print(f"wrote {len(places)} places to {args.out / 'atlas.json'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
