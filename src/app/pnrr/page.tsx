import Link from "next/link";
import { redirect } from "next/navigation";
import dossier from "@/components/dossier/dossier.module.css";
import { euro, importo, numero, pct } from "@/components/dossier/formato";
import { Collegamenti, Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { BarreSoldi, Legenda } from "@/components/barre-soldi";
import { ColonneCifre } from "@/components/grafici-cifre";
import { compactEuroFromCents, integer, longDate } from "@/lib/format";
import { IntegratedQueryError, selectPnrrProjects } from "@/lib/integrated-public-view";
import { publicPageMetadata } from "@/lib/page-metadata";
import { comuniConNome, nomeComune, PROVINCE, type Luogo } from "@/lib/pnrr-luoghi";
import { pnrrFilterNames, pnrrPaymentsMetadata, pnrrProjectMetadata, type PnrrFilter, type PnrrFilters } from "@/lib/pnrr-projects-index";
import { amministrazioni, attuatori, enteNoto, fineprevista, maggiori, missioni, misure, nazionali, nomeMisura, pagato, piuRegioni, pnrrSintesi, regioni, titoloProgetto } from "@/lib/pnrr-sintesi";
import { readableName } from "@/lib/readable-case";
import { MappaRegioni } from "./grafici";
import { nomeRegione, queryLink, Risultati } from "./risultati";
import styles from "./pnrr.module.css";

export const metadata = publicPageMetadata({
  path: "/pnrr",
  title: "PNRR: dove vanno i soldi e quanto è già stato pagato",
  description: "I progetti del PNRR per missione, misura e Regione: quanto è stato assegnato, quanto è stato pagato e chi li realizza. Con la ricerca per Comune e per codice.",
});

type Params = Record<string, string | string[] | undefined>;
const options = pnrrProjectMetadata.options;
const { coverage, totals: pagamenti } = pnrrPaymentsMetadata;
const { totals: totale, taxCredits, sizes, states, referenceDate } = pnrrSintesi;
const inCorso = states.find((s) => s.code === "In Corso")!;
const conclusi = states.find((s) => s.code === "Concluso")!;
const crediti = taxCredits.reduce((n, r) => n + r.fundingCents, 0);
const grandi = sizes.at(-1)!;
const piccoli = sizes.slice(0, 2);
const fine = fineprevista();
const abitanti = new Map(regioni.map((r) => [r.code.slice(1), r.fundingCents / 100 / r.residents]));
const perAbitante = [...regioni].sort((a, b) => b.fundingCents / b.residents - a.fundingCents / a.residents);
const mld = (cents: number) => (cents / 1e11).toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const mila = (n: number) => (n < 1000 ? numero(n) : `${Math.round(n / 1000)} mila`);
const ente = (nome: string) => enteNoto(nome) ?? readableName(nome);
const somma = (righe: readonly { fundingCents: number }[]) => righe.reduce((n, r) => n + r.fundingCents, 0);
const progetti = (righe: readonly { registrations: number }[]) => righe.reduce((n, r) => n + r.registrations, 0);

function Quadro() {
  const [ferroviaria] = attuatori;
  return (
    <>
      <Sezione id="per-cosa" titolo="Per che cosa sono i soldi">
        <p>Il piano è diviso in sette missioni. Il blu scuro è quanto chi realizza i progetti ha già pagato, il chiaro è quanto resta.</p>
        <Legenda />
        <BarreSoldi etichetta="Assegnato e pagato per missione" voci={[...missioni].sort((a, b) => b.fundingCents - a.fundingCents).map((m) => ({ id: m.code, nome: m.name, finanziato: m.fundingCents, pagato: pagato(m), href: `/pnrr?mission=${m.code}`, nota: `${numero(m.registrations)} progetti` }))} />
        <h3>Le 15 voci più grandi</h3>
        <BarreSoldi etichetta="Assegnato e pagato per le misure più grandi" voci={misure.slice(0, 15).map((m) => ({ id: m.code, nome: nomeMisura(m), finanziato: m.fundingCents, pagato: pagato(m), href: options.measure.some((o) => o.code === m.code) ? `/pnrr?measure=${m.code}` : undefined }))} />
        <details className="data-details">
          <summary>Tutte le {numero(misure.length)} misure</summary>
          <div className={`table-scroll ${dossier.tabella}`} role="region" aria-label="Misure del PNRR" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Misura</th><th scope="col">Codice</th><th scope="col" className="num">Progetti</th><th scope="col" className="num">Conclusi</th><th scope="col" className="num">Assegnato</th><th scope="col" className="num">Pagato</th></tr></thead>
              <tbody>{misure.map((m) => <tr key={m.code}><th scope="row">{m.name}</th><td>{m.code}</td><td className="num">{numero(m.registrations)}</td><td className="num">{numero(m.concluded)}</td><td className="num">{euro(m.fundingCents)}</td><td className="num">{m.withPaymentRow ? euro(m.paidCents) : "non presente"}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
        <p className={dossier.nota}>Transizione 4.0 ed Ecobonus sono sconti fiscali: la fonte li riporta in due sole righe, per {importo(crediti)}, senza dire chi li ha avuti e dove. Restano fuori dai grafici che seguono.</p>
      </Sezione>

      <Sezione id="dove" titolo="Dove sono i progetti">
        <p>
          {importo(somma(regioni))} vanno a progetti che stanno in una sola Regione. Altri {importo(piuRegioni.fundingCents)} riguardano più Regioni insieme, come le linee ferroviarie, e {importo(nazionali.fundingCents)} tutto il Paese.
        </p>
        <div className={styles.luoghi}>
          <MappaRegioni valori={abitanti} />
          <div>
            <Legenda />
            <BarreSoldi etichetta="Assegnato e pagato per Regione" voci={regioni.map((r) => ({ id: r.code, nome: nomeRegione(r.name), finanziato: r.fundingCents, pagato: r.paidCents, href: `/pnrr?region=${r.code}` }))} />
          </div>
        </div>
        <p className={dossier.nota}>
          Per abitante la cifra più alta è in {nomeRegione(perAbitante[0]!.name)}, {numero(perAbitante[0]!.fundingCents / 100 / perAbitante[0]!.residents)} euro, la più bassa in {nomeRegione(perAbitante.at(-1)!.name)}, {numero(perAbitante.at(-1)!.fundingCents / 100 / perAbitante.at(-1)!.residents)}. Nelle Regioni piccole bastano pochi progetti grandi per alzare la media. Residenti ISTAT {pnrrSintesi.residentsYear}.
        </p>
        <details className="data-details">
          <summary>Ogni Regione, missione per missione</summary>
          <div className="table-scroll" role="region" aria-label="Milioni di euro assegnati per Regione e missione" tabIndex={0}>
            <table className="table">
              <caption>Milioni di euro assegnati</caption>
              <thead><tr><th scope="col">Regione</th><th scope="col" className="num">Progetti</th>{missioni.map((m) => <th scope="col" className="num" key={m.code}>{m.name}</th>)}<th scope="col" className="num">Totale</th><th scope="col" className="num">Euro per abitante</th></tr></thead>
              <tbody>{[...regioni, piuRegioni, nazionali].map((r) => <tr key={r.code}><th scope="row">{r === nazionali ? "Tutta Italia" : nomeRegione(r.name)}</th><td className="num">{numero(r.registrations)}</td>{missioni.map((m) => <td className="num" key={m.code}>{numero(r.missionsCents[m.code]! / 1e8)}</td>)}<td className="num">{numero(r.fundingCents / 1e8)}</td><td className="num">{r.residents ? numero(r.fundingCents / 100 / r.residents) : ""}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="quanto-grandi" titolo="Tanti progetti piccoli, pochi molto grandi">
        <p>
          {numero(grandi.registrations)} progetti da oltre 100 milioni si dividono {importo(grandi.fundingCents)}. I {numero(progetti(piccoli))} fino a 100 mila euro ne valgono insieme {importo(somma(piccoli))}.
        </p>
        <div className={`${dossier.due} ${styles.fasce}`}>
          <figure><figcaption>Quanti progetti, in migliaia</figcaption><ColonneCifre etichetta="Progetti per dimensione, in migliaia" punti={sizes.map((s, i) => ({ id: s.code, sotto: FASCE[i]!, valore: s.registrations, cifra: s.registrations < 1000 ? (s.registrations / 1000).toLocaleString("it-IT", { maximumFractionDigits: 1 }) : numero(s.registrations / 1000), scelta: s.registrations === Math.max(...sizes.map((x) => x.registrations)) }))} /></figure>
          <figure><figcaption>Quanti soldi, in miliardi di euro</figcaption><ColonneCifre etichetta="Miliardi assegnati per dimensione del progetto" punti={sizes.map((s, i) => ({ id: s.code, sotto: FASCE[i]!, valore: s.fundingCents, cifra: mld(s.fundingCents), scelta: s === grandi }))} /></figure>
        </div>
        <h3>I 12 progetti più grandi</h3>
        <Legenda />
        <BarreSoldi etichetta="I progetti più grandi" voci={maggiori.slice(0, 12).map((p) => ({ id: p.cup, nome: titoloProgetto(p), finanziato: p.fundingCents, pagato: p.paidCents, href: `/pnrr?cup=${p.cup}`, nota: ente(p.implementer) }))} />
      </Sezione>

      <Sezione id="tempi" titolo="A che punto sono">
        <p>
          {numero(conclusi.registrations)} progetti risultano conclusi, il {pct(conclusi.registrations, totale.registrations)}, ma sono i più piccoli: valgono {importo(conclusi.fundingCents)}. I {numero(inCorso.registrations)} ancora in corso valgono {importo(inCorso.fundingCents)}.
        </p>
        <div className={dossier.due}>
          <figure><figcaption>Progetti per anno in cui devono finire, in migliaia</figcaption><ColonneCifre etichetta="Progetti per anno di fine prevista, in migliaia" punti={fine.map((f) => ({ id: f.nome, sotto: ANNI[f.nome] ?? f.nome, valore: f.progetti, cifra: numero(f.progetti / 1000), scelta: f.nome === "2026" }))} /></figure>
          <figure><figcaption>Miliardi assegnati a quei progetti</figcaption><ColonneCifre etichetta="Miliardi assegnati per anno di fine prevista" punti={fine.map((f) => ({ id: f.nome, sotto: ANNI[f.nome] ?? f.nome, valore: f.cents, cifra: mld(f.cents), scelta: f.nome === "2026" }))} /></figure>
        </div>
        <p className={dossier.nota}>«Prima» raccoglie gli anni fino al 2023, «dopo» quelli dal 2027, «senza» i progetti che non indicano una data. La data è quella che ogni amministrazione ha scritto nel sistema dello Stato. I pagamenti possono arrivare anche dopo la fine dei lavori, quindi la quota pagata non dice a che punto è un cantiere.</p>
      </Sezione>

      <Sezione id="chi" titolo="Chi gestisce i soldi">
        <h3>I ministeri responsabili</h3>
        <BarreSoldi etichetta="Assegnato e pagato per amministrazione responsabile" voci={amministrazioni.slice(0, 12).map((a) => ({ id: a.code, nome: ente(a.name), finanziato: a.fundingCents, pagato: a.paidCents }))} />
        <h3>Chi realizza i progetti</h3>
        <p>{ente(ferroviaria!.name)} da sola gestisce {importo(ferroviaria!.fundingCents)}, con {numero(ferroviaria!.registrations)} progetti.</p>
        <BarreSoldi etichetta="Assegnato e pagato per ente che realizza i progetti" voci={attuatori.slice(0, 15).map((a) => ({ id: a.code, nome: ente(a.name), finanziato: a.fundingCents, pagato: a.paidCents, href: `/pnrr?code=${a.code}`, nota: `${mila(a.registrations)} ${a.registrations === 1 ? "progetto" : "progetti"}` }))} />
      </Sezione>
    </>
  );
}

const FASCE = ["fino a 10 mila", "fino a 100 mila", "fino a 1 milione", "fino a 10 milioni", "fino a 100 milioni", "oltre 100 milioni"];
const ANNI: Readonly<Record<string, string>> = { "fino al 2023": "prima", "dal 2027": "dopo", "senza data": "senza" };

export default async function PnrrPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  // Any parameter is a search, even an empty form: it answers with the list instead of the overview.
  const filtrata = Object.keys(params).length > 0;
  let result: Awaited<ReturnType<typeof selectPnrrProjects>> | undefined;
  let error: string | undefined;
  let scelte: readonly Luogo[] = [];
  // A town is typed by name and becomes its code, the only thing the search and the API know.
  const { comune, ...query } = params;
  const altri = Object.fromEntries(pnrrFilterNames.flatMap((name) => (typeof query[name] === "string" && query[name] && name !== "territory" ? [[name, query[name]]] : []))) as PnrrFilters;
  const cercato = typeof comune === "string" ? comune.trim() : "";
  if (cercato && cercato !== nomeComune(typeof query.territory === "string" ? query.territory : "")) {
    scelte = comuniConNome(cercato);
    if (scelte.length === 1) redirect(queryLink({ ...altri, territory: scelte[0]!.code }));
    error = scelte.length ? undefined : `Nessun progetto indica un Comune chiamato «${cercato.slice(0, 60)}».`;
  } else if (filtrata) {
    try {
      if (Array.isArray(comune)) throw new IntegratedQueryError("Il Comune va indicato una volta sola.");
      for (const key of Object.keys(query)) {
        if (![...pnrrFilterNames, "cursor"].includes(key)) throw new IntegratedQueryError(`Parametro non supportato: ${key}.`);
      }
      // An emptied town field means no town filter, whatever code the address still carries.
      result = await selectPnrrProjects({ ...query, ...(comune === "" ? { territory: undefined } : {}), limit: 25 });
    } catch (caught) {
      if (!(caught instanceof IntegratedQueryError)) throw caught;
      error = caught.message;
    }
  }
  const value = (field: PnrrFilter) => (typeof query[field] === "string" ? query[field] : "");
  const territorio = nomeComune(value("territory")) ?? value("territory");
  const nelForm = ["mission", "region", "province", "measure", "code"] as const;
  const attivi = nelForm.filter((field) => value(field));
  const menu = (field: "mission" | "region" | "measure", nome: string, vuoto: string, etichetta: (o: { code: string; label: string }) => string) => (
    <label>
      <span>{nome}</span>
      <select name={field} defaultValue={value(field)}>
        <option value="">{vuoto}</option>
        {options[field].map((o) => <option value={o.code} key={o.code}>{etichetta(o)}</option>)}
      </select>
    </label>
  );

  const ricerca = (
    <>
      <form action="/pnrr" role="search" aria-label="Trova un progetto" key={JSON.stringify([...pnrrFilterNames.map(value), cercato])} className={`filter-grid ${styles.ricerca}`}>
        <label><span>Comune</span><input type="search" name="comune" defaultValue={cercato || territorio} maxLength={60} placeholder="Es. Matera" autoComplete="off" spellCheck={false} /></label>
        <label><span>Codice del progetto (CUP)</span><input type="search" name="cup" defaultValue={value("cup")} maxLength={15} placeholder="Es. F81C23001370006" autoCapitalize="characters" spellCheck={false} /></label>
        <button className="btn btn-primary" type="submit">Cerca</button>
        <details open={attivi.length > 0}>
          <summary>Altri filtri{attivi.length > 0 && ` (${attivi.length})`}</summary>
          <div className={`filter-grid ${styles.filtri}`}>
            {menu("mission", "Missione", "Tutte", (o) => o.label)}
            {menu("region", "Regione", "Tutte", (o) => (o.code === "000" ? "Tutta Italia" : nomeRegione(o.label)))}
            <label><span>Provincia</span><select name="province" defaultValue={value("province")}><option value="">Tutte</option>{PROVINCE.map((p) => <option value={p.code} key={p.code}>{p.nome}</option>)}</select></label>
            {menu("measure", "Misura", "Tutte", (o) => `${o.label} (${o.code})`)}
            <label><span>Codice fiscale di chi realizza il progetto</span><input name="code" defaultValue={value("code")} maxLength={13} placeholder="Es. 97832870584" spellCheck={false} /></label>
          </div>
        </details>
        {/* Filters that only a link can set: kept when the form is sent again. */}
        {(["component", "submeasure"] as const).map((field) => value(field) && <input type="hidden" name={field} value={value(field)} key={field} />)}
        {filtrata && <Link href="/pnrr">Azzera la ricerca</Link>}
      </form>
      {error && <p className={styles.error} role="alert">{error} <Link href="/pnrr">Ricomincia</Link></p>}
      {scelte.length > 0 && <div className={styles.scelte}>
        <h2>Quale {scelte[0]!.nome}?</h2>
        <p>La fonte lo registra con {numero(scelte.length)} codici: Comuni con lo stesso nome, oppure lo stesso Comune prima e dopo il cambio di provincia.</p>
        <ul>{scelte.map((s) => <li key={s.code}><Link href={queryLink({ ...altri, territory: s.code })} prefetch={false}>{s.nome}, {s.provincia}</Link><small>{numero(s.registrazioni)} {s.registrazioni === 1 ? "progetto" : "progetti"}</small></li>)}</ul>
      </div>}
      {result && <Risultati result={result} cursor={typeof query.cursor === "string" ? query.cursor : undefined} />}
    </>
  );

  return (
    <main className={`shell page ${dossier.pagina} ${styles.page}`}>
      <header className="page-intro">
        <h1>Dove vanno i soldi del PNRR</h1>
        <p>{filtrata ? <>I progetti che corrispondono alla ricerca. <Link href="/pnrr">Torna al quadro di tutto il piano</Link></> : `Quanto è stato assegnato ai progetti, quanto è già stato pagato, in quali Regioni e a chi. Dati dello Stato al ${longDate(referenceDate)}.`}</p>
      </header>
      {filtrata ? <div className={styles.cerca}>{ricerca}</div> : (
        <>
          <dl className="stat-strip" aria-label="Il PNRR in numeri">
            <div><dt>Assegnati ai progetti</dt><dd>{importo(totale.fundingCents)}</dd><span className="stat-note">di fondi PNRR</span></div>
            <div><dt>Già pagati</dt><dd>{importo(totale.paidCents)}</dd><span className="stat-note">il {pct(totale.paidCents, totale.fundingCents)} di quanto assegnato</span></div>
            <div><dt>Progetti</dt><dd>{numero(totale.registrations)}</dd><span className="stat-note">con {numero(pnrrProjectMetadata.coverage.uniqueCups)} codici diversi</span></div>
            <div><dt>Conclusi</dt><dd>{pct(totale.concluded, totale.registrations)}</dd><span className="stat-note">{numero(totale.concluded)} progetti</span></div>
          </dl>
          <Indice voci={[["cerca", "Cerca un progetto"], ["per-cosa", "Per che cosa"], ["dove", "Dove"], ["quanto-grandi", "Quanto grandi"], ["tempi", "A che punto"], ["chi", "Chi li gestisce"], ["fonti", "Fonti"]]} />
          <Quadro />
          <Sezione id="cerca" titolo="Cerca un progetto">
            <p>Scrivi il nome di un Comune per vedere tutti i progetti che lo riguardano, oppure scegli una missione, una Regione o una misura.</p>
            {ricerca}
            <p><Link href="/pnrr?comune=" prefetch={false}>Sfoglia tutti i {numero(totale.registrations)} progetti</Link></p>
          </Sezione>
          <Sezione id="approfondire" titolo="Per approfondire">
            <Collegamenti voci={[
              { href: "/coesione/asili", nome: "Asili e prima infanzia", testo: "Progetti, gare e imprese che le hanno vinte" },
              { href: "/pnrr/studentati", nome: "Studentati universitari", testo: "I posti finanziati, quelli già aperti e chi li gestisce" },
              { href: "/studi/centri-impiego", nome: "Centri per l'Impiego e programma GOL", testo: "I fondi, le assunzioni e le persone seguite, Regione per Regione" },
              { href: "/coesione/logistica-mercati", nome: "Mercati agroalimentari", testo: "Le graduatorie, i contributi e a che punto sono" },
              { href: "/incarichi/pnrr", nome: "Consulenze e incarichi PNRR", testo: "Quanto si spende per gli esperti e chi riceve gli incarichi" },
            ]} />
          </Sezione>
        </>
      )}
      <Sezione id="fonti" titolo="Fonti e metodo">
        <Fonti fonti={[
          { id: "progetti", nome: "Progetti e luoghi del PNRR", ente: "Ragioneria generale dello Stato, Italia Domani", url: "https://www.italiadomani.gov.it/content/sogei-ng/it/it/catalogo-open-data/Progetti_del_PNRR.html", periodo: longDate(referenceDate) },
          { id: "pagamenti", nome: "Pagamenti dei progetti", ente: "Ragioneria generale dello Stato, Italia Domani", url: pnrrPaymentsMetadata.catalogUrl, periodo: longDate(referenceDate) },
        ]} />
        <p className={dossier.nota}>Progetti scaricati il {longDate(pnrrProjectMetadata.acquisitionDate)}, pagamenti il {longDate(pnrrPaymentsMetadata.acquisitionDate)}. Licenza CC BY 4.0.</p>
        <details className="data-details">
          <summary>Come leggere questi dati</summary>
          <ul className={styles.metodo}>
            <li>Finanziamento non significa pagamento. L’assegnato è la quota PNRR di ogni progetto, il pagato è quanto l’ente che lo realizza ha registrato come speso.</li>
            <li>Contiamo le righe della fonte, chiamate registrazioni. Uno stesso codice CUP può averne più di una.</li>
            <li>{integer(coverage.projectsWithoutPaymentRow)} progetti non compaiono nel file dei pagamenti: li indichiamo come non presenti e non come zero.</li>
            <li>{integer(coverage.orphanRows)} pagamenti, per {compactEuroFromCents(pagamenti.orphanPaymentTotalCents)}, non hanno un progetto nel catalogo e restano fuori.</li>
            <li>Un progetto che tocca più Regioni non viene diviso fra loro. {numero(pnrrProjectMetadata.coverage.withoutLocations)} progetti non indicano il luogo.</li>
            <li>La fonte comprende anche progetti che lo Stato non ha ancora verificato e copre i codici fiscali delle persone.</li>
          </ul>
        </details>
        <p className={styles.links}><Link href="/dati/pnrr-progetti">Tutta la tabella</Link><Link href="/fonti/copertura#dataset-pnrr-progetti">Quanto è completa</Link><Link href="/mcp">Usa i dati con l’AI</Link></p>
      </Sezione>
    </main>
  );
}
