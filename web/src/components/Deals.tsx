import { ArrowRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import Pager, { clampPage } from "./Pager";
import Picker, { type PickerOption } from "./Picker";

// built by python -m jocasta.deals
type Deal = {
  recipient: string;
  supplier: string;
  ordered: number | null;
  number: number | null;
  uncertain: boolean;
  weapon: string;
  kind: string;
  delivered: number;
  status: string;
  tiv: number | null;
  tiv_delivered: number;
};

type Rank = { name: string; tiv: number; deals: number };

type DealsData = {
  year: number;
  credit: string;
  deals: Deal[];
  suppliers: Rank[];
  recipients: Rank[];
};

type Side = "suppliers" | "recipients";

const ROWS = 8;
const ALL = "";

export default function Deals() {
  const [data, setData] = useState<DealsData | null | "missing">(null);
  const [country, setCountry] = useState(ALL);
  const [side, setSide] = useState<Side>("suppliers");
  const [page, setPage] = useState(0);
  const [rankPage, setRankPage] = useState(0);
  const [openRow, setOpenRow] = useState<Deal | null>(null);

  useEffect(() => {
    let stopped = false;
    fetch(`${import.meta.env.BASE_URL}data/deals.json`, {
      signal: AbortSignal.timeout(20000),
    })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<DealsData>;
      })
      .then((body) => !stopped && setData(body))
      .catch(() => !stopped && setData("missing"));
    return () => {
      stopped = true;
    };
  }, []);

  const options = useMemo<PickerOption[]>(() => {
    if (!data || data === "missing") return [];
    const count = new Map<string, number>();
    for (const d of data.deals) {
      count.set(d.supplier, (count.get(d.supplier) ?? 0) + 1);
      if (d.recipient !== d.supplier) {
        count.set(d.recipient, (count.get(d.recipient) ?? 0) + 1);
      }
    }
    const names = [...count.keys()].sort((a, b) => a.localeCompare(b));
    return [
      { value: ALL, label: "All countries", note: String(data.deals.length) },
      ...names.map((n) => ({ value: n, label: n, note: String(count.get(n)) })),
    ];
  }, [data]);

  const listed = useMemo(() => {
    if (!data || data === "missing") return [];
    return country === ALL
      ? data.deals
      : data.deals.filter((d) => d.supplier === country || d.recipient === country);
  }, [data, country]);

  if (data === null) return null;
  if (data === "missing") {
    return (
      <section className="card forces-card deals-card">
        <p className="panel-note">No arms deals in this build.</p>
      </section>
    );
  }

  const ranks = data[side];
  const top = ranks[0]?.tiv || 1;
  const shownPage = clampPage(page, ROWS, listed.length);
  const rows = listed.slice(shownPage * ROWS, (shownPage + 1) * ROWS);
  const shownRank = clampPage(rankPage, ROWS, ranks.length);

  const choose = (name: string) => {
    setCountry(name);
    setPage(0);
    setOpenRow(null);
  };

  return (
    <section className="card forces-card deals-card" aria-label="Arms deals">
      <div className="card-head">
        <div>
          <h2>Arms deals</h2>
          <p>Orders and deliveries, {data.year}</p>
        </div>
        <Picker label="Country" value={country} options={options} onChange={choose} />
      </div>

      <div className="deals-body">
        <div className="deals-list">
          <ul>
            {rows.map((d, i) => {
              const open = openRow === d;
              return (
                <li key={shownPage * ROWS + i}>
                  <button
                    type="button"
                    className={`deal-row ${open ? "is-open" : ""}`}
                    aria-expanded={open}
                    onClick={() => setOpenRow(open ? null : d)}
                  >
                    <span className="deal-route">
                      {d.supplier}
                      <ArrowRight size={12} />
                      {d.recipient}
                    </span>
                    <span className="deal-num">
                      {d.number === null ? "–" : d.number.toLocaleString()}
                    </span>
                    <span className="deal-weapon">
                      {d.weapon} · {d.kind}
                    </span>
                  </button>
                  {open && (
                    <dl className="deal-detail">
                      <div>
                        <dt>Ordered</dt>
                        <dd>
                          {d.ordered ?? "–"}
                          {d.uncertain ? "?" : ""}
                        </dd>
                      </div>
                      <div>
                        <dt>Delivered {data.year}</dt>
                        <dd>{d.delivered}</dd>
                      </div>
                      <div>
                        <dt>Status</dt>
                        <dd>{d.status}</dd>
                      </div>
                      <div>
                        <dt>TIV</dt>
                        <dd>{d.tiv === null ? "–" : `${d.tiv}M`}</dd>
                      </div>
                    </dl>
                  )}
                </li>
              );
            })}
          </ul>
          <Pager
            page={shownPage}
            size={ROWS}
            total={listed.length}
            onPage={(p) => {
              setPage(p);
              setOpenRow(null);
            }}
          />
        </div>

        <div className="deals-rank">
          <div className="switch" role="tablist" aria-label="Ranking">
            {(["suppliers", "recipients"] as Side[]).map((s) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={side === s}
                className={side === s ? "is-on" : undefined}
                onClick={() => {
                  setSide(s);
                  setRankPage(0);
                }}
              >
                {s === "suppliers" ? "Suppliers" : "Recipients"}
              </button>
            ))}
          </div>
          <ul className="rank-list">
            {ranks.slice(shownRank * ROWS, (shownRank + 1) * ROWS).map((r) => (
              <li key={r.name}>
                <button
                  type="button"
                  className={country === r.name ? "is-on" : undefined}
                  onClick={() => choose(country === r.name ? ALL : r.name)}
                >
                  <span className="rank-name">{r.name}</span>
                  <span className="rank-bar" aria-hidden="true">
                    <span style={{ width: `${(r.tiv / top) * 100}%` }} />
                  </span>
                  <span className="rank-num">{r.tiv.toLocaleString()}</span>
                </button>
              </li>
            ))}
          </ul>
          <Pager page={shownRank} size={ROWS} total={ranks.length} onPage={setRankPage} />
        </div>
      </div>

      <p className="fine-print">{data.credit}</p>
    </section>
  );
}
