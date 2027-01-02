"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import dossier from "@/components/dossier/dossier.module.css";
import { importo, uno } from "@/components/dossier/formato";
import { Righe } from "@/components/economia/grafici";
import { cerca, famiglia, quota, type Conto, type Ente, type Famiglia, type Gruppo } from "@/lib/enti-debito-contract";
import { useItalianSearch } from "@/lib/i18n/use-italian-search";

import styles from "./enti-territoriali.module.css";
import { NOMI_TIPI, NOMI_VOCI } from "./voci";

type Periodo = Readonly<{ anno: number; completo: boolean; nome: string }>;
type Filtro = "tutti" | Famiglia;
const PASSO = 12;
const FILTRI: readonly (readonly [Filtro, string, string])[] = [
  ["tutti", "Tutti", "enti"], ["REGIONE", "Regioni", "Regioni e Province autonome"], ["PROVINCIA", "Province", "Province"], ["CITTA_METROP", "Città metropolitane", "Città metropolitane"],
];
const GRUPPI: readonly (readonly [Gruppo, string])[] = [["interessi", "Interessi"], ["rimborsi", "Prestiti rimborsati"]];
const ND = "n.d.";
const soldi = (n: number | null | undefined) => (n === null || n === undefined ? ND : n >= 1e8 ? `${importo(n)} €` : importo(n));
const su100 = (parte: number | null | undefined, conto: Conto | undefined) => {
  const q = conto ? quota(parte ?? null, conto.totale) : null;
  return q === null ? ND : `${uno(q)} €`;
};

function Scelte<T extends string | number>({ nome, voci, valore, cambia }: Readonly<{ nome: string; voci: readonly (readonly [T, string])[]; valore: T; cambia: (v: T) => void }>) {
  return (
    <div className="segmented" role="group" aria-label={nome}>
      {voci.map(([id, testo]) => <button key={id} type="button" aria-pressed={id === valore} onClick={() => cambia(id)}>{testo}</button>)}
    </div>
  );
}

function Scheda({ ente, periodi, periodo }: Readonly<{ ente: Ente; periodi: readonly Periodo[]; periodo: Periodo }>) {
  const conto = ente.anni[periodo.anno];
  return (
    <div className={styles.scheda} data-scheda={ente.id}>
      <p className={styles.tipo}>{NOMI_TIPI[ente.tipo]}</p>
      <h3>{ente.nome}</h3>
      <p data-periodo>Pagamenti del {periodo.nome}{periodo.completo ? "" : ", anno non concluso"}.{conto && periodo.completo && conto.mesi < 12 ? ` Ci sono pagamenti in ${conto.mesi} mesi su 12.` : ""}</p>
      {conto ? (
        <div className={styles.gruppi}>
          {GRUPPI.map(([gruppo, nome]) => (
            <section key={gruppo} data-gruppo={gruppo} aria-label={nome}>
              <h4>{nome}</h4>
              {conto[gruppo] === null ? <p>Nessun pagamento registrato in SIOPE con queste voci.</p> : (
                <>
                  <p className={styles.cifra}>{soldi(conto[gruppo])}</p>
                  <p>{su100(conto[gruppo], conto)} ogni 100 pagati dall&apos;ente</p>
                  <Righe etichetta={`${nome} per tipo di debito`} righe={conto.voci[gruppo].map(([voce, n]) => ({ id: voce, nome: NOMI_VOCI[gruppo][voce], valore: n, testo: soldi(n) }))} />
                </>
              )}
            </section>
          ))}
        </div>
      ) : <p>Nessun pagamento registrato in questo periodo.</p>}
      <div className="table-scroll" role="region" aria-label={`${ente.nome}, tutti gli anni`} tabIndex={0}>
        <table className="table" data-anni>
          <thead><tr><th scope="col">Periodo</th><th scope="col" className="num">Interessi</th><th scope="col" className="num">Ogni 100 €</th><th scope="col" className="num">Rimborsi</th><th scope="col" className="num">Ogni 100 €</th><th scope="col" className="num">Totale pagato</th></tr></thead>
          <tbody>{periodi.map((p) => {
            const c = ente.anni[p.anno];
            return <tr key={p.anno} data-parziale={p.completo ? undefined : ""}><th scope="row">{p.nome}</th><td className="num">{soldi(c?.interessi)}</td><td className="num">{su100(c?.interessi, c)}</td><td className="num">{soldi(c?.rimborsi)}</td><td className="num">{su100(c?.rimborsi, c)}</td><td className="num">{soldi(c?.totale)}</td></tr>;
          })}</tbody>
        </table>
      </div>
      {ente.ipa && <p><Link href={`/enti/${ente.ipa}`} prefetch={false}>Tutti i pagamenti nella scheda dell&apos;ente</Link></p>}
    </div>
  );
}

