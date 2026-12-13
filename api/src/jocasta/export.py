"""Write the store out as static JSON files for the public site.

The site on GitHub Pages has no server, so it reads these files instead
of the api. Events are split by month so a date pick only loads what it
needs, and index.json says which months exist. The evidence behind each
event sits in its own monthly file, only fetched when a panel opens.
"""

import argparse
import json
import os
import sys
from collections import defaultdict
from pathlib import Path

from jocasta.seed import is_demo
from jocasta.store import Store

# same cap the site's panel uses with the api
MAX_CLAIMS = 20


def _detail(store: Store, event_id) -> dict[str, object]:
    evidence = []
    for link in store.links_for(event_id)[:MAX_CLAIMS]:
        claim = store.get_claim(link.claim_id)
        evidence.append(
            {
                "link": link.model_dump(mode="json"),
                "claim": claim.model_dump(mode="json") if claim else None,
            }
        )
    detail: dict[str, object] = {"evidence": evidence}
    history = store.event_history(event_id)
    # most events only have one version, the event file already holds it
    if len(history) > 1:
        detail["history"] = [v.model_dump(mode="json") for v in history]
    return detail


def export(store: Store, out: Path) -> dict[str, object]:
    events = [e for e in store.list_events() if not is_demo(e)]
    events.sort(key=lambda e: e.started_at, reverse=True)

    months: dict[str, list[dict[str, object]]] = defaultdict(list)
    details: dict[str, dict[str, object]] = defaultdict(dict)
    for event in events:
        month = event.started_at.strftime("%Y-%m")
        months[month].append(event.model_dump(mode="json"))
        details[month][str(event.event_id)] = _detail(store, event.event_id)

    out.mkdir(parents=True, exist_ok=True)
    for month, rows in months.items():
        (out / f"events-{month}.json").write_text(
            json.dumps(rows, separators=(",", ":")), encoding="utf-8"
        )
        (out / f"evidence-{month}.json").write_text(
            json.dumps(details[month], separators=(",", ":")), encoding="utf-8"
        )

    days = [e.started_at.date().isoformat() for e in events]
    index = {
        "first": min(days) if days else None,
        "last": max(days) if days else None,
        "count": len(days),
        "months": {m: len(rows) for m, rows in sorted(months.items())},
        # the site has to credit these, same as the api's /sources
        "sources": [
            {
                "id": s.id,
                "name": s.name,
                "attribution": s.attribution,
                "url": str(s.url),
            }
            for s in store.list_sources(in_use=True)
            if s.id != "jocasta-demo"
        ],
    }
    (out / "index.json").write_text(json.dumps(index, indent=1), encoding="utf-8")
    return index


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Export events as static JSON")
    parser.add_argument("out", type=Path, help="folder to write into")
    args = parser.parse_args(argv)

    path = os.environ.get("JOCASTA_DB", "jocasta.db")
    with Store(path) as store:
        index = export(store, args.out)
    months = len(index["months"])
    print(f"wrote {index['count']} events in {months} months to {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
