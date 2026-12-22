"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MapLibreMap } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/icons";
import { SitePageLink } from "@/components/site-page-link";
import { loadGeometry, loadListing, loadMetric, normalise, seriesOf, valuesAt, yearFor, type Level, type Listing, type MapFiles, type MetricData } from "@/lib/comuni-map/data";
import { ABROAD, bundle, dotValue, flowYear, loadFlowSummary, loadPlaceFlows, nationalDots, placeDots, placeRoutes, regionalSeats, sumRows, type FlowFiles, type FlowSummary, type Lane, type PlaceFlows } from "@/lib/comuni-map/flows";
import { fromLngLat, toLngLat, type ComuniGeometry } from "@/lib/comuni-map/geometry";
import { formatMetric, integer, shortEuro, MAP_METRICS, METRIC_GROUPS, metricById, OPEN_YEAR, type MapMetric } from "@/lib/comuni-map/metrics";
import { buildScale, css, EMPTY, hexToRgb, rankOf, type Scale } from "@/lib/comuni-map/scale";
import { DEFAULT_VIEW, defaultColour, parseFlowView, parseView, PEOPLE_BANDS, viewQuery, type MapView, type PeopleBand } from "@/lib/comuni-map/state";
import { getTheme, subscribeToTheme } from "@/lib/theme";
import { FlowPainter, LANE_COLOURS, type Scene } from "./flow-painter";
import { FlowPanel } from "./flow-panel";
import { FlowTimeline } from "./flow-timeline";
import { Legend } from "./legend";
import styles from "./mappa.module.css";
import { ComuneFacts, YearBars } from "./place-sheet";
import { PrismLayer, type Look } from "./prism-layer";
import { ReportDialog } from "./report-dialog";

const LEVELS: readonly { id: Level; label: string; one: string }[] = [
  { id: "comuni", label: "Comuni", one: "Comune" }, { id: "province", label: "Province", one: "provincia" }, { id: "regioni", label: "Regioni", one: "Regione" },
];
const LOOKS: Record<"dark" | "light", Look> = {
  dark: { dark: true, ink: [10, 13, 15], bold: [255, 255, 255], glow: [150, 190, 215] },
  light: { dark: false, ink: [255, 255, 255], bold: [15, 25, 33], glow: [24, 43, 58] },
};
/** Under the payments the land is a quiet sheet: no light along the coast. */
const FLOW_LOOKS: Record<"dark" | "light", Look> = {
  dark: { dark: true, ink: [17, 20, 22], bold: [237, 240, 242], glow: null },
  light: { dark: false, ink: [255, 255, 255], bold: [24, 43, 58], glow: null },
};
const PAGE = 40;
/** Flat colours under the moving payments. */
const GROUND = { dark: [38, 44, 49], light: [208, 216, 223] } as const;
/** Money from abroad enters from the direction of Brussels. */
const BRUSSELS = [4.35, 50.85] as const;

type Place = Readonly<{ code: string; index: number; name: string; detail: string }>;
type Channel = Readonly<{ metric: MapMetric; per: boolean; year: string; values: readonly (number | null)[]; scale: Scale | null }>;

const perWord = (metric: MapMetric, per: boolean) => (per && metric.per ? ` ${metric.per}` : "");
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isPhone = () => window.matchMedia("(max-width: 860px)").matches;

