"use client";

import { useId, useState } from "react";

import { numero, semplice } from "@/components/dossier/formato";

import styles from "./consolati.module.css";

/** [office, country, type, registered citizens, consular staff or null, services, English names for the search] */
export type RigaSede = readonly [sede: string, paese: string, tipo: string, iscritti: number, personale: number | null, pratiche: number, inglese: string];
type Ordine = "rapporto" | "iscritti" | "pratiche";

const ORDINI: readonly (readonly [Ordine, string])[] = [["rapporto", "Iscritti per addetto"], ["iscritti", "Iscritti"], ["pratiche", "Pratiche"]];
const PRIME = 15;
const COLONNE: readonly (readonly [string, string, (r: RigaSede) => number | null])[] = [
  ["rapporto", "Iscritti per addetto", (r) => r[4] && r[3] / r[4]],
  ["iscritti", "Iscritti", (r) => r[3]],
  ["personale", "Personale", (r) => r[4]],
  ["pratiche", "Pratiche", (r) => r[5]],
  ["praticheAddetto", "Pratiche per addetto", (r) => r[4] && r[5] / r[4]],
];

export function Sedi({ righe }: Readonly<{ righe: readonly RigaSede[] }>) {
  const id = useId();
  const [testo, setTesto] = useState("");
  const [ordine, setOrdine] = useState<Ordine>("rapporto");
  const [tutte, setTutte] = useState(false);
  const parole = semplice(testo).split(/\s+/u).filter(Boolean);
  // The column that gives the order comes first: on a phone it is the one in sight.
  const colonne = [...COLONNE].sort((a, b) => Number(b[0] === ordine) - Number(a[0] === ordine));
  // Embassies have no ratio: they come after all the offices that have one.
  const valore = (r: RigaSede) => colonne[0][2](r) ?? -1;
  const trovate = righe.filter((r) => parole.every((p) => semplice(`${r[0]} ${r[1]} ${r[6]}`).includes(p))).sort((a, b) => valore(b) - valore(a) || b[3] - a[3]);
  const visibili = tutte ? trovate : trovate.slice(0, PRIME);
  return (
    <div className={styles.sedi} data-sedi={ordine}>
      <div className={styles.comandi}>
        <p>
          <label htmlFor={id}>Cerca una città o un Paese</label>
          <input id={id} type="search" value={testo} maxLength={60} placeholder="Per esempio Argentina" autoComplete="off" onChange={(e) => setTesto(e.target.value)} />
        </p>
        <div className="segmented" role="group" aria-label="Ordina le sedi">
          {ORDINI.map(([chiave, nome]) => <button key={chiave} type="button" aria-pressed={ordine === chiave} onClick={() => setOrdine(chiave)}>{nome}</button>)}
        </div>
      </div>
      <p role="status" className={styles.stato}>{trovate.length === 0 ? "Nessuna sede trovata" : trovate.length === 1 ? "1 sede" : `${numero(trovate.length)} sedi, dal valore più alto`}</p>
      {trovate.length > 0 && (
        <div className="table-scroll" role="region" aria-label="Iscritti, personale e pratiche per sede" tabIndex={0}>
          <table className={`table ${styles.tabella}`}>
            <thead><tr><th scope="col">Sede</th>{colonne.map(([k, nome]) => <th key={k} scope="col" className="num">{nome}</th>)}</tr></thead>
            <tbody>
              {visibili.map((r) => (
                <tr key={`${r[1]}-${r[0]}`}>
                  <th scope="row"><span>{r[0]}</span><small>{r[1]}</small><small>{r[2]}</small></th>
                  {colonne.map(([k, , leggi]) => { const n = leggi(r); return <td key={k} className="num">{n === null ? "n.d." : numero(n)}</td>; })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {trovate.length > PRIME && <button type="button" className={styles.altre} aria-expanded={tutte} onClick={() => setTutte(!tutte)}>{tutte ? "Mostra meno" : `Mostra tutte le ${numero(trovate.length)} sedi`}</button>}
    </div>
  );
}
