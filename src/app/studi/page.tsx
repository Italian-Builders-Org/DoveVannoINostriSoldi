import type { Metadata } from "next";
import Link from "next/link";
import { papers } from "@/lib/papers";
import { monthlyReports } from "@/lib/monthly-reports";
import { MONTHLY_REPORT_SERIES, issueMonthLabel } from "@/lib/monthly-reports-contract";
import stateBudgetReport from "@/lib/reports/state-budget-publication";
import { PUBLIC_SITE_URL } from "@/lib/site";
import styles from "./studies.module.css";

type Paper = ReturnType<typeof papers.listPublished>[number];

const description = "Studi e analisi sui dati pubblici italiani: paper, quaderni e edizioni mensili in un unico archivio.";
const date = new Intl.DateTimeFormat("it-IT", { dateStyle: "long", timeZone: "UTC" });

export const metadata: Metadata = {
  title: "Studi",
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}/studi` },
  openGraph: { type: "website", title: "Studi", description, url: `${PUBLIC_SITE_URL}/studi`, locale: "it_IT" },
};

const GROUPED_PAPERS = new Set(["dai-fondi-ai-posti", "tre-interventi-sprechi", "presenze-camera"]);

function PaperCard({ paper }: { paper: Paper }) {
  const pdfHref = paper.pdfUrl.startsWith(`${PUBLIC_SITE_URL}/`) ? paper.pdfUrl.slice(PUBLIC_SITE_URL.length) : paper.pdfUrl;
  return (
    <article className={styles.card} id={paper.slug}>
      <p className={styles.eyebrow}>Paper · Versione {paper.version}</p>
      <h3>{paper.webPath ? <Link href={paper.webPath}>{paper.title}</Link> : paper.title}</h3>
      <p className={styles.meta}>
        {paper.authors.join(", ")} · Pubblicato il{" "}
        <time dateTime={paper.publishedOn}>{date.format(new Date(`${paper.publishedOn}T00:00:00Z`))}</time>
      </p>
      <p>{paper.abstract}</p>
      <p>
        <strong>Limiti dello studio.</strong> {paper.limitations}
      </p>
      <div className={styles.actions}>
        {paper.webPath && (
          <Link href={paper.webPath} className="btn btn-secondary">
            Leggi lo studio
          </Link>
        )}
        <a href={pdfHref} download>
          Scarica il PDF · v{paper.version}
        </a>
        <a href={paper.reproducibilityUrl}>Dati, codice e versioni</a>
      </div>
      <details>
        <summary>Verifica del PDF</summary>
        <p className={styles.hash}>
          SHA-256: <code>{paper.pdfSha256}</code>
        </p>
      </details>
    </article>
  );
}

export default function StudiesPage() {
  const published = papers.listPublished();
  const paperBySlug = new Map(published.map((paper) => [paper.slug, paper]));
  // Un paper nuovo non ancora assegnato a un tema resta visibile in fondo.
  const otherPapers = published.filter((paper) => !GROUPED_PAPERS.has(paper.slug));
  const monthly = monthlyReports.listPublished();
  return (
    <main className={`shell page ${styles.page}`}>
      <header className={`page-intro ${styles.intro}`}>
        <span className={styles.eyebrow}>Ricerca civica · Pubblicazioni</span>
        <h1>Studi</h1>
        <p>
          Paper, analisi ed edizioni mensili raggruppati per tema, con fonti e materiali riproducibili.
          Ogni uscita conserva il proprio periodo di osservazione, le versioni e i limiti dichiarati.
        </p>
      </header>

      <nav className={styles.index} aria-label="Temi degli studi">
        <ul>
          <li><a href="#fisco">Fisco e tasse</a></li>
          <li><a href="#welfare">Welfare, scuola e territori</a></li>
          <li><a href="#conti">Conti dello Stato, imprese e sprechi</a></li>
          <li><a href="#leggi">Leggi e istituzioni</a></li>
          <li><a href="#mensili">Edizioni mensili</a></li>
          <li><a href="#cataloghi">Cataloghi di ricerca</a></li>
        </ul>
      </nav>

      <section className={styles.group} id="fisco" aria-labelledby="fisco-title">
        <h2 id="fisco-title">Fisco e tasse</h2>
        <p className={styles.lead}>Quanto rendono e chi pagherebbe imposte nuove o esistenti.</p>
        <article className={styles.card} id="exit-tax">
          <p className={styles.eyebrow}>Studio · Fisco e residenza</p>
          <h3>
            <Link href="/studi/exit-tax">Exit tax: quanto vale tassare chi porta la residenza all&apos;estero</Link>
          </h3>
          <p>
            Cosa prevede la manovra 2027, chi riguarda, la stima del Governo rifatta passo per passo, scenari dichiarati come
            ipotesi e il confronto con Francia, Germania, Spagna, Stati Uniti e Norvegia.
          </p>
          <div className={styles.actions}>
            <Link href="/studi/exit-tax" className="btn btn-secondary">
              Leggi lo studio
            </Link>
          </div>
        </article>
        <article className={styles.card} id="patrimoniale">
          <p className={styles.eyebrow}>Studio · Fisco e ricchezza</p>
          <h3>
            <Link href="/studi/patrimoniale">Patrimoniale: quanto potrebbe rendere e chi la pagherebbe</Link>
          </h3>
          <p>
            Come è distribuita la ricchezza delle famiglie, le imposte sul patrimonio che esistono già, le proposte in Parlamento, scenari
            di gettito dichiarati come ipotesi e il confronto con Svizzera, Norvegia, Spagna e Francia.
          </p>
          <div className={styles.actions}>
            <Link href="/studi/patrimoniale" className="btn btn-secondary">
              Leggi lo studio
            </Link>
          </div>
        </article>
        <article className={styles.card} id="otto-e-due-per-mille">
          <p className={styles.eyebrow}>Studio · Fisco e destinazioni IRPEF</p>
          <h3>
            <Link href="/studi/otto-e-due-per-mille">8 e 2 per mille: dove vanno le scelte sulla dichiarazione dei redditi</Link>
          </h3>
          <p>
            Quanto ricevono lo Stato, la Chiesa cattolica e le altre confessioni dall&apos;8 per mille dal 2008, e quanto ricevono i partiti dal
            2 per mille, con le serie ufficiali del Dipartimento delle Finanze.
          </p>
          <div className={styles.actions}>
            <Link href="/studi/otto-e-due-per-mille" className="btn btn-primary">
              Leggi lo studio
            </Link>
          </div>
        </article>
      </section>

      <section className={styles.group} id="welfare" aria-labelledby="welfare-title">
        <h2 id="welfare-title">Welfare, scuola e territori</h2>
        <p className={styles.lead}>Dove vanno i soldi per famiglie, studenti e Comuni.</p>
        <article className={styles.card} id="famiglie">
          <p className={styles.eyebrow}>Pagina · Spese e protezione sociale</p>
          <h3>
            <Link href="/spese/famiglie">Famiglie e figli: quanto spende l&apos;Italia</Link>
          </h3>
          <p>
            Assegno unico INPS 2022-2024 e spesa per famiglie e figli contro vecchiaia e superstiti nei 27 Paesi UE dal 2012, dai conti
            Eurostat: in percentuale del PIL, per persona e al netto delle tasse.
          </p>
          <div className={styles.actions}>
            <Link href="/spese/famiglie" className="btn btn-secondary">
              Apri la pagina
            </Link>
          </div>
        </article>
        {paperBySlug.get("dai-fondi-ai-posti") && <PaperCard paper={paperBySlug.get("dai-fondi-ai-posti")!} />}
        <article className={styles.card} id="studentati-pnrr">
          <p className={styles.eyebrow}>Studio · PNRR e università</p>
          <h3>
            <Link href="/pnrr/studentati">Studentati PNRR: 63 mila posti, ma dove e per chi?</Link>
          </h3>
          <p>
            I 952 interventi per alloggi universitari controllati uno per uno: posti già aperti, distanza dai capoluoghi, fabbisogno del 20% dei
            fuori sede, quota del Mezzogiorno, gestori privati e pagamenti, con il confronto con la L. 338/2000 e la nota Svimez.
          </p>
          <div className={styles.actions}>
            <Link href="/pnrr/studentati" className="btn btn-primary">
              Leggi lo studio
            </Link>
          </div>
        </article>
        <article className={styles.card} id="luminarie-natale">
          <p className={styles.eyebrow}>Studio · Spesa dei Comuni</p>
          <h3>
            <Link href="/spese/luminarie-natale">Luminarie di Natale 2025: quali Comuni spendono di più per abitante</Link>
          </h3>
          <p>
            Gli affidamenti ANAC dei Comuni per luminarie e addobbi del Natale 2025, divisi per abitante: classifica sopra e sotto i
            5.000 abitanti, ogni importo con il suo CIG.
          </p>
          <div className={styles.actions}>
            <Link href="/spese/luminarie-natale" className="btn btn-secondary">
              Apri la classifica
            </Link>
          </div>
        </article>
      </section>

      <section className={styles.group} id="conti" aria-labelledby="conti-title">
        <h2 id="conti-title">Conti dello Stato, imprese e sprechi</h2>
        <p className={styles.lead}>Spesa dello Stato, aiuti alle imprese e costi evitabili.</p>
        <article className={styles.card} id={stateBudgetReport.slug}>
          <p className={styles.eyebrow}>Analisi · aggiornamento del {stateBudgetReport.updatedOn}</p>
          <h3>
            <Link href={`/studi/${stateBudgetReport.slug}`}>{stateBudgetReport.title}</Link>
          </h3>
          <p>{stateBudgetReport.summary}</p>
          <div className={styles.actions}>
            <Link href={`/studi/${stateBudgetReport.slug}`} className="btn btn-secondary">
              Leggi l&apos;analisi
            </Link>
            <a href={stateBudgetReport.pdfPath} download>
              Scarica il PDF
            </a>
          </div>
        </article>
        {paperBySlug.get("tre-interventi-sprechi") && <PaperCard paper={paperBySlug.get("tre-interventi-sprechi")!} />}
        <article className={styles.card} id="ex-ilva">
          <p className={styles.eyebrow}>Studio · Imprese e partecipazioni pubbliche</p>
          <h3>
            <Link href="/studi/ex-ilva">Quanti soldi pubblici sono andati all&apos;ex Ilva di Taranto</Link>
          </h3>
          <p>
            Prestiti dello Stato, Invitalia, garanzie, cassa integrazione e bonifiche dal 2012 al 2026: ogni importo con la legge e il
            documento ufficiale, con i soldi versati separati da quelli solo stanziati.
          </p>
          <div className={styles.actions}>
            <Link href="/studi/ex-ilva" className="btn btn-secondary">
              Leggi lo studio
            </Link>
          </div>
        </article>
      </section>

      <section className={styles.group} id="leggi" aria-labelledby="leggi-title">
        <h2 id="leggi-title">Leggi e istituzioni</h2>
        <p className={styles.lead}>Quanto costano e come funzionano leggi, Parlamento e giustizia.</p>
        <article className={styles.card} id="leggi-alla-prova">
          <p className={styles.eyebrow}>Studio · Leggi e conti pubblici</p>
          <h3>
            <Link href="/studi/leggi-alla-prova">Le leggi alla prova dei numeri</Link>
          </h3>
          <p>
            Superbonus, reddito di cittadinanza, assegno di inclusione, decontribuzioni, cuneo fiscale, flat tax e assegno unico: costo previsto,
            costo osservato, beneficiari e valutazioni, ogni cifra con la frase del documento ufficiale.
          </p>
          <div className={styles.actions}>
            <Link href="/studi/leggi-alla-prova" className="btn btn-primary">
              Leggi lo studio
            </Link>
          </div>
        </article>
        <article className={styles.card} id="dvns-law">
          <p className={styles.eyebrow}>Studio · Esperimento</p>
          <h3>
            <Link href="/studi/dvns-law">DVNS Law: errori logici nel diritto italiano</Link>
          </h3>
          <p>
            Rinvii a norme abrogate, date impossibili, refusi e numerazioni doppie nelle leggi dello Stato e delle Regioni, trovati con metodi
            formali. Ogni errore con la frase esatta e i link alla fonte ufficiale.
          </p>
          <div className={styles.actions}>
            <Link href="/studi/dvns-law" className="btn btn-primary">
              Leggi lo studio
            </Link>
          </div>
        </article>
        {paperBySlug.get("presenze-camera") && <PaperCard paper={paperBySlug.get("presenze-camera")!} />}
        <article className={styles.card} id="costo-magistratura">
          <p className={styles.eyebrow}>Studio · Giustizia e personale pubblico</p>
          <h3>
            <Link href="/studi/costo-magistratura">Quanto costa la magistratura: magistrati, stipendi e spesa dello Stato</Link>
          </h3>
          <p>
            Quanti sono i magistrati, quanto guadagnano in media e quanto costano allo Stato, con le cifre circolate online verificate
            una per una sulle fonti ufficiali.
          </p>
          <div className={styles.actions}>
            <Link href="/studi/costo-magistratura" className="btn btn-secondary">
              Leggi lo studio
            </Link>
          </div>
        </article>
      </section>

      {otherPapers.length > 0 && (
        <section className={styles.group} id="altri-paper" aria-labelledby="altri-paper-title">
          <h2 id="altri-paper-title">Altri paper</h2>
          {otherPapers.map((paper) => <PaperCard paper={paper} key={paper.slug} />)}
        </section>
      )}

      <section className={styles.group} id="mensili" aria-labelledby="monthly-title">
        <h2 id="monthly-title">{MONTHLY_REPORT_SERIES.title}</h2>
        {monthly.length === 0 ? (
          <p>Non ci sono ancora edizioni mensili pubblicate.</p>
        ) : (
          monthly.map((report) => (
            <article className={styles.card} key={report.issueMonth} id={report.issueMonth}>
              <p className={styles.eyebrow}>
                Edizione mensile · {issueMonthLabel(report.issueMonth)}
              </p>
              <h3>
                <Link href={report.href}>{report.title}</Link>
              </h3>
              <p>{report.teaser}</p>
              <div className={styles.actions}>
                <Link href={report.href} className="btn btn-secondary">
                  Leggi l&apos;edizione
                </Link>
              </div>
            </article>
          ))
        )}
      </section>

      <section className={`${styles.section} ${styles.group}`} id="cataloghi" aria-labelledby="research-catalogues-title">
        <h2 id="research-catalogues-title">Cataloghi di ricerca</h2>
        <article className={styles.card}>
          <h3>
            <Link href="/studi/rendite-inefficienze">Rendite e inefficienze: casi da verificare</Link>
          </h3>
          <p>
            <strong>Da verificare · Non è uno studio concluso di DVNS.</strong>
          </p>
          <p>
            79 domande di indagine e sette proposte di riforma, con fonti ufficiali di partenza.
            Nessuna stima economica non documentata: temi da approfondire, non risultati accertati.
          </p>
          <Link href="/studi/rendite-inefficienze">Esplora il catalogo e i suoi limiti</Link>
        </article>
      </section>

      <aside className={styles.note}>
        Pubblichiamo studi con una domanda di ricerca, un metodo esplicito, fonti verificabili e
        materiali riproducibili. La pubblicazione sul sito non equivale a peer review esterna: lo
        stato della revisione è dichiarato per ciascun lavoro, insieme ai limiti e alle correzioni.
      </aside>
      <p>
        <Link href="/metodologia">Come leggiamo i dati</Link>
      </p>
    </main>
  );
}
