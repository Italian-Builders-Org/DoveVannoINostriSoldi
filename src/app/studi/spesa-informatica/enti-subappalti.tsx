"use client";

import { useId, useState } from "react";

import styles from "./spesa-informatica.module.css";
import { useItalianSearch } from "@/lib/i18n/use-italian-search";

/** [name, works contracts, of which with a subcontract] */
export type RigaSubappalti = readonly [nome: string, contratti: number, conSubappalto: number];

const N1 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const N0 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const PRIME = 12;
const semplice = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function EntiSubappalti({ righe }: Readonly<{ righe: readonly RigaSubappalti[] }>) {
  const id = useId();
  const inItalian = useItalianSearch("places");
  const [testo, setTesto] = useState("");
  const [tutte, setTutte] = useState(false);
  const parole = semplice(inItalian(testo)).split(/\s+/u).filter(Boolean);
  const trovate = righe.filter(([nome]) => parole.every((p) => semplice(nome).includes(p)));
  const visibili = tutte ? trovate : trovate.slice(0, PRIME);
  return (
    <div className={styles.cerca} data-enti-subappalti>
      <label htmlFor={id}>Cerca un ente</label>
      <input id={id} type="search" value={testo} maxLength={60} placeholder="Per esempio Torino" autoComplete="off" onChange={(e) => setTesto(e.target.value)} />
      <p role="status">{trovate.length === 0 ? "Nessun ente trovato tra quelli con almeno 100 lavori." : `${N0.format(trovate.length)} enti, dal numero più alto di lavori`}</p>
      <ol className={styles.enti}>
        {visibili.map(([nome, contratti, con]) => (
          <li key={`${nome}-${contratti}-${con}`} data-ente={nome}>
            <span>{nome}</span>
            <strong>{N1.format((100 * con) / contratti)}%</strong>
            <i aria-hidden="true"><b style={{ width: `${(100 * con) / contratti}%` }} /></i>
            <small>{N0.format(con)} su {N0.format(contratti)} lavori</small>
          </li>
        ))}
      </ol>
      {trovate.length > PRIME && <button type="button" aria-expanded={tutte} onClick={() => setTutte(!tutte)}>{tutte ? "Mostra meno" : `Mostra tutti i ${N0.format(trovate.length)} enti`}</button>}
    </div>
  );
}
