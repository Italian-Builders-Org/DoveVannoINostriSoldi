"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoJSONSource, Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import mapStyles from "@/app/comuni/mappa/mappa.module.css";
import { Icon } from "@/components/icons";
import { normalise } from "@/lib/comuni-map/data";
import {
  addCells, cellAt, colourAt, coveredDays, DEFAULT_VIEW, format, GROUPS, integer, isMonth, loadGround, loadMonths, loadSeries, loadStations, METRICS, metricOf, minimumArrivals, parseView, periodName,
  rampOf, rankingArrivals, scaleOf, valueOf, viewQuery, yearOf, type Cell, type Ground, type GroupId, type MetricId, type Station, type Theme, type TrainFiles, type View,
} from "@/lib/ritardi-treni/data";
import { RAIL_PNRR } from "@/lib/ritardi-treni/public-money";
import { getTheme, subscribeToTheme } from "@/lib/theme";
import { ColumnLayer, type Column } from "./column-layer";
import { StationSheet } from "./station-sheet";
import { Timeline } from "./timeline";
import styles from "./treni.module.css";

type Series = Awaited<ReturnType<typeof loadSeries>>;
const PAINT = {
  dark: { land: "#1b2126", coast: "#3a464e", border: "#2f3a41", rail: "#5d6f7b", railWide: "#2a343b", grey: [84, 96, 105], ink: [13, 16, 18] },
  light: { land: "#e6ebef", coast: "#97a6b1", border: "#cdd6dc", rail: "#9aa9b3", railWide: "#d3dbe1", grey: [170, 180, 188], ink: [255, 255, 255] },
} as const;
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isPhone = () => window.matchMedia("(max-width: 860px)").matches;
/** The first names on the map: the main station of the big cities, whatever the count of local trains says. */
const LANDMARKS = ["Milano Centrale", "Roma Termini", "Napoli Centrale", "Torino Porta Nuova", "Bologna Centrale", "Firenze Santa Maria Novella", "Venezia Mestre", "Bari Centrale", "Palermo Centrale", "Genova Piazza Principe", "Cagliari", "Reggio di Calabria Centrale", "Catania Centrale", "Ancona", "Trieste Centrale", "Bolzano - Bozen", "Pescara Centrale", "Sassari"];
const PAGE = 40, STEP_MS = 850;

const groundStyle = (theme: Theme): StyleSpecification => {
  const c = PAINT[theme];
  return {
    version: 8, sources: Object.fromEntries(["regioni", "confini", "linee"].map((id) => [id, { type: "geojson", data: { type: "FeatureCollection", features: [] }, tolerance: 0.2 }])) as StyleSpecification["sources"],
    layers: [
      { id: "fondo", type: "background", paint: { "background-color": "rgba(0,0,0,0)" } },
      { id: "terra", type: "fill", source: "regioni", paint: { "fill-color": c.land } },
      { id: "costa", type: "line", source: "regioni", paint: { "line-color": c.coast, "line-width": 1 } },
      { id: "confini", type: "line", source: "confini", paint: { "line-color": c.border, "line-width": 1.4 } },
      { id: "linee-sotto", type: "line", source: "linee", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.railWide, "line-width": ["interpolate", ["linear"], ["zoom"], 5, 2.6, 10, 7] } },
      { id: "linee", type: "line", source: "linee", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.rail, "line-width": ["interpolate", ["linear"], ["zoom"], 5, 0.8, 10, 2.2] } },
    ],
  };
};

