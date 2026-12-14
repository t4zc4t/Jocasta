"""Dark Watch: spot military aircraft that suddenly stop broadcasting.

Runs every 30 minutes from GitHub Actions and keeps its state in a folder
(the watch-data branch):

    uv run python -m jocasta.darkwatch ../watch

Each run pulls every aircraft tagged military from adsb.fi (open data,
personal and non-commercial use, credit and link required) and compares
it with the last run:

- went dark: was flying (not taxiing or landing) and is gone now, while
  other aircraft near its last position are still being heard, so it
  isn't just out of receiver range
- back: a dark aircraft shows up again, with how long it was gone and how
  far it moved. Moving faster than any aircraft can means the position
  was spoofed or jammed
- bad GPS: an airborne aircraft's position integrity drops from good to
  zero mid-flight, which is what GPS jamming or spoofing looks like from
  the outside

Each aircraft also gets the state its ICAO address block belongs to, and
every run counts aircraft with a poor GPS fix in a few areas to map GPS
interference zones (see jamming.py).

Positions in the public feed are rounded to one decimal (about 11 km).
Registrations are never published, callsigns and types are.
"""

import argparse
import json
import math
import sys
import time
import urllib.request
from pathlib import Path

from jocasta import jamming
from jocasta.icao import country

FEED = "https://opendata.adsb.fi/api"
AGENT = "JocastaWatch/0.1 (https://github.com/t4zc4t/Jocasta)"

MIN_ALT = 10000  # feet, below that a vanishing aircraft is usually landing or training
MIN_SPEED = 120  # knots
COVERAGE_NM = 100  # how far around the last position we look for others
COVERAGE_MIN = 3  # other aircraft that prove receivers still cover it
MAX_CHECKS = 20  # point lookups per run, the feed allows 1 per second
FORGET = 6 * 3600  # seconds a dark aircraft is remembered
KEEP_EVENTS = 7 * 86400
MAX_KMH = 1300  # faster than this between two fixes isn't a real flight


def fetch(path: str) -> dict:
    request = urllib.request.Request(FEED + path, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def km(a: dict, b: dict) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (a["lat"], a["lon"], b["lat"], b["lon"]))
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    )
    return 6371 * 2 * math.asin(math.sqrt(h))


def airborne(ac: dict) -> bool:
    alt = ac.get("alt")
    return (
        isinstance(alt, (int, float))
        and alt >= MIN_ALT
        and (ac.get("gs") or 0) >= MIN_SPEED
    )


def slim(raw: dict, now: float) -> dict | None:
    if raw.get("lat") is None or raw.get("lon") is None:
        return None
    return {
        "country": country(raw.get("hex") or ""),
        "lat": raw["lat"],
        "lon": raw["lon"],
        "alt": raw.get("alt_baro"),
        "gs": raw.get("gs"),
        "track": raw.get("track"),
        "type": raw.get("t") or "",
        "desc": raw.get("desc") or "",
        "callsign": (raw.get("flight") or "").strip(),
        "nic": raw.get("nic"),
        "seen": now - float(raw.get("seen_pos") or 0),
    }


def event(kind: str, ac: dict, when: float, **extra) -> dict:
    return {
        "kind": kind,
        "time": int(when),
        "type": ac["type"],
        "desc": ac["desc"],
        "callsign": ac["callsign"],
        "country": ac.get("country", ""),
        "lat": round(ac["lat"], 1),
        "lon": round(ac["lon"], 1),
        "alt": ac["alt"] if isinstance(ac["alt"], (int, float)) else None,
        **extra,
    }


def covered(ac: dict, lookup) -> bool:
    found = lookup(f"/v3/lat/{ac['lat']:.3f}/lon/{ac['lon']:.3f}/dist/{COVERAGE_NM}")
    return len(found.get("ac") or []) >= COVERAGE_MIN


def step(state: dict, current: dict, now: float, lookup) -> list[dict]:
    """Compares this run with the last one, updates state, returns new events."""
    events = []
    tracked = state.setdefault("aircraft", {})

    for hex_id, ac in current.items():
        before = tracked.get(hex_id)
        if before and before.get("dark"):
            gap = (ac["seen"] - before["seen"]) / 60
            dist = km(before, ac)
            speed = dist / max(gap / 60, 1 / 60)
            events.append(
                event(
                    "back",
                    ac,
                    now,
                    gap_min=round(gap),
                    moved_km=round(dist),
                    jump=speed > MAX_KMH,
                )
            )
        # plenty of military transponders always send zero, so only a drop
        # from a good fix during the same flight counts
        if before and before.get("bad_gps") and ac["nic"] == 0:
            ac["bad_gps"] = True
        elif (
            before and (before.get("nic") or 0) >= 7 and ac["nic"] == 0 and airborne(ac)
        ):
            events.append(event("gps", ac, now))
            ac["bad_gps"] = True
        tracked[hex_id] = ac

    checks = 0
    for hex_id, ac in list(tracked.items()):
        if hex_id in current:
            continue
        if ac.get("dark") or ac.get("lost"):
            if now - ac["seen"] > FORGET:
                del tracked[hex_id]
            continue
        if not airborne(ac):
            del tracked[hex_id]
            continue
        if checks >= MAX_CHECKS:
            continue  # look again next run
        checks += 1
        time.sleep(1.1)
        if covered(ac, lookup):
            ac["dark"] = True
            events.append(event("dark", ac, ac["seen"]))
        else:
            ac["lost"] = True
    return events


def run(folder: Path, fetcher=fetch) -> dict:
    folder.mkdir(parents=True, exist_ok=True)
    state_file = folder / "state.json"
    feed_file = folder / "darkwatch.json"
    state = json.loads(state_file.read_text()) if state_file.exists() else {}
    feed = json.loads(feed_file.read_text()) if feed_file.exists() else {"events": []}

    now = time.time()
    raw = fetcher("/v2/mil").get("ac") or []
    current = {}
    for item in raw:
        ac = slim(item, now)
        if ac and item.get("hex"):
            current[item["hex"]] = ac

    new = step(state, current, now, fetcher)
    events = [e for e in feed["events"] if now - e["time"] < KEEP_EVENTS] + new
    events.sort(key=lambda e: e["time"], reverse=True)

    # gps trouble from the last day points the area lookups at likely zones
    recent = [e for e in events if e["kind"] == "gps" and now - e["time"] < 86400]
    jamming.prune(state, now)
    cells = jamming.pick(state, raw, recent)
    jamming.sample(state, cells, fetcher, now)
    feed = {
        "updated": int(now),
        "watching": len(current),
        "airborne": sum(1 for ac in current.values() if airborne(ac)),
        "credit": "Aircraft data: adsb.fi (https://adsb.fi)",
        "events": events,
        "jamming": jamming.zones(state),
    }
    state_file.write_text(json.dumps(state, separators=(",", ":")))
    feed_file.write_text(json.dumps(feed, separators=(",", ":")))
    return {"new": len(new), "watching": len(current)}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Dark Watch collector")
    parser.add_argument("folder", type=Path, help="state and feed folder")
    args = parser.parse_args(argv)
    result = run(args.folder)
    print(
        f"watching {result['watching']} military aircraft, {result['new']} new events"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
