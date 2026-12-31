"use client";

import { useState } from "react";

import { Colonne } from "@/components/dossier/colonne";
import dossier from "@/components/dossier/dossier.module.css";
import { importo, pct } from "@/components/dossier/formato";

import styles from "./parlamento.module.css";

export type AnnoDiSpesa = Readonly<{
  anno: number;
  totale: number;
  voci: readonly Readonly<{ id: string; nome: string; cents: number; dettaglio: readonly Readonly<{ nome: string; cents: number }>[] }>[];
}>;

/** Spending by item for one institution: the chosen year sets amounts, shares and details; the small columns keep every year. */
export function VociDiSpesa({ id, nome, anni }: Readonly<{ id: string; nome: string; anni: readonly AnnoDiSpesa[] }>) {
  const [anno, setAnno] = useState(anni.at(-1)!.anno);
  const scelto = anni.find((a) => a.anno === anno)!;
  // The order stays the one of the latest year, so rows do not move when the year changes.
  const voci = anni.at(-1)!.voci.toSorted((a, b) => b.cents - a.cents);
  const massimo = Math.max(...anni.flatMap((a) => a.voci.map((v) => v.cents)));
  return (
    <div data-voci={id}>
      <div className={styles.anno}>
        <label htmlFor={`parlamento-anno-${id}`}>Anno</label>
        <select id={`parlamento-anno-${id}`} value={anno} onChange={(e) => setAnno(Number(e.target.value))}>
          {anni.toReversed().map((a) => <option key={a.anno} value={a.anno}>{a.anno}</option>)}
        </select>
        <p role="status">Totale {anno}: <strong>{importo(scelto.totale)}</strong></p>
      </div>
      <ul className={styles.voci}>
        {voci.map((v) => {
          const voce = scelto.voci.find((x) => x.id === v.id);
          return (
            <li key={v.id} data-voce={v.id}>
              <div>
                <h3>{v.nome}</h3>
                {voce && voce.dettaglio.length > 0 && (
                  <details className="data-details">
                    <summary>Che cosa comprende</summary>
                    <dl>{voce.dettaglio.map((d) => <div key={d.nome}><dt>{d.nome}</dt><dd>{importo(d.cents)}</dd></div>)}</dl>
                  </details>
                )}
              </div>
              <p>
                <strong>{voce ? importo(voce.cents) : "assente"}</strong>
                {voce && <small>{pct(voce.cents, scelto.totale)} del totale</small>}
                <i aria-hidden="true"><b style={{ width: `${(100 * (voce?.cents ?? 0)) / massimo}%` }} /></i>
              </p>
              <Colonne anni={anni.map((a) => a.anno)} valori={anni.map((a) => a.voci.find((x) => x.id === v.id)?.cents ?? null)} nome={v.nome} scelto={anno} />
            </li>
          );
        })}
      </ul>
      <details className="data-details">
        <summary>Tutti gli importi</summary>
        <div className="table-scroll" role="region" aria-label={`${nome}: importi per voce e anno`} tabIndex={0}>
          <table className="table">
            <thead><tr><th scope="col">Voce, milioni di euro</th>{anni.map((a) => <th key={a.anno} scope="col" className="num">{a.anno}</th>)}</tr></thead>
            <tbody>{voci.map((v) => <tr key={v.id}><th scope="row">{v.nome}</th>{anni.map((a) => <td key={a.anno} className="num">{milioni(a.voci.find((x) => x.id === v.id)?.cents)}</td>)}</tr>)}</tbody>
            <tfoot><tr><th scope="row">Totale</th>{anni.map((a) => <td key={a.anno} className="num">{milioni(a.totale)}</td>)}</tr></tfoot>
          </table>
        </div>
      </details>
      <p className={dossier.nota}>Ogni piccolo grafico ha la propria scala.</p>
    </div>
  );
}

const DUE = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
const milioni = (cents: number | undefined) => (cents === undefined ? "assente" : DUE.format(cents / 1e8));
