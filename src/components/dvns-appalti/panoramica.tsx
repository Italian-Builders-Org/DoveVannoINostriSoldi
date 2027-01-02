import { Icon, type IconName } from "@/components/icons";
import { JsonLd } from "@/components/json-ld";
import { edizione, percorso, percorsoContratto, percorsoImpresa } from "@/lib/dvns-appalti/anni";
import type { AppaltiStore } from "@/lib/dvns-appalti/lettore";
import type { Dimensione as Dim, Quadro, Voce } from "@/lib/dvns-appalti/modello";
import { hrefRicerca, type Filtri } from "@/lib/dvns-appalti/ricerca";
import { peso, primeCategorie, quota, sintesi } from "@/lib/dvns-appalti/selettori";
import { accorcia, citaPersona, dataLunga, euro, euroBreve, euroEsatto, ilQuanto, intero, MESI, nomeLeggibile, pct, titoloContratto } from "@/lib/dvns-appalti/testo";
import { FONTI, isProcedura, isSettore, nomeCategoria, nomeRegione, nomeSettore, procedura, SETTORI } from "@/lib/dvns-appalti/voci";
import { breadcrumbStructuredData, datasetStructuredData } from "@/lib/page-metadata";

import s from "./appalti.module.css";
import { Cascata } from "./cascata";
import { Esplora, type Dimensione } from "./esplora";
import { Cento, Confronto, Scheda } from "./grafici";
import { Blocco, CercaBox, Classifica, coloreSettore, Fonte, ICONA_SETTORE, Pagina, rigaEnte, rigaImpresa, SceltaAnno, Schede, Vai } from "./parti";

type Classifiche = Awaited<ReturnType<AppaltiStore["classifiche"]>>;

export const TITOLO_HUB = "DVNS Appalti: i contratti pubblici, chi li vince e per che cosa";
export const DESCRIZIONE_HUB = "Cerca tra i contratti pubblici italiani: che cosa comprano gli enti, da quali imprese, per quanto e con quale procedura. Dati ANAC con gli importi non attendibili messi da parte.";

const COLORI_PROC: Record<string, string> = {
  adesione_aq: "var(--series-1)", affidamento_diretto: "var(--series-2)", procedura_aperta: "var(--series-3)",
  procedura_negoziata: "var(--series-4)", affidamento_diretto_in_house: "var(--series-5)", procedura_ristretta: "var(--series-7)",
  altra_procedura: "var(--series-6)", non_disponibile: "var(--chart-context)",
};
const maiuscola = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function dimensioni(q: Quadro, grandi: Classifiche["grandi"]): Dimensione[] {
  const casi = edizione(q.anno)?.casiDaVerificare ?? [];
  const caso = grandi.find((c) => casi.includes(c.cig));
  const avviso = (dim: Dim, chiave: string | null | undefined, nome: string) => {
    const p = caso ? peso(caso, q.voci[dim], chiave ?? null) : null;
    return caso && p && p >= 20 ? ` ${nome}: ${ilQuanto(p)} del valore viene da un solo contratto con un importo da verificare.` : "";
  };
  const voce = (v: Voce, nome: string, f: Partial<Filtri> | null, extra: { colore?: string; spiega?: string } = {}) =>
    ({ k: v.chiave, nome, v: v.valore, n: v.contratti, href: f ? hrefRicerca({ anno: q.anno, ...f }) : null, ...extra });
  const mese = caso?.mese ? `${q.anno}-${String(caso.mese).padStart(2, "0")}` : null;
  const nomeMese = (k: string) => maiuscola(MESI[Number(k.slice(5, 7)) - 1] ?? k);
  const tutte: Dimensione[] = [
    { id: "cpv_division", nome: "Categorie", titolo: "Che cosa si compra",
      nota: `Categorie del vocabolario europeo CPV, dichiarate dagli enti.${caso ? avviso("cpv_division", caso.categoria, nomeCategoria(caso.categoria)) : ""}`,
      voci: q.voci.cpv_division.map((v) => voce(v, nomeCategoria(v.chiave, v.nome), /^\d{2}$/.test(v.chiave) ? { cpv: v.chiave } : null)) },
    { id: "procedure_class", nome: "Procedure", titolo: "Come si sceglie il vincitore",
      nota: `La procedura è nota solo per i contratti con un vincitore pubblicato.${caso ? avviso("procedure_class", caso.procedura, procedura(caso.procedura).nome) : ""}`,
      voci: q.voci.procedure_class.map((v) => voce(v, procedura(v.chiave).nome, isProcedura(v.chiave) ? { procedura: v.chiave } : null, { colore: COLORI_PROC[v.chiave] ?? "var(--chart-context)" })) },
    { id: "sector", nome: "Tipo", titolo: "Forniture, servizi e lavori",
      voci: q.voci.sector.map((v) => voce(v, nomeSettore(v.chiave), isSettore(v.chiave) ? { settore: v.chiave } : null, { colore: coloreSettore(v.chiave), spiega: isSettore(v.chiave) ? SETTORI[v.chiave].spiega : "Contratti senza un vincitore collegato." })) },
    { id: "region", nome: "Regioni", titolo: "Dove ha sede l'ente che compra",
      nota: `Conta la sede dell'ente, non il luogo dei lavori: ministeri e centrali acquisti nazionali pesano sul Lazio. «Senza una Regione» raccoglie soprattutto società che non sono in IndicePA.${caso?.regione ? avviso("region", caso.regione, caso.regione) : ""}`,
      voci: q.voci.region.map((v) => voce(v, nomeRegione(v.chiave), { regione: v.chiave })) },
    { id: "month", nome: "Mesi", titolo: "Mese per mese",
      nota: `Mese di pubblicazione del codice di gara. Per gli ultimi mesi dell'anno mancano più aggiudicazioni.${mese ? avviso("month", mese, nomeMese(mese)) : ""}`,
      voci: q.voci.month.map((v) => voce(v, nomeMese(v.chiave), null)) },
  ];
  return tutte.filter((d) => d.voci.length);
}

