import { useEffect, useState } from "react";
import Pager, { clampPage } from "./Pager";

// built by python -m jocasta.movement, counts only, never single ships
type Chokepoint = {
  name: string;
  last: string;
  average: number;
  week: number;
  change: number | null;
  tankers: number;
  containers: number;
  days: number[];
};

type Movement = { credit: string; chokepoints: Chokepoint[] };

// fills whole rows at two or three columns
const ROWS = 12;

function Spark({ days }: { days: number[] }) {
  if (days.length < 2) return null;
  const top = Math.max(...days, 1);
  const step = 120 / (days.length - 1);
  const line = days
    .map((n, i) => `${(i * step).toFixed(1)},${(28 - (n / top) * 26).toFixed(1)}`)
    .join(" ");
  return (
    <svg className="spark" viewBox="0 0 120 30" aria-hidden="true">
      <polyline points={line} />
    </svg>
  );
}

export default function Chokepoints() {
  const [data, setData] = useState<Movement | null | "missing">(null);
  const [page, setPage] = useState(0);

  useEffect(() => {
    let stopped = false;
    fetch(`${import.meta.env.BASE_URL}data/movement.json`, {
      signal: AbortSignal.timeout(20000),
    })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<Movement>;
      })
      .then((body) => !stopped && setData(body))
      .catch(() => !stopped && setData("missing"));
    return () => {
      stopped = true;
    };
  }, []);

  return (
    <section className="card chokepoints" aria-label="Sea chokepoints">
      <div className="card-head">
        <div>
          <h2>Chokepoints</h2>
          <p>Ships per day, last 7 days against the past year</p>
        </div>
      </div>
      {data === null && <p className="panel-note">Loading…</p>}
      {data === "missing" && <p className="panel-note">No traffic data in this build.</p>}
      {data && data !== "missing" && (
        <>
          <ul className="choke-list">
            {data.chokepoints
              .slice(clampPage(page, ROWS, data.chokepoints.length) * ROWS)
              .slice(0, ROWS)
              .map((c) => (
              <li key={c.name}>
                <span className="choke-name">{c.name}</span>
                <Spark days={c.days} />
                <span className="choke-num">{Math.round(c.week)}/day</span>
                <span
                  className={`choke-change ${c.change !== null && Math.abs(c.change) >= 15 ? "is-big" : ""}`}
                >
                  {c.change === null ? "–" : `${c.change > 0 ? "+" : ""}${c.change}%`}
                </span>
              </li>
            ))}
          </ul>
          <Pager
            page={clampPage(page, ROWS, data.chokepoints.length)}
            size={ROWS}
            total={data.chokepoints.length}
            onPage={setPage}
          />
          <p className="fine-print">
            {data.credit}. Up to {data.chokepoints[0]?.last}.
          </p>
        </>
      )}
    </section>
  );
}
