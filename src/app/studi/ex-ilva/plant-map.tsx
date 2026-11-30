"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { ExpressionSpecification, FilterSpecification, Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { getTheme, subscribeToTheme, type Theme } from "@/lib/theme";

import styles from "./plant-map.module.css";

const ASSET_URL = "/mappe/ilva/stabilimento.json";
const VIEW = { center: [17.2165, 40.501] as [number, number], zoom: 14.15, pitch: 62, bearing: -52 };
const ATTRIBUTION =
  '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a> (ODbL) · ' +
  '<a href="https://gn.mase.gov.it/portale/distribuzione-dati-pst" target="_blank" rel="noopener">LiDAR MASE</a> (CC BY 4.0) · ' +
  '<a href="https://ilva-timeline.vercel.app/" target="_blank" rel="noopener">ilva-timeline</a>';

type Collection = GeoJSON.FeatureCollection;
type ReliefGroup = { kind: string; until?: number; tint?: string; rows: [number, number, number, number][] };
type PlantAsset = {
  bounds: [[number, number], [number, number]];
  reliefs: { grid: { lon0: number; lat1: number; dlon: number; dlat: number }; groups: ReliefGroup[] };
  labels: { text: string; lonlat: [number, number] }[];
} & Record<"sea" | "islands" | "plant" | "roads" | "rail" | "city" | "yards" | "concessions" | "factory" | "plants", Collection>;

const PALETTES: Record<Theme, Record<"land" | "sea" | "road" | "ground" | "yard" | "rail" | "city" | "outline", string>> = {
  light: { land: "#dfe0d8", sea: "#a9c3cc", road: "#f4f4ef", ground: "#b4b9bc", yard: "#cdbf9f", rail: "#878d92", city: "#c3c6bb", outline: "#3a4046" },
  dark: { land: "#23282a", sea: "#15272e", road: "#32383b", ground: "#3b4145", yard: "#50483a", rail: "#6a7176", city: "#3a4042", outline: "#8b9399" },
};

/** One definition for the buildings and the legend, so the two cannot drift apart. */
const COLORS = { furnace: "#c2412d", stopped: "#8b9195", stack: "#d9dde0", ore: "#b5673f", coal: "#2f2b28", dome: "#f1efe6", hill: "#7d8752" };
export const PLANT_LEGEND = [
  { color: COLORS.furnace, label: "Altoforni in attività" },
  { color: COLORS.stopped, label: "Altoforni fermi" },
  { color: COLORS.stack, label: "Camini" },
  { color: COLORS.ore, label: "Cumuli di minerale e altre materie prime" },
  { color: COLORS.coal, label: "Cumuli di carbone, scoperti fino al 2021" },
  { color: COLORS.dome, label: "Coperture dei parchi, dal 2020-2022" },
  { color: COLORS.hill, label: "Collinette ecologiche" },
];
/** Places near the edge of the view: on a narrow map their label would be cut. */
const OUTER_PLACES = new Set(["Camino E312 (210 m)", "Tamburi"]);

/** Grey for a blast furnace that has stopped: the one state of the plant that changes colour. */
function plantColor(year: number): ExpressionSpecification {
  return [
    "match", ["get", "kind"],
    "dome", COLORS.dome,
    "pile", ["case", ["==", ["get", "tint"], COLORS.coal], COLORS.coal, COLORS.ore],
    "furnace", ["case", ["<=", ["coalesce", ["get", "stopped"], 9999], year], COLORS.stopped, COLORS.furnace],
    "casthouse", "#6e4a3a", "cowper", "#9a9a94", "gasholder", "#a9aeb2", "e312", COLORS.stack, "stack", COLORS.stack,
    "battery", "#3b2f2a", "conveyor", "#8fa6b5", "hill", COLORS.hill, "quay", "#6d7276", "#666666",
  ];
}

const FACTORY_COLOR: ExpressionSpecification = ["match", ["get", "kind"], "canopy", "#9aa1a7", "shed", "#59606a", "silo", "#c3c8cb", "tank", "#b3b9bd", "#4a5056"];

function visibleIn(year: number): FilterSpecification {
  return [
    "any",
    ["all", ["==", ["get", "kind"], "pile"], [">=", ["coalesce", ["get", "until"], 0], year]],
    ["all", ["!=", ["get", "kind"], "pile"], ["<=", ["coalesce", ["get", "since"], 0], year]],
  ] as FilterSpecification;
}

/** The LiDAR relief is stored as rows of grid cells: rebuilding the polygons here keeps the download small. */
function withReliefs(asset: PlantAsset): Collection {
  const { grid, groups } = asset.reliefs;
  const cells = groups.flatMap((g) =>
    g.rows.map(([i, i2, j, h]): GeoJSON.Feature => {
      const x0 = grid.lon0 + i * grid.dlon;
      const x1 = grid.lon0 + i2 * grid.dlon;
      const y1 = grid.lat1 - j * grid.dlat;
      const y0 = y1 - grid.dlat;
      return {
        type: "Feature",
        properties: { kind: g.kind, until: g.until, tint: g.tint, h },
        geometry: { type: "Polygon", coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] },
      };
    }),
  );
  return { type: "FeatureCollection", features: [...asset.plants.features, ...cells] };
}

