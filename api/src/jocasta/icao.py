"""Which state an aircraft's 24-bit ICAO address was allocated to.

The blocks live in icao_blocks.toml next to this file. Military aircraft
often hide their registration but still use their state's block, so the
block is a decent guess at whose aircraft it is. A few air forces use
addresses outside their block, those come back as "".
"""

import bisect
import tomllib
from functools import cache
from pathlib import Path


@cache
def _blocks() -> tuple[list[int], list[tuple[int, int, str]]]:
    text = (Path(__file__).parent / "icao_blocks.toml").read_text(encoding="utf-8")
    rows = sorted(
        (int(start, 16), int(end, 16), name)
        for start, end, name in tomllib.loads(text)["blocks"]
    )
    return [row[0] for row in rows], rows


def country(hex_id: str) -> str:
    """Name of the state for an address like "ae1234", or "" if none."""
    try:
        address = int(hex_id.strip().lstrip("~"), 16)
    except ValueError:
        return ""
    starts, rows = _blocks()
    best = None
    # every block starting at or before the address could hold it, walk back
    # until blocks are too far away to (the widest block is the US, 1M wide)
    i = bisect.bisect_right(starts, address) - 1
    while i >= 0 and address - rows[i][0] <= 0x100000:
        start, end, name = rows[i]
        if start <= address <= end and (best is None or end - start < best[0]):
            best = (end - start, name)
        i -= 1
    return best[1] if best else ""
