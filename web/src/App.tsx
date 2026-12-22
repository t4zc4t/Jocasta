import {
  Fragment,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowUpRight,
  Bell,
  Check,
  FileSearch,
  Filter,
  Globe,
  Layers,
  MapPin,
  Menu,
  Shield,
  Activity,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  Target,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  LAYERS,
  SAMPLE_RECORDS,
  SIGNALS,
  SOURCE_CANDIDATES,
  buildMetrics,
  needsReview,
  pad,
  withConnected,
  type LayerId,
  type Metric,
  type Signal,
} from "./data/sample";
import { toRecords, toSignal } from "./data/fromApi";
import MapGuard from "./components/MapGuard";
import {
  useApiEvents,
  useApiRange,
  useApiSources,
  useApiStatus,
  type ApiStatus,
} from "./lib/api";
import { useAtlas } from "./lib/atlas";
import { useDismiss } from "./lib/dismiss";
import { usePublished } from "./lib/published";
import { useTheme } from "./lib/theme";

const EventPanel = lazy(() => import("./components/EventPanel"));
const AtlasPlaces = lazy(() => import("./components/AtlasPlaces"));
const Chokepoints = lazy(() => import("./components/Chokepoints"));
const Forces = lazy(() => import("./components/Forces"));
const DarkWatch = lazy(() => import("./components/DarkWatch"));

// the replay box can't go past today
const TODAY = new Date().toISOString().slice(0, 10);

// maplibre is most of the bundle, so load it in its own chunk
const WorldMap = lazy(() => import("./components/WorldMap"));

type ViewId = "overview" | "evidence" | "atlas" | "forces" | "movement" | "research";

const VIEWS: {
  id: ViewId;
  label: string;
  icon: LucideIcon;
  title: string;
  lede: string;
}[] = [
  {
    id: "overview",
    label: "Overview",
    icon: Globe,
    title: "Global overview",
    lede: "What has been reported, where, and the evidence behind each record.",
  },
  {
    id: "evidence",
    label: "Evidence",
    icon: FileSearch,
    title: "Evidence graph",
    lede: "Claims, the sources they came from, and whether anyone independent agrees.",
  },
  {
    id: "atlas",
    label: "Atlas",
    icon: MapPin,
    title: "Strategic atlas",
    lede: "Documented, permanent places only.",
  },
  {
    id: "forces",
    label: "Forces",
    icon: Shield,
    title: "Forces",
    lede: "Military size, spending and nuclear arsenals by country.",
  },
  {
    id: "movement",
    label: "Movement",
    icon: Activity,
    title: "Movement watch",
    lede: "Military aircraft going dark, and ship traffic through the chokepoints.",
  },
  {
    id: "research",
    label: "Research",
    icon: Target,
    title: "Research lab",
    lede: "Baselines, replays and experiments, once the evidence core is solid.",
  },
];

const API_LABEL: Record<ApiStatus, string> = {
  checking: "Checking",
  online: "API online",
  offline: "API offline",
  none: "Static build",
};

// thousands of rows in one list freezes the page
const FEED_LIMIT = 150;

const ALL_LAYERS: Record<LayerId, boolean> = {
  events: true,
  aviation: true,
  maritime: true,
  sites: true,
  energy: true,
};

// every layer at once buries the map, so each page opens on its own set
const EVENTS_ONLY: Record<LayerId, boolean> = {
  events: true,
  aviation: false,
  maritime: false,
  sites: false,
  energy: false,
};
const ATLAS_ONLY: Record<LayerId, boolean> = {
  events: false,
  aviation: true,
  maritime: true,
  sites: true,
  energy: true,
};

function MapLoading() {
  return (
    <>
      <div className="map-canvas" />
      <div className="map-status">
        <span className="dot" />
        Loading map
      </div>
    </>
  );
}

function MetricCard({ metric }: { metric: Metric }) {
  const Icon = metric.icon;
  return (
    <article className="card metric">
      <div className="metric-head">
        <Icon size={15} strokeWidth={1.7} />
        <span>{metric.change}</span>
      </div>
      <div className="metric-value">{metric.value}</div>
      <div className="metric-label">{metric.label}</div>
      <div className="metric-detail">{metric.detail}</div>
    </article>
  );
}

