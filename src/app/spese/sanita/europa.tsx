"use client";

import { useState } from "react";

import dossier from "@/components/dossier/dossier.module.css";
import type { Paese } from "@/lib/sanita";

import styles from "./sanita.module.css";

const MISURE = {
  pil: { nome: "In rapporto al PIL", formato: (n: number) => `${n.toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`, nota: "Spesa pubblica corrente per la sanità in percentuale del PIL." },
  pps: { nome: "Per abitante", formato: (n: number) => Math.round(n).toLocaleString("it-IT", { useGrouping: "always" }), nota: "Spesa pubblica corrente per abitante, in standard di potere d'acquisto: un'unità di Eurostat che toglie le differenze di prezzo tra i paesi." },
  famiglie: { nome: "Pagata dalle famiglie", formato: (n: number) => `${n.toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`, nota: "Quota della spesa sanitaria totale, pubblica e privata, pagata direttamente dalle famiglie." },
} as const;

export function Europa({ anno, paesi }: Readonly<{ anno: number; paesi: readonly Paese[] }>) {
  const [m, setM] = useState<keyof typeof MISURE>("pil");
  const ordine = [...paesi].sort((a, b) => b[m] - a[m]);
  return (
    <div data-europa>
      <div className={styles.scelte}><fieldset><legend>Misura</legend>{(Object.keys(MISURE) as (keyof typeof MISURE)[]).map((k) => <button key={k} type="button" aria-pressed={k === m} onClick={() => setM(k)}>{MISURE[k].nome}</button>)}</fieldset></div>
      <p className={dossier.nota} role="status">{MISURE[m].nota} Dati {anno}.</p>
      <ol className={styles.paesi}>
        {ordine.map((p) => <li key={p.id} data-paese={p.id}><span>{p.nome}</span><i aria-hidden="true"><b style={{ width: `${(100 * p[m]) / ordine[0][m]}%` }} /></i><strong>{MISURE[m].formato(p[m])}</strong></li>)}
      </ol>
    </div>
  );
}