/** One engine for two pages: the map of the Comuni and, when `flowFiles` is given, the map of their payments. */
export function ComuniMap({ files, flowFiles = null }: Readonly<{ files: MapFiles; flowFiles?: FlowFiles | null }>) {
  const read = flowFiles ? parseFlowView : parseView;
  const theme = useSyncExternalStore(subscribeToTheme, getTheme, () => "light" as const);
  const [view, setView] = useState<MapView>(DEFAULT_VIEW);
  const [restored, setRestored] = useState(false);
  const [listing, setListing] = useState<Listing | null>(null);
  const [geometry, setGeometry] = useState<ComuniGeometry | null>(null);
  const [loaded, setLoaded] = useState<ReadonlyMap<string, MetricData>>(new Map());
  const [failure, setFailure] = useState<"" | "webgl" | "data" | "metric">("");
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [hover, setHover] = useState<{ index: number; x: number; y: number; right: boolean } | null>(null);
  const [picker, setPicker] = useState<"" | "metric" | "colour">("");
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [month, setMonth] = useState(0);
  const [lane, setLane] = useState<Lane | null>(null);
  const [summary, setSummary] = useState<FlowSummary | null>(null);
  const [placeFlows, setPlaceFlows] = useState<{ istat: string; data: PlaceFlows | null } | null>(null);
  const [report, setReport] = useState(false);
  const [notice, setNotice] = useState("");

  const box = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLCanvasElement>(null), moving = useRef<HTMLCanvasElement>(null);
  const painter = useRef<FlowPainter | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const layerRef = useRef<PrismLayer | null>(null);
  const change = useCallback((next: Partial<MapView>) => setView((now) => ({ ...now, ...next })), []);

  // The link decides the first picture; after that the address follows the page.
  useEffect(() => {
    const restore = () => { const next = read(window.location.search); setView(next); setList(!flowFiles && !isPhone() && !next.selected); setPlaying(Boolean(flowFiles) && !reduceMotion()); setRestored(true); };
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [read, flowFiles]);
  useEffect(() => {
    if (restored) window.history.replaceState(window.history.state, "", `${window.location.pathname}${viewQuery(view)}${window.location.hash}`);
  }, [restored, view]);

  const metric = metricById(view.metric)!, colourMetric = metricById(view.colour);
  useEffect(() => {
    let live = true;
    loadListing(files).then((data) => { if (live) setListing(data); return loadGeometry(files, data); }).then((data) => live && setGeometry(data)).catch(() => live && setFailure("data"));
    return () => { live = false; };
  }, [files, attempt]);
  useEffect(() => {
    if (!restored || flowFiles) return;
    let live = true;
    for (const id of new Set([metric.id, colourMetric?.id ?? metric.id])) {
      loadMetric(files, id).then((data) => live && setLoaded((now) => (now.has(id) ? now : new Map(now).set(id, data))), () => live && setFailure("metric"));
    }
    return () => { live = false; };
  }, [files, flowFiles, restored, metric.id, colourMetric?.id, attempt]);

  const years = files.years[metric.id]!, year = yearFor(years, view.year);
  const channel = useCallback((of: MapMetric, per: boolean): Channel | null => {
    const data = loaded.get(of.id);
    if (!data) return null;
    const own = yearFor(files.years[of.id]!, view.year), values = valuesAt(seriesOf(data, own, per), view.level);
    return { metric: of, per, year: own, values, scale: buildScale(of, values, per) };
  }, [files, loaded, view.year, view.level]);
  const height = useMemo(() => channel(metric, view.per && Boolean(metric.per)), [channel, metric, view.per]);
  // A second metric is always coloured per inhabitant when it can be: a total would only repeat the population.
  const colour = useMemo(() => (colourMetric ? channel(colourMetric, Boolean(colourMetric.per)) : height), [channel, colourMetric, height]);

  /** Which value of the current level belongs to a Comune. */
  const unitOf = useCallback((index: number) => { const item = listing!.comuni[index]!; return view.level === "comuni" ? index : view.level === "province" ? item.province : item.region; }, [listing, view.level]);
  const included = useMemo(() => {
    if (!listing) return null;
    const band = PEOPLE_BANDS.find((item) => item.id === view.people)!, region = view.region ? listing.regions.findIndex((item) => item.code === view.region) : -1;
    return listing.comuni.map((item) => (region < 0 || item.region === region) && (view.level !== "comuni" || band.id === "tutti" || (item.population !== null && item.population >= band.from && item.population < band.to)));
  }, [listing, view.people, view.region, view.level]);

  const places = useMemo<readonly Place[]>(() => {
    if (!listing) return [];
    if (view.level === "comuni") return listing.comuni.map((item, index) => ({ code: item.istat, index, name: item.name, detail: `${listing.provinces[item.province]!.name}, ${listing.regions[item.region]!.name}` }));
    if (view.level === "province") return listing.provinces.map((item, index) => ({ code: item.code, index, name: item.name, detail: listing.regions[item.region!]!.name }));
    return listing.regions.map((item, index) => ({ code: item.code, index, name: item.name, detail: "" }));
  }, [listing, view.level]);
  const selected = useMemo(() => places.find((item) => item.code === view.selected) ?? null, [places, view.selected]);
  const comune = selected && view.level === "comuni" ? listing!.comuni[selected.index]! : null;

  /** Every Comune drawn for a unit. */
  const members = useCallback((unit: number) => {
    if (view.level === "comuni") return [unit];
    const found: number[] = [];
    listing?.comuni.forEach((item, index) => { if ((view.level === "province" ? item.province : item.region) === unit) found.push(index); });
    return found;
  }, [listing, view.level]);

  // ---- Payments in motion ----
  const flows = flowFiles ? view.direction : null, year4 = flowFiles ? flowYear(flowFiles, view.year) : "", flowComune = flows ? comune : null, provinceCode = flowComune ? listing!.provinces[flowComune.province]!.code : null, flowIstat = flowComune?.istat ?? null;
  useEffect(() => {
    if (!flowFiles) return;
    let live = true;
    loadFlowSummary(flowFiles).then((data) => live && setSummary(data), () => live && setFailure("metric"));
    return () => { live = false; };
  }, [flowFiles, attempt]);
  useEffect(() => {
    if (!flowFiles || !flowIstat || !provinceCode) return;
    let live = true;
    loadPlaceFlows(flowFiles, provinceCode, flowIstat).then((data) => live && setPlaceFlows({ istat: flowIstat, data }), () => live && setFailure("metric"));
    return () => { live = false; };
  }, [flowFiles, provinceCode, flowIstat, attempt]);
  const seats = useMemo(() => (listing ? regionalSeats(listing) : null), [listing]);
  const flowRegion = flows && !flowComune && view.region ? (listing?.regions.findIndex((item) => item.code === view.region) ?? -1) : -1;
  const ownFlows = flowComune && placeFlows?.istat === flowComune.istat ? placeFlows.data?.[year4] ?? null : null;
  const picture = useMemo(() => {
    if (!flows || !summary || !seats || !listing) return null;
    if (flowComune) {
      if (!ownFlows) return null;
      const routes = placeRoutes(ownFlows, summary, selected!.index, flows, seats), value = dotValue(routes.reduce((sum, route) => sum + route.euro, 0), 130);
      return { routes, lines: [], dots: placeDots(routes, value), value };
    }
    const chiefs = listing.provinces.map(() => -1);
    listing.comuni.forEach((item, index) => { const best = chiefs[item.province]!; if (best < 0 || (item.population ?? 0) > (listing.comuni[best]!.population ?? 0)) chiefs[item.province] = index; });
    const dots = nationalDots(summary.years[year4]!, flows, seats, (index) => flowRegion < 0 || listing.comuni[index]!.region === flowRegion);
    return { routes: [], ...bundle(dots, (index) => listing.comuni[index]!.province, (province) => chiefs[province]!), value: summary.dot };
  }, [flows, summary, seats, listing, flowComune, ownFlows, selected, year4, flowRegion]);
  const flowValues = useMemo(() => {
    if (!flows || !summary) return null;
    if (flowComune) return (flows === "entrano" ? ownFlows?.in : ownFlows?.out) ?? null;
    const rows = summary.years[year4]![flows === "entrano" ? "inR" : "outR"];
    return flowRegion >= 0 ? rows[flowRegion]! : sumRows(rows);
  }, [flows, summary, flowComune, ownFlows, year4, flowRegion]);
  const contractTotals = useMemo(() => {
    if (flowComune) { const deal = ownFlows?.contracts; return deal ? [deal.n, deal.top.reduce((sum, item) => sum + item[1], deal.rest[1]), deal.abroad, deal.unknown, deal.several] : null; }
    const rows = summary?.years[year4]?.contractTotals?.r;
    return rows ? (flowRegion >= 0 ? rows[flowRegion]! : sumRows(rows)) : null;
  }, [flowComune, ownFlows, summary, year4, flowRegion]);

  // ---- Camera and drawing ----
  /**
   * Moves the camera so that a set of Comuni fills the free part of the
   * screen. With a tilted camera a bounding box is a poor guess: the target
   * camera is tried on, measured on the real points and corrected, then the
   * map flies there from where it was.
   */
  const frame = useCallback((owners: readonly number[] | null, solid: boolean, options: { still?: boolean; side?: boolean; flows?: boolean } = {}) => {
    const map = mapRef.current;
    if (!map || !geometry) return;
    const phone = isPhone(), { clientWidth: wide, clientHeight: tall } = map.getContainer(), single = owners?.length === 1;
    const side = options.side ?? true;
    const free = phone ? { left: 14, right: owners ? 14 : 30, top: 84, bottom: options.flows ? tall * 0.42 + 96 : side ? tall * 0.72 + 10 : 280 } : wide < 1180 ? { left: 326, right: side ? 390 : 76, top: 40, bottom: options.flows ? 118 : 30 } : { left: 376, right: side ? 442 : 90, top: 40, bottom: options.flows ? 118 : 30 };
    const width = Math.max(80, wide - free.left - free.right), high = Math.max(80, tall - free.top - free.bottom);
    const points: [number, number][] = [];
    const step = owners ? 1 : 5;
    for (let k = 0; k < (owners?.length ?? geometry.count); k += step) {
      const at = (owners ? owners[k]! : k) * 4, [x0, y0, x1, y1] = [geometry.box[at]!, geometry.box[at + 1]!, geometry.box[at + 2]!, geometry.box[at + 3]!];
      for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]] as const) points.push(toLngLat(geometry, x, y));
    }
    const start = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
    const angle = { pitch: solid ? 50 : 0, bearing: solid ? -12 : 0 };
    const mid = points.reduce((sum, [x, y]) => [sum[0] + x / points.length, sum[1] + y / points.length] as [number, number], [0, 0] as [number, number]);
    map.stop(); map.jumpTo({ center: mid, zoom: owners ? 7 : 5, ...angle });
    // One Comune keeps its neighbours in view.
    const room = single ? 0.42 : options.flows && owners ? 0.84 : 0.97, most = single ? 9.6 : 10.4;
    for (let pass = 0; pass < 5; pass += 1) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const point of points) { const at = map.project(point); x0 = Math.min(x0, at.x); x1 = Math.max(x1, at.x); y0 = Math.min(y0, at.y); y1 = Math.max(y1, at.y); }
      const grow = Math.min((width * room) / Math.max(1, x1 - x0), (high * room) / Math.max(1, y1 - y0));
      const aim = map.unproject([wide / 2 + (x0 + x1) / 2 - (free.left + width / 2), tall / 2 + (y0 + y1) / 2 - (free.top + high / 2)]);
      map.jumpTo({ center: aim, zoom: Math.min(most, map.getZoom() + Math.log2(grow)) });
    }
    const goal = { center: map.getCenter(), zoom: map.getZoom(), ...angle };
    if (options.still || reduceMotion()) return;
    map.jumpTo(start); map.easeTo({ ...goal, duration: 1200 });
  }, [geometry]);

  useEffect(() => {
    if (!geometry || !box.current) return;
    let live = true;
    const probe = document.createElement("canvas").getContext("webgl2");
    if (!probe) { queueMicrotask(() => live && setFailure("webgl")); return () => { live = false; }; }
    probe.getExtension("WEBGL_lose_context")?.loseContext();
    const first = read(window.location.search);
    import("maplibre-gl").then((maplibre) => {
      if (!live || !box.current) return;
      maplibre.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
      const now = getTheme();
      const map = new maplibre.Map({
        container: box.current, attributionControl: false, minZoom: 3.6, maxZoom: 12.5, maxPitch: 70, renderWorldCopies: false,
        style: { version: 8, sources: {}, layers: [{ id: "fondo", type: "background", paint: { "background-color": "rgba(0,0,0,0)" } }] },
        maxBounds: [[-40, 2], [66, 62]], canvasContextAttributes: { antialias: true, preserveDrawingBuffer: false },
        center: [12.6, 42.2], zoom: 5, pitch: first.solid ? 50 : 0, bearing: first.solid ? -12 : 0,
      });
      mapRef.current = map;
      map.keyboard.enable();
      map.getCanvas().setAttribute("aria-label", "Mappa dei Comuni. Frecce per spostarti, più e meno per lo zoom. Gli stessi valori sono nella classifica e nella scheda.");
      map.on("error", () => {});
      map.on("load", () => {
        if (!live) return;
        const layer = new PrismLayer(geometry, (flowFiles ? FLOW_LOOKS : LOOKS)[now], reduceMotion());
        layer.setSolid(first.solid);
        layerRef.current = layer;
        try { map.addLayer(layer); } catch { setFailure("webgl"); return; }
        setReady(true);
      });
      map.on("webglcontextlost", () => live && setFailure("webgl"));
    }).catch(() => live && setFailure("webgl"));
    return () => { live = false; mapRef.current?.remove(); mapRef.current = null; layerRef.current = null; setReady(false); };
  }, [geometry, read, flowFiles]);

  useEffect(() => {
    if (!ready || !listing) return;
    if (flowFiles) {
      const flat = new Uint8Array(listing.comuni.length * 4), ground = GROUND[theme], empty = hexToRgb(EMPTY[theme]);
      for (let i = 0; i < listing.comuni.length; i += 1) { const rgb = included![i]! ? ground : empty; flat.set([rgb[0], rgb[1], rgb[2], 255], i * 4); }
      layerRef.current!.setPicture({ heights: new Float32Array(listing.comuni.length), colours: flat });
      return;
    }
    if (!height || !colour) return;
    const count = listing.comuni.length, heights = new Float32Array(count), colours = new Uint8Array(count * 4);
    const empty = hexToRgb(EMPTY[theme]), tones = new Map<number, readonly [number, number, number]>();
    for (let i = 0; i < count; i += 1) {
      const unit = unitOf(i), shown = included![i]!, high = height.values[unit] ?? null, tone = colour.values[unit] ?? null;
      heights[i] = shown && high !== null && height.scale ? Math.max(0.004, height.scale.height(high)) : 0;
      let rgb = empty;
      if (shown && tone !== null && colour.scale) { rgb = tones.get(unit) as typeof empty ?? colour.scale.colour(tone, theme); tones.set(unit, rgb); }
      colours.set([rgb[0], rgb[1], rgb[2], shown && tone === null ? 128 : 255], i * 4);
    }
    layerRef.current!.setPicture({ heights, colours });
  }, [ready, listing, height, colour, included, theme, unitOf, flowFiles]);
  useEffect(() => { layerRef.current?.setLook((flowFiles ? FLOW_LOOKS : LOOKS)[theme]); }, [theme, ready, flowFiles]);
  useEffect(() => { layerRef.current?.setLevel(flowFiles ? 1 : view.level === "comuni" ? 0 : view.level === "province" ? 1 : 2); }, [view.level, ready, flowFiles]);
  useEffect(() => { layerRef.current?.setSelection(selected ? members(selected.index) : []); }, [selected, members, ready]);
  const hovered = hover && listing ? unitOf(hover.index) : null;
  useEffect(() => { layerRef.current?.setHover(hovered === null ? [] : members(hovered)); }, [hovered, members, ready]);

  // Opening shot: the whole country, or the place the link asks for.
  const opened = useRef(false);
  useEffect(() => {
    if (!ready || !listing || opened.current) return;
    opened.current = true;
    const region = view.region ? listing.regions.findIndex((item) => item.code === view.region) : -1;
    const target = selected ? members(selected.index) : region >= 0 ? listing.comuni.flatMap((item, index) => (item.region === region ? [index] : [])) : null, side = Boolean(selected) || list;
    frame(null, view.solid, { still: true, side: side && !selected, flows: Boolean(flowFiles) });
    if (target && !(flowFiles && selected)) frame(target, view.solid, { side: side && !flowFiles, flows: Boolean(flowFiles) });
  }, [ready, listing, view, selected, list, members, frame, flowFiles]);

  const select = useCallback((code: string | null, fly: boolean) => {
    change({ selected: code });
    setHover(null);
    if (!code) return;
    setList(false); setOpen(false); setPicker("");
    const place = places.find((item) => item.code === code);
    if (fly && place) frame(members(place.index), view.solid);
  }, [change, places, members, frame, view.solid]);

  // Pointer: the layer answers with the Comune under it, roofs and walls alike.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !listing) return;
    const move = (event: { point: { x: number; y: number }; originalEvent: MouseEvent }) => {
      if (event.originalEvent.buttons) { setHover(null); return; }
      const { x, y } = event.point;
      layerRef.current?.pick("hover", x, y, (index) => { map.getCanvas().style.cursor = index === null ? "" : "pointer"; setHover(index === null || !included![index] ? null : { index, x, y, right: x > map.getContainer().clientWidth - 280 }); });
    };
    const leave = () => setHover(null);
    const click = (event: { point: { x: number; y: number } }) => {
      // A finger that lands just beside a small island still finds it.
      const tries = isPhone() ? [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]] : [[0, 0]];
      const next = (at: number) => { const spot = tries[at]; if (spot) layerRef.current?.pick("click", event.point.x + spot[0]!, event.point.y + spot[1]!, (index) => {
        if (index === null || !included![index]) { next(at + 1); return; }
        select(places[unitOf(index)]!.code, false);
      }); };
      next(0);
    };
    map.on("mousemove", move); map.on("mouseout", leave); map.on("click", click); map.on("dragstart", leave);
    return () => { map.off("mousemove", move); map.off("mouseout", leave); map.off("click", click); map.off("dragstart", leave); };
  }, [ready, listing, included, places, select, unitOf]);

  // Names over the roofs: the biggest places first, more of them as the camera gets closer.
  const labels = useMemo(() => {
    if (!listing || !geometry || !included) return [];
    const largest = (owners: number[]) => owners.reduce((best, i) => ((listing.comuni[i]!.population ?? 0) > (listing.comuni[best]!.population ?? 0) ? i : best), owners[0]!);
    if (view.level === "comuni") return listing.comuni.map((item, index) => ({ name: item.name.split("/")[0]!, owner: index, weight: item.population ?? 0 })).filter((item) => included[item.owner]).sort((a, b) => b.weight - a.weight);
    return places.map((place) => { const owners = members(place.index); return { name: place.name.split("/")[0]!, owner: largest(owners), weight: owners.reduce((sum, i) => sum + (listing.comuni[i]!.population ?? 0), 0) }; })
      .filter((item) => included[item.owner]).sort((a, b) => b.weight - a.weight);
  }, [listing, geometry, included, view.level, places, members]);
  useEffect(() => {
    const layer = layerRef.current, map = mapRef.current, canvas = names.current;
    if (!ready || !layer || !map || !canvas || !geometry) return;
    if (flows) { canvas.getContext("2d")!.clearRect(0, 0, canvas.width, canvas.height); return; }
    const pen = canvas.getContext("2d")!, family = getComputedStyle(document.body).fontFamily;
    const draw = () => {
      const wide = canvas.clientWidth, tall = canvas.clientHeight, dpr = Math.min(3, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(wide * dpr) || canvas.height !== Math.round(tall * dpr)) { canvas.width = Math.round(wide * dpr); canvas.height = Math.round(tall * dpr); }
      pen.setTransform(dpr, 0, 0, dpr, 0, 0); pen.clearRect(0, 0, wide, tall);
      const zoom = map.getZoom(), floor = view.level === "comuni" ? 260_000 / 3.4 ** (zoom - 5) : 0, most = isPhone() ? 16 : 60;
      const taken: [number, number, number, number][] = [];
      pen.textAlign = "center"; pen.textBaseline = "alphabetic"; pen.lineJoin = "round";
      let drawn = 0;
      for (const item of labels) {
        if (drawn >= most || item.weight < floor) break;
        const at = layer.project(item.owner, geometry.centre[item.owner * 2]!, geometry.centre[item.owner * 2 + 1]!);
        if (!at || at[0] < 20 || at[1] < 10 || at[0] > wide - 20 || at[1] > tall - 6 || !layer.uncovered(item.owner, at[0], at[1])) continue;
        const size = view.level !== "comuni" || item.weight > 400_000 ? 13 : 12;
        pen.font = `600 ${size}px ${family}`;
        const half = pen.measureText(item.name).width / 2 + 5, y = at[1] - 7, area: [number, number, number, number] = [at[0] - half, y - size - 2, at[0] + half, y + 5];
        if (taken.some((other) => area[0] < other[2] && area[2] > other[0] && area[1] < other[3] && area[3] > other[1])) continue;
        taken.push(area); drawn += 1;
        pen.lineWidth = 3.5; pen.strokeStyle = theme === "dark" ? "rgba(13,16,18,.86)" : "rgba(255,255,255,.92)"; pen.fillStyle = theme === "dark" ? "#f4f6f7" : "#14222d";
        pen.strokeText(item.name, at[0], y); pen.fillText(item.name, at[0], y);
      }
    };
    layer.onFrame = draw;
    map.triggerRepaint();
    return () => { layer.onFrame = null; };
  }, [ready, labels, geometry, theme, view.level, flows]);

  useEffect(() => {
    const layer = layerRef.current, canvas = moving.current;
    if (!ready || !layer || !canvas || !geometry || !listing || !flows) return;
    const player = painter.current ??= new FlowPainter(canvas);
    if (!picture) { player.show(null); return; }
    const abroad = fromLngLat(geometry, ...BRUSSELS), marks: Scene["marks"][number][] = [];
    if (selected) {
      marks.push({ place: selected.index, name: selected.name.split("/")[0]!, lane: null });
      // Rome can be the State, a Region and a supplier at once: one dot, one label with every amount.
      const met = new Map<number, { lane: Scene["marks"][number]["lane"]; parts: string[] }>();
      for (const route of picture.routes) {
        const place = flows === "entrano" ? route.from : route.to, who = route.lane === "contratti" ? listing.comuni[place]!.name.split("/")[0]! : route.lane === "stato" ? "Stato" : "Regione";
        if (place === selected.index || place === ABROAD) continue;
        const known = met.get(place), part = `${known && route.lane === "contratti" ? "fornitori" : who} ${shortEuro(route.euro)}`;
        if (known) known.parts.push(part); else met.set(place, { lane: route.lane, parts: [part] });
      }
      for (const [place, { lane, parts }] of met) marks.push({ place, name: parts.join(", "), lane });
    } else {
      marks.push({ place: seats!.rome, name: "Stato", lane: "stato" });
      for (const seat of seats!.all) if (seat.index !== seats!.rome) marks.push({ place: seat.index, name: flowRegion >= 0 ? "Regione" : "", lane: "regione" });
    }
    const wanted = marks.filter((mark) => !lane || !mark.lane || mark.lane === lane);
    const shown = flowRegion < 0 ? wanted : wanted.filter((mark) => mark.place === seats!.rome || listing.comuni[mark.place]!.region === flowRegion);
    player.onClock = (clock) => setMonth(Math.floor(clock));
    player.show({
      dots: lane ? picture.dots.filter((item) => item.lane === lane) : picture.dots, lines: lane ? picture.lines.filter((item) => item.lane === lane) : picture.lines, routes: lane ? picture.routes.filter((item) => item.lane === lane) : picture.routes, colours: LANE_COLOURS[theme], dark: theme === "dark", font: getComputedStyle(document.body).fontFamily, marks: shown,
      at: (place) => (place === ABROAD ? layer.place(abroad[0], abroad[1]) : layer.project(place, geometry.centre[place * 2]!, geometry.centre[place * 2 + 1]!)),
    });
    layer.onFrame = () => player.draw();
    return () => { layer.onFrame = null; };
  }, [ready, geometry, listing, flows, picture, selected, seats, flowRegion, theme, lane]);
  useEffect(() => { const player = painter.current; if (!player) return; if (flows && playing && picture) player.play(); else player.pause(); if (!flows) player.show(null); }, [ready, geometry, flows, playing, picture]);
  useEffect(() => () => painter.current?.pause(), []);
  // The camera takes in every place the money of one Comune comes from or goes to.
  const framed = useRef("");
  useEffect(() => {
    const key = flowComune ? `${flowComune.istat}${flows}${year4}` : "";
    if (!ready || framed.current === key || (key && !picture)) return;
    framed.current = key;
    if (key) frame([...new Set([selected!.index, ...picture!.routes.flatMap((route) => [route.from, route.to])])].filter((place) => place !== ABROAD), view.solid, { side: false, flows: true });
  }, [ready, flowComune, flows, year4, picture, selected, frame, view.solid]);

  // ---- Controls ----
  const setSolid = (solid: boolean) => {
    change({ solid }); layerRef.current?.setSolid(solid);
    mapRef.current?.easeTo({ pitch: solid ? 50 : 0, bearing: solid ? -12 : 0, duration: reduceMotion() ? 0 : 900 });
  };
  const pickMetric = (id: string) => {
    if (picker === "colour") { change({ colour: id === metric.id ? defaultColour(metric, view.per) : id }); setPicker(""); return; }
    const next = metricById(id)!, per = Boolean(next.per) && (id === metric.id ? view.per : Boolean(next.perDefault) || (view.per && Boolean(metric.per)));
    const own = view.colour !== null && view.colour !== metric.id && view.colour !== id;
    change({ metric: id, per, colour: own ? view.colour : defaultColour(next, per) });
    setPicker(""); setFailure("");
  };
  const setPer = (per: boolean) => change({ per, colour: view.colour === metric.id || view.colour === null ? defaultColour(metric, per) : view.colour });
  const setLevel = (level: Level) => { change({ level, selected: null, people: "tutti" }); setHover(null); };
  const setRegion = (code: string | null) => {
    change({ region: code, selected: null });
    const index = listing?.regions.findIndex((item) => item.code === code) ?? -1;
    frame(index >= 0 ? listing!.comuni.flatMap((item, at) => (item.region === index ? [at] : [])) : null, view.solid, { side: list, flows: Boolean(flowFiles) });
  };
  const reset = () => frame(null, view.solid, { side: !flows && (Boolean(selected) || list), flows: flows !== null });
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      if (picker) setPicker(""); else if (open) setOpen(false); else if (view.selected) change({ selected: null });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [picker, open, view.selected, change]);
  const share = async () => {
    const link = window.location.href;
    try { if (isPhone() && navigator.share) await navigator.share({ title: document.title, url: link }); else { await navigator.clipboard.writeText(link); setNotice("Link copiato."); } }
    catch (error) { if ((error as Error).name !== "AbortError") setNotice("Copia non riuscita: prendi il link dalla barra del browser."); }
  };
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(""), 3500); return () => window.clearTimeout(timer); }, [notice]);

  const country = height ? (() => { const data = seriesOf(loaded.get(metric.id)!, height.year, height.per); return { value: data.i ?? null, known: data.n }; })() : null;
  const word = metric.aggregate === "sum" && !height?.per ? "in tutta Italia" : metric.aggregate === "median" ? "Comune mediano" : metric.aggregate === "count" ? "in tutta Italia" : "media nazionale";
  const levelName = LEVELS.find((item) => item.id === view.level)!;
  const mark = hovered !== null && colour?.scale && colour.values[hovered] != null ? colour.scale.tone(colour.values[hovered]!) : selected && colour?.scale && colour.values[selected.index] != null ? colour.scale.tone(colour.values[selected.index]!) : null;
  const openYear = OPEN_YEAR.metrics.has(metric.id) && year === OPEN_YEAR.year;
  const busy = !failure && (!ready || (!flowFiles && (!height || !colour)));
  const channels = height && colour ? (colour === height ? [height] : [height, colour]) : [];
  const valueLine = (item: Channel, unit: number) => ({ label: `${item.metric.label}${perWord(item.metric, item.per)}`, value: formatMetric(item.metric, item.values[unit] ?? null, item.per, view.level !== "comuni") });

  return (
    <div className={styles.stage} data-theme-map={theme} data-plain={flowFiles ? "" : undefined}>
      <div ref={box} className={styles.map} />
      <canvas ref={names} className={styles.names} aria-hidden="true" />
      <canvas ref={moving} className={styles.names} aria-hidden="true" />
      {busy ? <p className={styles.wait} role="status"><Icon name="loader" size={18} />{geometry ? "Carico i valori" : "Carico i confini di 7.894 Comuni"}</p> : null}
      {failure ? (
        <div className={styles.failure} role="alert">
          <strong>{failure === "webgl" ? "Questo browser non riesce a disegnare la mappa" : "I dati non sono arrivati"}</strong>
          <p>{failure === "webgl" ? "Serve WebGL 2 attivo. I valori restano nella classifica qui accanto e nel dossier di ogni Comune." : "Controlla la connessione e riprova."}</p>
          {failure === "webgl" ? <SitePageLink className="btn" href="/comuni">Cerca il tuo Comune</SitePageLink> : <button type="button" className="btn" onClick={() => { setFailure(""); setAttempt(attempt + 1); }}>Riprova</button>}
        </div>
      ) : null}

      <PlaceSearch listing={listing} onPick={(code) => { if (view.level !== "comuni" || (view.region && listing?.regions[listing.comuni.find((item) => item.istat === code)!.region]?.code !== view.region) || view.people !== "tutti") change({ level: "comuni", region: null, people: "tutti" }); change({ selected: code }); setList(false); setOpen(false); if (!flows) frame([listing!.comuni.findIndex((item) => item.istat === code)], view.solid); }} />
      <section className={styles.control} aria-label={flows ? "Pagamenti" : "Dato mostrato"} data-open={open ? "" : undefined} data-flows={flows ? "" : undefined}>
        {flowFiles && flows ? (
          <FlowPanel summary={summary} name={flowComune?.name ?? (flowRegion >= 0 ? listing!.regions[flowRegion]!.name : "Tutta Italia")} isPlace={Boolean(flowComune)} direction={flows} onDirection={(direction) => { change({ direction }); setLane(null); }}
            years={flowFiles.years} year={year4} onYear={(next) => change({ year: next })} openYearUntil={flowFiles.openYearUntil} values={flowValues} missing={Boolean(flowComune && placeFlows?.istat === flowComune.istat && !flowValues)}
            contracts={ownFlows?.contracts ?? null} contractTotals={contractTotals} hasContracts={flowFiles.contractYears.includes(year4)} listing={listing} dot={picture?.value ?? null}
            lane={lane} onLane={setLane} theme={theme}
            region={view.region} onRegion={setRegion} istat={flowIstat} onBack={() => { change({ selected: null, region: null }); frame(null, view.solid, { side: false, flows: true }); }} onPlace={(index) => select(listing!.comuni[index]!.istat, false)} />
        ) : picker ? (
          <MetricPicker current={picker === "colour" ? view.colour ?? metric.id : metric.id} title={picker === "colour" ? "Colora con" : "Scegli il dato"} onPick={pickMetric} onClose={() => setPicker("")} />
        ) : (
          <>
            <button type="button" className={styles.metric} onClick={() => setPicker("metric")} aria-haspopup="true">
              <span><small>{metric.group}</small><strong>{metric.label}</strong></span><Icon name="chevron-down" size={20} />
            </button>
            {country ? <p className={styles.country}><strong>{formatMetric(metric, country.value, height!.per, true)}</strong><span>{word}, {year}{height!.per ? `, ${metric.per}` : ""}</span></p> : null}
            {colour?.scale && height ? (
              <div className={styles.legendBox}>
                <p>{colour === height ? (view.solid ? "Altezza e colore" : "Colore") : "Colore"}: <b>{colour.metric.label.toLocaleLowerCase("it-IT")}{perWord(colour.metric, colour.per)}</b>{colour.year !== year ? `, ${colour.year}` : ""}</p>
                <Legend metric={colour.metric} scale={colour.scale} theme={theme} per={colour.per} mark={mark} />
                {view.solid && height.scale ? <p className={styles.small}>{heightNote(height)}</p> : null}
              </div>
            ) : null}
            <SitePageLink className={`btn btn-primary ${styles.start}`} href={`/comuni/pagamenti${comune ? `?scelto=${comune.istat}` : view.region ? `?regione=${view.region}` : ""}`}><Icon name="play" size={18} />{comune ? `I pagamenti di ${comune.name.split("/")[0]}` : "Guarda i pagamenti in movimento"}</SitePageLink>
            <button type="button" className={styles.more} aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="filter" size={18} />{open ? "Chiudi le opzioni" : "Opzioni e filtri"}</button>
            <div className={styles.options}>
              <p className={styles.description}>{metric.description}{metric.scope ? ` ${metric.scope}` : ""}{openYear ? ` Il ${OPEN_YEAR.year} è in corso: dati al ${files.openYearUntil}.` : ""}</p>
              {years.length > 1 ? (
                <div className={styles.years}>
                  <label><span className={styles.srOnly}>Anno</span>
                    <input type="range" min={0} max={years.length - 1} step={1} value={years.indexOf(year)} aria-valuetext={year} onChange={(event) => change({ year: years[Number(event.target.value)]! })} />
                  </label>
                  <output>{year}</output>
                </div>
              ) : null}
              {metric.per ? <Choice label="Misura" value={view.per ? "per" : "tot"} options={[{ id: "tot", label: "Totale" }, { id: "per", label: metric.per === "per abitante" ? "Per abitante" : "Ogni 1.000 ab." }]} onPick={(id) => setPer(id === "per")} /> : null}
              <Choice label="Livello" value={view.level} options={LEVELS} onPick={setLevel} />
              <div className={styles.selects}>
                <label>Regione
                  <select value={view.region ?? ""} onChange={(event) => setRegion(event.target.value || null)}>
                    <option value="">Tutta Italia</option>
                    {listing ? [...listing.regions].sort((a, b) => a.name.localeCompare(b.name, "it")).map((item) => <option key={item.code} value={item.code}>{item.name}</option>) : null}
                  </select>
                </label>
                {view.level === "comuni" ? (
                  <label>Abitanti
                    <select value={view.people} onChange={(event) => change({ people: event.target.value as PeopleBand })}>{PEOPLE_BANDS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
                  </label>
                ) : null}
              </div>
              <div className={styles.colourRow}>
                <button type="button" className={styles.textButton} onClick={() => setPicker("colour")}>Colora con un altro dato</button>
                {view.colour !== defaultColour(metric, view.per) ? <button type="button" className={styles.textButton} onClick={() => change({ colour: defaultColour(metric, view.per) })}>Togli</button> : null}
              </div>
              <p className={styles.small}>Fonte: {metric.source}.{country ? ` ${integer(country.known)} Comuni con dato su 7.894.` : ""}</p>
            </div>
          </>
        )}
      </section>

      {flows ? (
        <FlowTimeline values={flowRegion < 0 ? summary?.years[year4]?.[flows === "entrano" ? "inMonth" : "outMonth"] ?? null : null} month={flowComune ? null : month} year={year4} inbound={flows === "entrano"} playing={playing} onPlay={() => setPlaying(!playing)}
          onMonth={(next) => { const player = painter.current; setPlaying(false); setMonth(next); if (player) { player.clock = next + 0.5; player.draw(); } }} />
      ) : null}
      <div className={styles.tools} role="group" aria-label="Vista della mappa">
        {flows ? null : <div className={styles.toolSwitch}><button type="button" aria-pressed={!view.solid} onClick={() => setSolid(false)}>2D</button><button type="button" aria-pressed={view.solid} onClick={() => setSolid(true)}>3D</button></div>}
        <button type="button" className={styles.zoom} aria-label="Avvicina" onClick={() => mapRef.current?.zoomIn()}><Icon name="plus" size={20} /></button>
        <button type="button" className={styles.zoom} aria-label="Allontana" onClick={() => mapRef.current?.zoomOut()}><Icon name="minus" size={20} /></button>
        <button type="button" aria-label="Torna a tutta l'Italia" onClick={reset}><Icon name="locate" size={20} /></button>
        <button type="button" aria-label="Condividi questa vista" onClick={share}><Icon name="share" size={20} /></button>
        {flows ? null : <button type="button" aria-label="Classifica" aria-pressed={list && !selected} onClick={() => { change({ selected: null }); setList(selected ? true : !list); }}><Icon name="list" size={20} /></button>}
        <button type="button" aria-label="Segnala un errore" onClick={() => setReport(true)}><Icon name="flag" size={20} /></button>
      </div>

      {flows ? null : selected && listing ? (
        <aside className={styles.side} aria-label={selected.name}>
          <header className={styles.sideHead}>
            <div><h2>{selected.name}</h2><p>{selected.detail}{comune ? `${comune.population !== null ? `, ${integer(comune.population)} abitanti` : ""}` : ""}</p></div>
            <button type="button" className={styles.iconButton} aria-label="Chiudi la scheda" onClick={() => change({ selected: null })}><Icon name="close" size={20} /></button>
          </header>
          <div className={styles.sideBody}>
            {channels.map((item) => { const line = valueLine(item, selected.index), value = item.values[selected.index] ?? null; return (
              <div key={`${item.metric.id}${item.per}`} className={styles.hero}>
                <span>{line.label}, {item.year}</span><strong>{line.value}</strong>
                {value !== null && item.scale && item.metric.unit !== "state" && !item.metric.noRanking ? <small>{integer(rankOf(item.scale.sorted, value))}º valore più alto su {integer(item.scale.sorted.length)} {levelName.label.toLocaleLowerCase("it-IT")}</small> : null}
              </div>
            ); })}
            {height ? <YearBars metric={metric} years={years} per={height.per} year={year} onYear={(next) => change({ year: next })} values={years.map((item) => valuesAt(seriesOf(loaded.get(metric.id)!, item, height.per), view.level)[selected.index] ?? null)} /> : null}
            {comune ? <SitePageLink className={`btn btn-secondary ${styles.wide}`} href={`/comuni/pagamenti?scelto=${comune.istat}`}><Icon name="play" size={18} />Da chi arrivano e a chi vanno i soldi</SitePageLink> : null}
            {comune ? <ComuneFacts files={files} listing={listing} comune={comune} year={view.year} metric={metric.id} onMetric={(id) => { const next = metricById(id)!; change({ metric: id, per: Boolean(next.perDefault), colour: defaultColour(next, Boolean(next.perDefault)) }); }} />
              : <UnitComuni listing={listing} level={view.level} unit={selected.index} channel={loaded.get(metric.id) ? { metric, per: height?.per ?? false, values: seriesOf(loaded.get(metric.id)!, year, height?.per ?? false).c } : null} onPick={(code) => { change({ level: "comuni", selected: code }); }} />}
            <button type="button" className={`btn btn-secondary ${styles.wide}`} onClick={() => setReport(true)}><Icon name="flag" size={18} />Segnala un errore</button>
          </div>
        </aside>
      ) : list && listing && height ? (
        <Ranking channel={height} places={places} included={(index) => (view.level === "comuni" ? included![index]! : view.level === "province" ? !view.region || listing.regions[listing.provinces[index]!.region!]!.code === view.region : !view.region || listing.regions[index]!.code === view.region)}
          title={levelName.label} onPick={(code) => select(code, true)} onClose={() => setList(false)} theme={theme} colour={colour!} unit={view.level !== "comuni"} />
      ) : null}

      {hover && hovered !== null && places[hovered] && (flows || channels.length) ? (
        <div className={styles.tip} style={{ transform: `translate(${hover.x}px, ${hover.y}px)` }} data-left={hover.right ? "" : undefined} data-low={hover.y < 150 ? "" : undefined}>
          <div><strong>{places[hovered]!.name}</strong><small>{places[hovered]!.detail}</small>
            {(flows ? [] : channels).map((item) => { const line = valueLine(item, hovered); return <p key={line.label}><span>{line.label}</span><b>{line.value}</b></p>; })}
          </div>
        </div>
      ) : null}
      <p className={styles.notice} role="status">{notice}</p>
      {report ? <ReportDialog onClose={() => setReport(false)} subject={{
        place: selected ? `${selected.name}${comune ? ` (${listing!.provinces[comune.province]!.sign ?? listing!.provinces[comune.province]!.name})` : ""}` : "Tutta Italia",
        metric: flows ? (flows === "entrano" ? "Soldi incassati" : "Soldi pagati") : `${metric.label}${perWord(metric, height?.per ?? false)}`, year: flows ? year4 : year,
        value: flows ? (flowValues ? shortEuro(flowValues.reduce((sum, value) => sum + value, 0)) : "n.d.") : selected && height ? formatMetric(metric, height.values[selected.index] ?? null, height.per, view.level !== "comuni") : country ? formatMetric(metric, country.value, height!.per, true) : "n.d.",
        link: typeof window === "undefined" ? "" : window.location.href,
      }} /> : null}
    </div>
  );
}

