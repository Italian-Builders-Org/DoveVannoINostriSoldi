"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { GeoJSONSource, MapLayerMouseEvent, Map as MapLibreMap } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";

import { basemapStyle } from "@/app/mappe/mobilita/_live/map-style";
import type { TrainstatsStationPoint } from "@/lib/trainstats/aggregate-bundle";
import { getTheme, subscribeToTheme, type Theme } from "@/lib/theme";

import styles from "./ritardi-treni.module.css";

const ITALY_BOUNDS: [[number, number], [number, number]] = [
  [6.4, 36.4],
  [18.8, 47.2],
];

const RAMP = ["#2c7bb6", "#abd9e9", "#ffffbf", "#fdae61", "#d7191c"];

function colorFor(value: number, lo: number, hi: number): string {
  if (!(hi > lo)) return RAMP[0]!;
  const t = Math.min(1, Math.max(0, (value - lo) / (hi - lo)));
  return RAMP[Math.min(RAMP.length - 1, Math.floor(t * RAMP.length))]!;
}

function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))));
  return sorted[index]!;
}

type Props = {
  stations: TrainstatsStationPoint[];
  selectedCod: string | null;
  onSelect: (cod: string) => void;
};

export function RitardiStationMap({ stations, selectedCod, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const onSelectRef = useRef(onSelect);
  const theme = useSyncExternalStore<Theme>(subscribeToTheme, getTheme, () => "light");

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  const geojson = useMemo(() => {
    const reliable = stations.filter((s) => !s.lowSample && s.pct_ritardo !== null);
    const values = reliable.map((s) => s.pct_ritardo ?? 0).sort((a, b) => a - b);
    const lo = quantile(values, 0.05);
    const hi = quantile(values, 0.95);
    const maxRuns = Math.max(1, ...stations.map((s) => s.corse_osservate));

    return {
      type: "FeatureCollection" as const,
      features: stations.map((station) => {
        const metric = station.pct_ritardo ?? 0;
        const volume = station.corse_osservate;
        const radius = 5 + Math.sqrt(volume / maxRuns) * 16;
        return {
          type: "Feature" as const,
          id: station.cod,
          geometry: {
            type: "Point" as const,
            coordinates: [station.lon, station.lat],
          },
          properties: {
            cod: station.cod,
            nome: station.nome,
            pct: metric,
            corse: station.corse_osservate,
            lowSample: station.lowSample ? 1 : 0,
            color: station.lowSample ? "#bdbdbd" : colorFor(metric, lo, hi),
            radius,
            selected: station.cod === selectedCod ? 1 : 0,
          },
        };
      }),
    };
  }, [stations, selectedCod]);

  const addStationLayer = useCallback((map: MapLibreMap) => {
    if (map.getSource("stations")) {
      (map.getSource("stations") as GeoJSONSource).setData(geojson);
      return;
    }
    map.addSource("stations", { type: "geojson", data: geojson });
    map.addLayer({
      id: "stations-circles",
      type: "circle",
      source: "stations",
      paint: {
        "circle-radius": ["*", ["get", "radius"], ["case", ["==", ["get", "selected"], 1], 1.25, 1]],
        "circle-color": ["get", "color"],
        "circle-opacity": ["case", ["==", ["get", "lowSample"], 1], 0.55, 0.9],
        "circle-stroke-color": ["case", ["==", ["get", "selected"], 1], "#0b57d0", "#333333"],
        "circle-stroke-width": ["case", ["==", ["get", "selected"], 1], 2.5, 0.6],
      },
    });
  }, [geojson]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;

    const click = (event: MapLayerMouseEvent) => {
      const cod = event.features?.[0]?.properties?.cod;
      if (typeof cod === "string") onSelectRef.current(cod);
    };

  void import("maplibre-gl").then((maplibregl) => {
      if (cancelled) return;
      maplibregl.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
      const map = new maplibregl.Map({
        container,
        style: basemapStyle(theme),
        bounds: ITALY_BOUNDS,
        fitBoundsOptions: { padding: 32 },
        attributionControl: false,
        cooperativeGestures: true,
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      map.on("load", () => {
        if (cancelled) return;
        addStationLayer(map);
      });
      map.on("click", "stations-circles", click);
      map.on("mouseenter", "stations-circles", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "stations-circles", () => {
        map.getCanvas().style.cursor = "";
      });
      mapRef.current = map;
    });

    return () => {
      cancelled = true;
      mapRef.current?.off("click", "stations-circles", click);
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [addStationLayer, theme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (map.isStyleLoaded() && map.getSource("stations")) {
      (map.getSource("stations") as GeoJSONSource).setData(geojson);
      return;
    }
    map.once("load", () => addStationLayer(map));
  }, [addStationLayer, geojson]);

  useEffect(() => {
    const map = mapRef.current;
    const station = stations.find((s) => s.cod === selectedCod);
    if (!map || !station) return;
    map.flyTo({ center: [station.lon, station.lat], zoom: 8.5, duration: 600 });
  }, [selectedCod, stations]);

  return (
    <div className={styles.mapWrap}>
      <div ref={containerRef} className={styles.mapCanvas} role="region" aria-label="Mappa delle stazioni" />
      <p className={styles.mapLegend}>
        Colore: percentuale di corse in ritardo sulle corse con misura. Dimensione: volume di corse osservate. Le
        stazioni in grigio hanno meno di 30 corse misurate.
      </p>
    </div>
  );
}