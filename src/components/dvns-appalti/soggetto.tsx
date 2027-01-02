import type { ReactNode } from "react";

import { ANNO_PREDEFINITO, percorso, percorsoContratto, percorsoEnte, percorsoImpresa } from "@/lib/dvns-appalti/anni";
import type { AppaltiStore } from "@/lib/dvns-appalti/lettore";
import type { Contratto, Coppia, Quota } from "@/lib/dvns-appalti/modello";
import { MIX_MAX } from "@/lib/dvns-appalti/query";
import { hrefRicerca, hrefRipetuti, type Filtri } from "@/lib/dvns-appalti/ricerca";
import { composizione, confronto, quota, viciniAllaSoglia } from "@/lib/dvns-appalti/selettori";
import { accorcia, conArticolo, eCollettiva, euro, euroBreve, hhi, intero, nomeLeggibile, nomePerAnalisi, pct, plurale, titoloContratto } from "@/lib/dvns-appalti/testo";
import { CATEGORIE, GRANDE_AFFIDAMENTO, nomeCategoria, TIPI_ENTE } from "@/lib/dvns-appalti/voci";
import { appalti, facoltativo, perScheda } from "@/lib/dvns-appalti-store";

import s from "./appalti.module.css";
import { Confronto } from "./grafici";
import { Aiuto, Avviso, Cifre, Classifica, daVerificare, ElencoContratti, Forum, Vai } from "./parti";
import { Rimando } from "./rimando";

type DatiImpresa = NonNullable<Awaited<ReturnType<AppaltiStore["impresa"]>>>;
type DatiEnte = NonNullable<Awaited<ReturnType<AppaltiStore["ente"]>>>;

