"""Import recent conflict and protest events from GDELT 2.0.

GDELT publishes a new events file every 15 minutes. This fetches the last
few of them (one hour by default) and keeps only the rows this project
looks at:

    uv run python -m jocasta.importers.gdelt --files 4

Files already downloaded are kept in data/gdelt/ and not fetched again.
Local files can be passed instead, zipped or not:

    uv run python -m jocasta.importers.gdelt data/gdelt/20261213134500.export.CSV.zip

GDELT is coded by machine from news articles, so a row is a lead, not a
confirmed event. Every event comes in as unverified and its claims only
"mention" it. The same incident often shows up as several rows, so rows
with the same day, place (after rounding) and kind of event become one
event with a claim for each report.

Actor names are left out on purpose, they can be private people. Positions
are rounded to one decimal (about 11 km), same as UCDP.
"""

import argparse
import csv
import io
import os
import sys
import urllib.request
import zipfile
from collections.abc import Iterable, Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID, uuid5

from pydantic import ValidationError

from ..claim import Claim, EvidenceLink, Relation
from ..event import Category, Confidence, Event, Place, PlacePrecision, TimePrecision
from ..registry import register_sources
from ..store import Store

SOURCE_ID = "gdelt"
VERSION = "2.0"
NAMESPACE = UUID("0c7e3a52-91d4-4f3b-8d6e-67646c6c7432")
FEED = "https://data.gdeltproject.org/gdeltv2/"
STEP = timedelta(minutes=15)
# rows dated long before the article are old events being mentioned again
MAX_AGE = timedelta(days=30)

# CAMEO root codes worth a map point. The rest is talk, posture or
# diplomacy, which floods the feed without being an event on the ground.
ROOTS = {
    "14": ("Protest", Category.PROTEST),
    "18": ("Assault", Category.CONFLICT),
    "19": ("Fighting", Category.CONFLICT),
    "20": ("Mass violence", Category.CONFLICT),
}

# ActionGeo_Type: 1 country, 2 US state, 3 US city, 4 world city, 5 world state
PLACE_PRECISION = {
    "1": PlacePrecision.COUNTRY,
    "2": PlacePrecision.REGION,
    "3": PlacePrecision.CITY,
    "4": PlacePrecision.CITY,
    "5": PlacePrecision.REGION,
}

# column numbers in the 61 column events file, it has no header row
ID, DAY, ROOT, CODE = 0, 1, 28, 26
SOURCES, ARTICLES = 32, 33
GEO_TYPE, GEO_NAME, LAT, LON = 51, 52, 56, 57
ADDED, URL = 59, 60


def _id(kind: str, event_id: str) -> UUID:
    return uuid5(NAMESPACE, f"{SOURCE_ID}:{VERSION}:{kind}:{event_id}")


def _count(value: str, word: str) -> str:
    return f"{value} {word}" if value == "1" else f"{value} {word}s"


def _coarse(value: str) -> float:
    return round(float(value), 1)


def to_records(
    row: list[str], retrieved_at: datetime
) -> tuple[Event, Claim, EvidenceLink]:
    gid = row[ID]
    action, category = ROOTS[row[ROOT]]
    place = row[GEO_NAME]
    day = datetime.strptime(row[DAY], "%Y%m%d").replace(tzinfo=UTC)
    added = datetime.strptime(row[ADDED], "%Y%m%d%H%M%S").replace(tzinfo=UTC)
    # files are stamped with the end of their slot, which can be a few
    # minutes ahead of when we read them
    added = min(added, retrieved_at)
    lat, lon = _coarse(row[LAT]), _coarse(row[LON])
    # one event per day, rounded place and kind, however many rows report it
    key = f"{row[DAY]}:{row[ROOT]}:{lat}:{lon}"
    event_id = _id("event", key)
    counts = f"{_count(row[SOURCES], 'source')}, {_count(row[ARTICLES], 'article')}"

    event = Event(
        event_id=event_id,
        record_id=_id("record", key),
        title=f"{action} reported in {place}"[:200],
        summary=(
            f"Machine-coded from news by GDELT {VERSION}, CAMEO root "
            f"{row[ROOT]}. Not verified, see the reports below."
        )[:2000],
        category=category,
        place=Place(
            name=place[:200],
            lat=lat,
            lon=lon,
            precision=PLACE_PRECISION.get(row[GEO_TYPE], PlacePrecision.COUNTRY),
        ),
        started_at=day,
        time_precision=TimePrecision.DAY,
        confidence=Confidence.UNVERIFIED,
        recorded_at=retrieved_at,
        recorded_by=f"importer:{SOURCE_ID}:{VERSION}",
    )
    text = (
        f"GDELT event {gid} codes {action.lower()} in {place} on "
        f"{day:%Y-%m-%d}, CAMEO {row[CODE]}, from news coverage ({counts})."
    )
    try:
        claim = Claim(
            id=_id("claim", gid),
            source_id=SOURCE_ID,
            text=text[:1000],
            url=row[URL] or None,
            published_at=added,
            retrieved_at=retrieved_at,
        )
    except ValidationError:
        # a few source urls are broken, the claim still stands without one
        claim = Claim(
            id=_id("claim", gid),
            source_id=SOURCE_ID,
            text=text[:1000],
            published_at=added,
            retrieved_at=retrieved_at,
        )
    link = EvidenceLink(
        id=_id("link", gid),
        claim_id=claim.id,
        event_id=event_id,
        # a coded news mention, not confirmation
        relation=Relation.MENTIONS,
        independent=None,
        created_at=retrieved_at,
    )
    return event, claim, link