/** Sheet and list share period, kind of authority and search. The list is alphabetical: it is not a ranking. */
export function Esplora({ enti, periodi, ultimo }: Readonly<{ enti: readonly Ente[]; periodi: readonly Periodo[]; ultimo: number }>) {
  const id = useId();
  const [anno, setAnno] = useState(ultimo);
  const [filtro, setFiltro] = useState<Filtro>("tutti");
  const [aperto, setAperto] = useState(enti[0].id);
  const [testo, setTesto] = useState("");
  const [tutti, setTutti] = useState(false);
  const inItalian = useItalianSearch("places");
  const pannello = useRef<HTMLDivElement>(null);

  // The address keeps the open authority, so that a page can be shared and the sheets of the authorities can link here.
  useEffect(() => {
    const chiesto = new URLSearchParams(window.location.search).get("ente");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is known only in the browser
    if (enti.some((e) => e.id === chiesto)) setAperto(chiesto!);
  }, [enti]);

  const periodo = periodi.find((p) => p.anno === anno)!;
  const righe = cerca(enti, inItalian(testo), NOMI_TIPI).filter((e) => (filtro === "tutti" || famiglia(e.tipo) === filtro) && e.anni[anno]);
  const apri = (ente: Ente) => {
    setAperto(ente.id);
    window.history.replaceState(null, "", `?ente=${ente.id}`);
    pannello.current?.scrollIntoView({ block: "nearest" });
  };
  const nomeFiltro = FILTRI.find(([f]) => f === filtro)![2];

  return (
    <div data-esplora>
      <div className={styles.scelte}>
        <Scelte nome="Periodo" voci={periodi.map((p) => [p.anno, p.completo ? String(p.anno) : `${p.anno} parziale`] as const)} valore={anno} cambia={setAnno} />
      </div>
      <div ref={pannello} className={styles.pannello} aria-live="polite">
        <Scheda ente={enti.find((e) => e.id === aperto)!} periodi={periodi} periodo={periodo} />
      </div>
      <h3 id={`${id}t`}>Tutti gli enti</h3>
      <div className={styles.filtri}>
        <div role="search">
          <label htmlFor={`${id}q`}>Nome della Regione, Provincia o città</label>
          <input id={`${id}q`} type="search" value={testo} maxLength={60} placeholder="Per esempio Brescia" autoComplete="off" onChange={(e) => setTesto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && testo.trim() && righe[0]) apri(righe[0]); }} />
        </div>
        <Scelte nome="Tipo di ente" voci={FILTRI.map(([f, nome]) => [f, nome] as const)} valore={filtro} cambia={setFiltro} />
      </div>
      <p className={dossier.nota} role="status">{righe.length === 0 ? "Nessun ente con questo nome." : testo.trim() ? `${righe.length} ${righe.length === 1 ? "ente" : "enti"} con «${testo.trim()}», ${periodo.nome}.` : `${righe.length} ${nomeFiltro}, ${periodo.nome}, in ordine alfabetico.`}</p>
      {righe.length > 0 && (
        <div className="table-scroll" role="region" aria-labelledby={`${id}t`} tabIndex={0}>
          <table className={`table ${styles.elenco}`}>
            <thead><tr><th scope="col">Ente</th><th scope="col" className="num">Interessi</th><th scope="col" className="num">Ogni 100 € pagati</th><th scope="col" className="num">Prestiti rimborsati</th><th scope="col" className="num">Ogni 100 € pagati</th></tr></thead>
            <tbody>{(tutti ? righe : righe.slice(0, PASSO)).map((e) => {
              const c = e.anni[anno];
              return (
                <tr key={e.id} data-riga={e.id}>
                  <th scope="row"><button type="button" aria-label={`Apri ${NOMI_TIPI[e.tipo]} ${e.nome}`} aria-pressed={e.id === aperto} onClick={() => apri(e)}>{e.nome}</button><small>{NOMI_TIPI[e.tipo]}</small></th>
                  <td className="num">{soldi(c.interessi)}</td><td className="num">{su100(c.interessi, c)}</td><td className="num">{soldi(c.rimborsi)}</td><td className="num">{su100(c.rimborsi, c)}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
      {righe.length > PASSO && <button type="button" className={dossier.altre} aria-expanded={tutti} onClick={() => setTutti(!tutti)}>{tutti ? `Mostra solo i primi ${PASSO}` : `Mostra tutti e ${righe.length}`}</button>}
    </div>
  );
}
