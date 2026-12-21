import { useEffect, useRef, useState } from "react";
import {
  AttributionControl,
  type GeoJSONSource,
  Map as MapLibreMap,
  NavigationControl,
  Popup,
  ScaleControl,
  setWorkerUrl,
} from "maplibre-gl";
import mapWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { LAYERS, type LayerId, type SampleRecord } from "../data/sample";

// many borders are disputed (Kashmir and others), so the map shows none
export function hideBorders(map: MapLibreMap) {
  for (const layer of map.getStyle().layers) {
    if ("source-layer" in layer && layer["source-layer"] === "boundary") {
      map.setLayoutProperty(layer.id, "visibility", "none");
    }
  }
}

function toGeoJson(records: SampleRecord[]) {
  return {
    type: "FeatureCollection" as const,
    features: records.map((record) => ({
      type: "Feature" as const,
      properties: {
        kind: record.kind,
        label: record.label,
        meta: record.meta ?? "",
        detail: record.detail ?? "",
        source: record.source ?? "",
      },
      geometry: { type: "Point" as const, coordinates: record.coordinates },
    })),
  };
}

const sourceId = (layer: LayerId) => `jocasta-${layer}`;
const clusterId = (layer: LayerId) => `clusters-${layer}`;
const countId = (layer: LayerId) => `cluster-count-${layer}`;

// the map canvas is greyed and darkened by --map-filter, so points are drawn
// in louder versions of the layer colours to come out close to the theme
const MAP_COLOUR: Record<LayerId, string> = {
  events: "#FF1030",
  aviation: "#FFC13B",
  maritime: "#2FE6C8",
  sites: "#8FB0FF",
  energy: "#22FF00",
};

function addDemoMapLayers(map: MapLibreMap, records: SampleRecord[]) {
  // each layer clusters on its own, so a cluster's colour says what's in it
  for (const layer of LAYERS) {
    map.addSource(sourceId(layer.id), {
      type: "geojson",
      data: toGeoJson(records.filter((r) => r.kind === layer.id)),
      cluster: true,
      clusterRadius: 56,
      clusterMaxZoom: 6,
    });

    map.addLayer({
      id: clusterId(layer.id),
      type: "circle",
      source: sourceId(layer.id),
      filter: ["has", "point_count"],
      paint: {
        "circle-color": MAP_COLOUR[layer.id],
        "circle-opacity": 0.92,
        "circle-radius": ["step", ["get", "point_count"], 9, 25, 12, 250, 15, 2500, 19],
        "circle-stroke-width": 1.5,
        "circle-stroke-color": "#0B0909",
      },
    });

    map.addLayer({
      id: countId(layer.id),
      type: "symbol",
      source: sourceId(layer.id),
      filter: ["has", "point_count"],
      layout: {
        "text-field": ["get", "point_count_abbreviated"],
        "text-font": ["Noto Sans Regular"],
        "text-size": 10,
        "text-allow-overlap": true,
      },
      // light text on the red, dark on the paler layer colours
      paint: { "text-color": layer.id === "events" ? "#EDE6DA" : "#0B0909" },
    });

    map.on("click", clusterId(layer.id), async (event) => {
      const feature = event.features?.[0];
      const id = feature?.properties?.cluster_id;
      const source = map.getSource(sourceId(layer.id)) as GeoJSONSource | undefined;
      if (!source || typeof id !== "number" || feature?.geometry.type !== "Point") {
        return;
      }
      const zoom = await source.getClusterExpansionZoom(id);
      map.easeTo({
        center: feature.geometry.coordinates as [number, number],
        zoom,
      });
    });

    map.on("mouseenter", clusterId(layer.id), () => {
      map.getCanvas().style.cursor = "pointer";
    });

    map.on("mouseleave", clusterId(layer.id), () => {
      map.getCanvas().style.cursor = "";
    });
  }

  for (const layer of LAYERS) {
    map.addLayer({
      id: layer.mapLayerId,
      type: "circle",
      source: sourceId(layer.id),
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-radius": 4.5,
        "circle-color": MAP_COLOUR[layer.id],
        "circle-opacity": 0.92,
        "circle-stroke-width": 1,
        "circle-stroke-color": "#0B0909",
      },
    });

    map.on("mouseenter", layer.mapLayerId, () => {
      map.getCanvas().style.cursor = "pointer";
    });

    map.on("mouseleave", layer.mapLayerId, () => {
      map.getCanvas().style.cursor = "";
    });

    map.on("click", layer.mapLayerId, (event) => {
      const feature = event.features?.[0];
      const props = feature?.properties ?? {};
      const text = (key: string) =>
        typeof props[key] === "string" ? (props[key] as string) : "";

      const content = document.createElement("div");
      content.className = "jocasta-popup";

      const heading = document.createElement("strong");
      heading.textContent = text("label") || "Sample record";
      content.append(heading);

      // textContent only, the api data is never treated as html
      if (text("meta")) {
        const meta = document.createElement("span");
        meta.className = "jocasta-popup-meta";
        meta.textContent = text("meta");
        content.append(meta);
      }

      const detail = document.createElement("p");
      detail.textContent =
        text("detail") ||
        "Synthetic demo record.";
      content.append(detail);

      if (text("source")) {
        const source = document.createElement("span");
        source.className = "jocasta-popup-source";
        source.textContent = `Source: ${text("source")}`;
        content.append(source);
      }

      new Popup({
        closeButton: true,
        closeOnClick: true,
        maxWidth: "300px",
      })
        .setLngLat(event.lngLat)
        .setDOMContent(content)
        .addTo(map);
    });
  }
}

