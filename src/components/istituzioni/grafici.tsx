import type { CSSProperties, ReactNode } from "react";

import { RegionCrest } from "@/components/region-crest";

import styles from "./grafici.module.css";

export type Riga = Readonly<{ id: string; nome: string; codice?: string; valore: number; testo: string; nota?: string; scelta?: boolean }>;

/** One bar per row on a shared scale that starts at zero. `scelta` marks the row the others are read against. */
export function Classifica({ righe, etichetta }: Readonly<{ righe: readonly Riga[]; etichetta: string }>) {
  const massimo = Math.max(...righe.map((r) => r.valore));
  return (
    <ol className={styles.classifica} aria-label={etichetta}>
      {righe.map((r) => (
        <li key={r.id} data-riga={r.id} data-scelta={r.scelta || undefined}>
          <span>{r.codice && <RegionCrest regionCode={r.codice} decorative />}{r.nome}</span>
          <i aria-hidden="true"><b style={{ width: `${(100 * r.valore) / massimo}%` }} /></i>
          <strong>{r.testo}{r.nota && <small>{r.nota}</small>}</strong>
        </li>
      ))}
    </ol>
  );
}

export type Colonna = Readonly<{ id: string; valore: number; testo: string }>;

/** Yearly columns with the figure written above each one. `massimo` lets several charts share a scale. */
export function Annuale({ nome, colonne, massimo, didascalia }: Readonly<{ nome: string; colonne: readonly Colonna[]; massimo?: number; didascalia?: ReactNode }>) {
  const scala = massimo ?? Math.max(...colonne.map((c) => c.valore));
  return (
    <figure className={styles.annuale}>
      {didascalia && <figcaption>{didascalia}</figcaption>}
      <div role="img" aria-label={`${nome}: ${colonne.map((c) => `${c.id} ${c.testo}`).join("; ")}`}>
        {colonne.map((c) => (
          <span key={c.id} aria-hidden="true"><small>{c.testo}</small><b style={{ "--quota": c.valore / scala } as CSSProperties} /><em>{c.id}</em></span>
        ))}
      </div>
    </figure>
  );
}
