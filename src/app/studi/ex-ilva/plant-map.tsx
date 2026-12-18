"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { ExpressionSpecification, FilterSpecification, Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { PlantProps } from "@/lib/ex-ilva-plant-info";
import { getTheme, subscribeToTheme, type Theme } from "@/lib/theme";

import { createCards } from "./plant-cards";
import { createDust, dustCount, smokeCount, type Emitter, type Yards } from "./plant-dust";
import styles from "./plant-map.module.css";

const ASSET_URL = "/mappe/ilva/stabilimento.json";
const VIEW = { center: [17.2165, 40.501] as [number, number], zoom: 14.15, pitch: 62, bearing: -52 };
const TOP_VIEW: [[number, number], [number, number]] = [[17.165, 40.485], [17.242, 40.525]];
const HOVER = "#f0b429";
/** The sources date the hills only to the Seventies. */
const HILLS_FROM = 1975;
const ATTRIBUTION =
  '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a> (ODbL) · ' +
  '<a href="https://gn.mase.gov.it/portale/distribuzione-dati-pst" target="_blank" rel="noopener">LiDAR MASE</a> (CC BY 4.0) · ' +
  '<a href="https://ilva-timeline.vercel.app/" target="_blank" rel="noopener">ilva-timeline</a>';

type Collection = GeoJSON.FeatureCollection;
type ReliefGroup = { kind: string; until?: number; tint?: string; yard?: string; group: string; rows: [number, number, number, number][] };
type PlantAsset = {
  bounds: [[number, number], [number, number]];
  reliefs: { grid: { lon0: number; lat1: number; dlon: number; dlat: number }; groups: ReliefGroup[] };
  labels: { text: string; lonlat: [number, number] }[];
} & Record<"sea" | "islands" | "plant" | "roads" | "rail" | "city" | "yards" | "concessions" | "factory" | "plants", Collection>;

const PALETTES: Record<Theme, Record<"land" | "sea" | "road" | "ground" | "yard" | "rail" | "city" | "outline" | "fields" | "site", string>> = {
  light: { land: "#dfe0d8", sea: "#a9c3cc", road: "#f4f4ef", ground: "#b4b9bc", yard: "#cdbf9f", rail: "#878d92", city: "#c3c6bb", outline: "#3a4046", fields: "#b5bb8c", site: "#c9c1aa" },
  dark: { land: "#23282a", sea: "#15272e", road: "#32383b", ground: "#2e3438", yard: "#50483a", rail: "#6a7176", city: "#3a4042", outline: "#8b9399", fields: "#4b5433", site: "#574f3f" },
};

/** One definition for the buildings and the legend, so the two cannot drift apart. */
const COLORS = { furnace: "#c2412d", stopped: "#54809c", stack: "#d9dde0", ore: "#b5673f", coal: "#2f2b28", dome: "#f1efe6", hill: "#7d8752", shed: "#4a5056", light: "#9aa1a7", battery: "#5b3b30", conveyor: "#8fa6b5" };
type LegendEntry = { color: string | Record<Theme, string>; label: string; from?: number; to?: number };
const bothThemes = (key: "ground" | "yard" | "fields" | "site") => ({ light: PALETTES.light[key], dark: PALETTES.dark[key] });
const LEGEND: LegendEntry[] = [
  { color: bothThemes("fields"), label: "Campagna", to: 1959 },
  { color: bothThemes("site"), label: "Area del cantiere; edifici in trasparenza", from: 1960, to: 1964 },
  { color: bothThemes("ground"), label: "Area dello stabilimento e moli in concessione", from: 1965 },
  { color: COLORS.shed, label: "Capannoni e impianti", from: 1965 },
  { color: COLORS.light, label: "Tettoie, silos, serbatoi, cowper e gasometri", from: 1965 },
  { color: COLORS.battery, label: "Batterie delle cokerie", from: 1965 },
  { color: COLORS.conveyor, label: "Nastri trasportatori del porto", from: 1965 },
  { color: bothThemes("yard"), label: "Parchi minerali", from: 1965, to: 2019 },
  { color: COLORS.furnace, label: "Altoforni in attività", from: 1965, to: 2025 },
  { color: COLORS.stopped, label: "Altoforni fermi", from: 2015 },
  { color: COLORS.stack, label: "Camini", from: 1965 },
  { color: COLORS.ore, label: "Cumuli di minerale e altre materie prime", from: 1965, to: 2021 },
  { color: COLORS.coal, label: "Cumuli di carbone, scoperti fino al 2021", from: 1965, to: 2021 },
  { color: COLORS.dome, label: "Coperture dei parchi, dal 2020-2022", from: 2020 },
  { color: COLORS.hill, label: "Collinette ecologiche", from: HILLS_FROM },
];
/** Only what the map shows in that year. */
export function plantLegend(year: number, theme: Theme): { color: string; label: string }[] {
  const shown = LEGEND.filter(({ from = 0, to = 9999 }) => from <= year && year <= to);
  if (dustCount(year) > 0) shown.push({ color: "#964828", label: "Polveri (animazione illustrativa)" });
  if (smokeCount(year) > 0) shown.push({ color: "#e4e2dc", label: "Fumo dai camini (animazione illustrativa)" });
  return shown.map(({ color, label }) => ({ color: typeof color === "string" ? color : color[theme], label }));
}
/** Places near the edge of the view: on a narrow map their label would be cut. */
const OUTER_PLACES = new Set(["Camino E312 (210 m)", "Tamburi"]);

