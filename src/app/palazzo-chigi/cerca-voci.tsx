"use client";

import { useId, useState } from "react";

import { pagato, type Capitolo } from "@/lib/palazzo-chigi";

import { useCapitoli } from "./capitoli-client";
import { Colonne } from "@/components/dossier/colonne";
import { euro, importo, numero, semplice } from "@/components/dossier/formato";
import dossier from "@/components/dossier/dossier.module.css";
import { useItalianSearch } from "@/lib/i18n/use-italian-search";

const PASSO = 10;
export type Esempio = Readonly<{ s: string; c: number; n: string; pagato: readonly (number | null)[] }>;
const chiave = (c: Readonly<{ s: string; c: number }>) => `${c.s}/${c.c}`;

export function CercaVoci({ anni, strutture, esempi, parole: comuni, totale }: Readonly<{ anni: readonly number[]; strutture: readonly (readonly [string, string])[]; esempi: readonly Esempio[]; parole: readonly (readonly [string, string])[]; totale: number }>) {
  const id = useId();
  const inItalian = useItalianSearch("words");
  const [testo, setTesto] = useState("");
  const [struttura, setStruttura] = useState("");
  const [quante, setQuante] = useState(PASSO);
  const [aperta, setAperta] = useState<string | null>(null);
  const [serve, setServe] = useState(false);
  const { dati, errore, riprova } = useCapitoli(serve);
  const nomi = new Map(strutture);
  const uso = new Map(comuni);
  const parole = semplice(inItalian(testo)).split(/\s+/u).filter(Boolean);
  const ultimo = anni.at(-1)!;
  const trovate = dati ? dati.capitoli
    .filter((c) => (!struttura || c.s === struttura) && parole.every((p) => semplice(`${c.n} ${uso.get(chiave(c)) ?? ""}`).includes(p) || String(c.c) === p))
    .map((c) => ({ c, tot: Object.values(c.v).reduce((a, v) => a + pagato(v), 0) }))
    .sort((a, b) => pagato(b.c.v[ultimo] ?? []) - pagato(a.c.v[ultimo] ?? []) || b.tot - a.tot || a.c.c - b.c.c) : null;
  const righe = trovate
    ? trovate.slice(0, quante).map(({ c }) => ({ c, s: c.s, n: c.n, num: c.c, pagato: anni.map((y) => (c.v[y] ? pagato(c.v[y]) : null)) }))
    : esempi.map((e) => ({ c: null as Capitolo | null, s: e.s, n: e.n, num: e.c, pagato: e.pagato }));
  const cambia = (f: () => void) => { f(); setServe(true); setQuante(PASSO); setAperta(null); };

  return (
    <div data-cerca-voci>
      <div className={dossier.filtri}>
        <p><label htmlFor={`${id}t`}>Cerca nelle voci di spesa</label>
          <input id={`${id}t`} type="search" value={testo} maxLength={60} placeholder="Per esempio affitti, montagna, spazio" autoComplete="off" onFocus={() => setServe(true)} onChange={(e) => cambia(() => setTesto(e.target.value))} /></p>
        <p><label htmlFor={`${id}s`}>Struttura</label>
          <select id={`${id}s`} value={struttura} onChange={(e) => cambia(() => setStruttura(e.target.value))}>
            <option value="">Tutte</option>
            {strutture.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select></p>
      </div>
      <p role="status" className={dossier.nota}>
        {errore ? <>Le voci non sono arrivate. <button type="button" className={dossier.testo} onClick={riprova}>Riprova</button></>
          : !trovate ? (serve ? "Carico le voci di spesa…" : `Le più pagate nel ${ultimo}, su ${numero(totale)} voci`)
            : trovate.length === 0 ? "Nessuna voce trovata." : `${numero(trovate.length)} ${trovate.length === 1 ? "voce" : "voci"}, dalla più pagata nel ${ultimo}`}
      </p>
      <ol className={dossier.voci}>
        {righe.map((r) => {
          const k = chiave({ s: r.s, c: r.num });
          const aperto = aperta === k;
          return (
            <li key={k} data-voce={k}>
              <button type="button" aria-expanded={aperto} onClick={() => { setServe(true); setAperta(aperto ? null : k); }}>
                <span><small>{nomi.get(r.s)} · capitolo {r.num}</small><span className={aperto ? undefined : dossier.breve}>{r.n}</span></span>
                <strong>{r.pagato.at(-1) === null ? <>Chiusa<small>non è nel bilancio {ultimo}</small></> : <>{importo(r.pagato.at(-1)!)}<small>pagati nel {ultimo}</small></>}</strong>
              </button>
              <Colonne anni={anni} valori={r.pagato} nome={r.n} />
              {aperto && (r.c ? <Storia voce={r.c} anni={anni} /> : <p className={dossier.nota}>Carico il dettaglio…</p>)}
            </li>
          );
        })}
      </ol>
      {trovate && trovate.length > quante && <button type="button" className={dossier.altre} onClick={() => setQuante(quante + 20)}>Mostra altre voci</button>}
      {!serve && <button type="button" className={dossier.altre} onClick={() => setServe(true)}>Mostra tutte le voci</button>}
    </div>
  );
}

function Storia({ voce, anni }: Readonly<{ voce: Capitolo; anni: readonly number[] }>) {
  return (
    <div className={dossier.storia}>
      {voce.prima?.map(([anno, nome]) => <p key={anno} className={dossier.nota}>Dal {anno}: {nome}</p>)}
      <div className="table-scroll" role="region" aria-label={`Importi anno per anno: ${voce.n}`} tabIndex={0}>
        <table className="table">
          <thead><tr><th scope="col">Anno</th><th scope="col">Disponibile</th><th scope="col">Pagato nell&apos;anno</th><th scope="col">Pagato per impegni precedenti</th><th scope="col">Da pagare</th><th scope="col">Non impegnato</th></tr></thead>
          <tbody>
            {[...anni].reverse().filter((y) => voce.v[y]).map((y) => {
              const v = voce.v[y];
              return <tr key={y}><th scope="row">{y}</th><td>{euro(v[1])}</td><td>{euro(v[2])}</td><td>{euro(v[6])}</td><td>{euro(v[3])}</td><td>{euro(v[4])}</td></tr>;
            })}
          </tbody>
        </table>
      </div>
      {voce.p && <p className={dossier.nota}>Previsione: {voce.p.map((v, i) => `${importo(v)} nel ${2026 + i}`).join(", ")}.</p>}
    </div>
  );
}
