import { useEffect, useState } from "react";
import type { ApiRange, ApiSource, ApiVersion, EventDetail } from "./api";

// the public site has no api, so the build ships the events as monthly
// json files (python -m jocasta.export) and this reads those instead
const DATA_URL = `${import.meta.env.BASE_URL}data/`;
const EVENT_LIMIT = 5000;

type Index = ApiRange & {
  months: Record<string, number>;
  sources: ApiSource[];
};

export type Published = {
  events: ApiVersion[];
  range: ApiRange;
  sources: ApiSource[];
};

let index: Promise<Index | null> | undefined;
const months = new Map<string, Promise<ApiVersion[]>>();
const evidence = new Map<string, Promise<Record<string, Partial<EventDetail>>>>();

function getJson<T>(name: string): Promise<T> {
  return fetch(DATA_URL + name, { signal: AbortSignal.timeout(30000) }).then(
    (response) => {
      if (!response.ok) throw new Error(String(response.status));
      return response.json() as Promise<T>;
    },
  );
}

function loadIndex(): Promise<Index | null> {
  index ??= getJson<Index>("index.json")
    .then((body) => (body.count > 0 ? body : null))
    .catch(() => null);
  return index;
}

function loadMonth(month: string): Promise<ApiVersion[]> {
  let found = months.get(month);
  if (!found) {
    found = getJson<ApiVersion[]>(`events-${month}.json`);
    // a failed month can be tried again on the next pick
    found.catch(() => months.delete(month));
    months.set(month, found);
  }
  return found;
}

// evidence comes in its own monthly file, only once a panel asks for it
export async function loadPublishedDetail(
  record: ApiVersion,
): Promise<EventDetail> {
  const month = record.started_at.slice(0, 7);
  let found = evidence.get(month);
  if (!found) {
    found = getJson<Record<string, Partial<EventDetail>>>(
      `evidence-${month}.json`,
    );
    found.catch(() => evidence.delete(month));
    evidence.set(month, found);
  }
  const detail = (await found)[record.event_id] ?? {};
  return {
    history: detail.history ?? [record],
    evidence: detail.evidence ?? [],
  };
}

// same answer the api gives: newest first, inside the dates, capped
function fromSource(event: ApiVersion, source: string) {
  return !source || event.recorded_by.startsWith(`importer:${source}:`);
}

async function pick(
  from: string,
  to: string,
  source: string,
): Promise<Published | null> {
  const found = await loadIndex();
  if (!found) return null;

  const all = Object.keys(found.months).sort().reverse();
  let wanted: string[];
  if (from || to) {
    wanted = all.filter(
      (m) => (!from || m >= from.slice(0, 7)) && (!to || m <= to.slice(0, 7)),
    );
  } else if (source) {
    // month counts cover every source, so load until this one fills a page
    wanted = [];
    let total = 0;
    for (const m of all) {
      if (total >= EVENT_LIMIT) break;
      wanted.push(m);
      total += (await loadMonth(m)).filter((e) => fromSource(e, source)).length;
    }
  } else {
    // no dates picked, so take the newest months until there's a full page
    wanted = [];
    let total = 0;
    for (const m of all) {
      if (total >= EVENT_LIMIT) break;
      wanted.push(m);
      total += found.months[m];
    }
  }

  const loaded = (await Promise.all(wanted.map(loadMonth))).flat();
  const events = loaded
    .filter((e) => {
      const day = e.started_at.slice(0, 10);
      return (
        (!from || day >= from) && (!to || day <= to) && fromSource(e, source)
      );
    })
    .sort((a, b) => (a.started_at < b.started_at ? 1 : -1))
    .slice(0, EVENT_LIMIT);

  return {
    events,
    range: { first: found.first, last: found.last, count: found.count },
    sources: found.sources,
  };
}

export function usePublished(
  enabled: boolean,
  from = "",
  to = "",
  source = "",
): Published | null {
  const [data, setData] = useState<Published | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    pick(from, to, source)
      .then((result) => {
        if (!stopped) setData(result);
      })
      .catch(() => {
        if (!stopped) setData(null);
      });
    return () => {
      stopped = true;
    };
  }, [enabled, from, to, source]);

  return enabled ? data : null;
}