export function TrainMap({ files }: Readonly<{ files: TrainFiles }>) {
  const theme = useSyncExternalStore(subscribeToTheme, getTheme, () => "light" as const);
  const [view, setView] = useState<View>(DEFAULT_VIEW);
  const [restored, setRestored] = useState(false);
  const [stations, setStations] = useState<readonly Station[] | null>(null);
  const [ground, setGround] = useState<Ground | null>(null);
  const [series, setSeries] = useState<Partial<Record<GroupId, Series>>>({});
  /** Indice allineato a `files.years`, senza chiavi dinamiche da query string (CodeQL). */
  const [monthsByYearIndex, setMonthsByYearIndex] = useState<readonly (Series | undefined)[]>([]);
  const [failure, setFailure] = useState<"" | "webgl" | "data">("");
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [hover, setHover] = useState<{ index: number; x: number; y: number; right: boolean } | null>(null);
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [notice, setNotice] = useState("");
  const box = useRef<HTMLDivElement>(null), names = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null), layerRef = useRef<ColumnLayer | null>(null);
  const change = useCallback((next: Partial<View>) => setView((now) => ({ ...now, ...next })), []);

  useEffect(() => {
    const restore = () => { const next = parseView(window.location.search, files); setView(next); setList(!isPhone() && !next.station); setPlaying(false); setRestored(true); };
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [files]);
  useEffect(() => { if (restored) window.history.replaceState(window.history.state, "", `${window.location.pathname}${viewQuery(view)}${window.location.hash}`); }, [restored, view]);

  // ---- Data ----
  const year = yearOf(view.period), monthly = isMonth(view.period);
  useEffect(() => {
    let live = true;
    Promise.all([loadStations(files), loadGround(files), loadSeries(files, "tutti")]).then(([list_, shape, all]) => { if (live) { setStations(list_); setGround(shape); setSeries((now) => ({ ...now, tutti: all })); } }).catch(() => live && setFailure("data"));
    return () => { live = false; };
  }, [files, attempt]);
  const wantAll = view.station !== null;
  useEffect(() => {
    if (!restored) return;
    let live = true;
    for (const { id } of GROUPS) if (id === view.group || wantAll) loadSeries(files, id).then((data) => live && setSeries((now) => (now[id] ? now : { ...now, [id]: data })), () => live && setFailure("data"));
    return () => { live = false; };
  }, [files, restored, view.group, wantAll, attempt]);
  const wantMonths = monthly || wantAll || playing;
  useEffect(() => {
    if (!restored || !wantMonths) return;
    let live = true;
    const yearIndex = files.years.indexOf(year);
    if (yearIndex < 0) return () => { live = false; };
    const indices = playing && yearIndex + 1 < files.years.length ? [yearIndex, yearIndex + 1] : [yearIndex];
    for (const index of indices) {
      const datasetYear = files.years[index]!;
      loadMonths(files, datasetYear).then(
        (data) => {
          if (!live) return;
          setMonthsByYearIndex((now) => {
            if (now[index]) return now;
            const copy = now.slice();
            copy[index] = data;
            return copy;
          });
        },
        () => live && setFailure("data"),
      );
    }
    return () => { live = false; };
  }, [files, restored, wantMonths, year, playing, attempt]);

  const yearIndex = files.years.indexOf(year);
  /** Columns of the period on screen, or null while they travel. */
  const columns = monthly
    ? monthsByYearIndex[yearIndex]?.[Number(view.period.slice(5)) - 1] ?? null
    : series[view.group]?.[yearIndex] ?? null;
  const days = coveredDays(files, view.period), least = minimumArrivals(view.period);
  const cells = useMemo(() => (stations && columns ? stations.map((_, i) => cellAt(columns, i)) : null), [stations, columns]);
  const values = useMemo(() => cells?.map((cell) => valueOf(view.metric, cell, days, least)) ?? null, [cells, view.metric, days, least]);
  const scale = useMemo(() => scaleOf(view.metric, view.group), [view.metric, view.group]);
  const selected = useMemo(() => stations?.findIndex((item) => item.slug === view.station) ?? -1, [stations, view.station]);
  const region = useMemo(() => ground?.regions.find((item) => item.code === view.region) ?? null, [ground, view.region]);
  const regionName = useCallback((code: string | null) => ground?.regions.find((item) => item.code === code)?.name ?? "Fuori dall'Italia", [ground]);
  const italy = monthly ? files.italyMonths[files.months.indexOf(view.period)]! : files.italy[year]![view.group];
  const area = useMemo(() => (region ? cells && addCells(cells.filter((_, i) => stations![i]!.region === region.code)) : italy), [region, cells, stations, italy]);

  /** Busiest first: small stations are drawn last and stay visible on the flat map. */
  const order = useMemo(() => {
    const all = series.tutti;
    if (!stations || !all) return null;
    const weight = stations.map((_, i) => all.reduce((sum, item) => sum + (item[0][i] ?? 0), 0));
    return stations.flatMap((item, i) => (item.lat === null ? [] : [i])).sort((a, b) => weight[b]! - weight[a]!);
  }, [stations, series.tutti]);

  // ---- Camera and drawing ----
  /** Tries the target camera, measures it on the real points, corrects it, then flies there. */
  const frame = useCallback((points: readonly (readonly [number, number])[], solid: boolean, options: { still?: boolean; side?: boolean } = {}) => {
    const map = mapRef.current;
    if (!map || !points.length) return;
    const phone = isPhone(), { clientWidth: wide, clientHeight: tall } = map.getContainer(), single = points.length === 1, side = options.side ?? true;
    const close = phone && solid ? 8.3 : 9.4;
    const free = phone && single ? { left: 14, right: 60, top: solid ? tall * 0.28 - 50 : 70, bottom: tall * 0.72 + 14 } : phone ? { left: 14, right: 26, top: 76, bottom: side ? tall * 0.72 + 8 : Math.min(tall * 0.56, 330) } : wide < 1180 ? { left: 322, right: side ? 390 : 76, top: 40, bottom: 130 } : { left: 368, right: side ? 436 : 84, top: solid ? 70 : 30, bottom: 124 };
    const width = Math.max(80, wide - free.left - free.right), high = Math.max(single ? 1 : 80, tall - free.top - free.bottom);
    const start = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }, angle = { pitch: solid ? 52 : 0, bearing: solid ? -14 : 0 };
    map.stop(); map.jumpTo({ center: [points.reduce((sum, p) => sum + p[0], 0) / points.length, points.reduce((sum, p) => sum + p[1], 0) / points.length], zoom: single ? close : 5.5, ...angle });
    for (let pass = 0; pass < 5; pass += 1) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const point of points) { const at = map.project(point as [number, number]); x0 = Math.min(x0, at.x); x1 = Math.max(x1, at.x); y0 = Math.min(y0, at.y); y1 = Math.max(y1, at.y); }
      const aim = map.unproject([wide / 2 + (x0 + x1) / 2 - (free.left + width / 2), tall / 2 + (y0 + y1) / 2 - (free.top + high / 2)]);
      map.jumpTo({ center: aim, zoom: single ? close : Math.min(10, map.getZoom() + Math.log2(Math.min((width * 0.97) / Math.max(1, x1 - x0), (high * 0.97) / Math.max(1, y1 - y0)))) });
    }
    const goal = { center: map.getCenter(), zoom: map.getZoom(), ...angle };
    if (options.still || reduceMotion()) return;
    map.jumpTo(start); map.easeTo({ ...goal, duration: 1200 });
  }, []);
  const outline = useCallback((code: string | null) => (ground ? ground.regions.filter((item) => !code || item.code === code).flatMap((item) => item.polygons.flatMap((polygon) => polygon[0]!.filter((_, i) => i % 4 === 0))) : []), [ground]);

  useEffect(() => {
    if (!order || !stations || !box.current) return;
    let live = true;
    const probe = document.createElement("canvas").getContext("webgl2");
    if (!probe) { queueMicrotask(() => live && setFailure("webgl")); return () => { live = false; }; }
    probe.getExtension("WEBGL_lose_context")?.loseContext();
    const first = parseView(window.location.search, files);
    import("maplibre-gl").then((maplibre) => {
      if (!live || !box.current) return;
      maplibre.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
      const now = getTheme();
      const map = new maplibre.Map({
        container: box.current, attributionControl: false, minZoom: 3.6, maxZoom: 13, maxPitch: 70, renderWorldCopies: false, style: groundStyle(now),
        maxBounds: [[-40, 2], [66, 62]], canvasContextAttributes: { antialias: true, preserveDrawingBuffer: false }, center: [12.6, 42.2], zoom: 5, pitch: first.solid ? 52 : 0, bearing: first.solid ? -14 : 0,
      });
      mapRef.current = map;
      map.keyboard.enable();
      map.getCanvas().setAttribute("aria-label", "Mappa delle stazioni. Frecce per spostarti, più e meno per lo zoom. Gli stessi valori sono nella classifica e nella scheda.");
      map.on("error", () => {});
      map.on("load", () => {
        if (!live) return;
        const layer = new ColumnLayer(order.map((i) => [stations[i]!.lon!, stations[i]!.lat!]), { dark: now === "dark", ink: PAINT[now].ink }, reduceMotion());
        layer.setSolid(first.solid);
        layerRef.current = layer;
        try { map.addLayer(layer); } catch { setFailure("webgl"); return; }
        setReady(true);
      });
      map.on("webglcontextlost", () => live && setFailure("webgl"));
    }).catch(() => live && setFailure("webgl"));
    return () => { live = false; mapRef.current?.remove(); mapRef.current = null; layerRef.current = null; setReady(false); };
  }, [order, stations, files]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !ground) return;
    const put = (id: string, features: object[]) => (map.getSource(id) as GeoJSONSource).setData({ type: "FeatureCollection", features } as Parameters<GeoJSONSource["setData"]>[0]);
    const lines = (coordinates: object) => [{ type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates } }];
    put("regioni", ground.regions.map((item) => ({ type: "Feature", properties: { code: item.code }, geometry: { type: "MultiPolygon", coordinates: item.polygons } })));
    put("confini", lines(ground.borders)); put("linee", lines(ground.lines));
  }, [ready, ground]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const c = PAINT[theme], away = view.region ? ["case", ["==", ["get", "code"], view.region], 1, 0.35] : 1;
    map.setPaintProperty("terra", "fill-color", c.land); map.setPaintProperty("terra", "fill-opacity", away as never); map.setPaintProperty("costa", "line-color", c.coast); map.setPaintProperty("costa", "line-opacity", away as never);
    map.setPaintProperty("confini", "line-color", c.border); map.setPaintProperty("linee", "line-color", c.rail); map.setPaintProperty("linee-sotto", "line-color", c.railWide);
    layerRef.current?.setLook({ dark: theme === "dark", ink: c.ink });
  }, [ready, theme, view.region]);

  useEffect(() => {
    if (!ready || !order || !cells || !values || !stations) return;
    const busiest = scaleOf("fermate", "tutti").top, grey = PAINT[theme].grey;
    layerRef.current!.setColumns(order.map((i): Column => {
      const cell = cells[i], value = values[i]!;
      if (!cell || (view.region && stations[i]!.region !== view.region)) return { height: 0, radius: 0, colour: grey };
      // Width follows the trains that stop, on the same scale in every period.
      const radius = 1.15 + 5.6 * Math.sqrt(Math.min(1, cell[0] / days / busiest));
      return value === null ? { height: 0, radius: 0.9, colour: grey } : { height: Math.max(0.012, scale.share(value)), radius, colour: colourAt(scale.share(value), theme) };
    }));
  }, [ready, order, cells, values, stations, days, scale, theme, view.region]);
  const slot = useCallback((station: number) => (station < 0 ? -1 : order?.indexOf(station) ?? -1), [order]);
  useEffect(() => { layerRef.current?.setChosen(slot(selected)); }, [slot, selected, ready]);
  useEffect(() => { layerRef.current?.setHover(hover ? slot(hover.index) : -1); }, [slot, hover, ready]);

  const opened = useRef(false);
  useEffect(() => {
    if (!ready || !ground || !stations || opened.current) return;
    opened.current = true;
    const chosen = stations[selected], side = Boolean(chosen) || list;
    frame(outline(null), view.solid, { still: true, side });
    if (chosen?.lat != null) frame([[chosen.lon!, chosen.lat]], view.solid, { side }); else if (view.region) frame(outline(view.region), view.solid, { side });
  }, [ready, ground, stations, selected, list, view, frame, outline]);

  const select = useCallback((index: number, fly: boolean) => {
    const item = stations![index]!;
    setView((now) => ({ ...now, station: item.slug, region: now.region && now.region !== item.region ? null : now.region }));
    setHover(null); setList(false); setOpen(false); setPlaying(false);
    if (fly && item.lat !== null) frame([[item.lon!, item.lat]], view.solid);
  }, [stations, frame, view.solid]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !order) return;
    const spot = (point: { x: number; y: number }, reach: number) => { const found = layerRef.current?.pick(point.x, point.y, reach) ?? -1; return found < 0 ? null : order[found]!; };
    const move = (event: { point: { x: number; y: number }; originalEvent: MouseEvent }) => {
      const { x, y } = event.point, index = event.originalEvent.buttons ? null : spot(event.point, 5);
      map.getCanvas().style.cursor = index === null ? "" : "pointer";
      setHover(index === null ? null : { index, x, y, right: x > map.getContainer().clientWidth - 280 });
    };
    const leave = () => setHover(null);
    const click = (event: { point: { x: number; y: number } }) => { const index = spot(event.point, isPhone() ? 14 : 5); if (index !== null) select(index, false); };
    map.on("mousemove", move); map.on("mouseout", leave); map.on("click", click); map.on("dragstart", leave);
    return () => { map.off("mousemove", move); map.off("mouseout", leave); map.off("click", click); map.off("dragstart", leave); };
  }, [ready, order, select]);

  // Names: the busiest stations first, more of them as the camera gets closer, plus the chosen one.
  useEffect(() => {
    const layer = layerRef.current, map = mapRef.current, canvas = names.current;
    if (!ready || !layer || !map || !canvas || !order || !stations || !cells) return;
    const pen = canvas.getContext("2d")!, family = getComputedStyle(document.body).fontFamily, dark = theme === "dark";
    const byTraffic = order.map((station, at) => ({ station, at, weight: (cells[station]?.[0] ?? 0) / Math.max(1, days) })).filter((item) => item.weight > 0)
      .map((item) => { const known = LANDMARKS.indexOf(stations[item.station]!.name); return known < 0 ? item : { ...item, weight: 1e6 - known }; }).sort((a, b) => b.weight - a.weight);
    const chosenAt = byTraffic.findIndex((item) => item.station === selected);
    if (chosenAt > 0) byTraffic.unshift(...byTraffic.splice(chosenAt, 1));
    layer.onFrame = () => {
      const wide = canvas.clientWidth, tall = canvas.clientHeight, dpr = Math.min(3, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(wide * dpr) || canvas.height !== Math.round(tall * dpr)) { canvas.width = Math.round(wide * dpr); canvas.height = Math.round(tall * dpr); }
      pen.setTransform(dpr, 0, 0, dpr, 0, 0); pen.clearRect(0, 0, wide, tall);
      const floor = 330 / 2.6 ** (map.getZoom() - 5.2), most = isPhone() ? 9 : 26, taken: [number, number, number, number][] = [];
      pen.textAlign = "center"; pen.textBaseline = "alphabetic"; pen.lineJoin = "round";
      let drawn = 0;
      for (const { station, at, weight } of byTraffic) {
        const chosen = station === selected;
        if (!chosen && (drawn >= most || weight < floor)) break;
        const spot = layer.where(at);
        if (!spot) continue;
        const [x, top] = spot.top, y = top - spot.radius - (chosen ? 11 : 5);
        if (chosen) { pen.beginPath(); pen.ellipse(spot.top[0], spot.top[1], spot.radius + 5, (spot.radius + 5) * Math.cos((map.getPitch() * Math.PI) / 180), 0, 0, Math.PI * 2); pen.lineWidth = 2; pen.strokeStyle = dark ? "#f4f6f7" : "#14222d"; pen.stroke(); }
        if (x < 20 || y < 14 || x > wide - 20 || y > tall - 6) continue;
        const size = chosen ? 14 : 12;
        pen.font = `600 ${size}px ${family}`;
        const name = stations[station]!.name, half = pen.measureText(name).width / 2 + 5, room: [number, number, number, number] = [x - half, y - size - 2, x + half, y + 5];
        if (taken.some((other) => room[0] < other[2] && room[2] > other[0] && room[1] < other[3] && room[3] > other[1])) continue;
        taken.push(room); drawn += 1;
        pen.lineWidth = 3.5; pen.strokeStyle = dark ? "rgba(13,16,18,.86)" : "rgba(255,255,255,.92)"; pen.fillStyle = dark ? "#f4f6f7" : "#14222d";
        pen.strokeText(name, x, y); pen.fillText(name, x, y);
      }
    };
    map.triggerRepaint();
    return () => { layer.onFrame = null; };
  }, [ready, order, stations, cells, days, theme, selected]);

  // ---- Controls ----
  const pickPeriod = useCallback((period: string) => setView((now) => ({ ...now, period, group: isMonth(period) ? "tutti" : now.group })), []);
  // The next month waits for the numbers of the one on screen.
  useEffect(() => {
    if (!playing || !monthly || !columns) return;
    const next = files.months[files.months.indexOf(view.period) + 1];
    const timer = window.setTimeout(() => (next ? pickPeriod(next) : setPlaying(false)), STEP_MS);
    return () => window.clearTimeout(timer);
  }, [playing, monthly, columns, view.period, files.months, pickPeriod]);
  const play = () => {
    if (playing) { setPlaying(false); return; }
    const last = files.months.at(-1)!;
    if (!monthly || view.period === last) pickPeriod(monthly ? files.months[0]! : files.months.find((month) => month.startsWith(year))!);
    setPlaying(true);
  };
  const setSolid = (solid: boolean) => { change({ solid }); layerRef.current?.setSolid(solid); mapRef.current?.easeTo({ pitch: solid ? 52 : 0, bearing: solid ? -14 : 0, duration: reduceMotion() ? 0 : 900 }); };
  const setRegion = (code: string | null) => { change({ region: code, station: null }); frame(outline(code), view.solid, { side: list }); };
  const reset = () => { change({ region: null }); frame(outline(null), view.solid, { side: selected >= 0 || list }); };
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key !== "Escape" || document.querySelector("dialog[open]")) return; if (open) setOpen(false); else if (view.station) change({ station: null }); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, view.station, change]);
  const share = async () => {
    const link = window.location.href;
    try { if (isPhone() && navigator.share) await navigator.share({ title: document.title, url: link }); else { await navigator.clipboard.writeText(link); setNotice("Link copiato."); } }
    catch (error) { if ((error as Error).name !== "AbortError") setNotice("Copia non riuscita: prendi il link dalla barra del browser."); }
  };
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(""), 3500); return () => window.clearTimeout(timer); }, [notice]);

  const metric = metricOf(view.metric), when = periodName(view.period, files), total = valueOf(view.metric, area, days), side = selected >= 0 || list;
  const mark = values ? values[hover?.index ?? selected] ?? null : null;
  const busy = !failure && (!ready || !values);
  const hovered = hover ? stations?.[hover.index] : null;

  return (
    <div className={mapStyles.stage} data-theme-map={theme}>
      <div ref={box} className={mapStyles.map} />
      <canvas ref={names} className={mapStyles.names} aria-hidden="true" />
      {busy ? <p className={mapStyles.wait} role="status"><Icon name="loader" size={18} />{stations ? "Carico i valori" : "Carico le stazioni"}</p> : null}
      {failure ? (
        <div className={mapStyles.failure} role="alert">
          <strong>{failure === "webgl" ? "Questo browser non riesce a disegnare la mappa" : "I dati non sono arrivati"}</strong>
          <p>{failure === "webgl" ? "Serve WebGL 2 attivo. I valori restano nella classifica e nella scheda di ogni stazione." : "Controlla la connessione e riprova."}</p>
          <button type="button" className="btn" onClick={() => { setFailure(""); if (failure === "data") setAttempt(attempt + 1); else setList(true); }}>{failure === "data" ? "Riprova" : "Apri la classifica"}</button>
        </div>
      ) : null}

      <StationSearch stations={stations} regionName={regionName} onPick={(index) => select(index, true)} />
      <div className={styles.dock}>
        <section className={mapStyles.control} aria-label="Dato mostrato" data-open={open ? "" : undefined}>
          <div className={styles.metrics} role="group" aria-label="Dato">{METRICS.map((item) => <button key={item.id} type="button" aria-pressed={item.id === view.metric} onClick={() => change({ metric: item.id })}>{item.label}</button>)}</div>
          <p className={styles.total}><strong>{format(view.metric, total)}</strong><span>{region ? region.name : "Italia"}, {when}{view.group === "tutti" ? "" : `, ${GROUPS.find((item) => item.id === view.group)!.label.toLowerCase()}`}</span></p>
          <Legend metric={view.metric} group={view.group} theme={theme} mark={mark} solid={view.solid} />
          <button type="button" className={mapStyles.more} aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="filter" size={18} />{open ? "Chiudi le opzioni" : "Opzioni e fonti"}</button>
          <div className={mapStyles.options}>
            <p className={mapStyles.description}>{metric.description}</p>
            <div className={mapStyles.selects}>
              <label>Treni
                <select value={view.group} onChange={(event) => { setPlaying(false); setView((now) => ({ ...now, group: event.target.value as GroupId, period: event.target.value === "tutti" ? now.period : yearOf(now.period) })); }}>{GROUPS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
              </label>
              <label>Regione
                <select value={view.region ?? ""} onChange={(event) => setRegion(event.target.value || null)}>
                  <option value="">Tutta Italia</option>
                  {ground ? [...ground.regions].sort((a, b) => a.name.localeCompare(b.name, "it")).map((item) => <option key={item.code} value={item.code}>{item.name}</option>) : null}
                </select>
              </label>
            </div>
            <section className={styles.money}>
              <h2>Fondi pubblici per la rete ferroviaria</h2>
              <p><strong>{billions(RAIL_PNRR.funded)}</strong> dal PNRR. Pagati al 13 giugno 2026: <strong>{billions(RAIL_PNRR.paid)}</strong>, il {Math.round((100 * RAIL_PNRR.paid) / RAIL_PNRR.funded)}%.</p>
              <div aria-hidden="true"><i style={{ width: `${(100 * RAIL_PNRR.paid) / RAIL_PNRR.funded}%` }} /></div>
            </section>
            <p className={styles.credit}>Dati: <a href="https://trainstats.altervista.org/" rel="noopener">TrainStats</a>, elaborati da <a href="https://github.com/DrElegantia/trainstats-dashboard" rel="noopener">trainstats-dashboard</a> (DrElegantia, GNU GPL v3). Mappa: © <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a>, ISTAT.</p>
          </div>
        </section>
        <Timeline files={files} metric={view.metric} period={view.period} when={when} playing={playing} narrow={side} onPlay={play} onPeriod={(period) => { setPlaying(false); pickPeriod(period); }} />
      </div>

      <div className={mapStyles.tools} role="group" aria-label="Vista della mappa">
        <div className={mapStyles.toolSwitch}><button type="button" aria-pressed={!view.solid} onClick={() => setSolid(false)}>2D</button><button type="button" aria-pressed={view.solid} onClick={() => setSolid(true)}>3D</button></div>
        <button type="button" className={mapStyles.zoom} aria-label="Avvicina" onClick={() => mapRef.current?.zoomIn()}><Icon name="plus" size={20} /></button>
        <button type="button" className={mapStyles.zoom} aria-label="Allontana" onClick={() => mapRef.current?.zoomOut()}><Icon name="minus" size={20} /></button>
        <button type="button" aria-label="Torna a tutta l'Italia" onClick={reset}><Icon name="locate" size={20} /></button>
        <button type="button" aria-label="Condividi questa vista" onClick={share}><Icon name="share" size={20} /></button>
        <button type="button" aria-label="Classifica" aria-pressed={list && selected < 0} onClick={() => { change({ station: null }); setList(selected >= 0 ? true : !list); }}><Icon name="list" size={20} /></button>
      </div>

      {selected >= 0 && stations ? (
        <StationSheet files={files} station={stations[selected]!} index={selected} region={regionName(stations[selected]!.region)} view={view} when={when} days={days} cell={cells?.[selected] ?? null} italy={italy} series={series} months={monthsByYearIndex[yearIndex] ?? null}
          rank={rankOf(values, cells, rankingArrivals(view.period), selected)} theme={theme} onPeriod={(period) => { setPlaying(false); pickPeriod(period); }} onClose={() => change({ station: null })} />
      ) : list && stations && cells && values && ground ? (
        <Ranking metric={view.metric} view={view} stations={stations} cells={cells} values={values} days={days} ground={ground} least={rankingArrivals(view.period)} theme={theme} group={view.group} when={when} onPick={(index) => select(index, true)} onRegion={setRegion} onClose={() => setList(false)} />
      ) : null}

      {hover && hovered ? (
        <div className={mapStyles.tip} style={{ transform: `translate(${hover.x}px, ${hover.y}px)` }} data-left={hover.right ? "" : undefined} data-low={hover.y < 150 ? "" : undefined}>
          <div><strong>{hovered.name}</strong><small>{regionName(hovered.region)}, {when}</small>
            <p><span>{metric.label}</span><b>{values?.[hover.index] == null ? "pochi treni" : format(view.metric, values[hover.index]!)}</b></p>
            {view.metric === "fermate" ? null : <p><span>Fermate al giorno</span><b>{format("fermate", valueOf("fermate", cells?.[hover.index] ?? null, days))}</b></p>}
          </div>
        </div>
      ) : null}
      <p className={mapStyles.notice} role="status">{notice}</p>
    </div>
  );
}