/** Grey for a blast furnace that has stopped: the one state of the plant that changes colour. */
function plantColor(year: number): ExpressionSpecification {
  return [
    "match", ["get", "kind"],
    "dome", COLORS.dome,
    "pile", ["case", ["==", ["get", "tint"], COLORS.coal], COLORS.coal, COLORS.ore],
    "furnace", ["case", ["<=", ["coalesce", ["get", "stopped"], 9999], year], COLORS.stopped, COLORS.furnace],
    "casthouse", "#6e4a3a", "cowper", COLORS.light, "gasholder", COLORS.light, "e312", COLORS.stack, "stack", COLORS.stack,
    "battery", COLORS.battery, "conveyor", COLORS.conveyor, "hill", COLORS.hill, "quay", "#6d7276", "#666666",
  ];
}

const FACTORY_COLOR: ExpressionSpecification = ["match", ["get", "kind"], ["canopy", "silo", "tank"], COLORS.light, COLORS.shed];

const lit = (color: string | ExpressionSpecification) => ["case", ["boolean", ["feature-state", "hover"], false], HOVER, color] as ExpressionSpecification;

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
        properties: { kind: g.kind, until: g.until, since: g.kind === "hill" ? HILLS_FROM : undefined, tint: g.tint, yard: g.yard, group: g.group, part: g.group, h },
        geometry: { type: "Polygon", coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] },
      };
    }),
  );
  // Parts of one structure share an id, so they light up together.
  const plants = asset.plants.features.map((f, i) => ({ ...f, properties: { ...f.properties, part: f.properties?.group ?? `plant-${i}` } }));
  return { type: "FeatureCollection", features: [...plants, ...cells] };
}

function centre(geometry: GeoJSON.Geometry): [number, number] {
  const ring = ((geometry.type === "MultiPolygon" ? geometry.coordinates[0] : (geometry as GeoJSON.Polygon).coordinates)[0]).slice(1);
  return [ring.reduce((a, p) => a + p[0], 0) / ring.length, ring.reduce((a, p) => a + p[1], 0) / ring.length];
}

function yardsOf(asset: PlantAsset): Yards {
  const { grid, groups } = asset.reliefs;
  const rows = groups.find((g) => g.yard === "coal")!.rows;
  const cells = rows.reduce((sum, [i, i2]) => sum + i2 - i, 0);
  const mean = (at: (row: (typeof rows)[number]) => number) => rows.reduce((sum, row) => sum + at(row) * (row[1] - row[0]), 0) / cells;
  return {
    all: centre(asset.yards.features[0].geometry),
    coal: [grid.lon0 + mean(([i, i2]) => (i + i2) / 2) * grid.dlon, grid.lat1 - mean(([, , j]) => j + 0.5) * grid.dlat],
  };
}

function emittersOf(asset: PlantAsset): Emitter[] {
  return asset.plants.features
    .filter(({ properties: p }) => p?.kind === "e312" || p?.kind === "furnace" || /^E42[2-5]$/u.test(p?.code ?? ""))
    .map(({ properties: p, geometry }) => ({ at: centre(geometry), top: p!.h, since: p!.since ?? 1965, stopped: p!.stopped ?? 2026 }));
}

/** The furnace speaks for its casthouse and cowpers. */
function mainParts(asset: PlantAsset): Map<string, PlantProps> {
  const furnaces = asset.plants.features.map((f) => f.properties as PlantProps & { group: string }).filter((p) => p.kind === "furnace");
  return new Map(furnaces.map((p) => [p.group, p]));
}

