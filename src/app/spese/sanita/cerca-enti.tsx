"use client";

import { useId, useState } from "react";

import dossier from "@/components/dossier/dossier.module.css";
import { importo, numero, semplice, uno } from "@/components/dossier/formato";
import { useFile } from "@/components/dossier/usa-file";

import styles from "./sanita.module.css";
import { useItalianSearch } from "@/lib/i18n/use-italian-search";

export type Ente = Readonly<{ id: string; nome: string; regione: string; v: readonly (number | null)[] }>;
const PASSO = 10;

export function CercaEnti({ esempi, regioni, totale }: Readonly<{ esempi: readonly Ente[]; regioni: readonly string[]; totale: number }>) {
  const id = useId();
  const inItalian = useItalianSearch("places");
  const [testo, setTesto] = useState("");
  const [regione, setRegione] = useState("");
  const [quanti, setQuanti] = useState(PASSO);
  const [serve, setServe] = useState(false);
  const { dati, errore, riprova } = useFile<readonly Ente[]>("/api/sanita/enti", serve);
  const parole = semplice(inItalian(testo)).split(/\s+/u).filter(Boolean);
  const trovati = dati?.filter((e) => (!regione || e.regione === regione) && parole.every((p) => semplice(`${e.nome} ${e.regione}`).includes(p))).sort((a, b) => (b.v[0] ?? 0) - (a.v[0] ?? 0));
  const cambia = (f: () => void) => { f(); setServe(true); setQuanti(PASSO); };
  return (
    <div data-cerca-enti>
      <div className={dossier.filtri}>
        <p><label htmlFor={`${id}t`}>Cerca un&apos;azienda sanitaria o un ospedale</label>
          <input id={`${id}t`} type="search" value={testo} maxLength={60} placeholder="Per esempio Cardarelli, Torino, policlinico" autoComplete="off" onFocus={() => setServe(true)} onChange={(e) => cambia(() => setTesto(e.target.value))} /></p>
        <p><label htmlFor={`${id}r`}>Regione</label>
          <select id={`${id}r`} value={regione} onChange={(e) => cambia(() => setRegione(e.target.value))}><option value="">Tutte</option>{regioni.map((r) => <option key={r}>{r}</option>)}</select></p>
      </div>
      <p role="status" className={dossier.nota}>
        {errore ? <>Gli enti non sono arrivati. <button type="button" className={dossier.testo} onClick={riprova}>Riprova</button></>
          : !trovati ? (serve ? "Carico gli enti…" : `I più grandi, su ${numero(totale)} enti`)
            : trovati.length === 0 ? "Nessun ente trovato." : trovati.length === 1 ? "1 ente" : `${numero(trovati.length)} enti, dal più grande`}
      </p>
      <ol className={styles.enti}>
        {(trovati ?? esempi).slice(0, quanti).map((e) => (
          <li key={e.id} data-ente={e.id}>
            <span>{e.nome}<small>{e.regione}</small></span>
            <dl>{(["Costi totali", "Personale", "Servizi acquistati", "Lavoro esterno"] as const).map((nome, k) => (
              <div key={nome}><dt>{nome}</dt><dd>{e.v[k] === null ? "n.d." : e.v[k] === 0 ? "0 €" : importo(e.v[k])}</dd>{k > 0 && e.v[k] !== null && e.v[0] ? <small>{uno((100 * e.v[k]) / e.v[0])}% dei costi</small> : null}</div>
            ))}</dl>
          </li>
        ))}
      </ol>
      {trovati && trovati.length > quanti && <button type="button" className={dossier.altre} onClick={() => setQuanti(quanti + 20)}>Mostra altri enti</button>}
    </div>
  );
}