const billions = (euro: number) => `${(euro / 1e9).toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} miliardi`;

function rankOf(values: readonly (number | null)[] | null, cells: readonly (Cell | null)[] | null, least: number, index: number): { place: number; of: number } | null {
  const own = values?.[index];
  if (own == null || (cells![index]?.[1] ?? 0) < least) return null;
  const rivals = values!.filter((value, i): value is number => value !== null && cells![i]![1] >= least);
  return { place: rivals.filter((value) => value > own).length + 1, of: rivals.length };
}

function Legend({ metric, group, theme, mark, solid }: Readonly<{ metric: MetricId; group: GroupId; theme: Theme; mark: number | null; solid: boolean }>) {
  const scale = scaleOf(metric, group), tick = (value: number, last: boolean) => `${metric === "minuti" ? value.toLocaleString("it-IT") : integer(value)}${metric === "ritardo" || metric === "soppresse" ? "%" : ""}${last ? (metric === "minuti" ? " min +" : " +") : ""}`;
  return (
    <div className={mapStyles.legendBox}>
      <div>
        <div className={mapStyles.ramp} style={{ background: `linear-gradient(90deg, ${rampOf(theme).join(", ")})` }}>{mark !== null ? <i style={{ left: `${scale.share(mark) * 100}%` }} /> : null}</div>
        <ol className={styles.ticks}>{scale.ticks.map((value, i) => <li key={i}>{tick(value, i === 4)}</li>)}</ol>
      </div>
      <p className={mapStyles.small}>{solid ? "Colore e altezza seguono il dato" : "Il colore segue il dato"}, la larghezza i treni che fermano. In grigio le stazioni con pochi treni.</p>
    </div>
  );
}

