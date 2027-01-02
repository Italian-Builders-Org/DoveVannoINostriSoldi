import { edizione, percorso, percorsoEnte, percorsoImpresa } from "@/lib/dvns-appalti/anni";
import type { AppaltiStore } from "@/lib/dvns-appalti/lettore";
import type { Coppia, Quadro } from "@/lib/dvns-appalti/modello";
import type { FiltriRipetuti } from "@/lib/dvns-appalti/query";
import { hrefRicerca, hrefRipetuti, parametri } from "@/lib/dvns-appalti/ricerca";
import { viciniAllaSoglia } from "@/lib/dvns-appalti/selettori";
import { accorcia, eCollettiva, euro, euroTondo, intero, nomeLeggibile, nomePerAnalisi, plurale } from "@/lib/dvns-appalti/testo";
import { CATEGORIE, nomeCategoria, nomeRegione, nomeSettore } from "@/lib/dvns-appalti/voci";

import s from "./appalti.module.css";
import { Attivi, Nascosti, opzioniCategoria, opzioniRegione, Scelta, SceltaSettore, Vuoto } from "./campi";
import { Comandi } from "./comandi";
import { Aiuto, Avviso, Cifre, coloreSettore, Fonte, Forum, Pagina, Pagine, Settore, Testata, tono, Vai } from "./parti";

type Dati = Awaited<ReturnType<AppaltiStore["ripetuti"]>>;

const ORDINI = [["vicini", "Soglia"], ["numero", "Numero"], ["valore", "Valore"]] as const;

function Caso({ c, anno }: { c: Coppia; anno: number }) {
  const visibile = eCollettiva(c.impresa.nome);
  const lavori = c.settore === "LAVORI";
  const alta = lavori ? c.fascia150 : c.fascia140;
  const vicini = viciniAllaSoglia(c), altri = Math.max(0, c.contratti - vicini);
  const parti = [
    { n: c.fascia40, nome: "tra 35 e 40 mila €", colore: "var(--series-4)" },
    { n: alta, nome: lavori ? "tra 135 e 150 mila €" : "tra 120 e 140 mila €", colore: "var(--series-2)" },
    { n: altri, nome: altri === 1 ? "con un altro importo" : "con altri importi", colore: "var(--chart-data-track)" },
  ].filter((p) => p.n > 0);
  return (
    <li className={s.caso} style={tono(coloreSettore(c.settore))}>
      <div className={s.contrattoTesta}><Settore valore={c.settore} /><span>{nomeRegione(c.regione)}</span></div>
      <h3><Vai href={percorsoEnte(c.ente, anno)}>{nomeLeggibile(c.ente.nome)}</Vai></h3>
      <p className={s.casoChi}><span>Impresa:</span> {visibile ? <Vai href={percorsoImpresa(c.impresa.ref, anno) ?? "/appalti"}>{nomePerAnalisi(c.impresa.nome)}</Vai> : <em>{nomePerAnalisi(c.impresa.nome)}</em>}</p>
      <p className={s.categoria}>{nomeCategoria(c.categoria, c.categoriaNome)}</p>
      <dl className={s.casoCifre}>
        <div><dt>Contratti</dt><dd>{intero(c.contratti)}</dd></div>
        <div><dt>In tutto</dt><dd>{euro(c.totale)}</dd></div>
        <div><dt>In media</dt><dd>{euro(c.media)}</dd></div>
        <div><dt>Il più alto</dt><dd>{euro(c.massimo)}</dd></div>
      </dl>
      <div className={s.casoFasce}>
        <div className={s.barraUnica} aria-hidden="true">{parti.map((p) => <i key={p.nome} style={{ flexGrow: p.n, background: p.colore }} />)}</div>
        <ul>{parti.map((p) => <li key={p.nome}><i className={s.punto} style={{ background: p.colore }} aria-hidden="true" /><b>{intero(p.n)}</b> {p.nome}</li>)}</ul>
      </div>
      <p className={s.nota}>
        {c.massimo > c.soglia ? `Almeno un contratto supera la soglia ordinaria di ${euroTondo(c.soglia)}.` : c.oltreSoglia ? `Insieme superano la soglia ordinaria di ${euroTondo(c.soglia)}, presa come riferimento.` : `Insieme restano entro la soglia ordinaria di ${euroTondo(c.soglia)}.`}
      </p>
      {visibile ? <Vai className="link-arrow" href={hrefRicerca({ anno, ente: c.ente.id, impresa: c.impresa.ref, procedura: "affidamento_diretto", cpv: CATEGORIE[c.categoria] ? c.categoria : null })}>Vedi i contratti</Vai> : null}
    </li>
  );
}

