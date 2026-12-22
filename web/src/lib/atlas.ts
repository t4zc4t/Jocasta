import { useEffect, useState } from "react";
import type { LayerId, SampleRecord } from "../data/sample";

// permanent places from Wikidata, built by python -m jocasta.atlas
type Place = {
  layer: Exclude<LayerId, "events">;
  kind: string;
  name: string;
  country: string;
  lat: number;
  lon: number;
  wikidata: string;
};

let atlas: Promise<SampleRecord[] | null> | undefined;

function loadAtlas(): Promise<SampleRecord[] | null> {
  atlas ??= fetch(`${import.meta.env.BASE_URL}data/atlas.json`, {
    signal: AbortSignal.timeout(30000),
  })
    .then((response) => {
      if (!response.ok) throw new Error(String(response.status));
      return response.json() as Promise<Place[]>;
    })
    .then((places) =>
      places.map((p) => ({
        kind: p.layer,
        label: p.name,
        coordinates: [p.lon, p.lat] as [number, number],
        meta: p.country ? `${p.kind} · ${p.country}` : p.kind,
        detail: "Permanent, publicly documented place.",
        source: `Wikidata ${p.wikidata}`,
        country: p.country,
        type: p.kind,
      })),
    )
    .catch(() => null);
  return atlas;
}

// null until it loads, or when the build had no atlas
export function useAtlas(): SampleRecord[] | null {
  const [records, setRecords] = useState<SampleRecord[] | null>(null);
  useEffect(() => {
    let stopped = false;
    loadAtlas().then((found) => {
      if (!stopped) setRecords(found);
    });
    return () => {
      stopped = true;
    };
  }, []);
  return records;
}