function heightNote({ metric, scale, per }: Channel): string {
  const top = formatMetric(metric, scale!.cap, per);
  if (metric.unit === "state") return "Altezza: piatto senza procedura, più alto con il dissesto.";
  if (metric.diverging) return `Altezza: distanza da zero, fino a ${formatMetric(metric, scale!.cap, per).replace("+", "")}.`;
  if (scale!.growth === "root") return `Altezza: ${metric.label.toLocaleLowerCase("it-IT")}, con la radice quadrata del valore. Massimo ${top}.`;
  return `Altezza: ${metric.fromMinimum ? `da ${formatMetric(metric, scale!.floor, per)} ` : ""}fino a ${top}${scale!.cap < scale!.sorted[scale!.sorted.length - 1]! ? "; oltre, l'altezza non cresce" : ""}.`;
}

function Choice<T extends string>({ label, value, options, onPick }: Readonly<{ label: string; value: T; options: readonly { id: T; label: string }[]; onPick: (id: T) => void }>) {
  return <div className={styles.choice} role="group" aria-label={label}>{options.map((item) => <button key={item.id} type="button" aria-pressed={item.id === value} onClick={() => onPick(item.id)}>{item.label}</button>)}</div>;
}

function MetricPicker({ current, title, onPick, onClose }: Readonly<{ current: string; title: string; onPick: (id: string) => void; onClose: () => void }>) {
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!isPhone()) field.current?.focus(); box.current?.querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "center" }); }, []);
  const wanted = normalise(text), found = MAP_METRICS.filter((item) => !wanted || normalise(`${item.group} ${item.label} ${item.description}`).includes(wanted));
  return (
    <div className={styles.picker}>
      <header className={styles.sideHead}><h2>{title}</h2><button type="button" className={styles.iconButton} aria-label="Chiudi" onClick={onClose}><Icon name="close" size={20} /></button></header>
      <input ref={field} type="search" value={text} onChange={(event) => setText(event.target.value)} placeholder="Filtra i 53 dati" aria-label="Filtra i dati" />
      <div ref={box} className={styles.pickerList}>
        {METRIC_GROUPS.map((group) => { const items = found.filter((item) => item.group === group); return items.length ? (
          <section key={group}><h3>{group}</h3>{items.map((item) => <button key={item.id} type="button" aria-pressed={item.id === current} onClick={() => onPick(item.id)}>{item.label}{item.id === current ? <Icon name="check" size={16} /> : null}</button>)}</section>
        ) : null; })}
        {found.length ? null : <p className={styles.empty}>Nessun dato con questo nome.</p>}
      </div>
    </div>
  );
}