const INGRESSI: readonly { href: string; icona: IconName; nome: string; testo: string }[] = [
  { href: "/appalti/senza-gara", icona: "chart-line", nome: "Appalti senza gara", testo: "Dove si usa di più l'affidamento diretto, dal 2019" },
  { href: "/appalti/concorrenza", icona: "society", nome: "Concorrenza nelle gare", testo: "Quante imprese partecipano e quanto conta il prezzo" },
  { href: "/appalti/bandi-aperti", icona: "calendar", nome: "Bandi aperti", testo: "Le gare a cui si può ancora partecipare" },
  { href: "/appalti/procedure", icona: "list", nome: "Tutte le procedure", testo: "Il quadro dei codici di gara e delle soglie di legge" },
  { href: "/appalti/mepa", icona: "swap", nome: "Mercato elettronico e Consip", testo: "Gli acquisti con gli strumenti nazionali" },
  { href: "/appalti/licenze-software", icona: "key", nome: "Licenze software", testo: "Quali programmi compra la pubblica amministrazione" },
  { href: "/appalti/ted", icona: "flag", nome: "Avvisi europei", testo: "Le gare italiane sulla Gazzetta europea" },
  { href: "/appalti/dettaglio", icona: "file", nome: "Atti e documenti", testo: "Affidamenti, rinnovi e proroghe raccolti ente per ente" },
];

export function AltrePagine() {
  return (
    <ul className={s.ingressi}>
      {INGRESSI.map((i) => <li key={i.href}><Vai href={i.href}><Icon name={i.icona} size={22} /><span><strong>{i.nome}</strong><small>{i.testo}</small></span><Icon name="chevron-right" size={16} /></Vai></li>)}
    </ul>
  );
}