function StationSearch({ stations, regionName, onPick }: Readonly<{ stations: readonly Station[] | null; regionName: (code: string | null) => string; onPick: (index: number) => void }>) {
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState(false);
  const plain = useMemo(() => stations?.map((item) => normalise(item.name).replaceAll("-", " ")) ?? [], [stations]);
  const wanted = normalise(text).replaceAll("-", " ");
  const found = useMemo(() => (wanted.length < 2 ? [] : plain.flatMap((name, index) => { const score = name === wanted ? 0 : name.startsWith(wanted) ? 1 : name.includes(` ${wanted}`) ? 2 : name.includes(wanted) ? 3 : 9; return score < 9 ? [{ index, score, length: name.length }] : []; })
    .sort((a, b) => a.score - b.score || a.length - b.length).slice(0, 8).map(({ index }) => index)), [plain, wanted]);
  const field = useRef<HTMLInputElement>(null), visible = shown && wanted.length >= 2;
  const go = (index: number) => { setText(""); setShown(false); onPick(index); if (isPhone() || window.matchMedia("(pointer: coarse)").matches) field.current?.blur(); };
  return (
    <div className={mapStyles.search} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setShown(false); }}>
      <Icon name="search" size={18} />
      <input ref={field} type="text" role="combobox" value={text} placeholder="Cerca una stazione" aria-label="Cerca una stazione" autoComplete="off" spellCheck={false}
        aria-expanded={visible} aria-controls="treni-esiti" aria-autocomplete="list" aria-activedescendant={visible && found[at] !== undefined ? `treni-esito-${found[at]}` : undefined}
        onFocus={() => setShown(true)} onChange={(event) => { setText(event.target.value); setAt(0); setShown(true); }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") { event.preventDefault(); setAt(Math.min(found.length - 1, at + 1)); }
          else if (event.key === "ArrowUp") { event.preventDefault(); setAt(Math.max(0, at - 1)); }
          else if (event.key === "Enter" && found[at] !== undefined) { event.preventDefault(); go(found[at]); }
          else if (event.key === "Escape" && visible) { event.stopPropagation(); setShown(false); }
        }} />
      <ul id="treni-esiti" role="listbox" aria-label="Stazioni trovate" hidden={!visible}>
        {found.map((index, i) => <li key={index} id={`treni-esito-${index}`} role="option" aria-selected={i === at} onMouseDown={(event) => event.preventDefault()} onClick={() => go(index)}><strong>{stations![index]!.name}</strong><small>{regionName(stations![index]!.region)}</small></li>)}
        {visible && stations && !found.length ? <li role="option" aria-selected={false} aria-disabled="true"><small>Nessuna stazione con questo nome</small></li> : null}
      </ul>
    </div>
  );
}

