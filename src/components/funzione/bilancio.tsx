import type { ReactNode } from "react";

import dossier from "@/components/dossier/dossier.module.css";
import { importo, uno } from "@/components/dossier/formato";
import { leggiMissione } from "@/lib/funzione-spesa";

import styles from "./funzione.module.css";

export type Parte = Readonly<{ nome: string; valori: readonly number[] }>;

/** Ten years of one mission of the State budget. An optional part is drawn darker inside each column. */
export function Missione({ missione, nome, parte, children }: Readonly<{ missione: string; nome: string; parte?: Parte; children?: ReactNode }>) {
  const { anni, valori } = leggiMissione(missione);
  const massimo = Math.max(...valori);
  const alt = (v: number) => `${(82 * v) / massimo}%`;
  return (
    <figure className={styles.missione} data-missione={missione}>
      <figcaption>{nome}, {anni.at(-1)}</figcaption>
      <p className={dossier.cifra}>{importo(valori.at(-1)!)}</p>
      {parte && <ul className={dossier.legenda} aria-label="Legenda"><li><i data-parte aria-hidden="true" />{parte.nome}</li><li><i aria-hidden="true" />Altre spese</li></ul>}
      <div role="img" aria-label={`${nome}: ${anni.map((y, i) => `${y} ${importo(valori[i])}${parte ? `, di cui ${importo(parte.valori[i])} per ${parte.nome.toLowerCase()}` : ""}`).join("; ")}`}>
        {anni.map((y, i) => (
          <span key={y} aria-hidden="true"><small>{uno(valori[i] / 1e11)}</small>
            <b style={{ height: alt(valori[i] - (parte?.valori[i] ?? 0)) }} />{parte && <b data-parte style={{ height: alt(parte.valori[i]) }} />}<em>{y}</em></span>
        ))}
      </div>
      {children}
    </figure>
  );
}
