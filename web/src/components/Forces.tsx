import { useEffect, useMemo, useState } from "react";
import Deals from "./Deals";
import Pager, { clampPage } from "./Pager";

// built by python -m jocasta.forces
type Arsenal = {
  deployed: number;
  reserve: number;
  stockpile: number;
  total: number;
  first_test?: number;
  treaty: string;
  delivery: string[];
};

type Country = {
  iso3: string;
  name: string;
  personnel?: number;
  personnel_year?: number;
  spending?: number;
  spending_year?: number;
  share_gdp?: number;
  share_budget?: number;
  nuclear?: Arsenal;
};

type ForcesData = { countries: Country[]; nuclear_year: number };

// enough rows to end level with the nuclear card beside it
const ROWS = 14;

function money(value?: number) {
  if (value === undefined) return "–";
  if (value >= 1e9) return `$${(value / 1e9).toFixed(value >= 1e11 ? 0 : 1)}B`;
  return `$${(value / 1e6).toFixed(0)}M`;
}

function people(value?: number) {
  if (value === undefined) return "–";
  return value >= 1e6 ? `${(value / 1e6).toFixed(2)}M` : `${Math.round(value / 1e3)}k`;
}

export default function Forces() {
  const [data, setData] = useState<ForcesData | null | "missing">(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  useEffect(() => {
    let stopped = false;
    fetch(`${import.meta.env.BASE_URL}data/forces.json`, {
      signal: AbortSignal.timeout(20000),
    })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<ForcesData>;
      })
      .then((body) => !stopped && setData(body))
      .catch(() => !stopped && setData("missing"));
    return () => {
      stopped = true;
    };
  }, []);

  const nuclear = useMemo(
    () =>
      data && data !== "missing"
        ? data.countries
            .filter((c) => c.nuclear)
            .sort((a, b) => (b.nuclear?.total ?? 0) - (a.nuclear?.total ?? 0))
        : [],
    [data],
  );
  const listed = useMemo(() => {
    if (!data || data === "missing") return [];
    const term = search.trim().toLowerCase();
    const found = term
      ? data.countries.filter((c) => c.name.toLowerCase().includes(term))
      : data.countries.filter((c) => c.spending !== undefined);
    return found;
  }, [data, search]);

  if (data === null) return <p className="panel-note">Loading…</p>;
  if (data === "missing") return <p className="panel-note">No forces data in this build.</p>;

  const top = nuclear[0]?.nuclear?.total ?? 1;
  const shownPage = clampPage(page, ROWS, listed.length);

  return (
    <div className="forces">
      <section className="card forces-card" aria-label="Nuclear arsenals">
        <div className="card-head">
          <div>
            <h2>Nuclear arsenals</h2>
            <p>Estimated warheads, {data.nuclear_year}</p>
          </div>
        </div>
        <ul className="nuke-list">
          {nuclear.map((c) => {
            const n = c.nuclear as Arsenal;
            return (
              <li key={c.iso3}>
                <span className="nuke-name">{c.name}</span>
                <span className="nuke-bar" aria-hidden="true">
                  <span style={{ width: `${(n.stockpile / top) * 100}%` }} />
                  <span
                    className="is-deployed"
                    style={{ width: `${(n.deployed / top) * 100}%` }}
                  />
                </span>
                <span className="nuke-num">{n.total.toLocaleString()}</span>
                <span className="nuke-meta">
                  {n.deployed.toLocaleString()} deployed ·{" "}
                  {n.first_test ? `first test ${n.first_test}` : "never tested"} ·{" "}
                  {n.delivery.join(", ")} · {n.treaty}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card forces-card" aria-label="Armed forces by country">
        <div className="card-head">
          <div>
            <h2>Armed forces</h2>
            <p>Military spending and personnel, latest year</p>
          </div>
          <input
            className="forces-search"
            type="search"
            placeholder="Country"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </div>
        <table className="forces-table">
          <thead>
            <tr>
              <th>Country</th>
              <th>Spending</th>
              <th>% GDP</th>
              <th>Personnel</th>
            </tr>
          </thead>
          <tbody>
            {listed.slice(shownPage * ROWS, (shownPage + 1) * ROWS).map((c) => (
              <tr key={c.iso3}>
                <td>
                  {c.name}
                  {c.nuclear && <span className="nuke-tag">N</span>}
                </td>
                <td title={c.spending_year ? String(c.spending_year) : undefined}>
                  {money(c.spending)}
                </td>
                <td>{c.share_gdp === undefined ? "–" : `${c.share_gdp.toFixed(1)}%`}</td>
                <td title={c.personnel_year ? String(c.personnel_year) : undefined}>
                  {people(c.personnel)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pager page={shownPage} size={ROWS} total={listed.length} onPage={setPage} />
      </section>

      <Deals />
    </div>
  );
}
