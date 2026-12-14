import { useEffect, useRef } from "react";
import {
  AttributionControl,
  type GeoJSONSource,
  Map as MapLibreMap,
  NavigationControl,
  Popup,
  setWorkerUrl,
} from "maplibre-gl";
import mapWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { hideBorders } from "./WorldMap";

export type WatchPoint = {
  kind: "dark" | "back" | "gps";
  label: string;
  detail: string;
  lat: number;
  lon: number;
};

export type JamZone = {
  lat: number;
  lon: number;
  share: number;
  aircraft: number;
  level: "low" | "high";
};

// louder than the list colours, the canvas filter dulls them
const KIND_COLOUR = { dark: "#FF1030", back: "#FFC13B", gps: "#3D7BFF" };
const JAM_COLOUR = { low: "#FFC13B", high: "#FF1030" };

function points(list: WatchPoint[]) {
  return {
    type: "FeatureCollection" as const,
    features: list.map((p) => ({
      type: "Feature" as const,
      properties: { kind: p.kind, label: p.label, detail: p.detail },
      geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] },
    })),
  };
}

// each zone is the 1 x 1 degree square it was counted in
function squares(list: JamZone[]) {
  return {
    type: "FeatureCollection" as const,
    features: list.map((z) => ({
      type: "Feature" as const,
      properties: {
        level: z.level,
        label: `GPS interference ${Math.round(z.share * 100)}%`,
        detail: `${z.aircraft} aircraft in 24h`,
      },
      geometry: {
        type: "Polygon" as const,
        coordinates: [
          [
            [z.lon, z.lat],
            [z.lon + 1, z.lat],
            [z.lon + 1, z.lat + 1],
            [z.lon, z.lat + 1],
            [z.lon, z.lat],
          ],
        ],
      },
    })),
  };
}

function centres(list: JamZone[]) {
  return {
    type: "FeatureCollection" as const,
    features: squares(list).features.map((f, i) => ({
      ...f,
      geometry: {
        type: "Point" as const,
        coordinates: [list[i].lon + 0.5, list[i].lat + 0.5],
      },
    })),
  };
}

function popup(
  map: MapLibreMap,
  at: [number, number],
  label: string,
  detail: string,
) {
  // textContent only, feed text is never treated as html
  const content = document.createElement("div");
  content.className = "jocasta-popup";
  const heading = document.createElement("strong");
  heading.textContent = label;
  const body = document.createElement("p");
  body.textContent = detail;
  content.append(heading, body);
  new Popup({ closeButton: true, maxWidth: "260px" })
    .setLngLat(at)
    .setDOMContent(content)
    .addTo(map);
}

export default function WatchMap({
  events,
  zones,
}: {
  events: WatchPoint[];
  zones: JamZone[];
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  // the load handler only runs once, so it reads the newest data from here
  const latest = useRef({ events, zones });

  useEffect(() => {
    if (!box.current || mapRef.current) return;
    setWorkerUrl(mapWorkerUrl);
    const map = new MapLibreMap({
      container: box.current,
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: [20, 30],
      zoom: 1.2,
      minZoom: 1,
      maxZoom: 7,
      attributionControl: false,
    });
    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new AttributionControl({ compact: true }), "bottom-right");

    map.once("load", () => {
      hideBorders(map);
      map.addSource("jam", { type: "geojson", data: squares(latest.current.zones) });
      map.addSource("jam-centre", {
        type: "geojson",
        data: centres(latest.current.zones),
      });
      map.addSource("watch", { type: "geojson", data: points(latest.current.events) });
      map.addLayer({
        id: "jam-fill",
        type: "fill",
        source: "jam",
        paint: {
          "fill-color": [
            "match",
            ["get", "level"],
            "high",
            JAM_COLOUR.high,
            JAM_COLOUR.low,
          ],
          "fill-opacity": 0.55,
        },
      });
      // a square is a speck at world zoom, so each zone also gets a marker
      map.addLayer({
        id: "jam-dot",
        type: "circle",
        source: "jam-centre",
        maxzoom: 5,
        paint: {
          "circle-radius": ["match", ["get", "level"], "high", 9, 7],
          "circle-color": [
            "match",
            ["get", "level"],
            "high",
            JAM_COLOUR.high,
            JAM_COLOUR.low,
          ],
          "circle-opacity": 0.35,
          "circle-stroke-width": 2,
          "circle-stroke-color": [
            "match",
            ["get", "level"],
            "high",
            JAM_COLOUR.high,
            JAM_COLOUR.low,
          ],
        },
      });
      map.addLayer({
        id: "watch-points",
        type: "circle",
        source: "watch",
        paint: {
          "circle-radius": 6,
          "circle-color": [
            "match",
            ["get", "kind"],
            "dark",
            KIND_COLOUR.dark,
            "back",
            KIND_COLOUR.back,
            KIND_COLOUR.gps,
          ],
          "circle-stroke-width": 1.5,
          "circle-stroke-color": "#EDE6DA",
        },
      });
      for (const id of ["jam-fill", "jam-dot", "watch-points"]) {
        map.on("mouseenter", id, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", id, () => {
          map.getCanvas().style.cursor = "";
        });
        map.on("click", id, (event) => {
          const props = event.features?.[0]?.properties ?? {};
          popup(
            map,
            [event.lngLat.lng, event.lngLat.lat],
            String(props.label ?? ""),
            String(props.detail ?? ""),
          );
        });
      }
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    latest.current = { events, zones };
    const map = mapRef.current;
    (map?.getSource("watch") as GeoJSONSource | undefined)?.setData(points(events));
    (map?.getSource("jam") as GeoJSONSource | undefined)?.setData(squares(zones));
    (map?.getSource("jam-centre") as GeoJSONSource | undefined)?.setData(
      centres(zones),
    );
  }, [events, zones]);

  return (
    <div className="map-shell watch-map">
      <div
        ref={box}
        className="map-canvas"
        aria-label="Map of dark watch events and GPS interference"
      />
      <div className="watch-legend">
        <span className="kind-dark">Dark</span>
        <span className="kind-back">Back</span>
        <span className="kind-gps">GPS lost</span>
        <span className="legend-jam">Interference</span>
      </div>
    </div>
  );
}
