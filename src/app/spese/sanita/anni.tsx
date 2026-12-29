"use client";

import { useState } from "react";

import dossier from "@/components/dossier/dossier.module.css";
import { importo, uno } from "@/components/dossier/formato";

import styles from "./sanita.module.css";

export type VoceSpesa = Readonly<{ id: string; nome: string; spiega: string; valori: readonly number[] }>;

const DUE = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** National spending year by year. The columns choose the year shown below them. */
export function Anni({ anni, spesa, finanziamento, pil, popolazione, voci }: Readonly<{ anni: readonly number[]; spesa: readonly number[]; finanziamento: readonly number[]; pil: readonly number[]; popolazione: readonly number[]; voci: readonly VoceSpesa[] }>) {
  const [i, setI] = useState(anni.length - 1);
  const massimo = Math.max(...spesa);
  const piuGrande = Math.max(...voci.map((v) => v.valori[i]));
  return (
    <div data-anni-sanita>
      <div className={styles.anni} role="group" aria-label="Scegli l'anno">
        {anni.map((y, k) => (
          <button key={y} type="button" aria-pressed={k === i} aria-label={`${y}: ${importo(spesa[k])}, ${DUE.format((100 * spesa[k]) / pil[k])}% del PIL`} onClick={() => setI(k)}>
            <span><small>{uno(spesa[k] / 1e11)}</small><b style={{ height: `${(82 * spesa[k]) / massimo}%` }} /></span><em>{y}</em>
          </button>
        ))}
      </div>
      <p className={dossier.nota}>Miliardi di euro, senza correzione per l&apos;aumento dei prezzi. Scegli un anno per vedere il dettaglio.</p>
      <dl className={styles.riquadri} aria-live="polite">
        <div><dt>Spesa nel {anni[i]}</dt><dd>{importo(spesa[i])}</dd></div>
        <div><dt>In rapporto al PIL</dt><dd>{DUE.format((100 * spesa[i]) / pil[i])}%</dd></div>
        <div><dt>Per abitante</dt><dd>{Math.round(spesa[i] / 100 / popolazione[i]).toLocaleString("it-IT", { useGrouping: "always" })} €</dd></div>
        <div><dt>Finanziamento ordinario</dt><dd>{importo(finanziamento[i])}</dd></div>
      </dl>
      <h3>Per che cosa si spende, {anni[i]}</h3>
      <ol className={`${dossier.barre} ${styles.componenti}`}>
        {voci.map((v) => (
          <li key={v.id}><span>{v.nome}</span><strong>{importo(v.valori[i])}</strong><i aria-hidden="true"><b style={{ width: `${(100 * v.valori[i]) / piuGrande}%` }} /></i>
            <small>{v.spiega} {uno((100 * v.valori[i]) / spesa[i])}% della spesa{i > 0 && `, ${variazione(v.valori[i], v.valori[0])} rispetto al ${anni[0]}`}.</small></li>
        ))}
      </ol>
    </div>
  );
}

const variazione = (ora: number, prima: number) => `${ora >= prima ? "+" : "−"}${uno(Math.abs((100 * ora) / prima - 100))}%`;
