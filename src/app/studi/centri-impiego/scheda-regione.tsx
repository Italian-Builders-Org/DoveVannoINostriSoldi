"use client";

import { useState } from "react";

import styles from "./centri-impiego.module.css";

export type Voce = Readonly<{ nome: string; valore: string; nota?: string }>;
export type Scheda = Readonly<{ regione: string; gruppi: readonly Readonly<{ titolo: string; voci: readonly Voce[] }>[] }>;

/** One region at a time. The figures arrive already written by the server. */
export function SchedaRegione({ schede, iniziale }: Readonly<{ schede: readonly Scheda[]; iniziale: string }>) {
  const [scelta, setScelta] = useState(iniziale);
  const scheda = schede.find((s) => s.regione === scelta) ?? schede[0]!;
  return (
    <div className={styles.scheda} data-scheda={scheda.regione}>
      <p className={styles.scelta}>
        <label htmlFor="regione-scelta">Regione</label>
        <select id="regione-scelta" value={scheda.regione} onChange={(event) => setScelta(event.target.value)}>
          {schede.map((s) => <option key={s.regione} value={s.regione}>{s.regione}</option>)}
        </select>
      </p>
      <div className={styles.gruppi} aria-live="polite">
        {scheda.gruppi.map((gruppo) => (
          <section key={gruppo.titolo} aria-label={gruppo.titolo}>
            <h3>{gruppo.titolo}</h3>
            <dl>{gruppo.voci.map((v) => <div key={v.nome}><dt>{v.nome}</dt><dd>{v.valore}{v.nota && <small>{v.nota}</small>}</dd></div>)}</dl>
          </section>
        ))}
      </div>
    </div>
  );
}