function SignalRow({
  signal,
  onOpen,
}: {
  signal: Signal;
  onOpen: (eventId: string) => void;
}) {
  const id = signal.eventId;
  return (
    <article
      className={`signal status-${signal.status.toLowerCase()} ${id ? "is-link" : ""}`}
      onClick={id ? () => onOpen(id) : undefined}
      onKeyDown={
        id
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpen(id);
              }
            }
          : undefined
      }
      role={id ? "button" : undefined}
      tabIndex={id ? 0 : undefined}
    >
      <div className="signal-top">
        <span className="signal-category">{signal.category}</span>
        <span className="signal-time">{signal.time} ago</span>
      </div>
      <h3>{signal.title}</h3>
      <p>{signal.summary}</p>
      <span className="signal-status">{signal.status}</span>
    </article>
  );
}

export default function App() {
  const [theme, toggleTheme] = useTheme();
  const [view, setView] = useState<ViewId>("overview");
  const [query, setQuery] = useState("");
  const [onlyReview, setOnlyReview] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [layers, setLayers] = useState(EVENTS_ONLY);
  const [openEvent, setOpenEvent] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [asOf, setAsOf] = useState("");
  const [onlySource, setOnlySource] = useState("");
  const [kind, setKind] = useState("");

  const searchRef = useRef<HTMLInputElement | null>(null);

  const closePanel = useCallback(() => setOpenEvent(null), []);

  const api = useApiStatus();
  const atlas = useAtlas();
  const localEvents = useApiEvents(api.status, from, to, asOf, onlySource);
  const localRange = useApiRange(api.status);
  const localSources = useApiSources(api.status);
  const local = localEvents !== null;
  // without a local api, read the data files the public build ships
  const published = usePublished(
    api.status === "none" || api.status === "offline",
    from,
    to,
    onlySource,
  );
  const apiEvents = localEvents ?? published?.events ?? null;
  const dataRange = localRange ?? published?.range ?? null;
  const apiSources = local ? localSources : (published?.sources ?? localSources);
  const live = apiEvents !== null;

  // the api already filtered by date, samples have no dates
  const datedEvents = useMemo(
    () =>
      apiEvents && kind ? apiEvents.filter((e) => e.category === kind) : apiEvents,
    [apiEvents, kind],
  );

  const signals = useMemo(
    () => (datedEvents ? datedEvents.map(toSignal) : SIGNALS),
    [datedEvents],
  );
  const records = useMemo(
    () => {
      const events = datedEvents
        ? toRecords(datedEvents)
        : SAMPLE_RECORDS.filter((r) => r.kind === "events");
      // real places replace the sample air, sea and site points once loaded
      return [
        ...events,
        ...(atlas ?? SAMPLE_RECORDS.filter((r) => r.kind !== "events")),
      ];
    },
    [datedEvents, atlas],
  );
  const sources = useMemo(
    () => withConnected(apiSources.map((s) => s.id)),
    [apiSources],
  );
  const metrics = useMemo(
    () => buildMetrics(signals, records, live, sources, local),
    [signals, records, live, sources, local],
  );
  // every source on screen gets named and linked, GDELT's terms ask for it
  const credited = apiSources.filter((s) => s.id !== "jocasta-demo");

  const current = VIEWS.find((v) => v.id === view) ?? VIEWS[0];

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return signals.filter((s) => {
      const matches =
        !q ||
        `${s.title} ${s.summary} ${s.category} ${s.id}`
          .toLowerCase()
          .includes(q);
      return matches && (!onlyReview || needsReview(s));
    });
  }, [signals, query, onlyReview]);

  // "/" jumps to search
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;
      if (event.key === "/" && !typing) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const closeNotes = useCallback(() => setShowNotes(false), []);
  const closeMenu = useCallback(() => setShowMenu(false), []);
  useDismiss(showNotes, closeNotes, "[data-notes]");
  useDismiss(showMenu, closeMenu, "[data-menu]");

  function openView(id: ViewId) {
    setView(id);
    setLayers(id === "atlas" ? ATLAS_ONLY : EVENTS_ONLY);
    setShowMenu(false);
  }

  const themeButton = (
    <button
      type="button"
      className="icon-btn theme-btn"
      onClick={toggleTheme}
      aria-label={theme === "mafia" ? "Switch to light theme" : "Switch to dark theme"}
      title={theme === "mafia" ? "Agency (light)" : "Mafia (dark)"}
    >
      {theme === "mafia" ? <Sun size={16} /> : <Moon size={16} />}
      <span className="theme-name">{theme === "mafia" ? "Mafia" : "Agency"}</span>
    </button>
  );

  return (
    <div className="page">
      <header className="masthead">
        <div className="brand">
          <div className="moon" aria-hidden="true">
            <span className="moon-halo" />
            <span className="moon-disc" />
          </div>
          <div>
            <div className="brand-name">Jocasta</div>
            <div className="brand-sub">Evidence before inference</div>
          </div>
        </div>

        <div className="masthead-tools">
          <label className="search">
            <Search size={15} />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search records"
              aria-label="Search records"
            />
            <kbd>/</kbd>
          </label>

          <span className={`api-pill api-${api.status}`} title="Local evidence API">
            <span className="dot" />
            {API_LABEL[api.status]}
            {api.version && <span className="api-version">v{api.version}</span>}
          </span>

          {themeButton}

          <button
            type="button"
            className={`icon-btn ${showNotes ? "is-on" : ""}`}
            onClick={() => setShowNotes((v) => !v)}
            aria-label="Toggle notes"
            aria-expanded={showNotes}
            data-notes
          >
            <Bell size={16} />
          </button>

          {showNotes && (
            <div className="notes" data-notes>
              <div className="notes-head">
                <span>Workspace notes</span>
                <button type="button" onClick={() => setShowNotes(false)} aria-label="Close notes">
                  <X size={14} />
                </button>
              </div>
              <p>
                {live
                  ? local
                    ? "Local API connected."
                    : "Published data files."
                  : "Sample records, no API found."}
              </p>
              <p>Not a live feed or official intelligence.</p>
            </div>
          )}
        </div>

        <button
          type="button"
          className={`icon-btn menu-btn ${showMenu ? "is-on" : ""}`}
          onClick={() => setShowMenu((v) => !v)}
          aria-label={showMenu ? "Close menu" : "Open menu"}
          aria-expanded={showMenu}
          data-menu
        >
          {showMenu ? <X size={18} /> : <Menu size={18} />}
        </button>

        {showMenu && (
          <div className="phone-menu" data-menu>
            <label className="search">
              <Search size={15} />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search records"
                aria-label="Search records"
              />
            </label>
            <nav className="phone-links" aria-label="Sections">
              {VIEWS.map((v) => {
                const Icon = v.icon;
                return (
                  <button
                    key={v.id}
                    type="button"
                    className={`phone-link ${view === v.id ? "is-on" : ""}`}
                    onClick={() => openView(v.id)}
                    aria-current={view === v.id ? "page" : undefined}
                  >
                    <Icon size={15} strokeWidth={1.7} />
                    {v.label}
                  </button>
                );
              })}
            </nav>
            {themeButton}
          </div>
        )}
      </header>

      <nav className="tabs" aria-label="Sections">
        {VIEWS.map((v) => {
          const Icon = v.icon;
          return (
            <button
              key={v.id}
              type="button"
              className={`tab ${view === v.id ? "is-on" : ""}`}
              onClick={() => openView(v.id)}
              aria-current={view === v.id ? "page" : undefined}
            >
              <Icon size={15} strokeWidth={1.7} />
              {v.label}
              {v.id === "evidence" && <span className="tab-count">{pad(signals.length)}</span>}
            </button>
          );
        })}
      </nav>

      <div className={`notice ${live ? "is-live" : ""}`}>
        <strong>{live ? (local ? "Local data" : "Published data") : "Demonstration"}</strong>
        <span>
          {live ? (
            <>
              {credited.length === 0
                ? "Local API"
                : credited.map((s, i) => (
                    <Fragment key={s.id}>
                      {i > 0 && ", "}
                      {s.url ? (
                        <a href={s.url} target="_blank" rel="noreferrer">
                          {s.name}
                        </a>
                      ) : (
                        s.name
                      )}
                    </Fragment>
                  ))}
              {" · not a live feed"}
            </>
          ) : (
            "Synthetic placeholders only"
          )}
        </span>
      </div>

      <main className="content">
        <section className="intro">
          <h1>{current.title}</h1>
          <p>{current.lede}</p>
          <div className="seal" aria-hidden="true">
            証
          </div>
        </section>

        {live && (view === "overview" || view === "evidence") && (
          <section className="dates" aria-label="Date range">
            <label>
              From
              <input
                type="date"
                value={from}
                min={dataRange?.first}
                max={to || dataRange?.last}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label>
              To
              <input
                type="date"
                value={to}
                min={from || dataRange?.first}
                max={dataRange?.last}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
            <label>
              Type
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="">All</option>
                <option value="conflict">Conflict</option>
                <option value="protest">Protest</option>
              </select>
            </label>
            {credited.length > 1 && (
              <label>
                Source
                <select
                  value={onlySource}
                  onChange={(e) => setOnlySource(e.target.value)}
                >
                  <option value="">All</option>
                  {credited.map((s) => (
                    <option key={s.id} value={s.id}>
                      {SOURCE_CANDIDATES.find((c) => c.sourceId === s.id)?.name ??
                        s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {local && (
              <label>
                As of
                <input
                  type="date"
                  value={asOf}
                  max={TODAY}
                  onChange={(e) => setAsOf(e.target.value)}
                />
              </label>
            )}
            {dataRange && (
              <span className="dates-hint">
                Data covers {dataRange.first} to {dataRange.last}
              </span>
            )}
            {(from || to || asOf || onlySource || kind) && (
              <button
                type="button"
                className="ghost-btn"
                onClick={() => {
                  setFrom("");
                  setTo("");
                  setAsOf("");
                  setOnlySource("");
                  setKind("");
                }}
              >
                <X size={13} />
                Clear filters
              </button>
            )}
          </section>
        )}

        {view === "overview" && (
          <section className="metrics" aria-label="Counts">
            {metrics.map((m) => (
              <MetricCard key={m.label} metric={m} />
            ))}
          </section>
        )}

        {view === "forces" && (
          <Suspense fallback={null}>
            <Forces />
          </Suspense>
        )}

        {view === "movement" && (
          <Suspense fallback={null}>
            <DarkWatch />
            <Chokepoints />
          </Suspense>
        )}

        {(view === "overview" || view === "evidence" || view === "atlas") && (
        <section className={`grid ${view === "atlas" ? "grid-single" : ""}`}>
          <article className="card map-card">
            <div className="card-head">
              <div>
                <h2>Map</h2>
                <p>
                  {view === "atlas"
                    ? "Military bases, sea chokepoints and energy sites"
                    : live
                      ? local
                        ? "Newest records from the local API"
                        : "Newest published records"
                      : "Sample records"}
                </p>
              </div>
              <button
                type="button"
                className="ghost-btn"
                onClick={() => setLayers(ALL_LAYERS)}
                title="Show every layer"
              >
                <Layers size={14} />
                All layers
              </button>
            </div>

            <div className="map-shell">
              <MapGuard>
                <Suspense fallback={<MapLoading />}>
                  <WorldMap activeLayers={layers} records={records} />
                </Suspense>
              </MapGuard>
              <span className="map-count">
                {pad(records.filter((r) => layers[r.kind]).length)}{" "}
                {view === "atlas" ? "places" : live ? (local ? "local records" : "published records") : "sample records"}
              </span>
              <div className="legend">
                {LAYERS.map((layer) => {
                  const on = layers[layer.id];
                  const Icon = layer.icon;
                  return (
                    <button
                      key={layer.id}
                      type="button"
                      className={`legend-item ${on ? "is-on" : ""}`}
                      aria-pressed={on}
                      onClick={() => setLayers((c) => ({ ...c, [layer.id]: !c[layer.id] }))}
                    >
                      <span className="swatch" style={{ background: layer.color }} />
                      <Icon size={13} />
                      {layer.label}
                      {on && <Check size={12} />}
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="fine-print">
              <ShieldCheck size={13} />
              {live
                ? "Positions rounded to ~11 km."
                : "Synthetic positions."}{" "}
              No borders drawn, no position on disputed territory.
              {atlas && " Places from Wikidata, rounded to ~1 km."}
            </p>
          </article>

          {view !== "atlas" && (
          <article className="card feed-card">
            <div className="card-head">
              <div>
                <h2>Signals</h2>
                <p>
                  {visible.length} of {signals.length}
                  {query && ` matching "${query}"`}
                </p>
              </div>
              <button
                type="button"
                className={`ghost-btn ${onlyReview ? "is-on" : ""}`}
                onClick={() => setOnlyReview((v) => !v)}
                aria-pressed={onlyReview}
              >
                <Filter size={14} />
                {onlyReview ? "Needs review" : "All"}
              </button>
            </div>

            <div className="feed">
              {visible.slice(0, FEED_LIMIT).map((s) => (
                <SignalRow key={s.id} signal={s} onOpen={setOpenEvent} />
              ))}
              {visible.length > FEED_LIMIT && (
                <p className="feed-more">
                  Showing the newest {FEED_LIMIT}. Search to narrow it down.
                </p>
              )}
              {visible.length === 0 && (
                <div className="empty">
                  <p>Nothing matches.</p>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => {
                      setQuery("");
                      setOnlyReview(false);
                    }}
                  >
                    Reset
                  </button>
                </div>
              )}
            </div>
          </article>
          )}
        </section>
        )}

        {view === "atlas" && atlas && (
          <Suspense fallback={null}>
            <AtlasPlaces places={atlas} layers={layers} query={query} />
          </Suspense>
        )}

        {(view === "overview" || view === "research") && (
        <section className="grid grid-even">
          <article className="card">
            <div className="card-head">
              <div>
                <h2>Sources</h2>
                <p>Only used within their licence and terms</p>
              </div>
            </div>
            <ul className="sources">
              {sources.map((source) => {
                const Icon = source.icon;
                return (
                  <li key={source.name} className={`source s-${source.status.replace(" ", "-").toLowerCase()}`}>
                    <Icon size={15} strokeWidth={1.7} />
                    <div>
                      <strong>{source.name}</strong>
                      <span>{source.description}</span>
                    </div>
                    <em>{source.status}</em>
                  </li>
                );
              })}
            </ul>
          </article>

          <article className="card">
            <div className="card-head">
              <div>
                <h2>Method</h2>
                <p>The order every record goes through</p>
              </div>
            </div>
            <ol className="method">
              <li>
                <strong>Observe</strong>
                <span>Record it from a known source</span>
              </li>
              <li>
                <strong>Corroborate</strong>
                <span>Trace it, look for independent agreement</span>
              </li>
              <li>
                <strong>Assess</strong>
                <span>Judge it, keep every past version</span>
              </li>
            </ol>
            <a className="more" href="https://github.com/t4zc4t/Jocasta#how-it-works">
              How it works <ArrowUpRight size={13} />
            </a>
          </article>
        </section>
        )}
      </main>

      {openEvent && (
        <Suspense fallback={null}>
          <EventPanel
            eventId={openEvent}
            onClose={closePanel}
            asOf={local ? asOf : ""}
            record={
              local
                ? undefined
                : published?.events.find((e) => e.event_id === openEvent)
            }
          />
        </Suspense>
      )}

      <footer className="footer">
        <span>Jocasta · open source research, not official intelligence</span>
        <span>v0.1.0</span>
      </footer>
    </div>
  );
}
