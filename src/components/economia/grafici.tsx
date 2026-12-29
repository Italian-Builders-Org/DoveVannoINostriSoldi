import type { ReactNode } from "react";

import { Colonne } from "@/components/dossier/colonne";
import { uno } from "@/components/dossier/formato";

import styles from "./grafici.module.css";

/** `sotto` is the axis label: leave it out where labels would touch each other. */
export type Punto = Readonly<{ id: string; nome: string; valore: number | null; sotto?: string }>;

/**
 * Columns over time from a zero line: negative values hang below it, a missing one leaves an empty slot.
 * `cifre="largo"` writes the figures only where the columns are wide enough; the table has them all.
 */
export function Andamento({ punti, etichetta, scrivi, cifra, cifre = "sempre", massimo, basso }: Readonly<{
  punti: readonly Punto[]; etichetta: string; scrivi: (n: number) => string; cifra?: (n: number) => string;
  cifre?: "sempre" | "largo" | "mai"; massimo?: readonly [number, number]; basso?: boolean;
}>) {
  const valori = punti.flatMap((p) => (p.valore === null ? [] : [p.valore]));
  const [su, giu] = massimo ?? estremi(valori);
  const totale = su + giu || 1;
  const testo = (v: number | null) => (v === null ? "dato assente" : scrivi(v));
  return (
    <div className={styles.andamento} data-cifre={cifre} data-cali={giu > 0 || undefined} data-basso={basso || undefined} role="img" aria-label={`${etichetta}: ${punti.map((p) => `${p.nome} ${testo(p.valore)}`).join("; ")}`}>
      {punti.map((p) => (
        <span key={p.id} title={`${p.nome}: ${testo(p.valore)}`} aria-hidden="true">
          <i>
            {p.valore !== null && <b style={{ top: `${(100 * (su - Math.max(p.valore, 0))) / totale}%`, height: `${(100 * Math.abs(p.valore)) / totale}%` }} />}
            <u style={{ top: `${(100 * su) / totale}%` }} />
            {p.valore !== null && cifre !== "mai" && <small style={p.valore < 0 ? { top: `${(100 * (su - p.valore)) / totale}%` } : { bottom: `${(100 * (giu + p.valore)) / totale}%` }}>{(cifra ?? scrivi)(p.valore)}</small>}
          </i>
          <em>{p.sotto}</em>
        </span>
      ))}
    </div>
  );
}

export const estremi = (valori: readonly number[]): [number, number] => [Math.max(0, ...valori), Math.max(0, ...valori.map((v) => -v))];

export type Riga = Readonly<{ id: string; nome: string; valore: number | null; testo: string; scelto?: boolean }>;

/** Horizontal bars from zero on one scale, with the figure written beside each. `larghi` leaves room for long names. */
export function Righe({ righe, etichetta, larghi }: Readonly<{ righe: readonly Riga[]; etichetta: string; larghi?: boolean }>) {
  const massimo = Math.max(...righe.map((r) => r.valore ?? 0)) || 1;
  return (
    <ol className={styles.righe} aria-label={etichetta} data-larghi={larghi || undefined}>
      {righe.map((r) => (
        <li key={r.id} data-voce={r.id} data-scelto={r.scelto || undefined}>
          <span>{r.nome}</span>
          <i aria-hidden="true">{r.valore !== null && <b style={{ width: `${(100 * r.valore) / massimo}%` }} />}</i>
          <strong>{r.testo}</strong>
        </li>
      ))}
    </ol>
  );
}

/** One measure over the years: its name, the latest figure and small columns. */
export function Serie({ titolo, cifra, nota, anni, valori, formato }: Readonly<{ titolo: string; cifra: string; nota?: string; anni: readonly number[]; valori: readonly (number | null)[]; formato: (n: number) => string }>) {
  return (
    <figure className={styles.serie}>
      <figcaption>{titolo}<strong>{cifra}</strong>{nota && <small>{nota}</small>}</figcaption>
      <Colonne anni={anni} valori={valori} nome={titolo} formato={formato} />
    </figure>
  );
}

export function Griglia({ children, colonne = 3 }: Readonly<{ children: ReactNode; colonne?: 3 | 4 }>) {
  return <div className={styles.griglia} data-colonne={colonne}>{children}</div>;
}

/** Closed table with every figure behind a chart. The first cell of a row is its heading. */
export function Tabella({ titolo, etichetta, colonne, righe }: Readonly<{ titolo: string; etichetta: string; colonne: readonly string[]; righe: readonly (readonly string[])[] }>) {
  return (
    <details className="data-details">
      <summary>{titolo}</summary>
      <div className="table-scroll" role="region" aria-label={etichetta} tabIndex={0}>
        <table className="table">
          <thead><tr>{colonne.map((c, i) => <th key={c} scope="col" className={i ? "num" : undefined}>{c}</th>)}</tr></thead>
          <tbody>{righe.map(([nome, ...celle]) => <tr key={nome}><th scope="row">{nome}</th>{celle.map((c, i) => <td key={colonne[i + 1]} className="num">{c}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}

/** Percentage with its sign written, and a true minus. */
export const conSegno = (n: number) => {
  const cifra = uno(Math.abs(n));
  return `${cifra === uno(0) ? "" : n > 0 ? "+" : "−"}${cifra}%`;
};
export const variazione = (da: number, a: number) => 100 * (a / da - 1);