function addLayers(map: MapLibreMap, asset: PlantAsset, theme: Theme, year: number) {
  const c = PALETTES[theme];
  for (const id of ["sea", "islands", "roads", "plant", "yards", "concessions", "rail", "city", "factory"] as const) {
    map.addSource(id, { type: "geojson", data: asset[id] });
  }
  map.addSource("plants", { type: "geojson", data: withReliefs(asset) });
  map.addLayer({ id: "sea", type: "fill", source: "sea", paint: { "fill-color": c.sea } });
  map.addLayer({ id: "islands", type: "fill", source: "islands", paint: { "fill-color": c.land } });
  map.addLayer({ id: "roads", type: "line", source: "roads", paint: { "line-color": c.road, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.8, 16, 4] } });
  map.addLayer({ id: "ground", type: "fill", source: "plant", paint: { "fill-color": c.ground } });
  map.addLayer({ id: "concessions", type: "fill", source: "concessions", filter: ["<=", ["get", "since"], year], paint: { "fill-color": c.ground } });
  map.addLayer({ id: "yards", type: "fill", source: "yards", paint: { "fill-color": c.yard } });
  map.addLayer({ id: "rail", type: "line", source: "rail", paint: { "line-color": c.rail, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.3, 16, 1.4] } });
  map.addLayer({ id: "city", type: "fill-extrusion", source: "city", paint: { "fill-extrusion-color": c.city, "fill-extrusion-height": ["get", "h"] } });
  map.addLayer({ id: "factory", type: "fill-extrusion", source: "factory", paint: { "fill-extrusion-color": FACTORY_COLOR, "fill-extrusion-height": ["get", "h"] } });
  map.addLayer({
    id: "plants", type: "fill-extrusion", source: "plants", filter: visibleIn(year),
    paint: { "fill-extrusion-color": plantColor(year), "fill-extrusion-height": ["get", "h"], "fill-extrusion-base": ["coalesce", ["get", "base"], 0] },
  });
  map.addLayer({ id: "outline", type: "line", source: "plant", paint: { "line-color": c.outline, "line-width": 1.2 } });
}

function paintTheme(map: MapLibreMap, theme: Theme) {
  const c = PALETTES[theme];
  map.setPaintProperty("land", "background-color", c.land);
  map.setPaintProperty("sea", "fill-color", c.sea);
  map.setPaintProperty("islands", "fill-color", c.land);
  map.setPaintProperty("roads", "line-color", c.road);
  map.setPaintProperty("ground", "fill-color", c.ground);
  map.setPaintProperty("concessions", "fill-color", c.ground);
  map.setPaintProperty("yards", "fill-color", c.yard);
  map.setPaintProperty("rail", "line-color", c.rail);
  map.setPaintProperty("city", "fill-extrusion-color", c.city);
  map.setPaintProperty("outline", "line-color", c.outline);
}

/** The plant in one year. The money is never mapped onto the buildings: amounts have no location. */
export function PlantMap({ year }: { year: number }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const yearRef = useRef(year);
  const [state, setState] = useState<"waiting" | "ready" | "error">("waiting");
  const theme = useSyncExternalStore<Theme>(subscribeToTheme, getTheme, () => "light");

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    const abort = new AbortController();
    const start = async () => {
      try {
        const [maplibregl, response] = await Promise.all([import("maplibre-gl"), fetch(ASSET_URL, { signal: abort.signal })]);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const asset = (await response.json()) as PlantAsset;
        if (cancelled) return;
        maplibregl.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
        const map = new maplibregl.Map({
          container,
          style: { version: 8, sources: {}, layers: [{ id: "land", type: "background", paint: { "background-color": PALETTES[getTheme()].land } }] },
          ...VIEW,
          zoom: container.clientWidth < 620 ? 13.05 : VIEW.zoom,
          maxBounds: asset.bounds,
          maxPitch: 75,
          maxZoom: 17,
          attributionControl: { compact: true, customAttribution: ATTRIBUTION },
          // The page must keep scrolling when the pointer is over the map.
          cooperativeGestures: true,
        });
        mapRef.current = map;
        map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
        map.on("load", () => {
          if (cancelled) return;
          map.setLight({ anchor: "map", position: [1.4, 230, 35], intensity: 0.4 });
          addLayers(map, asset, getTheme(), yearRef.current);
          for (const { text, lonlat } of asset.labels) {
            const el = document.createElement("span");
            el.className = styles.label;
            el.dataset.place = OUTER_PLACES.has(text) ? "outer" : "inner";
            el.textContent = text;
            new maplibregl.Marker({ element: el }).setLngLat(lonlat).addTo(map);
          }
          setState("ready");
        });
      } catch (error) {
        if (!cancelled && !abort.signal.aborted) {
          console.error("mappa ex Ilva", error);
          setState("error");
        }
      }
    };
    // MapLibre and the geometry load only when the section is about to be seen.
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        void start();
      },
      { rootMargin: "300px" },
    );
    observer.observe(container);
    return () => {
      cancelled = true;
      abort.abort();
      observer.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    yearRef.current = year;
    const map = mapRef.current;
    if (state !== "ready" || !map) return;
    map.setFilter("plants", visibleIn(year));
    map.setPaintProperty("plants", "fill-extrusion-color", plantColor(year));
    map.setFilter("concessions", ["<=", ["get", "since"], year]);
  }, [year, state]);

  useEffect(() => {
    if (state === "ready" && mapRef.current) paintTheme(mapRef.current, theme);
  }, [theme, state]);

  return (
    <div className={styles.frame}>
      <div ref={containerRef} className={styles.map} role="region" aria-label={`Modello 3D dello stabilimento di Taranto nel ${year}`} data-plant-map={state} />
      {state === "error" ? <p className={styles.message} role="status">La mappa non si è caricata. I numeri qui sotto sono completi anche senza.</p> : null}
    </div>
  );
}