type WorldMapProps = {
  activeLayers: Record<LayerId, boolean>;
  records: SampleRecord[];
};

export default function WorldMap({ activeLayers, records }: WorldMapProps) {
  // the load handler only runs once, so it reads the latest records from here
  const recordsRef = useRef(records);

  const [mapStatus, setMapStatus] = useState("CONNECTING");
  const [mapReady, setMapReady] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) {
      return;
    }

    setWorkerUrl(mapWorkerUrl);

    const map = new MapLibreMap({
      container: mapContainerRef.current,
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: [12, 19],
      zoom: 1.25,
      minZoom: 1,
      maxZoom: 7,
      attributionControl: false,
    });

    mapRef.current = map;

    let styleLoaded = false;

    map.addControl(
      new NavigationControl({
        showCompass: true,
        visualizePitch: true,
      }),
      "top-right",
    );
    map.addControl(new ScaleControl({ unit: "metric" }), "bottom-left");
    map.addControl(new AttributionControl({ compact: true }), "bottom-right");

    map.once("load", () => {
      styleLoaded = true;
      hideBorders(map);
      addDemoMapLayers(map, recordsRef.current);
      setMapStatus("BASEMAP READY");
      setMapReady(true);
    });

    map.on("error", () => {
      if (!styleLoaded) {
        setMapStatus("MAP SERVICE UNAVAILABLE");
      }
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;

    // isStyleLoaded() is false while sources are still parsing, which
    // skipped the toggles on first load, getLayer is enough here
    if (!map || !mapReady) {
      return;
    }

    for (const layer of LAYERS) {
      for (const id of [layer.mapLayerId, clusterId(layer.id), countId(layer.id)]) {
        if (map.getLayer(id)) {
          map.setLayoutProperty(
            id,
            "visibility",
            activeLayers[layer.id] ? "visible" : "none",
          );
        }
      }
    }
  }, [activeLayers, mapReady]);

  useEffect(() => {
    recordsRef.current = records;
    if (!mapReady) {
      return;
    }
    // toggles only hide layers, so the data just follows the records
    for (const layer of LAYERS) {
      const source = mapRef.current?.getSource(sourceId(layer.id)) as
        | GeoJSONSource
        | undefined;
      source?.setData(toGeoJson(records.filter((r) => r.kind === layer.id)));
    }
  }, [records, mapReady]);

  return (
    <>
      <div
        ref={mapContainerRef}
        className="map-canvas"
        aria-label="Interactive world map with synthetic sample markers"
      />
      <div className="map-status">
        <span
          className={`map-status-dot ${
            mapReady ? "map-status-dot-ready" : ""
          }`}
        />
        {mapStatus}
      </div>
    </>
  );
}