export function Ripetuti({ q, d, f, nomi }: { q: Quadro; d: Dati; f: FiltriRipetuti; nomi: { ente: string | null; impresa: string | null } }) {
  const { anno } = q, soglie = edizione(anno)!.soglie, r = d.riepilogo;
  const base = percorso(anno, "affidamenti-ripetuti");
  const con = (x: Partial<FiltriRipetuti>) => hrefRipetuti(anno, { ...f, pagina: undefined, ...x });
  const pulita = hrefRipetuti(anno, { ordine: f.ordine });
  const attivi = [
    f.regione && { nome: nomeRegione(f.regione), href: con({ regione: null }) },
    f.settore && { nome: nomeSettore(f.settore), href: con({ settore: null }) },
    f.cpv && { nome: nomeCategoria(f.cpv), href: con({ cpv: null }) },
    f.ente && { nome: accorcia(nomeLeggibile(nomi.ente) || "Ente scelto", 40), href: con({ ente: null }) },
    f.impresa && { nome: accorcia(nomi.impresa ? nomePerAnalisi(nomi.impresa) : "Impresa scelta", 40), href: con({ impresa: null }) },
  ].filter((x): x is { nome: string; href: `/${string}` } => !!x);
  const parziale = q.coppieRipetute && q.coppieDisponibili && q.coppieDisponibili < q.coppieRipetute;

  return (
    <Pagina>
      <Testata anno={anno} vista="affidamenti-ripetuti" titolo="Affidamenti diretti ripetuti">
        Quando lo stesso ente affida più volte senza gara alla stessa impresa contratti della stessa categoria.
      </Testata>
      <Avviso titolo="Sono segnali statistici da verificare">
        <p>Comparire in questo elenco non significa aver commesso un&apos;irregolarità. Spesso la spiegazione è ordinaria: un prodotto che vende un solo fornitore, acquisti di uffici diversi dello stesso ente, urgenze, regole speciali per alcuni settori. Per capire un caso servono gli atti dell&apos;ente.</p>
      </Avviso>

      {r ? (
        <Cifre label="I numeri degli affidamenti ripetuti" voci={[
          ["Casi trovati", intero(!attivi.length && q.coppieRipetute ? q.coppieRipetute : r.coppie), !attivi.length && parziale ? `qui i ${intero(r.coppie)} di valore più alto` : "stesso ente, impresa e categoria"],
          ["Valore complessivo", euro(r.totale), parziale ? `dei ${intero(r.coppie)} casi consultabili` : "somma degli affidamenti"],
          ["Vicino a una soglia", intero(r.vicini), `contratti in ${plurale(r.conVicini, "caso", "casi")}`],
          ["Con un contratto sopra soglia", intero(r.sopraSogliaSingolo), `casi su ${intero(r.coppie)}`],
        ]} />
      ) : null}

      <p className={s.premessa}>Di norma si può affidare senza gara sotto i {euroTondo(soglie.serviziForniture)} per servizi e forniture e sotto i {euroTondo(soglie.lavori)} per i lavori. Le barre colorate contano i contratti che si fermano appena sotto queste cifre o sotto i {euroTondo(soglie.bassa)}.</p>
      <details className={s.dettagli}>
        <summary>Le soglie di legge e come leggere questi casi</summary>
        <div className={s.dueUguali}>
          <div className={s.prosa}>
            <p>Il codice dei contratti pubblici (articolo 50 del decreto legislativo 36/2023) permette di affidare senza gara:</p>
            <ul>
              <li>servizi e forniture sotto i <strong>{euroTondo(soglie.serviziForniture)}</strong>;</li>
              <li>lavori sotto i <strong>{euroTondo(soglie.lavori)}</strong>.</li>
            </ul>
            <p>Sotto i {euroTondo(soglie.bassa)} i controlli sui requisiti dell&apos;impresa sono più leggeri. La legge vieta di dividere apposta un acquisto per restare sotto soglia (articolo 14) e, di regola, chiede di alternare i fornitori (articolo 49).</p>
          </div>
          <div className={s.prosa}>
            <p>Un caso raccoglie almeno tre affidamenti diretti del {anno} dallo stesso ente alla stessa impresa, nella stessa grande categoria, per almeno 100.000 euro in tutto. Restano fuori gli ordini da accordi quadro e convenzioni, i contratti con più vincitori e gli importi non attendibili.</p>
            <p>Una grande categoria può contenere acquisti molto diversi tra loro, e la soglia di legge si applica al singolo acquisto, non alla somma dell&apos;anno. Per alcuni enti, come le società che gestiscono trasporti, energia o acqua, valgono regole diverse.</p>
            <p>Professionisti e ditte individuali non sono nominati. <Vai href="/appalti/senza-gara">L&apos;andamento dal 2019</Vai></p>
          </div>
        </div>
      </details>

      <div className={`${s.blocco} ${s.bloccoSolo}`}><div className={s.bloccoTesta}><div><h2>I casi, uno per uno</h2><p>Ordinali per vicinanza alla soglia, numero di contratti o valore.</p></div></div></div>
      <Comandi key={hrefRipetuti(anno, f)} azione={base} attivi={attivi.length} azzera={pulita} barra={
        <>
          <nav className={`segmented ${s.ordini}`} aria-label="Ordina i casi per">
            {ORDINI.map(([k, n]) => <Vai key={k} href={con({ ordine: k })} aria-current={(f.ordine ?? "vicini") === k ? "page" : undefined}>{n}</Vai>)}
          </nav>
          <Nascosti valori={{ ordine: f.ordine, ente: f.ente, impresa: f.impresa }} />
        </>
      }>
        <SceltaSettore valore={f.settore} />
        <Scelta nome="regione" etichetta="Regione in cui ha sede l'ente" valore={parametri({ regione: f.regione }).regione} opzioni={opzioniRegione(q)} />
        <Scelta nome="cpv" etichetta="Che cosa si compra" valore={f.cpv} opzioni={opzioniCategoria()} tutte="Tutte le categorie" />
      </Comandi>
      <div className={s.risultati}>
        <Attivi voci={attivi} azzera={pulita} />
        {d.righe.length ? (
          <>
            <p className={s.nota}>
              {(f.ordine ?? "vicini") === "vicini" ? "Prima i casi con più contratti appena sotto i 40.000 euro o sotto la soglia dell'affidamento diretto." : f.ordine === "numero" ? "Prima i casi con più contratti." : "Prima i casi di valore più alto."}
              {" "}<Aiuto id="aiuto-diretto" nome="Affidamento diretto">L&apos;ente sceglie l&apos;impresa senza fare una gara. La legge lo consente per gli importi più bassi e in alcuni casi particolari.</Aiuto>
            </p>
            <ol className={s.contratti} aria-label="Casi di affidamenti diretti ripetuti">{d.righe.map((c) => <Caso key={`${c.ente.id}-${c.impresa.ref}-${c.categoria}`} c={c} anno={anno} />)}</ol>
            <Pagine n={f.pagina ?? 1} altre={d.altre} href={(n) => hrefRipetuti(anno, { ...f, pagina: n })} label="Pagine dei casi" />
          </>
        ) : (
          <Vuoto titolo="Nessun caso con questi filtri" azioni={<Vai className="btn btn-primary" href={pulita}>Togli i filtri</Vai>}>
            {parziale ? `Si possono consultare i ${intero(q.coppieDisponibili!)} casi di valore più alto.` : "Prova a cambiare Regione o categoria."}
          </Vuoto>
        )}
      </div>
      <Forum tipo="analisi" id={`affidamenti-ripetuti-${anno}`} titolo={`Affidamenti diretti ripetuti nel ${anno}`} percorso={base} />
      <Fonte q={q} />
    </Pagina>
  );
}
