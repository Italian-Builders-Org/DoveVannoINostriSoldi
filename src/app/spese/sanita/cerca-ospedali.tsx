"use client";

import { useId, useState } from "react";

import dossier from "@/components/dossier/dossier.module.css";
import { numero, semplice, uno } from "@/components/dossier/formato";
import { useFile } from "@/components/dossier/usa-file";
import type { Ospedale } from "@/lib/sanita-servizi";

import styles from "./sanita.module.css";
import { useItalianSearch } from "@/lib/i18n/use-italian-search";

type Voce = Readonly<{ id: string; nome: string; italia: number; unita: string }>;
const PASSO = 8;

/** Hospitals in alphabetical order: the source asks not to turn these figures into a league table. */
export function CercaOspedali({ voci, regioni, totale }: Readonly<{ voci: readonly Voce[]; regioni: readonly (readonly [id: string, nome: string])[]; totale: number }>) {
  const id = useId();
  const inItalian = useItalianSearch("places");
  const [testo, setTesto] = useState("");
  const [regione, setRegione] = useState("");
  const [quanti, setQuanti] = useState(PASSO);
  const [serve, setServe] = useState(false);
  const { dati, errore, riprova } = useFile<readonly Ospedale[]>("/api/sanita/ospedali", serve);
  const nomi = new Map(regioni);
  const parole = semplice(inItalian(testo)).split(/\s+/u).filter(Boolean);
  const attiva = parole.length > 0 || regione !== "";
  const trovati = attiva && dati ? dati.filter((o) => (!regione || o.regione === regione) && parole.every((p) => semplice(`${o.nome} ${o.comune ?? ""} ${nomi.get(o.regione)}`).includes(p))).sort((a, b) => a.nome.localeCompare(b.nome, "it")) : null;
  const cambia = (f: () => void) => { f(); setServe(true); setQuanti(PASSO); };
  return (
    <div data-cerca-ospedali>
      <div className={dossier.filtri}>
        <p><label htmlFor={`${id}t`}>Cerca un ospedale o un Comune</label>
          <input id={`${id}t`} type="search" value={testo} maxLength={60} placeholder="Per esempio Niguarda, Bari, San Giovanni" autoComplete="off" onFocus={() => setServe(true)} onChange={(e) => cambia(() => setTesto(e.target.value))} /></p>
        <p><label htmlFor={`${id}r`}>Regione</label>
          <select id={`${id}r`} value={regione} onChange={(e) => cambia(() => setRegione(e.target.value))}><option value="">Tutte</option>{regioni.map(([codice, nome]) => <option key={codice} value={codice}>{nome}</option>)}</select></p>
      </div>
      <p role="status" className={dossier.nota}>
        {errore ? <>Gli ospedali non sono arrivati. <button type="button" className={dossier.testo} onClick={riprova}>Riprova</button></>
          : !attiva ? `${numero(totale)} ospedali. Scrivi un nome o scegli una Regione.`
            : !trovati ? "Carico gli ospedali…"
              : trovati.length === 0 ? "Nessun ospedale trovato." : trovati.length === 1 ? "1 ospedale" : `${numero(trovati.length)} ospedali, in ordine alfabetico`}
      </p>
      {trovati && trovati.length > 0 && (
        <ol className={`${styles.enti} ${styles.ospedali}`}>
          {trovati.slice(0, quanti).map((o) => (
            <li key={o.id} data-ospedale={o.id}>
              <span>{o.nome}<small>{[o.comune, nomi.get(o.regione)].filter(Boolean).join(", ")}</small></span>
              <dl>{voci.map((voce, k) => {
                const v = o.v[k];
                return <div key={voce.id} data-assente={v === 0 || undefined}><dt>{voce.nome}</dt><dd>{v ? `${uno(v[1])}%` : "n.d."}</dd><small>{v ? `Italia ${uno(voce.italia)}%, ${numero(v[0])} ${voce.unita}` : v === null ? "pochi casi" : "non presente"}</small></div>;
              })}</dl>
            </li>
          ))}
        </ol>
      )}
      {trovati && trovati.length > quanti && <button type="button" className={dossier.altre} onClick={() => setQuanti(quanti + 20)}>Mostra altri ospedali</button>}
    </div>
  );
}