function PlaceSearch({ listing, onPick }: Readonly<{ listing: Listing | null; onPick: (istat: string) => void }>) {
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState(false);
  const index = useMemo(() => listing?.comuni.map((item) => normalise(item.name)) ?? [], [listing]);
  const wanted = normalise(text);
  const found = useMemo(() => {
    if (!listing || wanted.length < 2) return [];
    return index.flatMap((name, i) => { const score = name === wanted ? 0 : name.startsWith(wanted) ? 1 : name.includes(` ${wanted}`) ? 2 : name.includes(wanted) ? 3 : 9; return score < 9 ? [{ item: listing.comuni[i]!, score }] : []; })
      .sort((a, b) => a.score - b.score || (b.item.population ?? 0) - (a.item.population ?? 0)).slice(0, 8).map(({ item }) => item);
  }, [listing, index, wanted]);
  const go = (istat: string) => { setText(""); setShown(false); onPick(istat); };
  const visible = shown && wanted.length >= 2;
  return (
    <div className={styles.search} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setShown(false); }}>
      <Icon name="search" size={18} />
      <input type="text" role="combobox" value={text} placeholder="Cerca un Comune" aria-label="Cerca un Comune" autoComplete="off" spellCheck={false}
        aria-expanded={visible} aria-controls="mappa-cerca-esiti" aria-autocomplete="list" aria-activedescendant={visible && found[at] ? `mappa-esito-${found[at].istat}` : undefined}
        onFocus={() => setShown(true)} onChange={(event) => { setText(event.target.value); setAt(0); setShown(true); }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") { event.preventDefault(); setAt(Math.min(found.length - 1, at + 1)); }
          else if (event.key === "ArrowUp") { event.preventDefault(); setAt(Math.max(0, at - 1)); }
          else if (event.key === "Enter" && found[at]) { event.preventDefault(); go(found[at].istat); }
          else if (event.key === "Escape" && visible) { event.stopPropagation(); setShown(false); }
        }} />
      <ul id="mappa-cerca-esiti" role="listbox" aria-label="Comuni trovati" hidden={!visible}>
        {found.map((item, i) => <li key={item.istat} id={`mappa-esito-${item.istat}`} role="option" aria-selected={i === at} onPointerDown={(event) => { event.preventDefault(); go(item.istat); }}><strong>{item.name}</strong><small>{listing!.provinces[item.province]!.name}</small></li>)}
        {visible && listing && !found.length ? <li role="option" aria-selected={false} aria-disabled="true"><small>Nessun Comune con questo nome</small></li> : null}
      </ul>
    </div>
  );
}

