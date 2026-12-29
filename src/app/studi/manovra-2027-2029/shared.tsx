import type { ReactNode } from "react";

import { mln, mld, segno, type Triple } from "@/lib/manovra-triennio";

import styles from "./studio.module.css";

export const ANNI = [2027, 2028, 2029] as const;

export function Unavailable({ title }: Readonly<{ title: string }>) {
  return (
    <main className="shell page">
      <div className="page-intro">
        <h1>{title}</h1>
        <p>Dati temporaneamente non disponibili: senza i dati verificati non mostriamo numeri. Riprova tra qualche minuto.</p>
      </div>
    </main>
  );
}

export type Bar = { id: string; label: ReactNode; detail?: ReactNode; value: number; text: string };

export function Bars({ rows, label }: Readonly<{ rows: readonly Bar[]; label: string }>) {
  const max = Math.max(...rows.map((r) => Math.abs(r.value)));
  return (
    <ul className={styles.bars} aria-label={label}>
      {rows.map((row) => (
        <li key={row.id} title={`${typeof row.label === "string" ? `${row.label}: ` : ""}${row.text}`}>
          <span className={styles.barLabel}>{row.label}</span>
          <strong>{row.text}</strong>
          <i aria-hidden="true"><b data-sign={row.value < 0 ? "down" : undefined} style={{ width: `${(100 * Math.abs(row.value)) / max}%` }} /></i>
          {row.detail && <small>{row.detail}</small>}
        </li>
      ))}
    </ul>
  );
}

/** Government against Chamber, on both sides of zero. Values in euro. */
export function Diverge({ rows, label }: Readonly<{ rows: readonly { id: string; label: string; detail?: ReactNode; euro: number }[]; label: string }>) {
  const max = Math.max(...rows.map((r) => Math.abs(r.euro)));
  return (
    <ul className={styles.diverge} aria-label={label}>
      {rows.map((row) => (
        <li key={row.id}>
          <span>{row.label}</span>
          <strong>{segno(row.euro, mln(Math.round(row.euro / 1e6)))} mln</strong>
          <i aria-hidden="true"><b data-sign={row.euro < 0 ? "down" : "up"} style={{ width: `${(50 * Math.abs(row.euro)) / max}%` }} /></i>
          {row.detail && <small>{row.detail}</small>}
        </li>
      ))}
    </ul>
  );
}

/** Three columns, one per year, on a scale that starts from zero. */
export function Triennio({ v, label }: Readonly<{ v: Triple; label: string }>) {
  const max = Math.max(...v);
  return (
    <div className={styles.triennio} role="img" aria-label={`${label}, miliardi di euro: ${ANNI.map((y, i) => `${y} ${mld(v[i])}`).join(", ")}`}>
      {ANNI.map((year, i) => (
        <div key={year} aria-hidden="true">
          <strong>{mld(v[i])}</strong>
          <span><b style={{ height: `${(100 * v[i]) / max}%` }} /></span>
          <small>{year}</small>
        </div>
      ))}
    </div>
  );
}

/** One column per year from zero, at most five. The years come from the source: a missing one is not drawn. */
export function Colonne({ anni, valori, testo, label, titolo }: Readonly<{ anni: readonly number[]; valori: readonly number[]; testo: (v: number) => string; label: string; titolo?: string }>) {
  const max = Math.max(...valori);
  return (
    <figure className={styles.colonne}>
      {titolo && <figcaption>{titolo}</figcaption>}
      <div role="img" aria-label={`${label}: ${anni.map((y, i) => `${y} ${testo(valori[i])}`).join(", ")}`}>
        {anni.map((year, i) => (
          <div key={year} aria-hidden="true" title={`${year}: ${testo(valori[i])}`}>
            <strong>{testo(valori[i])}</strong>
            <span><b data-prima={year < 2027 ? "" : undefined} style={{ height: `${(100 * Math.max(valori[i], 0)) / max}%` }} /></span>
            <small>{year}</small>
          </div>
        ))}
      </div>
    </figure>
  );
}

export const euroMln = (value: number | null) => (value === null ? <span className={styles.missing}>non previsto</span> : mln(Math.round(value * 10) / 10));

const N0 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const N1 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1, useGrouping: "always" });
/** «165,7 mln €» from one million up, whole euro below. */
export const euroBreve = (euro: number) => (euro >= 1e6 ? `${N1.format(euro / 1e6)} mln €` : `${N0.format(euro)} €`);
