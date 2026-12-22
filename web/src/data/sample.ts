import {
  Activity,
  Building2,
  Check,
  Database,
  FileSearch,
  Globe,
  Plane,
  Radio,
  Ship,
  Zap,
  type LucideIcon,
} from "lucide-react";

// Demo records only. Nothing here is real data.

export type LayerId = "events" | "aviation" | "maritime" | "sites" | "energy";

export type SignalStatus = "REVIEW" | "CONFLICT" | "TRACEABLE" | "UPDATED";

export type Signal = {
  id: string;
  category: string;
  title: string;
  summary: string;
  status: SignalStatus;
  time: string;
  icon: LucideIcon;
  accent: string;
  // only real events have one, it opens the detail panel
  eventId?: string;
};

export type MapLayer = {
  id: LayerId;
  label: string;
  icon: LucideIcon;
  color: string;
  mapLayerId: string;
};

export type SampleRecord = {
  kind: LayerId;
  label: string;
  coordinates: [number, number];
  // shown when the point is clicked
  meta?: string;
  detail?: string;
  source?: string;
  // atlas places only, for the places list
  country?: string;
  type?: string;
};

export type Metric = {
  label: string;
  value: string;
  detail: string;
  change: string;
  direction: "up" | "down" | "neutral";
  icon: LucideIcon;
  color: string;
};

export const SIGNALS: Signal[] = [
  {
    id: "SIG-DEMO-001",
    category: "EVENT REPORT",
    title: "Synthetic event cluster A",
    summary:
      "Example records are grouped for testing source lineage and corroboration.",
    status: "REVIEW",
    time: "12m",
    icon: Radio,
    accent: "amber",
  },
  {
    id: "SIG-DEMO-002",
    category: "SOURCE CONFLICT",
    title: "Conflicting sample claims",
    summary:
      "Two fictional reports disagree on the timing of an illustrative event.",
    status: "CONFLICT",
    time: "26m",
    icon: FileSearch,
    accent: "red",
  },
  {
    id: "SIG-DEMO-003",
    category: "DATA MOVEMENT",
    title: "Regional baseline deviation",
    summary:
      "A synthetic aggregate differs from its example historical baseline.",
    status: "REVIEW",
    time: "41m",
    icon: Activity,
    accent: "blue",
  },
  {
    id: "SIG-DEMO-004",
    category: "SOURCE UPDATE",
    title: "Reference record revised",
    summary:
      "An example source record has a new version available for inspection.",
    status: "UPDATED",
    time: "1h",
    icon: Database,
    accent: "violet",
  },
  {
    id: "SIG-DEMO-005",
    category: "EVIDENCE TRACE",
    title: "Duplicate reporting identified",
    summary:
      "A demonstration source chain links derivative reports to one origin.",
    status: "TRACEABLE",
    time: "2h",
    icon: Check,
    accent: "green",
  },
];

export const LAYERS: MapLayer[] = [
  {
    id: "events",
    label: "Events",
    icon: Radio,
    color: "#E8475B",
    mapLayerId: "demo-events",
  },
  {
    id: "aviation",
    label: "Air",
    icon: Plane,
    color: "#C8A97E",
    mapLayerId: "demo-aviation",
  },
  {
    id: "maritime",
    label: "Sea",
    icon: Ship,
    color: "#8FA9A3",
    mapLayerId: "demo-maritime",
  },
  {
    id: "sites",
    label: "Sites",
    icon: Building2,
    // cooler than air's sand, so the two read apart on the map
    color: "#8C9AB8",
    mapLayerId: "demo-sites",
  },
  {
    id: "energy",
    label: "Energy",
    icon: Zap,
    color: "#8FBF3F",
    mapLayerId: "demo-energy",
  },
];

