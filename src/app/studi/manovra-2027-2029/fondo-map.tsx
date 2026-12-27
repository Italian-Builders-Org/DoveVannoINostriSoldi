"use client";

import { useState } from "react";

import { ITALY_REGIONS_VIEWBOX, italyRegionGeometry } from "@/data/generated/italy-regions";

import styles from "./studio.module.css";

export type RegionePunto = { code: string; name: string; euro: number; perAbitante: number; righe: number; straordinari: number };
type Metric = "euro" | "perAbitante" | "straordinari";

const N0 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const N1 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const N2 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const millions = (v: number) => (v >= 1e6 ? `${N1.format(v / 1e6)} mln €` : v > 0 ? `${N0.format(v)} €` : "nessun importo");
const METRICS: Record<Metric, { button: string; title: string; note: string; format: (v: number) => string }> = {
  euro: { button: "Fondo, in euro", title: "Fondo degli ordini del giorno, 2027 e 2028", note: "Solo i beneficiari con un territorio indicato nell’atto.", format: millions },
  perAbitante: { button: "Fondo, per abitante", title: "Fondo degli ordini del giorno, euro per abitante", note: "Somma del 2027 e del 2028 divisa per i residenti della Regione", format: (v) => (v > 0 ? `${N2.format(v)} €` : "nessun importo") },
  straordinari: { button: "Straordinari in sanità", title: "Straordinari per le liste d’attesa, 2027", note: "Medici e personale sanitario, comma 345 e allegato 4.", format: millions },
};

/** Five steps by rank: one hue, light to dark; no value is its own neutral step. */
export function FondoMap({ regioni, anno }: Readonly<{ regioni: readonly RegionePunto[]; anno: number }>) {
  const [metric, setMetric] = useState<Metric>("euro");
  const [active, setActive] = useState("12");
  const meta = METRICS[metric];
  const byCode = new Map(regioni.map((r) => [r.code, r]));
  const ranking = [...regioni].sort((a, b) => b[metric] - a[metric] || a.name.localeCompare(b.name, "it"));
  const positive = ranking.filter((r) => r[metric] > 0);
  const step = (code: string) => {
    const index = positive.findIndex((r) => r.code === code);
    return index < 0 ? 0 : 5 - Math.floor((index * 5) / positive.length);
  };
  const bounds = [5, 4, 3, 2, 1].map((level) => positive.filter((r) => step(r.code) === level).map((r) => r[metric]));
  const selected = byCode.get(active)!;

  return (
    <div className={styles.mapBlock} data-fondo-map>
      <div className={styles.toggle} role="group" aria-label="Dato mostrato sulla mappa">
        {(Object.keys(METRICS) as Metric[]).map((id) => (
          <button key={id} type="button" aria-pressed={metric === id} onClick={() => setMetric(id)}>{METRICS[id].button}</button>
        ))}
      </div>
      <h3>{meta.title}</h3>
      <p className={styles.note}>{meta.note}{metric === "perAbitante" && ` (ISTAT, ${anno}).`}</p>
      <div className={styles.mapGrid}>
        <figure className={styles.mapFigure}>
          <svg viewBox={ITALY_REGIONS_VIEWBOX} aria-hidden="true">
            {italyRegionGeometry.map(({ code, path }) => (
              <path key={code} d={path} className={styles[`step${step(code)}`]} data-active={code === active || undefined} onPointerEnter={() => setActive(code)} onClick={() => setActive(code)} />
            ))}
            <path d={italyRegionGeometry.find((g) => g.code === active)!.path} className={styles.outline} />
          </svg>
          <p className={styles.mapReading} aria-live="polite">
            <strong>{selected.name}</strong>
            <span>{meta.format(selected[metric])}</span>
            {metric !== "straordinari" && <small>{selected.righe} {selected.righe === 1 ? "contributo" : "contributi"}</small>}
          </p>
          <ul className={styles.mapLegend} aria-label="Legenda, dal valore più alto">
            {bounds.map((values, i) => values.length > 0 && (
              <li key={i}><span className={styles[`step${5 - i}`]} aria-hidden="true" />{values.length === 1 ? meta.format(values[0]) : `da ${meta.format(Math.min(...values))} a ${meta.format(Math.max(...values))}`}</li>
            ))}
            {positive.length < regioni.length && <li><span className={styles.step0} aria-hidden="true" />nessun importo</li>}
          </ul>
        </figure>
        <ol className={styles.ranking}>
          {ranking.map((r) => (
            <li key={r.code}>
              <button type="button" aria-pressed={r.code === active} onClick={() => setActive(r.code)}>
                <span>{r.name}</span><strong>{meta.format(r[metric])}</strong>
                <i aria-hidden="true"><b style={{ width: `${(100 * r[metric]) / ranking[0][metric]}%` }} /></i>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