function Ranking({ channel, colour, places, included, title, onPick, onClose, theme, unit }: Readonly<{ channel: Channel; colour: Channel; places: readonly Place[]; included: (index: number) => boolean; title: string; onPick: (code: string) => void; onClose: () => void; theme: "dark" | "light"; unit: boolean }>) {
  const { metric, per, values } = channel, states = metric.unit === "state" && !unit;
  const [low, setLow] = useState(false);
  const [size, setSize] = useState(PAGE);
  const rows = places.filter((item) => included(item.index) && values[item.index] != null && (!states || values[item.index]! > 0))
    .sort((a, b) => (low && !states ? 1 : -1) * (values[a.index]! - values[b.index]!) || a.name.localeCompare(b.name, "it"));
  // Bars are proportional to the value: the scale of the 3D heights is compressed and would mislead here.
  const longest = rows.reduce((most, item) => Math.max(most, Math.abs(values[item.index]!)), 0) || 1;
  return (
    <aside className={styles.side} aria-label="Classifica">
      <header className={styles.sideHead}>
        <div><h2>{title}</h2><p>{metric.label}{perWord(metric, per)}, {channel.year}</p></div>
        <button type="button" className={styles.iconButton} aria-label="Chiudi la classifica" onClick={onClose}><Icon name="close" size={20} /></button>
      </header>
      {metric.noRanking ? <div className={styles.sideBody}><p className={styles.empty}>{metric.noRanking}</p></div> : (
        <div className={styles.sideBody}>
          {states ? null : <Choice label="Ordine" value={low ? "low" : "high"} options={[{ id: "high", label: "Dal più alto" }, { id: "low", label: "Dal più basso" }]} onPick={(id) => { setLow(id === "low"); setSize(PAGE); }} />}
          <ol className={styles.ranking}>
            {rows.slice(0, size).map((item, i) => { const value = values[item.index]!, tone = colour.values[item.index] ?? null; return (
              <li key={item.code}><button type="button" onClick={() => onPick(item.code)}>
                <span>{i + 1}</span><strong>{item.name}</strong><b>{formatMetric(metric, value, per, unit)}</b>
                <i style={{ width: `calc((100% - 44px) * ${Math.max(0.006, Math.abs(value) / longest)})`, background: tone === null || !colour.scale ? undefined : css(colour.scale.colour(tone, theme)) }} />
              </button></li>
            ); })}
          </ol>
          {rows.length > size ? <button type="button" className={`btn btn-secondary ${styles.wide}`} onClick={() => setSize(size + 100)}>Mostra altri</button> : null}
          {rows.length ? null : <p className={styles.empty}>Nessun valore con questi filtri.</p>}
        </div>
      )}
    </aside>
  );
}

function UnitComuni({ listing, level, unit, channel, onPick }: Readonly<{ listing: Listing; level: Level; unit: number; channel: { metric: MapMetric; per: boolean; values: readonly (number | null)[] } | null; onPick: (istat: string) => void }>) {
  if (!channel || channel.metric.noRanking) return null;
  const inside = listing.comuni.flatMap((item, index) => ((level === "province" ? item.province : item.region) === unit && channel.values[index] != null ? [{ item, value: channel.values[index]! }] : [])).sort((a, b) => b.value - a.value);
  const shown = channel.metric.unit === "state" ? inside.filter(({ value }) => value > 0) : inside.slice(0, 15);
  return (
    <section className={styles.facts}>
      <h3>{channel.metric.unit === "state" ? "Comuni con procedura" : "Comuni con i valori più alti"}</h3>
      <table><tbody>{shown.map(({ item, value }) => <tr key={item.istat}><th scope="row"><button type="button" onClick={() => onPick(item.istat)}>{item.name}</button></th><td colSpan={2}>{formatMetric(channel.metric, value, channel.per)}</td></tr>)}</tbody></table>
      {shown.length ? null : <p className={styles.empty}>Nessun Comune.</p>}
    </section>
  );
}
