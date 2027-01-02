import { redirect } from "next/navigation";

import s from "@/components/dvns-appalti/appalti.module.css";
import { Attivi, Intervallo, Nascosti, opzioniAnomalia, opzioniCategoria, opzioniProcedura, opzioniRegione, Pastiglie, Scelta, SceltaSettore, Vuoto } from "@/components/dvns-appalti/campi";
import { Comandi } from "@/components/dvns-appalti/comandi";
import { Aiuto, Classifica, ElencoContratti, Fonte, NonDisponibile, Pagina, Pagine, rigaEnte, rigaImpresa, Schede, Vai } from "@/components/dvns-appalti/parti";
import { SchedaEnte, SchedaImpresa } from "@/components/dvns-appalti/soggetto";
import { Icon } from "@/components/icons";
import { ANNO_PREDEFINITO, anacCigUrl, anniDisponibili, percorsoContratto, percorsoEnte, percorsoImpresa } from "@/lib/dvns-appalti/anni";
import type { Risultati } from "@/lib/dvns-appalti/lettore";
import { CAMPIONE, FINESTRA_ENTE, FINESTRA_FILTRI } from "@/lib/dvns-appalti/query";
import { FILTRI_PER_TIPO, filtriAttivi, hrefRicerca, leggiFiltri, PAGINE_MAX, parametri, PER_PAGINA, Q_MAX, Q_MIN, testoUtile, TIPI, type Filtri, type NomeFiltro, type Parametri, type Tipo } from "@/lib/dvns-appalti/ricerca";
import { totaleNoto } from "@/lib/dvns-appalti/selettori";
import { accorcia, euroTondo, intero, nomeLeggibile, plurale } from "@/lib/dvns-appalti/testo";
import { anomalia, ANOMALIE, nomeCategoria, nomeRegione, nomeSettore, procedura } from "@/lib/dvns-appalti/voci";
import { appalti, facoltativo } from "@/lib/dvns-appalti-store";
import { publicPageMetadata } from "@/lib/page-metadata";

export const metadata = publicPageMetadata({
  path: "/appalti/cerca", title: "Cerca tra i contratti pubblici", image: "/og/dvns-appalti.jpg",
  description: "Cerca un contratto pubblico, un'impresa o un ente e filtra per Regione, categoria, procedura e importo.",
  robots: { index: false, follow: false },
});
export const maxDuration = 15;

const NOMI: Record<Tipo, [string, string, string, string]> = {
  contratti: ["Contratti", "contratto", "contratti", "Parola o codice CIG"],
  imprese: ["Imprese", "impresa", "imprese", "Cerca un'impresa"],
  enti: ["Enti", "ente", "enti", "Cerca un ente"],
};

const nomeAnomalia = (a: string) => (a === "esclusi" ? "Importi esclusi dai totali" : a === "avvisi" ? "Importi da leggere con attenzione" : anomalia(a).nome);

