import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import MapGuard from "./MapGuard";
import Pager, { clampPage } from "./Pager";
import type { JamZone } from "./WatchMap";

const WatchMap = lazy(() => import("./WatchMap"));

// written every 30 minutes by python -m jocasta.darkwatch on the watch-data branch
const FEED =
  "https://raw.githubusercontent.com/t4zc4t/Jocasta/watch-data/darkwatch.json";

type WatchEvent = {
  kind: "dark" | "back" | "gps";
  time: number;
  type: string;
  desc: string;
  callsign: string;
  country?: string;
  lat: number;
  lon: number;
  alt: number | null;
  gap_min?: number;
  moved_km?: number;
  jump?: boolean;
};

type Watch = {
  updated: number;
  watching: number;
  airborne: number;
  credit: string;
  events: WatchEvent[];
  jamming?: JamZone[];
};

const LABEL = { dark: "Went dark", back: "Back", gps: "GPS lost" };
const ROWS = 6;

function ago(seconds: number, now: number) {
  const minutes = Math.max(0, Math.round((now - seconds) / 60));
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)}h ago`;
  return `${Math.round(minutes / 1440)}d ago`;
}

function detail(e: WatchEvent) {
  if (e.kind === "back") {
    const moved = `${e.gap_min} min dark, moved ${e.moved_km} km`;
    return e.jump ? `${moved}, impossible jump` : moved;
  }
  return e.alt ? `${e.alt.toLocaleString()} ft` : "";
}

export default function DarkWatch() {
  const [data, setData] = useState<Watch | null | "missing">(null);
  const [only, setOnly] = useState<"" | WatchEvent["kind"]>("");
  const [page, setPage] = useState(0);
  // read once per load, the feed only moves every 30 minutes
  const [now] = useState(() => Date.now() / 1000);

  useEffect(() => {
    let stopped = false;
    fetch(FEED, { signal: AbortSignal.timeout(20000), cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<Watch>;
      })
      .then((body) => !stopped && setData(body))
      .catch(() => !stopped && setData("missing"));
    return () => {
      stopped = true;
    };
  }, []);

  const day = useMemo(() => {
    if (!data || data === "missing") return { dark: 0, back: 0, gps: 0 };
    const recent = data.events.filter((e) => now - e.time < 86400);
    return {
      dark: recent.filter((e) => e.kind === "dark").length,
      back: recent.filter((e) => e.kind === "back").length,
      gps: recent.filter((e) => e.kind === "gps").length,
    };
  }, [data, now]);

  const shown = useMemo(
    () =>
      data && data !== "missing"
        ? data.events.filter((e) => !only || e.kind === only)
        : [],
    [data, only],
  );

  const mapPoints = useMemo(
    () =>
      shown.map((e) => ({
        kind: e.kind,
        label: `${LABEL[e.kind]} · ${e.callsign || "No callsign"}`,
        detail: [e.desc || e.type, e.country, detail(e), ago(e.time, now)]
          .filter(Boolean)
          .join(" · "),
        lat: e.lat,
        lon: e.lon,
      })),
    [shown, now],
  );

  const shownPage = clampPage(page, ROWS, shown.length);

  const zones =
    data && data !== "missing" && (!only || only === "gps")
      ? (data.jamming ?? [])
      : [];

  return (
    <section className="card watch" aria-label="Dark watch">
      <div className="card-head">
        <div>
          <h2>Dark watch</h2>
          <p>Military aircraft that stop broadcasting</p>
        </div>
        {data && data !== "missing" && (
          <div className="watch-filter">
            {(["", "dark", "back", "gps"] as const).map((k) => (
              <button
                key={k || "all"}
                type="button"
                className={`ghost-btn ${only === k ? "is-on" : ""}`}
                onClick={() => {
                  setOnly(k);
                  setPage(0);
                }}
              >
                {k ? LABEL[k] : "All"}
              </button>
            ))}
          </div>
        )}
      </div>
      {data === null && <p className="panel-note">Loading…</p>}
      {data === "missing" && <p className="panel-note">Watch feed not reachable.</p>}
      {data && data !== "missing" && (
        <>
          <div className="watch-stats">
            <span>
              <strong>{data.watching}</strong> tracked
            </span>
            <span>
              <strong>{data.airborne}</strong> airborne
            </span>
            <span>
              <strong>{day.dark}</strong> went dark, 24h
            </span>
            <span>
              <strong>{day.gps}</strong> GPS lost, 24h
            </span>
            <span>
              <strong>{(data.jamming ?? []).length}</strong> interference zones
            </span>
            <span className="watch-updated">updated {ago(data.updated, now)}</span>
          </div>
          <MapGuard>
            <Suspense fallback={null}>
              <WatchMap events={mapPoints} zones={zones} />
            </Suspense>
          </MapGuard>
          {shown.length === 0 && (
            <p className="panel-note">Nothing yet. The watch checks every 30 minutes.</p>
          )}
          <ul className="watch-list">
            {shown
              .slice(shownPage * ROWS, (shownPage + 1) * ROWS)
              .map((e) => (
                <li key={`${e.kind}-${e.time}-${e.callsign}-${e.lat}`}>
                  <span className={`watch-kind kind-${e.kind}`}>{LABEL[e.kind]}</span>
                  <span className="watch-what">
                    {e.callsign || "No callsign"} · {e.desc || e.type}
                    {e.country && ` · ${e.country}`}
                  </span>
                  <span className="watch-where">
                    {e.lat.toFixed(1)}, {e.lon.toFixed(1)}
                    {detail(e) && ` · ${detail(e)}`}
                  </span>
                  <span className="watch-time">{ago(e.time, now)}</span>
                </li>
              ))}
          </ul>
          {shown.length > 0 && (
            <Pager page={shownPage} size={ROWS} total={shown.length} onPage={setPage} />
          )}
          <p className="fine-print">
            <span>
              Aircraft data:{" "}
              <a href="https://adsb.fi" target="_blank" rel="noreferrer">
                adsb.fi
              </a>
              . Only aircraft that broadcast. Positions rounded to ~11 km.
            </span>
          </p>
        </>
      )}
    </section>
  );
}
