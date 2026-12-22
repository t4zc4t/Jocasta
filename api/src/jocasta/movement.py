"""Build the Movement page data: daily ship transits through sea chokepoints.

Counts come from IMF PortWatch (satellite AIS, all ships over a size
threshold), not from tracking any single ship. Run with a folder:

    uv run python -m jocasta.movement ../web/public/data

For each chokepoint it keeps the last 90 days, the average day over the
past year and how the last 7 days compare to it. PortWatch runs about a
week behind, so the newest day is never today. PortWatch shares a request
limit between everyone who uses it, so a busy minute gets a retry, and a run
that still gets nothing writes nothing, so the last copy stays.
"""

import argparse
import json
import sys
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

FEED = (
    "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/ArcGIS/rest/services/"
    "Daily_Chokepoints_Data/FeatureServer/0/query"
)
CREDIT = "Sources: UN Global Platform; IMF PortWatch (portwatch.imf.org)"
FIELDS = ["date", "portid", "portname", "n_total", "n_tanker", "n_container"]
PAGE = 5000
SHOWN = 90
YEAR = 365
# PortWatch's limit resets every minute
TRIES = 3
WAIT = 65


def _page(url: str, wait=time.sleep) -> list[dict[str, object]]:
    for attempt in range(TRIES):
        with urllib.request.urlopen(url, timeout=60) as response:
            body = json.load(response)
        if "error" not in body:
            return [f["attributes"] for f in body.get("features", [])]
        if body["error"].get("code") != 429 or attempt == TRIES - 1:
            raise RuntimeError(f"PortWatch refused the query: {body['error']}")
        wait(WAIT)
    return []


def fetch(since: date, wait=time.sleep) -> list[dict[str, object]]:
    rows: list[dict[str, object]] = []
    while True:
        query = urllib.parse.urlencode(
            {
                "where": f"date >= '{since:%Y-%m-%d}'",
                "outFields": ",".join(FIELDS),
                "orderByFields": "ObjectId",
                "resultOffset": len(rows),
                "resultRecordCount": PAGE,
                "f": "json",
            }
        )
        page = _page(f"{FEED}?{query}", wait)
        rows += page
        if len(page) < PAGE:
            return rows


def summarise(rows: list[dict[str, object]]) -> dict[str, object]:
    by_point: dict[str, list[dict[str, object]]] = defaultdict(list)
    for row in rows:
        by_point[str(row["portid"])].append(row)

    points = []
    for days in by_point.values():
        days.sort(key=lambda r: str(r["date"]))
        last = date.fromisoformat(str(days[-1]["date"])[:10])
        year = [
            r
            for r in days
            if last - date.fromisoformat(str(r["date"])[:10]) < timedelta(days=YEAR)
        ]
        week = year[-7:]
        average = sum(int(r["n_total"]) for r in year) / len(year)
        recent = sum(int(r["n_total"]) for r in week) / len(week)
        points.append(
            {
                "name": str(days[-1]["portname"]),
                "last": f"{last:%Y-%m-%d}",
                "average": round(average, 1),
                "week": round(recent, 1),
                "change": round((recent - average) / average * 100)
                if average
                else None,
                "tankers": round(sum(int(r["n_tanker"]) for r in week) / len(week), 1),
                "containers": round(
                    sum(int(r["n_container"]) for r in week) / len(week), 1
                ),
                "days": [int(r["n_total"]) for r in year[-SHOWN:]],
            }
        )
    # busiest first, that's where a change matters most
    points.sort(key=lambda p: p["average"], reverse=True)
    return {"credit": CREDIT, "chokepoints": points}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build chokepoint traffic data")
    parser.add_argument("out", type=Path, help="folder to write movement.json into")
    args = parser.parse_args(argv)

    data = summarise(fetch(date.today() - timedelta(days=YEAR + 14)))
    if not data["chokepoints"]:
        raise SystemExit("PortWatch sent no chokepoints, nothing written")
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "movement.json").write_text(
        json.dumps(data, separators=(",", ":")), encoding="utf-8"
    )
    print(
        f"wrote {len(data['chokepoints'])} chokepoints to {args.out / 'movement.json'}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