export const SAMPLE_RECORDS: SampleRecord[] = [
  { kind: "events", label: "Synthetic event cluster A", coordinates: [-31, 25] },
  {
    kind: "aviation",
    label: "Synthetic aviation aggregate B",
    coordinates: [37, 14],
  },
  {
    kind: "maritime",
    label: "Synthetic maritime pattern C",
    coordinates: [112, -12],
  },
  {
    kind: "sites",
    label: "Synthetic public-site record D",
    coordinates: [71, 48],
  },
  {
    kind: "energy",
    label: "Synthetic energy site E",
    coordinates: [5, 56],
  },
];

export type SourceCandidate = {
  name: string;
  description: string;
  status: "CONNECTED" | "NOT CONNECTED" | "PLANNED";
  icon: LucideIcon;
  // registry id in the api, so the card can tell when it's actually loaded
  sourceId?: string;
};

export const SOURCE_CANDIDATES: SourceCandidate[] = [
  {
    name: "UCDP GED",
    description: "Historical conflict events, CC BY 4.0",
    status: "NOT CONNECTED",
    icon: Database,
    sourceId: "ucdp-ged",
  },
  {
    name: "GDELT",
    description: "News-coded events, unverified",
    status: "NOT CONNECTED",
    icon: Radio,
    sourceId: "gdelt",
  },
  // these build into the site's own data files on every deploy
  {
    name: "Wikidata",
    description: "Military bases and chokepoints, CC0",
    status: "CONNECTED",
    icon: Plane,
  },
  {
    name: "IMF PortWatch",
    description: "Ship traffic through chokepoints",
    status: "CONNECTED",
    icon: Ship,
  },
  {
    name: "World Bank",
    description: "Military spending and personnel",
    status: "CONNECTED",
    icon: Building2,
  },
];

export function withConnected(ids: string[]): SourceCandidate[] {
  return SOURCE_CANDIDATES.map((source) =>
    source.sourceId && ids.includes(source.sourceId)
      ? { ...source, status: "CONNECTED" }
      : source,
  );
}

export function needsReview(signal: Signal) {
  return signal.status === "REVIEW" || signal.status === "CONFLICT";
}

export function pad(count: number) {
  return String(count).padStart(2, "0");
}

// every number here is counted from whatever records are on screen
export function buildMetrics(
  signals: Signal[],
  records: SampleRecord[],
  live: boolean,
  sources: SourceCandidate[] = SOURCE_CANDIDATES,
  local = true,
): Metric[] {
  const connectedCount = sources.filter((s) => s.status === "CONNECTED").length;
  const reviewCount = signals.filter(needsReview).length;
  const conflictCount = signals.filter((s) => s.status === "CONFLICT").length;
  const updatedCount = signals.filter((s) => s.status === "UPDATED").length;

  return [
    {
      label: live ? "Events" : "Sample signals",
      value: pad(signals.length),
      detail: live ? (local ? "From the local API" : "From the published files") : "Synthetic records",
      change: live ? (local ? "Local" : "Published") : "Demo",
      direction: "neutral",
      icon: Database,
      color: "blue",
    },
    {
      label: "Signals to review",
      value: pad(reviewCount),
      detail: "Review or conflict",
      change: live
        ? `${updatedCount} revised`
        : `${conflictCount} conflict${conflictCount === 1 ? "" : "s"}`,
      direction: "neutral",
      icon: Radio,
      color: "amber",
    },
    {
      label: "Map records",
      value: pad(records.length),
      detail: live ? "Events and places" : "Synthetic points",
      change: `${LAYERS.length} layers`,
      direction: "neutral",
      icon: Globe,
      color: "violet",
    },
    {
      label: "Sources connected",
      value: `${connectedCount}/${sources.length}`,
      detail: connectedCount ? (local ? "Loaded in the local API" : "In the published files") : "Connectors planned",
      change: connectedCount ? (local ? "Local" : "Published") : "Not live",
      direction: "neutral",
      icon: Activity,
      color: "green",
    },
  ];
}
