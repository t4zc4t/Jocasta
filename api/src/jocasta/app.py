"""Read-only HTTP API over the store.

Nothing here writes. Records get in through ingestion code, not the web,
so the API can't be used to change history. Run it with:

    uv run uvicorn jocasta.app:app --host 127.0.0.1

It binds to localhost by default and should stay that way.
"""

import os
from collections.abc import Iterator
from datetime import date, datetime
from typing import Annotated
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from pydantic import AwareDatetime

from . import __version__
from .claim import Claim, EvidenceLink
from .event import Event
from .seed import is_demo
from .source import Source
from .store import Store

app = FastAPI(title="Jocasta API", version=__version__)

# only the local dev server may call it from a browser
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET"],
)


def get_store() -> Iterator[Store]:
    store = Store(os.environ.get("JOCASTA_DB", "jocasta.db"))
    try:
        yield store
    finally:
        store.close()


StoreDep = Annotated[Store, Depends(get_store)]
AsOf = Annotated[
    AwareDatetime | None,
    Query(description="Show what was known at this moment (with timezone)."),
]


def _event_or_404(store: Store, event_id: UUID, as_of: datetime | None) -> Event:
    event = (
        store.event_as_of(event_id, as_of) if as_of else store.latest_event(event_id)
    )
    if event is None:
        raise HTTPException(status_code=404, detail="event not found")
    return event


@app.get("/", include_in_schema=False)
def root() -> RedirectResponse:
    return RedirectResponse("/docs")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "version": __version__}


@app.get("/sources")
def sources(
    store: StoreDep,
    in_use: Annotated[bool, Query(description="Only sources with claims")] = False,
) -> list[Source]:
    return store.list_sources(in_use)


def _visible_events(store: Store, as_of: datetime | None) -> list[Event]:
    found = store.list_events(as_of)
    # demo records only show while there's nothing real to show
    real = [e for e in found if not is_demo(e)]
    return real or found


@app.get("/events")
def events(
    store: StoreDep,
    as_of: AsOf = None,
    start: Annotated[date | None, Query(description="Started on or after")] = None,
    end: Annotated[date | None, Query(description="Started on or before")] = None,
    limit: Annotated[int, Query(ge=1, le=5000)] = 500,
    source: Annotated[
        str | None, Query(description="Only this importer's events")
    ] = None,
) -> list[Event]:
    """Most recent events first, so a big import doesn't flood the dashboard."""
    if start and end and start > end:
        raise HTTPException(status_code=422, detail="start is after end")
    found = [
        e
        for e in _visible_events(store, as_of)
        if (not start or e.started_at.date() >= start)
        and (not end or e.started_at.date() <= end)
        and (not source or e.recorded_by.startswith(f"importer:{source}:"))
    ]
    found.sort(key=lambda e: e.started_at, reverse=True)
    return found[:limit]


# has to come before /events/{event_id} or "range" is read as an id
@app.get("/events/range")
def event_range(store: StoreDep) -> dict[str, date | int | None]:
    """First and last start date across every event, not just one page."""
    days = [e.started_at.date() for e in _visible_events(store, None)]
    return {
        "first": min(days) if days else None,
        "last": max(days) if days else None,
        "count": len(days),
    }


@app.get("/events/{event_id}")
def event(event_id: UUID, store: StoreDep, as_of: AsOf = None) -> Event:
    return _event_or_404(store, event_id, as_of)


@app.get("/events/{event_id}/history")
def history(event_id: UUID, store: StoreDep, as_of: AsOf = None) -> list[Event]:
    versions = store.event_history(event_id)
    if as_of:
        versions = [v for v in versions if v.recorded_at <= as_of]
    if not versions:
        raise HTTPException(status_code=404, detail="event not found")
    return versions


@app.get("/events/{event_id}/evidence")
def evidence(event_id: UUID, store: StoreDep, as_of: AsOf = None) -> list[EvidenceLink]:
    _event_or_404(store, event_id, as_of)
    return store.links_for(event_id, as_of)


@app.get("/claims/{claim_id}")
def claim(claim_id: UUID, store: StoreDep) -> Claim:
    found = store.get_claim(claim_id)
    if found is None:
        raise HTTPException(status_code=404, detail="claim not found")
    return found