def read_rows(lines: Iterable[str]) -> Iterator[list[str]]:
    for row in csv.reader(lines, delimiter="\t"):
        if len(row) < 61 or row[ROOT] not in ROOTS:
            continue
        if row[GEO_TYPE] not in PLACE_PRECISION or not row[LAT] or not row[LON]:
            continue
        day = datetime.strptime(row[DAY], "%Y%m%d")
        if datetime.strptime(row[ADDED][:8], "%Y%m%d") - day > MAX_AGE:
            continue
        yield row


def open_lines(path: Path) -> Iterator[str]:
    if path.suffix.lower() != ".zip":
        with path.open(newline="", encoding="utf-8", errors="replace") as lines:
            yield from lines
        return
    with zipfile.ZipFile(path) as archive:
        for name in archive.namelist():
            with archive.open(name) as raw:
                text = io.TextIOWrapper(
                    raw, encoding="utf-8", errors="replace", newline=""
                )
                yield from text


def latest_files(count: int) -> list[str]:
    """Names of the newest `count` events files, newest first."""
    with urllib.request.urlopen(FEED + "lastupdate.txt", timeout=30) as response:
        first = response.read().decode().splitlines()[0]
    stamp = datetime.strptime(first.rsplit("/", 1)[1][:14], "%Y%m%d%H%M%S")
    return [f"{(stamp - STEP * n):%Y%m%d%H%M%S}.export.CSV.zip" for n in range(count)]


def download(names: list[str], cache: Path) -> list[Path]:
    cache.mkdir(parents=True, exist_ok=True)
    found = []
    for name in names:
        path = cache / name
        if not path.exists():
            try:
                with urllib.request.urlopen(FEED + name, timeout=60) as response:
                    path.write_bytes(response.read())
            except OSError as error:
                # GDELT skips a slot now and then, carry on without it
                print(f"skipped {name}: {error}", file=sys.stderr)
                continue
        found.append(path)
    return found


def cached(cache: Path, days: int, now: datetime | None = None) -> list[Path]:
    """Every cached events file from the last `days`, older ones deleted.

    The site build keeps this folder between runs, so the public site holds
    weeks of GDELT instead of only the last day.
    """
    cutoff = (now or datetime.now(UTC)) - timedelta(days=days)
    kept = []
    for path in sorted(cache.glob("*.export.CSV.zip")):
        stamp = datetime.strptime(path.name[:14], "%Y%m%d%H%M%S").replace(tzinfo=UTC)
        if stamp < cutoff:
            path.unlink()
        else:
            kept.append(path)
    return kept


def import_rows(
    store: Store, rows: Iterable[list[str]], retrieved_at: datetime
) -> tuple[int, int, int]:
    """Returns (added, merged, skipped).

    Merged rows are new reports of an event already in the store, skipped
    rows were imported before.
    """
    register_sources(store)
    added = merged = skipped = 0
    with store.batch():
        for row in rows:
            event, claim, link = to_records(row, retrieved_at)
            if store.get_claim(claim.id) is not None:
                skipped += 1
                continue
            if store.latest_event(event.event_id) is None:
                store.add_event(event)
                added += 1
            else:
                merged += 1
            store.add_claim(claim)
            store.add_link(link)
    return added, merged, skipped


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Import recent GDELT events")
    parser.add_argument("files", type=Path, nargs="*", help="local events files")
    parser.add_argument(
        "--files",
        dest="count",
        type=int,
        default=4,
        help="how many 15 minute files to fetch (default 4)",
    )
    parser.add_argument("--cache", type=Path, default=Path("data/gdelt"))
    parser.add_argument(
        "--keep-days",
        type=int,
        help="also import every cached file from the last N days, drop older",
    )
    args = parser.parse_args(argv)

    paths = args.files or download(latest_files(args.count), args.cache)
    if args.keep_days and not args.files:
        paths = cached(args.cache, args.keep_days)
    path = os.environ.get("JOCASTA_DB", "jocasta.db")
    now = datetime.now(UTC)
    added = merged = skipped = 0
    with Store(path) as store:
        for file in paths:
            a, m, s = import_rows(store, read_rows(open_lines(file)), now)
            added, merged, skipped = added + a, merged + m, skipped + s
    print(
        f"added {added} events, merged {merged} more reports into them, "
        f"skipped {skipped} already there, db {path}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
