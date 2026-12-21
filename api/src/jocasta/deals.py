"""Build the arms deals data for the Forces page from the SIPRI Arms
Transfers Database.

    uv run python -m jocasta.deals ../web/public/data --cache data/sipri

It takes the transfer register for the latest full year SIPRI has
published: every deal with an order or a delivery in that year. SIPRI
updates once a year, in March, so until then the year before is the latest.
Each year's register is cached, so SIPRI only gets asked when a new year
might be out. Only one year is kept, which stays well inside SIPRI's fair
use limit of less than a tenth of the database, and SIPRI's own comments
are left out.
"""

import argparse
import csv
import io
import json
import sys
import urllib.request
from base64 import b64decode
from collections import defaultdict
from datetime import date
from pathlib import Path

REGISTER = "https://atbackend.sipri.org/api/p/trades/trade-register-csv/"
CREDIT = (
    "Information from the Stockholm International Peace Research Institute"
    " (SIPRI), sipri.org"
)
HEADER = "Recipient,Supplier,"
TOP = 40


def fetch(year: int) -> str:
    body = {
        "filters": [
            {
                "field": "activePrograms",
                "oldField": "",
                "condition": "contains",
                "value1": year,
                "value2": year,
                "listData": [],
            },
            {
                "field": "opendeals",
                "oldField": "",
                "condition": "",
                "value1": "",
                "value2": "",
                "listData": [],
            },
        ],
        "logic": "AND",
    }
    request = urllib.request.Request(
        REGISTER,
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        # the register comes in the Windows Western encoding, not UTF-8
        return b64decode(json.load(response)["bytes"]).decode("cp1252", "replace")


def number(text: str) -> float | None:
    try:
        return float(text)
    except ValueError:
        return None


def parse(text: str) -> list[dict[str, object]]:
    """The register opens with a few lines of notes, the table starts at its header."""
    start = text.find(HEADER)
    if start < 0:
        return []
    rows = list(csv.reader(io.StringIO(text[start:])))[1:]
    deals = []
    for row in rows:
        if len(row) < 16:
            continue
        # comments sit between status and the three values; a stray comma
        # in them would shift the columns, so read the values from the end
        per_unit, total, delivered_tiv = (number(v) for v in row[-3:])
        deals.append(
            {
                "recipient": row[0],
                "supplier": row[1],
                "ordered": int(row[2]) if row[2].isdigit() else None,
                "number": int(row[4]) if row[4].isdigit() else None,
                "uncertain": "?" in (row[3], row[5], row[9]),
                "weapon": row[6],
                "kind": row[7],
                "delivered": int(row[8]) if row[8].isdigit() else 0,
                "status": row[11],
                "unit": per_unit,
                "tiv": total,
                "tiv_delivered": delivered_tiv or 0,
            }
        )
    return deals


def ranking(deals: list[dict[str, object]], side: str) -> list[dict[str, object]]:
    totals: dict[str, float] = defaultdict(float)
    counts: dict[str, int] = defaultdict(int)
    for deal in deals:
        name = str(deal[side])
        totals[name] += float(deal["tiv_delivered"])  # type: ignore[arg-type]
        counts[name] += 1
    ranked = sorted(totals, key=lambda n: (-totals[n], -counts[n], n))
    return [
        {"name": n, "tiv": round(totals[n], 1), "deals": counts[n]}
        for n in ranked[:TOP]
    ]


def summarise(year: int, deals: list[dict[str, object]]) -> dict[str, object]:
    # biggest deliveries first, then the biggest new orders
    deals = sorted(
        deals,
        key=lambda d: (
            -float(d["tiv_delivered"]),  # type: ignore[arg-type]
            -float(d["tiv"] or 0),  # type: ignore[arg-type]
            str(d["supplier"]),
        ),
    )
    return {
        "year": year,
        "credit": CREDIT,
        "deals": deals,
        "suppliers": ranking(deals, "supplier"),
        "recipients": ranking(deals, "recipient"),
    }


def published(deals: list[dict[str, object]]) -> bool:
    """A year SIPRI hasn't published yet still lists open deals, but no deliveries."""
    return any(d["delivered"] for d in deals)


def latest(
    cache: Path, today: date, fetcher=fetch
) -> tuple[int, list[dict[str, object]]]:
    """The newest year with data, from the cache when it's there."""
    cache.mkdir(parents=True, exist_ok=True)
    for year in (today.year - 1, today.year - 2):
        saved = cache / f"register-{year}.csv"
        if saved.exists():
            deals = parse(saved.read_text(encoding="utf-8"))
            if published(deals):
                return year, deals
        try:
            text = fetcher(year)
        except OSError as error:
            print(f"SIPRI {year}: {error}", file=sys.stderr)
            continue
        deals = parse(text)
        if published(deals):
            saved.write_text(text, encoding="utf-8")
            return year, deals
    raise SystemExit("no SIPRI register found")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build arms deals data")
    parser.add_argument("out", type=Path, help="folder to write deals.json into")
    parser.add_argument("--cache", type=Path, default=Path("data/sipri"))
    args = parser.parse_args(argv)

    year, deals = latest(args.cache, date.today())
    data = summarise(year, deals)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "deals.json").write_text(
        json.dumps(data, separators=(",", ":")), encoding="utf-8"
    )
    print(f"wrote {len(deals)} deals for {year} to {args.out / 'deals.json'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