export default async function CercaPage({ searchParams }: { searchParams: Promise<Parametri> }) {
  const f = leggiFiltri(await searchParams);
  const attivi = filtriAttivi(f);
  const soloUno = f.tipo === "contratti" && attivi.length === 1 && !f.q && f.pagina === 1;
  const [q, esito, nomi, ente, impresa] = await Promise.all([
    facoltativo(() => appalti.quadro(f.anno)),
    facoltativo<Risultati>(() => appalti.cerca(f)),
    facoltativo(() => appalti.nomi(f)),
    soloUno && f.ente ? facoltativo(() => appalti.ente(f.ente!, f.anno)) : null,
    soloUno && f.impresa ? facoltativo(() => appalti.impresa(f.impresa!, f.anno)) : null,
  ]);
  if (!q || !esito) return <NonDisponibile titolo="Cerca tra i contratti pubblici" href={hrefRicerca(f)} />;
  if (f.cig && esito.esito === "ok" && esito.tipo === "contratti" && esito.righe[0]) redirect(percorsoContratto(esito.righe[0].cig, f.anno));

  const ammessi = FILTRI_PER_TIPO[f.tipo];
  const ha = (k: NomeFiltro) => ammessi.includes(k);
  const con = (x: Partial<Filtri>) => hrefRicerca({ ...f, pagina: 1, ...x });
  const pulita = hrefRicerca({ anno: f.anno, tipo: f.tipo, q: f.q });
  const etichetta = (k: NomeFiltro): string => {
    switch (k) {
      case "regione": return nomeRegione(f.regione);
      case "settore": return nomeSettore(f.settore);
      case "procedura": return procedura(f.procedura!).breve;
      case "cpv": return nomeCategoria(f.cpv);
      case "min": return `Da ${euroTondo(f.min!)}`;
      case "max": return `Fino a ${euroTondo(f.max!)}`;
      case "anomalia": return nomeAnomalia(f.anomalia!);
      case "ente": return accorcia(nomeLeggibile(nomi?.ente?.nome) || "Ente scelto", 40);
      case "impresa": return accorcia(nomeLeggibile(nomi?.impresa?.nome) || "Impresa scelta", 40);
    }
  };
  const p = parametri(f);
  const [, uno, molti, invito] = NOMI[f.tipo];
  const totale = totaleNoto(f, q);
  const testo = testoUtile(f);
  const esclusi = f.anomalia === "esclusi" || (f.anomalia !== null && ANOMALIE[f.anomalia]?.esclusa);
  const soggetto = nomi?.ente ? { nome: nomeLeggibile(nomi.ente.nome), href: nomi.ente.ipa && f.anno === ANNO_PREDEFINITO ? percorsoEnte(nomi.ente) : null }
    : nomi?.impresa ? { nome: nomeLeggibile(nomi.impresa.nome), href: f.anno === ANNO_PREDEFINITO ? percorsoImpresa(nomi.impresa.ref) : null } : null;
  const titolo = f.tipo !== "contratti" ? (f.tipo === "imprese" ? "Le imprese che vincono i contratti" : "Gli enti che comprano")
    : soggetto && attivi.length === 1 ? `I contratti di ${accorcia(soggetto.nome, 70)}` : "Cerca tra i contratti";
  const rapidi: [string, Partial<Filtri>][] = f.tipo === "contratti" ? [
    ["Affidamenti diretti", { procedura: "affidamento_diretto" }], ["Gare aperte", { procedura: "procedura_aperta" }],
    ["Lavori", { settore: "LAVORI" }], ["Servizi", { settore: "SERVIZI" }], ["Forniture", { settore: "FORNITURE" }],
    ["Oltre 1 milione", { min: 1_000_000 }], ["Importi esclusi", { anomalia: "esclusi" }],
  ] : [];

  return (
    <Pagina>
      <Schede anno={f.anno} attiva="cerca" />
      <header className={s.testataBreve}>
        <h1>{titolo}</h1>
        {soggetto?.href ? <Vai className="link-arrow" href={soggetto.href}>Apri la scheda completa</Vai> : null}
      </header>

      <Comandi key={hrefRicerca(f)} azione="/appalti/cerca" attivi={attivi.length} azzera={pulita} barra={
        <div className={s.barra}>
          <label htmlFor="cerca-q" className="sr-only">{f.tipo === "contratti" ? "Cerca un contratto per parola o codice CIG" : invito}</label>
          <input id="cerca-q" name="q" type="search" defaultValue={f.q} maxLength={Q_MAX} autoComplete="off" enterKeyHint="search" placeholder={invito} />
          <button type="submit" aria-label="Cerca"><Icon name="search" size={20} /></button>
          <Nascosti valori={{ tipo: p.tipo, ente: ha("ente") ? p.ente : null, impresa: ha("impresa") ? p.impresa : null }} />
        </div>
      }>
        <Pastiglie nome="anno" etichetta="Anno" valore={p.anno} opzioni={anniDisponibili().map((a) => [a === ANNO_PREDEFINITO ? "" : String(a), String(a)] as const)} />
        {ha("settore") ? <SceltaSettore valore={f.settore} etichetta={f.tipo === "imprese" ? "Tipo di contratto più frequente" : undefined} /> : null}
        {ha("regione") ? <Scelta nome="regione" etichetta="Regione in cui ha sede l'ente" valore={p.regione} opzioni={opzioniRegione(q)} /> : null}
        {ha("cpv") ? <Scelta nome="cpv" etichetta={f.tipo === "imprese" ? "Categoria più frequente" : "Che cosa si compra"} opzioni={opzioniCategoria()} valore={f.cpv} tutte="Tutte le categorie" /> : null}
        {ha("procedura") ? <Scelta nome="procedura" etichetta="Come è stato scelto il vincitore" valore={f.procedura} opzioni={opzioniProcedura()} /> : null}
        <Intervallo etichetta={f.tipo === "contratti" ? "Importo in euro" : "Valore totale in euro"} min={f.min} max={f.max} />
        {ha("anomalia") ? <Scelta nome="anomalia" etichetta="Importi anomali" valore={f.anomalia} opzioni={opzioniAnomalia()} tutte="Nessun filtro" /> : null}
      </Comandi>

      <div className={s.risultati}>
        <nav className={`segmented ${s.tipi}`} aria-label="Che cosa cercare">
          {TIPI.map((t) => <Vai key={t} href={con({ tipo: t, ente: null, impresa: null })} aria-current={t === f.tipo ? "page" : undefined}>{NOMI[t][0]}</Vai>)}
        </nav>
        {attivi.length ? <Attivi azzera={pulita} voci={attivi.map((k) => ({ nome: etichetta(k), href: con({ [k]: null }) }))} />
          : rapidi.length ? <ul className={s.rapidi} aria-label="Filtri rapidi">{rapidi.map(([n, x]) => <li key={n}><Vai href={con(x)}>{n}</Vai></li>)}</ul> : null}

        {f.q && !testo && !f.cig ? <p className={s.nota} role="status">Scrivi almeno {Q_MIN} caratteri per cercare nel testo.</p> : null}
        {ente ? <SchedaEnte d={ente} compatta /> : null}
        {impresa ? <SchedaImpresa d={impresa} compatta /> : null}

        {esito.esito === "lenta" ? (
          <Vuoto titolo="Questa ricerca richiede troppo tempo" azioni={<><Vai className="btn btn-primary" href={hrefRicerca(f)}>Riprova</Vai><Vai className="btn btn-secondary" href={pulita}>Togli i filtri</Vai></>}>
            Prova con parole più precise, con meno filtri insieme oppure cerca prima l&apos;ente o l&apos;impresa.
          </Vuoto>
        ) : (
          <>
            {esito.tipo === "contratti" && (esito.enti.length || esito.imprese.length) ? (
              <div className={s.dueUguali}>
                {esito.enti.length ? <div><h2 className={s.sottotitolo}>Enti</h2><Classifica numerata={false} label="Enti trovati" righe={esito.enti.map((e) => rigaEnte(e, f.anno))} />{esito.enti.length === 3 ? <p className={s.azioni}><Vai className="link-arrow" href={hrefRicerca({ anno: f.anno, tipo: "enti", q: f.q })}>Tutti gli enti trovati</Vai></p> : null}</div> : null}
                {esito.imprese.length ? <div><h2 className={s.sottotitolo}>Imprese</h2><Classifica numerata={false} label="Imprese corrispondenti" righe={esito.imprese.map((i) => rigaImpresa(i, f.anno))} />{esito.imprese.length === 3 ? <p className={s.azioni}><Vai className="link-arrow" href={hrefRicerca({ anno: f.anno, tipo: "imprese", q: f.q })}>Tutte le imprese trovate</Vai></p> : null}</div> : null}
              </div>
            ) : null}

            {esito.righe.length ? (
              <>
                <div className={s.esito}>
                  <h2>{totale !== null ? `${plurale(totale, uno, molti)} nel ${f.anno}` : f.q ? `${NOMI[f.tipo][0]} per «${f.q}»` : (f.tipo === "imprese" ? "Imprese trovate" : `${NOMI[f.tipo][0]} trovati`)}</h2>
                  <p>
                    {esito.tipo === "contratti" && esito.parziale
                      ? testo ? f.ente || f.impresa ? `Abbiamo guardato i ${intero(FINESTRA_ENTE)} contratti più grandi. Possono essercene altri più piccoli.` : f.anomalia ? "Mostriamo una selezione dei contratti segnalati." : `Ci sono molti risultati: mostriamo i più grandi tra ${CAMPIONE} contratti trovati. Aggiungi una parola o un filtro per restringere.`
                        : esclusi ? "Mostriamo una selezione dei contratti segnalati." : f.ente || f.impresa ? `Abbiamo guardato i ${intero(FINESTRA_ENTE)} contratti più grandi. Possono essercene altri più piccoli.`
                        : `Mostriamo una selezione: abbiamo guardato fino a ${intero(FINESTRA_FILTRI)} contratti. Aggiungi un ente o una parola per trovare gli altri.`
                      : esclusi ? "Dal più alto importo dichiarato." : "Dal valore più alto."}
                    {" "}<Aiuto id="aiuto-importo" voce="importo" />
                  </p>
                </div>
                {esito.tipo === "contratti" && !attivi.length && !f.q ? <p className={s.nota}>In cima compaiono i contratti più grandi. Alcuni ordini da centinaia di milioni possono riportare il tetto di un&apos;intera convenzione: conviene verificare sulla scheda ANAC.</p> : null}
                {esito.tipo === "contratti"
                  ? <ElencoContratti righe={esito.righe} anno={f.anno} label="Contratti trovati" senza={f.ente && !f.impresa ? "ente" : f.impresa && !f.ente ? "impresa" : undefined} />
                  : <Classifica da={(f.pagina - 1) * PER_PAGINA} label={`${NOMI[f.tipo][0]} per valore`} righe={esito.tipo === "imprese" ? esito.righe.map((i) => ({ ...rigaImpresa(i, f.anno), nota: [i.categoria ? nomeCategoria(i.categoria) : null, rigaImpresa(i).nota].filter(Boolean).join(" · ") })) : esito.righe.map((e) => rigaEnte(e, f.anno))} />}
                <Pagine n={f.pagina} altre={esito.altre} href={(n) => hrefRicerca({ ...f, pagina: n })} label="Pagine dei risultati" />
                {esito.limite ? <p className={s.nota}>L&apos;elenco si ferma ai primi {intero(PAGINE_MAX * PER_PAGINA)} risultati. Restringi la ricerca per vedere gli altri.</p> : null}
              </>
            ) : (
              <Vuoto titolo={f.cig ? `Non troviamo il CIG ${f.cig}` : `Nessun risultato${f.q ? ` per «${f.q}»` : ""}`} azioni={<>
                {f.cig ? <a className="btn btn-primary" href={anacCigUrl(f.cig)} target="_blank" rel="noreferrer">Cerca sul sito ANAC</a> : null}
                {attivi.length ? <Vai className="btn btn-primary" href={pulita}>Togli i filtri</Vai> : null}
                <Vai className="btn btn-secondary" href={hrefRicerca({ anno: f.anno, tipo: f.tipo })}>Ricomincia</Vai>
              </>}>
                {f.cig ? `Qui ci sono solo i contratti avviati nel ${f.anno}. Per gli altri anni consulta la banca dati ANAC.`
                  : esito.tipo === "contratti" && esito.parziale ? "Non abbiamo trovato nulla nella parte di contratti esaminata. Prova a togliere un filtro."
                  : f.pagina > 1 ? "Questa pagina è vuota." : "Controlla come è scritto, usa meno parole o prova con un sinonimo."}
              </Vuoto>
            )}
          </>
        )}
      </div>
      <Fonte q={q} />
    </Pagina>
  );
}
