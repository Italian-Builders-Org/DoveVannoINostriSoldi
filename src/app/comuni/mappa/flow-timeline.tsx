"use client";

import { Icon } from "@/components/icons";
import { shortEuro } from "@/lib/comuni-map/metrics";
import styles from "./mappa.module.css";

export const MONTHS = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"] as const;

/** The twelve months as bars: they show how much moved and choose the month at the same time. */
export function FlowTimeline({ values, month, year, inbound, playing, onPlay, onMonth }: Readonly<{
  /** National amounts; null for one Region, whose months the published file does not split. */
  values: readonly number[] | null;
  /** null for one Comune: its payments are published by year. */
  month: number | null; year: string; inbound: boolean; playing: boolean; onPlay: () => void; onMonth: (month: number) => void;
}>) {
  const largest = Math.max(1, ...(values ?? []));
  return (
    <div className={styles.timeline} data-year={month === null ? "" : undefined}>
      <button type="button" className={`btn btn-primary ${styles.playButton}`} aria-label={playing ? "Metti in pausa" : "Avvia i flussi"} onClick={onPlay}><Icon name={playing ? "pause" : "play"} size={20} /></button>
      {month === null ? <p><strong>Tutto il {year}</strong></p> : <div>
        <p><strong>{MONTHS[month]} {year}</strong>{values ? <span>{shortEuro(values[month]!)} {inbound ? "incassati" : "pagati"}</span> : null}</p>
        <div className={styles.months}>
          <div aria-hidden="true">{MONTHS.map((name, at) => <span key={name} data-on={at === month ? "" : undefined}><i style={{ height: values ? `${Math.max(4, (values[at]! / largest) * 100)}%` : "18%" }} /><small>{name[0]}</small></span>)}</div>
          <input type="range" min={0} max={11} step={1} value={month} aria-label="Mese" aria-valuetext={`${MONTHS[month]}${values ? `, ${shortEuro(values[month]!)}` : ""}`} onChange={(event) => onMonth(Number(event.target.value))} />
        </div>
      </div>}
    </div>
  );
}
