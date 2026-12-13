import { useEffect, useState } from "react";

// the local api only exists on your own machine, so the public build skips it
export const API_URL: string | undefined =
  import.meta.env.VITE_API_URL ??
  (import.meta.env.DEV ? "http://127.0.0.1:8000" : undefined);

// the map clusters now, so it can take the api's full page
const EVENT_LIMIT = 5000;

export type ApiStatus = "checking" | "online" | "offline" | "none";

export function useApiStatus(everyMs = 15000): {
  status: ApiStatus;
  version?: string;
} {
  const [state, setState] = useState<{ status: ApiStatus; version?: string }>({
    status: API_URL ? "checking" : "none",
  });

  useEffect(() => {
    if (!API_URL) {
      return;
    }

    let stopped = false;

    async function check() {
      try {
        const response = await fetch(`${API_URL}/health`, {
          signal: AbortSignal.timeout(3000),
        });
        const body = (await response.json()) as { version?: string };
        if (!stopped) {
          setState(
            response.ok
              ? { status: "online", version: body.version }
              : { status: "offline" },
          );
        }
      } catch {
        if (!stopped) {
          setState({ status: "offline" });
        }
      }
    }

    check();
    const timer = window.setInterval(check, everyMs);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [everyMs]);

  return state;
}

export type ApiEvent = {
  event_id: string;
  version: number;
  title: string;
  summary: string;
  category: string;
  place: { name: string; lat: number | null; lon: number | null };
  confidence: "unverified" | "low" | "medium" | "high";
  started_at: string;
  ended_at: string | null;
  recorded_by: string;
  recorded_at: string;
};

// pulls events from the local api once it's online, null means "use samples"
export function useApiEvents(
  status: ApiStatus,
  from = "",
  to = "",
  asOf = "",
  source = "",
): ApiEvent[] | null {
  const [events, setEvents] = useState<ApiEvent[] | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (status !== "online" || !API_URL) {
      return;
    }

    let stopped = false;
    let retry: number | undefined;
    // a cold start on a big database can be slow, so wait longer each retry
    const wait = 20000 + Math.min(attempt, 4) * 10000;
    const query = new URLSearchParams({ limit: String(EVENT_LIMIT) });
    if (from) query.set("start", from);
    if (to) query.set("end", to);
    // replay: what the store knew at the end of that day
    if (asOf) query.set("as_of", `${asOf}T23:59:59Z`);
    if (source) query.set("source", source);
    fetch(`${API_URL}/events?${query}`, {
      signal: AbortSignal.timeout(wait),
    })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json();
      })
      .then((body: ApiEvent[]) => {
        if (!stopped) {
          // an empty pick is still live data, only an empty database falls back
          setEvents(
            body.length > 0 || from || to || asOf || source ? body : null,
          );
        }
      })
      .catch(() => {
        if (!stopped) {
          retry = window.setTimeout(() => setAttempt((n) => n + 1), 5000);
        }
      });

    return () => {
      stopped = true;
      window.clearTimeout(retry);
    };
  }, [status, attempt, from, to, asOf, source]);

  // stale events never show once the api goes away
  return status === "online" ? events : null;
}

export type ApiRange = { first: string; last: string; count: number };

// first and last day across the whole database, not just what's loaded
export function useApiRange(status: ApiStatus): ApiRange | null {
  const [range, setRange] = useState<ApiRange | null>(null);

  useEffect(() => {
    if (status !== "online" || !API_URL) {
      return;
    }
    let stopped = false;
    fetch(`${API_URL}/events/range`, { signal: AbortSignal.timeout(20000) })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: ApiRange | null) => {
        if (!stopped && body?.first) setRange(body);
      })
      .catch(() => {});
    return () => {
      stopped = true;
    };
  }, [status]);

  return status === "online" ? range : null;
}

export type ApiSource = {
  id: string;
  name: string;
  attribution: string;
  url?: string;
};

export function useApiSources(status: ApiStatus): ApiSource[] {
  const [sources, setSources] = useState<ApiSource[]>([]);

  useEffect(() => {
    if (status !== "online" || !API_URL) {
      return;
    }
    let stopped = false;
    fetch(`${API_URL}/sources?in_use=true`, { signal: AbortSignal.timeout(5000) })
      .then((response) => (response.ok ? response.json() : []))
      .then((body: ApiSource[]) => {
        if (!stopped) {
          setSources(body);
        }
      })
      .catch(() => {});
    return () => {
      stopped = true;
    };
  }, [status]);

  return status === "online" ? sources : [];
}

export type ApiVersion = ApiEvent & {
  record_id: string;
  change_note: string | null;
};

export type ApiLink = {
  id: string;
  claim_id: string;
  relation: "supports" | "contradicts" | "mentions";
  independent: boolean | null;
  created_at: string;
};

export type ApiClaim = {
  id: string;
  source_id: string;
  text: string;
  quote: string | null;
  url: string | null;
  published_at: string | null;
  retrieved_at: string;
};

export type EventDetail = {
  history: ApiVersion[];
  evidence: { link: ApiLink; claim: ApiClaim | null }[];
};

// enough for the panel, a huge list wouldn't be readable anyway
const MAX_CLAIMS = 20;

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return response.json() as Promise<T>;
}

export async function loadEventDetail(
  eventId: string,
  asOf = "",
): Promise<EventDetail> {
  if (!API_URL) throw new Error("no api");
  // same end-of-day moment the event list replays to
  const when = asOf ? `?as_of=${asOf}T23:59:59Z` : "";
  const [history, links] = await Promise.all([
    getJson<ApiVersion[]>(`/events/${eventId}/history${when}`),
    getJson<ApiLink[]>(`/events/${eventId}/evidence${when}`),
  ]);
  const evidence = await Promise.all(
    links.slice(0, MAX_CLAIMS).map(async (link) => ({
      link,
      claim: await getJson<ApiClaim>(`/claims/${link.claim_id}`).catch(
        () => null,
      ),
    })),
  );
  return { history, evidence };
}