const COLORI = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)", "var(--series-5)"];
const inFrase = (nome: string) => conArticolo(nome).replace(/^(Il |La |L')/, (m) => m.toLowerCase());
const su100 = (v: number) => pct(v * 100);

export const livelloHhi = (v: number) => (v > 0.25 ? "concentrazione alta" : v >= 0.15 ? "concentrazione media" : "concentrazione bassa");

function Mix({ mix, titolo, anno, di, totale }: { mix: Quota[]; titolo: string; anno: number; di: Partial<Filtri>; totale: number }) {
  const voci = mix.map((m) => ({ ...m, nome: nomeCategoria(m.chiave) }));
  const perValore = voci.some((v) => v.valore > 0);
  const fette = composizione(voci, perValore ? "valore" : "contratti", 5);
  if (!fette.length) return null;
  const colore = (i: number, resto: boolean) => (resto ? "var(--chart-context)" : COLORI[i] ?? "var(--series-6)");
  return (
    <div className={s.lato}>
      <h3 className={s.sottotitolo}>{titolo} <Aiuto id="aiuto-mix" voce="cpv" /></h3>
      <div className={s.barraUnica} aria-hidden="true">{fette.map((f, i) => <i key={f.chiave} style={{ flexGrow: f.misura, background: colore(i, f.resto) }} />)}</div>
      <ul className={s.mix}>
        {fette.map((f, i) => (
          <li key={f.chiave}>
            <i className={s.punto} style={{ background: colore(i, f.resto) }} aria-hidden="true" />
            {!f.resto && CATEGORIE[f.chiave] ? <Vai className={s.esteso} href={hrefRicerca({ anno, ...di, cpv: f.chiave })}>{f.nome}</Vai> : <span>{f.nome}</span>}
            <span className={s.voceValore}><strong>{pct(f.quota)}</strong><small>{perValore ? euro(f.misura) : plurale(f.misura, "contratto", "contratti")}</small></span>
          </li>
        ))}
      </ul>
      <p className={s.nota}>{perValore ? "Quota del valore" : "Quota dei contratti"}{totale > MIX_MAX ? `, calcolata sui ${MIX_MAX} contratti più grandi` : ""}.</p>
    </div>
  );
}

function Segnali({ casi, anno, chi, di }: { casi: Coppia[]; anno: number; chi: "ente" | "impresa"; di: Partial<Filtri> }) {
  if (!casi.length) return null;
  return (
    <details className={s.dettagli}>
      <summary>Affidamenti diretti ripetuti da verificare</summary>
      <p>Almeno tre affidamenti diretti nella stessa categoria, per 100.000 euro o più in tutto. È un segnale statistico: spesso ha una spiegazione ordinaria e non prova alcuna irregolarità.</p>
      <Classifica numerata={false} label="Affidamenti diretti ripetuti" righe={casi.map((c) => {
        const vicini = viciniAllaSoglia(c), visibile = chi === "impresa" || eCollettiva(c.impresa.nome);
        return {
          id: `${c.ente.id}-${c.impresa.ref}-${c.categoria}`,
          href: visibile ? hrefRicerca({ anno, ente: c.ente.id, impresa: c.impresa.ref, procedura: "affidamento_diretto", cpv: CATEGORIE[c.categoria] ? c.categoria : null }) : null,
          nome: chi === "ente" ? nomePerAnalisi(c.impresa.nome) : nomeLeggibile(c.ente.nome),
          nota: `${nomeCategoria(c.categoria, c.categoriaNome)} · ${plurale(c.contratti, "contratto", "contratti")}${vicini ? ` · ${intero(vicini)} vicino a una soglia` : ""}`,
          valore: c.totale, testo: euro(c.totale),
        };
      })} />
      <p><Vai className="link-arrow" href={hrefRipetuti(anno, { ente: di.ente ?? undefined, impresa: di.impresa ?? undefined })}>Come leggere questi casi</Vai></p>
    </details>
  );
}

function Cautela({ contratti, anno }: { contratti: Contratto[]; anno: number }) {
  const caso = contratti.find((c) => daVerificare(c.cig, anno));
  const grande = contratti.find((c) => c.anomalia === GRANDE_AFFIDAMENTO);
  if (caso) return <Avviso grave titolo="Queste cifre comprendono un importo da verificare"><p>{euroBreve(caso.importo ?? 0)} vengono da un solo contratto il cui importo va verificato. <Vai href={percorsoContratto(caso.cig, anno)}>Apri il contratto</Vai></p></Avviso>;
  if (grande) return <Avviso titolo="Un grande affidamento pluriennale pesa su queste cifre"><p>«{accorcia(titoloContratto(grande), 90)}» vale {euroBreve(grande.importo ?? 0)} e copre di solito molti anni. <Vai href={percorsoContratto(grande.cig, anno)}>Apri il contratto</Vai></p></Avviso>;
  return null;
}

function Cornice({ anno, titolo, children, compatta }: { anno: number; titolo: string; children: ReactNode; compatta?: boolean }) {
  return (
    <section className={s.incastonato} aria-labelledby="dvns-appalti-t" data-dvns-appalti="">
      <div className={s.incastonatoTesta}>
        <h2 id="dvns-appalti-t">{titolo}</h2>
        {compatta ? null : <Vai className="link-arrow" href={percorso(anno)}>DVNS Appalti</Vai>}
      </div>
      {children}
      <p className={s.nota}>Importi aggiudicati dichiarati dagli enti, senza quelli non attendibili. Non sono pagamenti. <Vai href={percorso(anno, "metodo")}>Metodo e fonti</Vai></p>
    </section>
  );
}

const notaAnomali = (n: number) => (n === 1 ? "un importo non attendibile escluso" : n ? `${intero(n)} importi non attendibili esclusi` : "dichiarato dagli enti");

export function SchedaImpresa({ d, compatta }: { d: DatiImpresa; compatta?: boolean }) {
  const { impresa: i, anno } = d, di = { impresa: i.ref };
  return (
    <Cornice anno={anno} titolo={`I contratti del ${anno}`} compatta={compatta}>
      <p className={s.frase}>
        Nel {anno} {nomeLeggibile(i.nome)} ha vinto {plurale(i.contratti, "contratto pubblico", "contratti pubblici")} con {plurale(i.enti, "ente", "enti diversi")}
        {i.valore > 0 ? `, per ${euroBreve(i.valore)}` : ""}.{i.categoria && CATEGORIE[i.categoria] ? ` La categoria più frequente è «${CATEGORIE[i.categoria]}».` : ""}
      </p>
      <Cautela contratti={d.contratti} anno={anno} />
      <Cifre label={`I numeri del ${anno}`} voci={[
        ["Valore aggiudicato", i.valore > 0 || !i.condivise ? euro(i.valore) : "Non attribuibile", notaAnomali(i.anomali)],
        ["Contratti vinti", intero(i.contratti), i.condivise ? `${intero(i.condivise)} insieme ad altre imprese` : "nessuno in raggruppamento"],
        ["Enti clienti", intero(i.enti)],
        ["Affidamenti diretti", pct(quota(i.diretti, i.aggiudicazioni), 0), `${intero(i.diretti)} senza gara${i.valoreDiretti ? `, ${euro(i.valoreDiretti)}` : ""}`],
      ]} />
      {i.condivise ? <p className={s.nota}>Il valore non comprende i contratti vinti insieme ad altre imprese: i dati non dicono quanto spetta a ciascuna. <Aiuto id="aiuto-condivisi" voce="raggruppamento" /></p> : null}
      <div className={s.stretto}><Mix mix={d.mix} titolo="Che cosa fornisce" anno={anno} di={di} totale={i.contratti} /></div>
      {!compatta && d.contratti.length ? (
        <div className={s.lato}>
          <h3 className={s.sottotitolo}>I contratti più grandi</h3>
          <ElencoContratti righe={d.contratti.slice(0, 4)} anno={anno} senza="impresa" label={`Contratti più grandi del ${anno}`} />
          <p className={s.azioni}>
            <Vai className="btn btn-primary" href={hrefRicerca({ anno, ...di })}>Cerca tra i suoi contratti</Vai>
            {i.anomali ? <Vai className="link-arrow" href={hrefRicerca({ anno, ...di, anomalia: "esclusi" })}>Importi esclusi</Vai> : null}
          </p>
        </div>
      ) : null}
      <Segnali casi={d.ripetuti} anno={anno} chi="impresa" di={di} />
      <Forum tipo="impresa" id={i.ref} titolo={`${nomeLeggibile(i.nome)}: i contratti pubblici del ${anno}`} percorso={percorsoImpresa(i.ref, anno) ?? "/appalti"} />
    </Cornice>
  );
}

export function SchedaEnte({ d, compatta }: { d: DatiEnte; compatta?: boolean }) {
  const { ente: e, anno } = d, di = { ente: e.id };
  const c = confronto(e.quotaTre, d.simili);
  const primo = e.primaImpresa?.nome ? e.primaImpresa : null;
  return (
    <Cornice anno={anno} titolo={`I contratti del ${anno}`} compatta={compatta}>
      <p className={s.frase}>
        Nel {anno} {inFrase(nomeLeggibile(e.nome))} ha avviato {plurale(e.contratti, "contratto", "contratti")}
        {e.aggiudicati ? ` e ${e.aggiudicati === 1 ? "ne ha aggiudicato uno" : `ne ha aggiudicati ${intero(e.aggiudicati)}`}${e.valore > 0 ? `, per ${euroBreve(e.valore)}` : ""}` : ", nessuno ancora aggiudicato nei dati"}.
      </p>
      <Cautela contratti={d.contratti} anno={anno} />
      <Cifre label={`I numeri del ${anno}`} voci={[
        ["Valore aggiudicato", e.aggiudicati ? euro(e.valore) : "Non disponibile", notaAnomali(e.anomali)],
        ["Contratti", intero(e.contratti), `${intero(e.aggiudicati)} aggiudicati`],
        ["Imprese fornitrici", intero(e.imprese), "con un contratto vinto da sole"],
        ["Affidamenti diretti", pct(quota(e.diretti, e.contratti), 0), `${intero(e.diretti)} senza gara${e.valoreDiretti ? `, ${euro(e.valoreDiretti)}` : ""}`],
      ]} />
      <div className={s.dueUguali}>
        <Mix mix={d.mix} titolo="Che cosa compra" anno={anno} di={di} totale={e.contratti} />
        {e.quotaTre !== null ? (
          <div className={s.lato}>
            <h3 className={s.sottotitolo}>Quanto pesano i primi tre fornitori</h3>
            <p className={s.schedaCifra}>{su100(e.quotaTre)}</p>
            <p>
              del valore va alle prime tre imprese.
              {c ? ` ${c.esito === "sopra" ? "Più" : c.esito === "sotto" ? "Meno" : "Più o meno quanto"} ${c.esito === "vicino" ? "accade di solito in" : "di quanto accade di solito in"} ${intero(c.enti)} enti simili.` : ""}
            </p>
            <Confronto righe={[
              { nome: "Questo ente", quota: e.quotaTre * 100 },
              ...(c ? [{ nome: "Enti simili (mediana)", quota: c.mediana * 100, colore: "var(--chart-context)" }] : []),
            ]} />
            <dl className={s.fatti}>
              {primo && e.quotaPrima !== null ? <div><dt>Primo fornitore</dt><dd><Vai href={percorsoImpresa(primo.ref, anno) ?? "/appalti"}>{nomeLeggibile(primo.nome)}</Vai><small>{su100(e.quotaPrima)} del valore</small></dd></div> : null}
              {e.hhi !== null ? <div><dt>Indice di concentrazione <Aiuto id="aiuto-hhi" voce="hhi" /></dt><dd>{hhi(e.hhi)} su 10.000<small>{livelloHhi(e.hhi)}{c && d.simili?.hhi != null ? `. Enti simili: ${hhi(d.simili.hhi)}` : ""}</small></dd></div> : null}
            </dl>
            <p className={s.nota}>
              {c && d.tipo ? `Enti simili: ${TIPI_ENTE[d.tipo].nome.replace(/^./, (l) => l.toLowerCase())} con ${d.fascia} contratti aggiudicati. ` : "Non ci sono abbastanza enti simili per un confronto. "}
              Un valore alto può dipendere da un solo grande contratto, come la raccolta dei rifiuti o un cantiere, e non indica irregolarità. <Vai href={percorso(anno, "concentrazione")}>Il quadro nazionale</Vai>
            </p>
          </div>
        ) : null}
      </div>
      {!compatta && d.contratti.length ? (
        <div className={s.lato}>
          <h3 className={s.sottotitolo}>I contratti più grandi</h3>
          <ElencoContratti righe={d.contratti.slice(0, 4)} anno={anno} senza="ente" label={`Contratti più grandi del ${anno}`} />
          <p className={s.azioni}>
            <Vai className="btn btn-primary" href={hrefRicerca({ anno, ...di })}>Cerca tra i contratti di questo ente</Vai>
            {e.anomali ? <Vai className="link-arrow" href={hrefRicerca({ anno, ...di, anomalia: "esclusi" })}>Importi esclusi</Vai> : null}
          </p>
        </div>
      ) : null}
      <Segnali casi={d.ripetuti} anno={anno} chi="ente" di={di} />
      <Forum tipo="ente" id={e.id} titolo={`${nomeLeggibile(e.nome)}: i contratti pubblici del ${anno}`} percorso={percorsoEnte(e, anno)} />
    </Cornice>
  );
}

function Ripiego({ di }: { di: Partial<Filtri> }) {
  return <Rimando href={hrefRicerca({ anno: ANNO_PREDEFINITO, ...di })} titolo={`I contratti del ${ANNO_PREDEFINITO}`}>Apri l&apos;elenco completo in DVNS Appalti.</Rimando>;
}

export const leggiImpresa = (ref: string) => perScheda(() => appalti.impresa(ref, ANNO_PREDEFINITO));
export const leggiEnte = (ipa: string) => perScheda(() => appalti.ente(`ipa:${ipa}`, ANNO_PREDEFINITO));
type Letto<T> = T | null | "guasto";

export function ImpresaDellAnno({ d, chi }: { d: Letto<DatiImpresa>; chi: string }) {
  return d === "guasto" ? <Ripiego di={{ impresa: chi }} /> : d ? <SchedaImpresa d={d} /> : null;
}
export function EnteDellAnno({ d, ipa }: { d: Letto<DatiEnte>; ipa: string }) {
  return d === "guasto" ? <Ripiego di={{ ente: `ipa:${ipa}` }} /> : d ? <SchedaEnte d={d} /> : null;
}

/** Ingresso per le pagine storiche delle imprese. */
export async function PrimeImprese() {
  const anno = ANNO_PREDEFINITO;
  const d = await facoltativo(() => Promise.all([appalti.quadro(anno), appalti.classifiche(anno)]));
  if (!d) return null;
  const [q, c] = d;
  return (
    <Cornice anno={anno} titolo={`Le imprese con più valore nel ${anno}`}>
      <p className={s.frase}>Nel {anno} {intero(q.kpi.imprese)} imprese hanno vinto almeno un contratto pubblico.{c.grandi.length ? " Fuori classifica i grandi affidamenti pluriennali a società controllate." : ""}</p>
      <Classifica label={`Imprese con più valore nel ${anno}`} righe={c.imprese.righe.slice(0, 8).map((i) => ({
        id: i.ref, href: percorsoImpresa(i.ref, anno), nome: nomeLeggibile(i.nome), valore: i.valore,
        nota: `${nomeCategoria(i.categoria)} · ${plurale(i.contratti, "contratto", "contratti")}`,
      }))} />
      <p className={s.azioni}>
        <Vai className="btn btn-primary" href={hrefRicerca({ anno, tipo: "imprese" })}>Cerca un&apos;impresa nel {anno}</Vai>
        <Vai className="link-arrow" href={percorso(anno, "concentrazione")}>Quanto pesano i primi fornitori</Vai>
      </p>
    </Cornice>
  );
}