function Ranking({ metric, view, stations, cells, values, days, ground, least, theme, group, when, onPick, onRegion, onClose }: Readonly<{
  metric: MetricId; view: View; stations: readonly Station[]; cells: readonly (Cell | null)[]; values: readonly (number | null)[]; days: number; ground: Ground; least: number; theme: Theme; group: GroupId; when: string;
  onPick: (index: number) => void; onRegion: (code: string | null) => void; onClose: () => void;
}>) {
  const [level, setLevel] = useState<"stazioni" | "regioni">("stazioni");
  const [low, setLow] = useState(false);
  const [size, setSize] = useState(PAGE);
  const rows = useMemo(() => {
    const all = level === "stazioni"
      ? stations.flatMap((item, i) => (values[i] != null && cells[i]![1] >= least && (!view.region || item.region === view.region) ? [{ key: item.slug, name: item.name, value: values[i]!, pick: i }] : []))
      : ground.regions.flatMap((item, i) => { const value = valueOf(metric, addCells(cells.filter((_, k) => stations[k]!.region === item.code)), days, least); return value === null ? [] : [{ key: item.code, name: item.name, value, pick: i }]; });
    return all.sort((a, b) => (low ? a.value - b.value : b.value - a.value) || a.name.localeCompare(b.name, "it"));
  }, [level, low, stations, cells, values, view.region, ground, metric, days, least]);
  const scale = scaleOf(metric, group), top = Math.max(1e-9, ...rows.map((row) => row.value));
  return (
    <aside className={mapStyles.side} aria-label="Classifica">
      <header className={mapStyles.sideHead}>
        <div><h2>{metricOf(metric).label}</h2><p>{level === "stazioni" && view.region ? `${ground.regions.find((item) => item.code === view.region)?.name ?? ""}, ` : ""}{when}</p></div>
        <button type="button" className={mapStyles.iconButton} aria-label="Chiudi la classifica" onClick={onClose}><Icon name="close" size={20} /></button>
      </header>
      <div className={styles.sorting}>
        <div className={mapStyles.choice} role="group" aria-label="Classifica per">{(["stazioni", "regioni"] as const).map((id) => <button key={id} type="button" aria-pressed={id === level} onClick={() => { setLevel(id); setSize(PAGE); }}>{id === "stazioni" ? "Stazioni" : "Regioni"}</button>)}</div>
        <div className={mapStyles.choice} role="group" aria-label="Ordine"><button type="button" aria-pressed={!low} onClick={() => setLow(false)}>Più alti</button><button type="button" aria-pressed={low} onClick={() => setLow(true)}>Più bassi</button></div>
        {level === "stazioni" ? <p className={mapStyles.small}>Stazioni con almeno {integer(least)} arrivi misurati {isMonth(view.period) ? "nel mese" : "nell'anno"}: {integer(rows.length)}.</p> : null}
      </div>
      <div className={mapStyles.sideBody}>
        <ol className={mapStyles.ranking}>
          {rows.slice(0, size).map((row, i) => (
            <li key={row.key}><button type="button" onClick={() => (level === "stazioni" ? onPick(row.pick) : onRegion(row.key))}><span>{i + 1}</span><strong>{row.name}</strong><b>{format(metric, row.value)}</b>
              <i style={{ width: `calc((100% - 44px) * ${row.value / top})`, background: `rgb(${colourAt(scale.share(row.value), theme).map(Math.round).join(" ")})` }} /></button></li>
          ))}
        </ol>
        {rows.length > size ? <button type="button" className={`btn btn-secondary ${mapStyles.wide}`} onClick={() => setSize(size + 100)}>Mostra altre</button> : null}
        {rows.length ? null : <p className={mapStyles.empty}>Nessuna stazione con questi filtri.</p>}
      </div>
    </aside>
  );
}
