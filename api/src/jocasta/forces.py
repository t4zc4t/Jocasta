"""Build the Forces page data: military size and spending per country,
plus nuclear arsenals.

    uv run python -m jocasta.forces ../web/public/data

Personnel and spending come from the World Bank's World Development
Indicators (CC BY 4.0), latest year each country has. Nuclear numbers come
from nuclear.toml next to this file, which says where they're from.
"""

import argparse
import json
import sys
import tomllib
import urllib.request
from pathlib import Path

API = "https://api.worldbank.org/v2/country/all/indicator/{}?format=json&mrnev=1&per_page=400"
COUNTRIES = "https://api.worldbank.org/v2/country?format=json&per_page=400"

# our name -> World Bank indicator
INDICATORS = {
    "personnel": "MS.MIL.TOTL.P1",
    "spending": "MS.MIL.XPND.CD",
    "share_gdp": "MS.MIL.XPND.GD.ZS",
    "share_budget": "MS.MIL.XPND.ZS",
}


# World Bank's formal names read oddly in a table
SHORT_NAMES = {
    "Russian Federation": "Russia",
    "Korea, Rep.": "South Korea",
    "Korea, Dem. People's Rep.": "North Korea",
    "Iran, Islamic Rep.": "Iran",
    "Egypt, Arab Rep.": "Egypt",
    "Syrian Arab Republic": "Syria",
    "Venezuela, RB": "Venezuela",
    "Yemen, Rep.": "Yemen",
    "Lao PDR": "Laos",
    "Kyrgyz Republic": "Kyrgyzstan",
    "Slovak Republic": "Slovakia",
    "Congo, Dem. Rep.": "DR Congo",
    "Congo, Rep.": "Congo",
    "Gambia, The": "Gambia",
    "Bahamas, The": "Bahamas",
    "Hong Kong SAR, China": "Hong Kong",
}


def get(url: str) -> list[dict]:
    with urllib.request.urlopen(url, timeout=60) as response:
        body = json.load(response)
    return body[1] if len(body) > 1 and body[1] else []


def nuclear() -> dict[str, dict]:
    text = (Path(__file__).parent / "nuclear.toml").read_text(encoding="utf-8")
    return {c["iso3"]: c for c in tomllib.loads(text)["country"]}


def build(fetch=None) -> dict[str, object]:
    fetch = fetch or get
    # regions and income groups come back as "Aggregates", only keep states
    names = {
        c["id"]: SHORT_NAMES.get(c["name"], c["name"])
        for c in fetch(COUNTRIES)
        if c["region"]["value"] != "Aggregates"
    }
    rows: dict[str, dict[str, object]] = {}
    for key, code in INDICATORS.items():
        for item in fetch(API.format(code)):
            iso3 = item["countryiso3code"]
            if iso3 not in names or item["value"] is None:
                continue
            row = rows.setdefault(iso3, {"iso3": iso3, "name": names[iso3]})
            row[key] = round(item["value"], 2)
            row[f"{key}_year"] = int(item["date"])

    arsenals = nuclear()
    for iso3, arsenal in arsenals.items():
        row = rows.setdefault(iso3, {"iso3": iso3, "name": arsenal["name"]})
        row["nuclear"] = {k: v for k, v in arsenal.items() if k not in ("iso3", "name")}

    countries = sorted(rows.values(), key=lambda r: -float(r.get("spending") or 0))
    return {"countries": countries, "nuclear_year": 2026}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build the forces data")
    parser.add_argument("out", type=Path, help="folder to write forces.json into")
    args = parser.parse_args(argv)

    data = build()
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "forces.json").write_text(
        json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8"
    )
    print(f"wrote {len(data['countries'])} countries to {args.out / 'forces.json'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
