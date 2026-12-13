"""Build the strategic atlas: permanent, publicly documented places.

Pulls military bases, airports, ports and sea chokepoints from Wikidata
(CC0) and writes one atlas.json for the map:

    uv run python -m jocasta.atlas ../web/public/data

Only places with a coordinate on Wikidata and no end date are kept, so
closed bases drop out. Positions are rounded to two decimals (about 1 km).
Police and gendarmerie barracks, outposts and forward operating bases are
left out on purpose: they're either not strategic or not permanent.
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
    "sites": {
        "Q245016": "Military base",
        "Q695850": "Air base",
        "Q1324633": "Naval base",
        "Q6981985": "Naval air base",
        "Q331367": "Submarine base",
        "Q21193688": "Missile base",
        "Q7373622": "Air base",
        "Q2886620": "Military base",
        "Q136644356": "Military base",
    },
    "aviation": {
        "Q644371": "International airport",
    },
    "maritime": {
        "Q44782": "Port",
        "Q15310171": "Seaport",
        "Q3398676": "LNG import terminal",
        "Q111522266": "LNG export terminal",
    },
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
        for row in run(PLACES.format(types=values)):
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
