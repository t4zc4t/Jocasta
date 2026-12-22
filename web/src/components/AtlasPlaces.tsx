import { useMemo, useState } from "react";
import { LAYERS, type LayerId, type SampleRecord } from "../data/sample";
import Pager, { clampPage } from "./Pager";
import Picker, { type PickerOption } from "./Picker";

type Rank = { name: string; count: number };
type Side = "countries" | "types";

type AtlasPlacesProps = {
  places: SampleRecord[];
  layers: Record<LayerId, boolean>;
  query: string;
};

const ROWS = 8;
// rank rows are shorter, more of them fill the same height
const RANK_ROWS = 11;
const ALL = "";

const LAYER_LABEL = Object.fromEntries(LAYERS.map((l) => [l.id, l.label]));

function rank(places: SampleRecord[], key: "country" | "type"): Rank[] {
  const totals = new Map<string, number>();
  for (const p of places) {
    const name = p[key];
    if (name) totals.set(name, (totals.get(name) ?? 0) + 1);
  }
  return [...totals]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

// the atlas as a list: follows the map's layers and the search box
export default function AtlasPlaces({ places, layers, query }: AtlasPlacesProps) {
  const [country, setCountry] = useState(ALL);
  const [type, setType] = useState(ALL);
  const [side, setSide] = useState<Side>("countries");
  const [page, setPage] = useState(0);
  const [rankPage, setRankPage] = useState(0);
  const [openRow, setOpenRow] = useState<SampleRecord | null>(null);

  const onLayers = useMemo(
    () =>
      places
        .filter((p) => layers[p.kind])
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { ignorePunctuation: true })),
    [places, layers],
  );

  const options = useMemo<PickerOption[]>(() => {
    const ranks = rank(onLayers, "country").sort((a, b) => a.name.localeCompare(b.name));
    return [
      { value: ALL, label: "All countries", note: onLayers.length.toLocaleString() },
      ...ranks.map((r) => ({ value: r.name, label: r.name, note: String(r.count) })),
    ];
  }, [onLayers]);

  const listed = useMemo(() => {
    const q = query.trim().toLowerCase();
    return onLayers.filter(
      (p) =>
        (country === ALL || p.country === country) &&
        (type === ALL || p.type === type) &&
        (!q || p.label.toLowerCase().includes(q)),
    );
  }, [onLayers, country, type, query]);

  // the ranking follows the picked country, but not a picked type
  const ranked = rank(
    country === ALL ? onLayers : onLayers.filter((p) => p.country === country),
    side === "countries" ? "country" : "type",
  );
  const top = ranked[0]?.count || 1;
  const shownPage = clampPage(page, ROWS, listed.length);
  const rows = listed.slice(shownPage * ROWS, (shownPage + 1) * ROWS);
  const shownRank = clampPage(rankPage, RANK_ROWS, ranked.length);

  const reset = () => {
    setPage(0);
    setOpenRow(null);
  };
  const chooseCountry = (name: string) => {
    setCountry(name);
    setRankPage(0);
    reset();
  };
  const picked = side === "countries" ? country : type;

  return (
    <section className="card atlas-places" aria-label="Places">
      <div className="card-head">
        <div>
          <h2>Places</h2>
          <p>{listed.length.toLocaleString()} on the map's layers</p>
        </div>
        <Picker label="Country" value={country} options={options} onChange={chooseCountry} />
      </div>

      <div className="split-body">
        <div className="split-list">
          {rows.length === 0 && <p className="panel-note">Nothing matches.</p>}
          <ul>
            {rows.map((p) => {
              const open = openRow === p;
              return (
                <li key={`${p.label}-${p.coordinates.join()}`}>
                  <button
                    type="button"
                    className={`list-row ${open ? "is-open" : ""}`}
                    aria-expanded={open}
                    onClick={() => setOpenRow(open ? null : p)}
                  >
                    <span className="list-title">
                      <span className="list-name">{p.label}</span>
                    </span>
                    <span className="list-num">{LAYER_LABEL[p.kind]}</span>
                    <span className="list-sub">
                      {[p.type, p.country].filter(Boolean).join(" · ")}
                    </span>
                  </button>
                  {open && (
                    <dl className="list-detail">
                      <div>
                        <dt>Type</dt>
                        <dd>{p.type ?? "–"}</dd>
                      </div>
                      <div>
                        <dt>Country</dt>
                        <dd>{p.country || "–"}</dd>
                      </div>
                      <div>
                        <dt>Lat</dt>
                        <dd>{p.coordinates[1].toFixed(2)}</dd>
                      </div>
                      <div>
                        <dt>Lon</dt>
                        <dd>{p.coordinates[0].toFixed(2)}</dd>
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
            onPage={(n) => {
              setPage(n);
              setOpenRow(null);
            }}
          />
        </div>

        <div className="split-rank">
          <div className="switch" role="tablist" aria-label="Ranking">
            {(["countries", "types"] as Side[]).map((s) => (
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
                {s === "countries" ? "Countries" : "Types"}
              </button>
            ))}
          </div>
          <ul className="rank-list">
            {ranked.slice(shownRank * RANK_ROWS, (shownRank + 1) * RANK_ROWS).map((r) => (
              <li key={r.name}>
                <button
                  type="button"
                  className={picked === r.name ? "is-on" : undefined}
                  onClick={() => {
                    const next = picked === r.name ? ALL : r.name;
                    if (side === "countries") chooseCountry(next);
                    else {
                      setType(next);
                      reset();
                    }
                  }}
                >
                  <span className="rank-name">{r.name}</span>
                  <span className="rank-bar" aria-hidden="true">
                    <span style={{ width: `${(r.count / top) * 100}%` }} />
                  </span>
                  <span className="rank-num">{r.count.toLocaleString()}</span>
                </button>
              </li>
            ))}
          </ul>
          <Pager page={shownRank} size={RANK_ROWS} total={ranked.length} onPage={setRankPage} />
        </div>
      </div>
    </section>
  );
}
