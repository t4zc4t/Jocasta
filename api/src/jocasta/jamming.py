"""GPS interference zones, built up from what aircraft report.

Every aircraft with ADS-B sends NACp, how sure it is of its own position.
Under jamming or spoofing it drops. Like gpsjam.org, an area counts as
affected by the share of aircraft over it that report a poor fix
(NACp below 8, worse than about 90 m), not by any single aircraft.

The military feed alone is a bad sample for this, many military
transponders send NACp 0 all the time. So each run looks at a handful of
areas around 250 nm wide and counts every aircraft there, civil ones too.
Areas get picked where the military feed hints at trouble (an aircraft
lost its fix mid-flight), where earlier runs found it, and from a short
list of places with long running interference, so those always get
rechecked even when no military aircraft flies there.

Cells are 1 x 1 degree squares. Each aircraft counts once per cell over
the last 24 hours, with the latest fix it reported there.
"""

import math
import time

BAD_NACP = 8
RADIUS_NM = 250
MIN_ALT = 10000  # feet
CHECKS = 10  # area lookups per run, at 1 per second
KNOWN = 2  # of those, how many go to the known areas below
SPARE = 4  # and how many go round the world instead
KEEP_HOURS = 24
MIN_AIRCRAFT = 20  # fewer than this in 24h and a share means nothing
MIN_POOR = 2  # one odd receiver is not a zone

# cells with long running, widely reported interference
KNOWN_AREAS = [
    "54,20",  # Kaliningrad and the southern Baltic
    "59,27",  # Gulf of Finland
    "69,29",  # Finnmark and Murmansk
    "44,34",  # Black Sea and Crimea
    "34,33",  # Eastern Mediterranean and Cyprus
    "33,35",  # Lebanon and northern Israel
    "35,41",  # Syria and Iraq
    "26,53",  # Persian Gulf
    "41,44",  # Caucasus
    "37,126",  # Korean peninsula
    "21,96",  # Myanmar
]
LOW = 0.02  # same bands as gpsjam.org
HIGH = 0.10


def cell(lat: float, lon: float) -> str:
    return f"{math.floor(lat)},{math.floor(lon)}"


def bad(ac: dict) -> bool | None:
    """True for a poor fix, False for a good one, None if it doesn't say."""
    nacp = ac.get("nac_p")
    if not isinstance(nacp, int):
        return None
    return nacp < BAD_NACP


def flying(ac: dict) -> bool:
    # light aircraft low down often carry cheap GPS that always reports a
    # poor fix, so only aircraft at cruise height are counted
    alt = ac.get("alt_baro")
    return isinstance(alt, (int, float)) and alt >= MIN_ALT


def tally(state: dict, aircraft: list[dict], now: float) -> None:
    """Notes each aircraft once per cell, with its latest fix quality."""
    cells = state.setdefault("jam", {})
    hour = int(now // 3600)
    for ac in aircraft:
        if ac.get("lat") is None or not ac.get("hex") or not flying(ac):
            continue
        # military transponders often send a zero fix all the time, they'd
        # paint every air base as jammed
        if (ac.get("dbFlags") or 0) & 1:
            continue
        verdict = bad(ac)
        if verdict is None:
            continue
        cells.setdefault(cell(ac["lat"], ac["lon"]), {})[ac["hex"]] = [
            hour,
            int(verdict),
        ]


def prune(state: dict, now: float) -> None:
    oldest = int(now // 3600) - KEEP_HOURS
    cells = state.get("jam", {})
    for key in list(cells):
        cells[key] = {h: v for h, v in cells[key].items() if v[0] > oldest}
        if not cells[key]:
            del cells[key]


def totals(state: dict) -> dict[str, tuple[int, int]]:
    return {
        key: (len(seen), sum(v[1] for v in seen.values()))
        for key, seen in state.get("jam", {}).items()
    }


def pick(state: dict, military: list[dict], recent: list[dict]) -> list[str]:
    """Cells worth a look this run, most suspicious first."""
    score: dict[str, float] = {}

    def add(key: str, points: float) -> None:
        score[key] = score.get(key, 0) + points

    for ac in military:
        if ac.get("lat") is None or not flying(ac):
            continue
        # readsb flags an aircraft that had a good fix and lost it
        if ac.get("gpsOkBefore"):
            add(cell(ac["lat"], ac["lon"]), 5)
    for e in recent:
        add(cell(e["lat"], e["lon"]), 3)
    for key, (total, poor) in totals(state).items():
        if total and poor / total >= LOW:
            add(key, 2 + poor / total)

    def near(key: str, taken: list[str]) -> bool:
        # one lookup covers neighbours too, skip cells next to a chosen one
        lat, lon = map(int, key.split(","))
        return any(
            abs(lat - a) <= 2 and abs(lon - b) <= 2
            for a, b in (map(int, c.split(",")) for c in taken)
        )

    chosen: list[str] = []
    for key in sorted(score, key=lambda k: score[k], reverse=True):
        if len(chosen) >= CHECKS - KNOWN - SPARE:
            break
        if not near(key, chosen):
            chosen.append(key)

    # known areas take turns, a couple per run
    turn = state.get("jam_known", 0)
    for i in range(len(KNOWN_AREAS)):
        if len(chosen) >= CHECKS - SPARE:
            break
        key = KNOWN_AREAS[(turn + i) % len(KNOWN_AREAS)]
        if not near(key, chosen):
            chosen.append(key)
            state["jam_known"] = turn + i + 1

    # spare lookups walk round everywhere military aircraft are flying,
    # a few areas per run, so zones nobody flagged yet still get found
    spread = sorted(
        {
            cell(ac["lat"], ac["lon"])
            for ac in military
            if ac.get("lat") is not None and flying(ac)
        }
    )
    turn = state.get("jam_turn", 0)
    for i in range(len(spread)):
        if len(chosen) >= CHECKS:
            break
        key = spread[(turn + i) % len(spread)]
        if not near(key, chosen):
            chosen.append(key)
            state["jam_turn"] = turn + i + 1
    return chosen


def sample(state: dict, keys: list[str], lookup, now: float) -> int:
    """Looks up every aircraft around each cell and counts them."""
    aircraft: list[dict] = []
    for key in keys:
        lat, lon = map(int, key.split(","))
        time.sleep(1.1)
        try:
            body = lookup(
                f"/v3/lat/{lat + 0.5:.1f}/lon/{lon + 0.5:.1f}/dist/{RADIUS_NM}"
            )
        except OSError:
            continue  # the feed hiccuped, the next run tries again
        aircraft += body.get("ac") or []
    # areas overlap, tally dedupes by address so nobody counts twice
    tally(state, aircraft, now)
    return len(aircraft)


def zones(state: dict) -> list[dict]:
    out = []
    for key, (total, poor) in totals(state).items():
        if total < MIN_AIRCRAFT or poor < MIN_POOR or poor / total < LOW:
            continue
        lat, lon = map(int, key.split(","))
        out.append(
            {
                "lat": lat,
                "lon": lon,
                "share": round(poor / total, 3),
                "aircraft": total,
                "level": "high" if poor / total >= HIGH else "low",
            }
        )
    out.sort(key=lambda z: z["share"], reverse=True)
    return out