export function Panoramica({ q, c }: { q: Quadro; c: Classifiche }) {
  const { kpi: k, anno } = q;
  const t = sintesi(q);
  const casi = edizione(anno)?.casiDaVerificare ?? [];
  const categorie = primeCategorie(q.voci.cpv_division, c.grandi, casi);
  const [prima, ...dopo] = categorie;
  const caso = c.grandi.find((g) => casi.includes(g.cig));
  const leader = c.imprese.righe[0];
  const conc = c.concentrazione;
  const ted = c.offerta.ted, anac = c.offerta.anac;
  const settori = q.voci.sector.filter((v) => v.valore > 0);
  const esempi: [string, Partial<Filtri>][] = [["Mense scolastiche", { q: "mensa scolastica" }], ["Strade", { q: "manutenzione strade" }], ["Comune di Milano", { q: "Comune di Milano", tipo: "enti" }], ["Farmaci", { cpv: "33" }]];

  return (
    <Pagina>
      <JsonLd data={[
        datasetStructuredData({ path: percorso(anno), name: `DVNS Appalti ${anno}`, description: DESCRIZIONE_HUB, licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/", sameAs: [FONTI[0].url] }),
        breadcrumbStructuredData([{ name: "Home", path: "/" }, { name: "DVNS Appalti", path: "/appalti" }]),
      ]} />
      <Schede anno={anno} attiva="home" />
      <header className={s.hero}>
        <div className={s.heroTesto}>
          <h1>DVNS Appalti</h1>
          <p className={s.attacco}>Che cosa comprano gli enti pubblici, da chi e per quanto. Tutti i contratti del {anno}, uno per uno.</p>
          <CercaBox anno={anno} />
          <ul className={s.esempi} aria-label="Ricerche di esempio">
            {esempi.map(([nome, f]) => <li key={nome}><Vai href={hrefRicerca({ anno, ...f })}>{nome}</Vai></li>)}
          </ul>
        </div>
        <div className={s.heroDati}>
          <div className={s.heroRiga}><p>Valore aggiudicato nel {anno}</p><SceltaAnno anno={anno} /></div>
          <p className={s.gigante} data-kpi="valore">{k.valore >= 1e9 ? <>{euro(k.valore).split(" ")[0]}<span> miliardi €</span></> : euro(k.valore)}</p>
          <p className={s.esatto}>{euroEsatto(k.valore)}. Importi dichiarati, non pagamenti.</p>
          <div className={s.barraUnica} aria-hidden="true">{settori.map((v) => <i key={v.chiave} style={{ flexGrow: v.valore, background: coloreSettore(v.chiave) }} />)}</div>
          <ul className={s.legenda}>
            {settori.map((v) => (
              <li key={v.chiave}>
                <span style={{ color: coloreSettore(v.chiave) }}><Icon name={isSettore(v.chiave) ? ICONA_SETTORE[v.chiave] : "file"} size={18} /></span>
                {isSettore(v.chiave) ? <Vai href={hrefRicerca({ anno, settore: v.chiave })}>{nomeSettore(v.chiave)}</Vai> : <span>Non indicato</span>}
                <strong>{pct(quota(v.valore, k.valore), 0)}</strong>
              </li>
            ))}
          </ul>
        </div>
        <dl className={s.heroCifre} aria-label={`I numeri del ${anno}`}>
          <div><dt><Vai href={hrefRicerca({ anno })} className={s.esteso}>Contratti</Vai></dt><dd>{intero(k.contratti)}</dd><dd className={s.cifraNota}>{intero(k.aggiudicati)} aggiudicati</dd></div>
          <div><dt><Vai href={hrefRicerca({ anno, tipo: "imprese" })} className={s.esteso}>Imprese</Vai></dt><dd>{intero(k.imprese)}</dd><dd className={s.cifraNota}>con almeno un contratto</dd></div>
          <div><dt><Vai href={hrefRicerca({ anno, tipo: "enti" })} className={s.esteso}>Enti</Vai></dt><dd>{intero(k.enti)}</dd><dd className={s.cifraNota}>committenti</dd></div>
          <div><dt><Vai href={hrefRicerca({ anno, procedura: "affidamento_diretto" })} className={s.esteso}>Affidamenti diretti</Vai></dt><dd>{pct(t.diretti.quotaContratti)}</dd><dd className={s.cifraNota}>dei contratti</dd></div>
        </dl>
      </header>

      <Blocco id="dove" titolo="Dove vanno i soldi" intro="Dividi i contratti per categoria, procedura, tipo, Regione o mese. Ogni voce apre l'elenco dei suoi contratti.">
        <Esplora dimensioni={dimensioni(q, c.grandi)} />
      </Blocco>

      <Blocco id="pulizia" titolo={`Da ${euroBreve(k.dichiarato).replace(" di euro", "")} a ${euroBreve(k.valore)}`}
        intro={`Sommando tutto quello che gli enti hanno dichiarato si arriva a ${euroBreve(k.dichiarato)}. Ma ${intero(k.anomali)} contratti (${pct(t.anomali.quotaContratti, 2)} del totale) valgono da soli ${euroBreve(k.valoreAnomali)}: sono quasi sempre errori di battitura o tetti di convenzioni nazionali ricopiati su un singolo ordine.`}
        azione={<Vai className="link-arrow" href={percorso(anno, "importi-anomali")}>Gli importi anomali</Vai>}>
        <div className={s.dueColonne}>
          <Cascata k={k} />
          <div className={s.lato}>
            {q.esempi.filter((e) => !citaPersona(e.oggetto)).slice(0, 3).map((e) => (
              <Vai key={e.cig} href={percorsoContratto(e.cig, anno)} className={s.esempio}>
                <small>{nomeLeggibile(e.ente)}</small>
                <span>{accorcia(titoloContratto({ oggetto: e.oggetto, cpvNome: null, categoria: null }), 70)}</span>
                <span className={s.esempioCifre}><s>{euro(e.dichiarato)}</s>{e.base !== null && e.base < e.dichiarato / 10 ? <span>base di gara {euro(e.base)}</span> : <span>escluso dai totali</span>}</span>
              </Vai>
            ))}
            <p className={s.nota}>Nessun contratto è cancellato: quelli esclusi dai totali si possono consultare, con il motivo.</p>
          </div>
        </div>
      </Blocco>

      <Blocco id="scoperte" titolo={`Che cosa dicono i dati del ${anno}`}>
        <div className={s.griglia}>
          <Scheda titolo="Tanti affidamenti diretti, poco valore" cifra={pct(t.diretti.quotaContratti)}
            piede={<Vai className="link-arrow" href="/appalti/senza-gara">Appalti senza gara</Vai>}>
            <p>dei contratti è affidato senza gara. Valgono però solo {ilQuanto(t.diretti.quotaValore)} degli importi.</p>
            <Confronto righe={[{ nome: "Quota dei contratti", quota: t.diretti.quotaContratti ?? 0 }, { nome: "Quota del valore", quota: t.diretti.quotaValore ?? 0, colore: "var(--series-2)" }]} />
          </Scheda>
          <Scheda titolo="Si compra soprattutto da gare già fatte" cifra={pct(t.adesioni.quotaValore)}
            piede={<Vai className="link-arrow" href={hrefRicerca({ anno, procedura: "adesione_aq" })}>Vedi questi contratti</Vai>}>
            <p>del valore, {euroBreve(k.valoreAdesioni)}, passa da ordini su accordi quadro e convenzioni, come quelli di Consip.</p>
            <Cento quota={t.adesioni.quotaValore ?? 0} label={`${Math.round(t.adesioni.quotaValore ?? 0)} euro su 100`} />
          </Scheda>
          {prima ? (
            <Scheda titolo={`In testa: ${prima.nome.toLowerCase()}`} cifra={euro(prima.valore)}
              piede={<Vai className="link-arrow" href={hrefRicerca({ anno, cpv: prima.chiave })}>Vedi questi contratti</Vai>}>
              <p>È {ilQuanto(quota(prima.valore, k.valore))} di tutto il valore aggiudicato. Seguono:</p>
              <Confronto righe={dopo.slice(0, 3).map((v) => ({ nome: v.nome, quota: (100 * v.valore) / prima.valore, testo: euro(v.valore, prima.valore) }))} />
            </Scheda>
          ) : null}
          {leader ? (
            <Scheda titolo="L'impresa con più valore" cifra={euro(leader.valore)}
              piede={<Vai className="link-arrow" href={percorsoImpresa(leader.ref, anno) ?? "/appalti"}>{nomeLeggibile(leader.nome)}</Vai>}>
              <p>{nomeLeggibile(leader.nome)} ha vinto {intero(leader.contratti)} contratti con {intero(leader.enti)} enti diversi.</p>
              <Confronto righe={c.imprese.righe.slice(1, 4).map((i) => ({ nome: nomeLeggibile(i.nome), quota: (100 * i.valore) / (leader.valore || 1), testo: euro(i.valore, leader.valore) }))} />
            </Scheda>
          ) : null}
          {conc ? (
            <Scheda titolo="Quanto pesano i primi tre fornitori" cifra={pct(conc.media * 100)}
              piede={<Vai className="link-arrow" href={percorso(anno, "concentrazione")}>La concentrazione</Vai>}>
              <p>del valore di un ente va in media alle sue prime tre imprese. In {intero(conc.oltre70)} enti su {intero(conc.enti)} arriva almeno al 70%.</p>
              <Cento quota={conc.media * 100} colore="var(--series-2)" label={`${Math.round(conc.media * 100)} euro su 100`} />
            </Scheda>
          ) : null}
          {ted.totale !== null ? (
            <Scheda titolo="Gare con una sola offerta" cifra={pct(ted.totale)}
              piede={<Vai className="link-arrow" href={percorso(anno, "offerta-unica")}>L&apos;offerta unica</Vai>}>
              <p>dei lotti pubblicati sulla Gazzetta europea ha ricevuto una sola offerta.</p>
              <Confronto righe={ted.settori.map((p) => ({ ...p, quota: p.valore, colore: coloreSettore(p.nome.toUpperCase()) }))} />
            </Scheda>
          ) : anac.settori.length ? (
            <Scheda titolo="Gare con una sola offerta" piede={<Vai className="link-arrow" href={percorso(anno, "offerta-unica")}>L&apos;offerta unica</Vai>}>
              <Confronto righe={anac.settori.map((p) => ({ ...p, quota: p.valore }))} />
            </Scheda>
          ) : null}
        </div>
        {q.coppieRipetute ? (
          <Vai href={percorso(anno, "affidamenti-ripetuti")} className={s.fascia}>
            <strong>{intero(q.coppieRipetute)}</strong>
            <span><b>Stesso ente, stessa impresa, più volte senza gara</b>Casi in cui un ente ha affidato direttamente alla stessa impresa almeno tre contratti simili, per 100.000 euro o più in tutto. È un segnale statistico da verificare: spesso ha una spiegazione ordinaria e non prova alcuna irregolarità.</span>
            <Icon name="chevron-right" size={24} />
          </Vai>
        ) : null}
      </Blocco>

      <Blocco id="chi" titolo="Chi vince e chi compra">
        <div className={s.dueUguali}>
          <div>
            <h3 className={s.sottotitolo}>Le imprese con più valore</h3>
            <Classifica label="Imprese con più valore aggiudicato" righe={c.imprese.righe.slice(0, 8).map((i) => rigaImpresa(i, anno))} />
            <p className={s.azioni}><Vai className="btn btn-secondary" href={hrefRicerca({ anno, tipo: "imprese" })}>Cerca un&apos;impresa</Vai><Vai className="link-arrow" href="/appalti/operatori">Lo storico dal 2007</Vai></p>
          </div>
          <div>
            <h3 className={s.sottotitolo}>Gli enti con più valore</h3>
            <Classifica label="Enti con più valore aggiudicato" righe={c.enti.righe.slice(0, 8).map((e) => rigaEnte(e, anno))} />
            <p className={s.azioni}><Vai className="btn btn-secondary" href={hrefRicerca({ anno, tipo: "enti" })}>Cerca un ente</Vai><Vai className="link-arrow" href="/enti">Il registro degli enti</Vai></p>
          </div>
        </div>
        {c.grandi.length ? (
          <details className={s.dettagli}>
            <summary>Perché {c.grandi.length === 1 ? "un grande affidamento resta" : `${c.grandi.length} grandi affidamenti restano`} fuori dalle classifiche</summary>
            <p>Sono affidamenti a società controllate o concessioni da oltre un miliardo, di solito per molti anni. Contano nei totali, ma non si confrontano con gli acquisti ordinari.</p>
            <ul className={s.elencoSemplice}>
              {c.grandi.map((g) => (
                <li key={g.cig}><Vai href={percorsoContratto(g.cig, anno)}>{nomeLeggibile(g.impresa?.nome) || accorcia(titoloContratto(g), 60)}</Vai>, {euro(g.importo)} da {nomeLeggibile(g.ente.nome)}{casi.includes(g.cig) ? ". Importo da verificare." : "."}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </Blocco>

      {caso && caso.importo ? (
        <p className={s.notaLarga}><Icon name="info" size={18} /><span>Nei totali c&apos;è un contratto da {euroBreve(caso.importo)} ({pct(quota(caso.importo, k.valore))} del totale) il cui importo va verificato. <Vai href={percorsoContratto(caso.cig, anno)}>Apri il contratto</Vai></span></p>
      ) : null}

      <Blocco id="altro" titolo="Altri modi di guardare gli appalti"><AltrePagine /></Blocco>

      <Fonte q={q}>
        {q.copertura ? `Sono compresi ${intero(q.copertura.presenti)} dei ${intero(q.copertura.pubblicati)} codici di gara pubblicati da ANAC nel ${anno} (${pct(q.copertura.quota, 2)}). ` : ""}
        {intero(k.senzaAggiudicazione)} contratti non avevano ancora un&apos;aggiudicazione al {dataLunga(q.provenance.aggiudicazioniAl)}.
      </Fonte>
    </Pagina>
  );
}