/** Fields until 1959, building site until 1964, working plant from 1965. */
export type Phase = "fields" | "site" | "plant";
export function phaseOf(year: number): Phase {
  return year < 1960 ? "fields" : year < 1965 ? "site" : "plant";
}

function applyYear(map: MapLibreMap, year: number, theme: Theme) {
  const phase = phaseOf(year);
  const show = (id: string, on: boolean) => map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  show("factory", phase !== "fields");
  show("rail", phase !== "fields");
  show("plants", phase === "plant");
  // From 2020 the yards are under their covers.
  show("yards", phase === "plant" && year < 2020);
  show("concessions", phase !== "fields");
  map.setPaintProperty("ground", "fill-color", PALETTES[theme][phase === "plant" ? "ground" : phase]);
  map.setPaintProperty("factory", "fill-extrusion-opacity", phase === "site" ? 0.3 : 1);
  map.setPaintProperty("outline", "line-dasharray", phase === "plant" ? [1, 0] : [3, 2]);
  map.setFilter("plants", visibleIn(year));
  map.setPaintProperty("plants", "fill-extrusion-color", lit(plantColor(year)));
  map.setFilter("concessions", ["<=", ["get", "since"], year]);
}

function addLayers(map: MapLibreMap, asset: PlantAsset, theme: Theme, year: number) {
  const c = PALETTES[theme];
  for (const id of ["sea", "islands", "roads", "plant", "yards", "concessions", "rail", "city", "factory"] as const) {
    map.addSource(id, { type: "geojson", data: asset[id], generateId: id === "factory" || id === "concessions" });
  }
  // The relief cells are a few metres wide: the default simplification drops them in the wide view.
  map.addSource("plants", { type: "geojson", data: withReliefs(asset), promoteId: "part", tolerance: 0 });
  map.addLayer({ id: "sea", type: "fill", source: "sea", paint: { "fill-color": c.sea } });
  map.addLayer({ id: "islands", type: "fill", source: "islands", paint: { "fill-color": c.land } });
  map.addLayer({ id: "roads", type: "line", source: "roads", paint: { "line-color": c.road, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.8, 16, 4] } });
  map.addLayer({ id: "ground", type: "fill", source: "plant", paint: { "fill-color": c.ground } });
  map.addLayer({ id: "concessions", type: "fill", source: "concessions", filter: ["<=", ["get", "since"], year], paint: { "fill-color": lit(c.ground) } });
  map.addLayer({ id: "yards", type: "fill", source: "yards", paint: { "fill-color": c.yard } });
  map.addLayer({ id: "rail", type: "line", source: "rail", paint: { "line-color": c.rail, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.3, 16, 1.4] } });
  map.addLayer({ id: "city", type: "fill-extrusion", source: "city", paint: { "fill-extrusion-color": c.city, "fill-extrusion-height": ["get", "h"] } });
  // The default fade would show the finished plant while the building site appears.
  map.addLayer({ id: "factory", type: "fill-extrusion", source: "factory", paint: { "fill-extrusion-color": lit(FACTORY_COLOR), "fill-extrusion-height": ["get", "h"], "fill-extrusion-opacity-transition": { duration: 0 } } });
  map.addLayer({
    id: "plants", type: "fill-extrusion", source: "plants", filter: visibleIn(year),
    paint: { "fill-extrusion-color": lit(plantColor(year)), "fill-extrusion-height": ["get", "h"], "fill-extrusion-base": ["coalesce", ["get", "base"], 0] },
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
  map.setPaintProperty("concessions", "fill-color", lit(c.ground));
  map.setPaintProperty("yards", "fill-color", c.yard);
  map.setPaintProperty("rail", "line-color", c.rail);
  map.setPaintProperty("city", "fill-extrusion-color", c.city);
  map.setPaintProperty("outline", "line-color", c.outline);
}

const view3d = (container: HTMLElement) => ({ ...VIEW, zoom: container.clientWidth < 620 ? 13.05 : VIEW.zoom });

/** The plant in one year. The money is never mapped onto the buildings: amounts have no location. */
export function PlantMap({
  year,
  layout = "study",
  eager = false,
}: {
  year: number;
  /** `immersive` fills the viewport stage below the map bar. */
  layout?: "study" | "immersive";
  /** Load MapLibre immediately instead of waiting for scroll into view. */
  eager?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dustRef = useRef<ReturnType<typeof createDust> | null>(null);
  const [dust, setDust] = useState(true);
  const cardsRef = useRef<ReturnType<typeof createCards> | null>(null);
  const [view, setView] = useState<"3d" | "top">("3d");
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
          ...view3d(container),
          maxBounds: asset.bounds,
          maxPitch: 75,
          maxZoom: 17,
          attributionControl: { compact: true, customAttribution: ATTRIBUTION },
          // The page must keep scrolling when the pointer is over the map.
          cooperativeGestures: true,
          canvasContextAttributes: { antialias: true },
        });
        mapRef.current = map;
        map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
        map.on("load", () => {
          if (cancelled) return;
          map.setLight({ anchor: "map", position: [1.4, 230, 35], intensity: 0.4 });
          addLayers(map, asset, getTheme(), yearRef.current);
          applyYear(map, yearRef.current, getTheme());
          for (const { text, lonlat } of asset.labels) {
            const el = document.createElement("span");
            el.className = styles.label;
            el.dataset.place = OUTER_PLACES.has(text) ? "outer" : "inner";
            el.dataset.since = /4 e 5/u.test(text) ? "doubling" : text === "Tamburi" ? "always" : "plant";
            el.textContent = text;
            new maplibregl.Marker({ element: el, anchor: text === "Altoforni 1 e 2" ? "right" : "center" }).setLngLat(lonlat).addTo(map);
          }
          const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, maxWidth: "260px", className: styles.popup });
          cardsRef.current = createCards(map, popup, mainParts(asset), () => yearRef.current);
          if (canvasRef.current) dustRef.current = createDust(map, canvasRef.current, yardsOf(asset), emittersOf(asset), maplibregl.MercatorCoordinate);
          setState("ready");
        });
      } catch (error) {
        if (!cancelled && !abort.signal.aborted) {
          console.error("mappa ex Ilva", error);
          setState("error");
        }
      }
    };
    let observer: IntersectionObserver | null = null;
    if (eager) {
      void start();
    } else {
      // MapLibre and the geometry load only when the section is about to be seen.
      observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          observer?.disconnect();
          void start();
        },
        { rootMargin: "300px" },
      );
      observer.observe(container);
    }
    return () => {
      cancelled = true;
      abort.abort();
      observer?.disconnect();
      dustRef.current?.destroy();
      dustRef.current = null;
      cardsRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [eager]);

  useEffect(() => {
    yearRef.current = year;
    const map = mapRef.current;
    if (state !== "ready" || !map) return;
    cardsRef.current?.clear();
    applyYear(map, year, getTheme());
    dustRef.current?.setYear(year);
  }, [year, state]);

  useEffect(() => {
    dustRef.current?.setShown(dust);
  }, [dust, state]);

  useEffect(() => {
    if (state !== "ready" || !mapRef.current) return;
    paintTheme(mapRef.current, theme);
    applyYear(mapRef.current, yearRef.current, theme);
  }, [theme, state]);

  const switchView = () => {
    const map = mapRef.current;
    if (!map) return;
    const next = view === "3d" ? "top" : "3d";
    setView(next);
    cardsRef.current?.clear();
    const flat = map.cameraForBounds(TOP_VIEW, { padding: 10, bearing: 0 });
    map.easeTo({ ...(next === "top" ? { ...flat, pitch: 0, bearing: 0 } : view3d(map.getContainer())), duration: 1800 });
  };

  return (
    <div
      className={layout === "immersive" ? `${styles.frame} ${styles.frameImmersive}` : styles.frame}
      data-view={view}
      data-phase={phaseOf(year)}
      data-doubling={year >= 1975}
      data-plant-layout={layout}
    >
      <div ref={containerRef} className={styles.map} role="region" aria-label={`Modello 3D dello stabilimento di Taranto nel ${year}`} data-plant-map={state} />
      <canvas ref={canvasRef} className={styles.dust} aria-hidden="true" data-plant-dust={dust ? dustCount(year) : 0} data-plant-smoke={dust ? smokeCount(year) : 0} />
      {state === "ready" ? (
        <div className={styles.controls}>
          <button type="button" onClick={switchView} data-view-toggle>{view === "3d" ? "Vista dall'alto" : "Vista 3D"}</button>
          {dustCount(year) + smokeCount(year) > 0 ? (
            <button type="button" className={styles.dustToggle} aria-pressed={dust} onClick={() => setDust(!dust)} data-dust-toggle>{dustCount(year) > 0 ? "Polveri e fumo" : "Fumo"}</button>
          ) : null}
        </div>
      ) : null}
      {state === "error" ? <p className={styles.message} role="status">La mappa non si è caricata. I numeri qui sotto sono completi anche senza.</p> : null}
    </div>
  );
}
