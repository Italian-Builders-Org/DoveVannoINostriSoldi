import type { Metadata } from "next";
import Link from "next/link";

import { atDate, italianDate, percentArticle, precisionDisplay, type Finding } from "@/lib/dvns-law";
import { DvnsLawUnavailableError, loadDvnsLaw, type DvnsLawData } from "@/lib/dvns-law-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "../dvns-law.module.css";
import { CHECK_LABEL, integer, one, PATH, pct, REPORT_PATH, Unavailable } from "../shared";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

const title = "DVNS Law: il report";
const description =
  "Metodo, fonti, precisione e limiti di DVNS Law: come abbiamo trovato gli errori nel diritto italiano, quanto sono affidabili e come è fatta la stima.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${REPORT_PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${REPORT_PATH}`, locale: "it_IT" },
};

// Same bounded, cached read as the study page.
export const dynamic = "force-dynamic";

const SECTIONS = [
  { id: "metodo", label: "Metodo" },
  { id: "affidabilita", label: "Affidabilità" },
  { id: "stima", label: "La stima" },
  { id: "tempi", label: "Tempi" },
  { id: "oneri", label: "Oneri burocratici" },
  { id: "lacune", label: "Cosa manca" },
  { id: "fonti", label: "Fonti e licenze" },
];

export default async function DvnsLawReportPage() {
  let data: DvnsLawData;
  try {
    data = await loadDvnsLaw();
  } catch (error) {
    if (error instanceof DvnsLawUnavailableError) return <Unavailable title={title} />;
    throw error;
  }
  const { view, summary } = data;
  const cov = summary.coverage;
  const est = summary.estimate.inForce;
  const inForce = view.brokenInForce;
  const repealed = view.brokenBeforeRepeal;
  const chains = summary.burden;
  const atRef = atDate(view.referenceDate);

  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>DVNS Law · Report</p>
        <h1>Il report</h1>
        <p className={styles.dek}>Come abbiamo trovato gli errori, quanto ci si può fidare e cosa resta fuori.</p>
        <p className={styles.meta}>
          Dati aggiornati {atRef} · <Link href={PATH}>Torna allo studio</Link>
        </p>
      </header>

      <div className={styles.layout}>
        <nav className={`page-index ${styles.toc}`} aria-labelledby="page-index-title">
          <h2 id="page-index-title">In questa pagina</h2>
          <ul>
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`}>{s.label}</a>
              </li>
            ))}
          </ul>
        </nav>

        <div className={styles.body}>
          <section id="metodo" className={styles.section}>
            <p className={styles.eyebrow}>Metodo</p>
            <h2>Una prova formale e un controllo sulla fonte, per ogni errore</h2>
            <ol className={styles.steps}>
              <li>
                <b>Lettura dei testi.</b> Abbiamo letto {integer.format(cov.analyzedTotal)} atti: leggi e decreti dello Stato dal 1861, in
                vigore e abrogati, e leggi delle Regioni e delle Province autonome. Per ognuno abbiamo estratto articoli, commi, rinvii e le
                date di abrogazione indicate nelle note ufficiali.
              </li>
              <li>
                <b>Prova con Lean.</b> La regola è una sola: un rinvio deve puntare a una disposizione che esiste ed è in vigore. Ogni errore
                è un teorema verificato da Lean, un programma che controlla le dimostrazioni: {integer.format(summary.lean.theorems)} su{" "}
                {integer.format(view.total)}. La prova garantisce che l&apos;errore segue dai fatti letti; non garantisce che i fatti siano
                stati letti bene.
              </li>
              <li>
                <b>Controllo sulla fonte.</b> Per questo ogni errore è stato riscontrato anche sulla fonte ufficiale:
              </li>
            </ol>
            <ul className={styles.checks}>
              {(Object.keys(CHECK_LABEL) as Finding["check"][]).map((k) => (
                <li key={k}>
                  <b>{integer.format(view.byCheck[k])}</b> {CHECK_LABEL[k].toLowerCase()}
                </li>
              ))}
            </ul>
            <dl className={styles.exampleFacts}>
              <dt>Certo ({integer.format(view.byGrade.certo)})</dt>
              <dd>Il fatto è confermato sul testo ufficiale in vigore.</dd>
              <dt>Probabile ({integer.format(view.byGrade.probabile)})</dt>
              <dd>
                Ha superato gli stessi controlli, ma la fonte mostra solo il testo originale della norma, quindi una modifica successiva
                potrebbe averlo già corretto; oppure la precisione della sua classe è sotto il 100%. Sono tutti in leggi dello Stato in
                vigore.
              </dd>
            </dl>
          </section>

          <section id="affidabilita" className={styles.section}>
            <p className={styles.eyebrow}>Affidabilità</p>
            <h2>Quanti errori erano veri, nei campioni letti a mano</h2>
            <p className={styles.prose}>
              Abbiamo riletto a mano {integer.format(summary.manualChecks.findingsRead)} errori trovati dai programmi.
            </p>
            <div className={styles.cards}>
              {summary.precision.map((p) => {
                const shown = precisionDisplay(p.value);
                return (
                  <article key={p.key} className={styles.card}>
                    <h3>{p.label}</h3>
                    <p className={styles.cardFigure}>{shown.figure}</p>
                    {shown.note ? <p className={styles.cardNote}>{shown.note}</p> : null}
                  </article>
                );
              })}
            </div>
          </section>

          <section id="stima" className={styles.section}>
            <p className={styles.eyebrow}>La stima <em className={styles.tag}>stima</em></p>
            <h2>
              Circa {integer.format(est.central)} errori in tutto il diritto in vigore
            </h2>
            <p className={styles.prose}>
              I programmi trovano solo certi tipi di errore. Per avere un ordine di grandezza abbiamo letto due volte{" "}
              {integer.format(summary.manualChecks.clausesReadTwice)} commi statali e {integer.format(summary.manualChecks.clausesReadTwice)}{" "}
              regionali scelti a caso, e applicato la quota di commi con un errore a tutti i commi con rinvii. Intervallo al 95%: da{" "}
              {integer.format(est.low)} a {integer.format(est.high)}.
            </p>
            <p className={styles.prose}>
              Le due letture sono state fatte dallo stesso agente AI: non sono indipendenti come quelle di due persone.
            </p>
            <p className={styles.note}>Metodo: {summary.estimate.method}.</p>
          </section>

          <section id="tempi" className={styles.section}>
            <p className={styles.eyebrow}>Tempi</p>
            <h2>Da quanto tempo sono rotti i rinvii</h2>
            <div className={styles.tableScroll} role="region" aria-label="Durata dei rinvii rotti" tabIndex={0}>
              <table className={styles.table}>
                <caption>Anni dalla rottura, contati {atRef} o fino all&apos;abrogazione della norma che cita</caption>
                <thead>
                  <tr>
                    <th scope="col">Gruppo</th>
                    <th scope="col" className={styles.num}>Rinvii</th>
                    <th scope="col" className={styles.num}>Mediana</th>
                    <th scope="col" className={styles.num}>Media</th>
                    <th scope="col" className={styles.num}>Massimo</th>
                    <th scope="col" className={styles.num}>Oltre 10 anni</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { label: "Stato, ancora in vigore", s: inForce.statale_vigente },
                    { label: "Regioni, ancora in vigore", s: inForce.regionale },
                    { label: "Stato, poi abrogate", s: repealed },
                  ].map(({ label, s }) => (
                    <tr key={label}>
                      <th scope="row">{label}</th>
                      <td className={styles.num}>{integer.format(s.count)}</td>
                      <td className={styles.num}>{one.format(s.median)}</td>
                      <td className={styles.num}>{one.format(s.mean)}</td>
                      <td className={styles.num}>{one.format(s.max)}</td>
                      <td className={styles.num}>{integer.format(s.overTen)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={styles.note}>Anni contati per mesi interi, come negli script dello studio.</p>
          </section>

          <section id="oneri" className={styles.section}>
            <p className={styles.eyebrow}>Oneri burocratici <em className={styles.tag}>stima indiretta</em></p>
            <h2>Contesto, non misura</h2>
            <p className={styles.prose}>
              Non attribuiamo un costo in euro agli errori. Le cifre qui sotto sono misure ufficiali degli oneri amministrativi, riportate come
              contesto. Le materie con più oneri misurati (lavoro e previdenza, ambiente, fisco) sono anche quelle con più rinvii rotti: è
              coerente con l&apos;idea che i rinvii rotti aumentino il lavoro di consulenza, ma non lo dimostra.
            </p>
            <ul className={styles.measures}>
              {summary.burden.officialMeasures.map((m) => (
                <li key={m.url}>
                  <p>{m.figure[0].toUpperCase() + m.figure.slice(1)}.</p>
                  <a href={m.url} target="_blank" rel="noreferrer">{m.source}</a>
                </li>
              ))}
            </ul>
            <h3 className={styles.subtitle}>Catene di rinvii</h3>
            <p className={styles.prose}>
              Per applicare un articolo statale in vigore bisogna aprire in mediana {integer.format(chains.chainsDirect.median)} altro atto (90°
              percentile: {integer.format(chains.chainsDirect.p90)}). Seguendo anche i rinvii degli articoli citati: mediana{" "}
              {integer.format(chains.chainsTwoSteps.median)}, 90° percentile {integer.format(chains.chainsTwoSteps.p90)}, 99° percentile{" "}
              {integer.format(chains.chainsTwoSteps.p99)}; {percentArticle(one.format(chains.chainsTwoSteps.shareOverTen * 100))}
              {one.format(chains.chainsTwoSteps.shareOverTen * 100)}% degli articoli porta
              a più di dieci atti.
            </p>
            <p className={styles.prose}>
              Articoli con soli termini scaduti: {integer.format(summary.simplify.onlyExpiredTerms.candidates)} candidati, circa{" "}
              {integer.format(summary.simplify.onlyExpiredTerms.estimated)} stimati dopo la lettura di un campione (
              {precisionDisplay(summary.simplify.onlyExpiredTerms.precision).note}).
            </p>
          </section>

          <section id="lacune" className={styles.section}>
            <p className={styles.eyebrow}>Cosa manca</p>
            <h2>I limiti dello studio</h2>
            <ul className={styles.gaps}>
              <li>
                {integer.format(summary.excluded.stateNotConclusive)} casi statali non sono pubblicati: la verifica sulla fonte non è stata
                conclusiva.
              </li>
              <li>
                {integer.format(summary.excluded.regionalProbableKeptAsCount)} casi regionali probabili restano un conteggio: fonti senza link
                per articolo, banche dati con uno stato «in vigore» non affidabile, copie archiviate.
              </li>
              <li>
                Leggi regionali lette: {integer.format(cov.regionalRead)} su {integer.format(cov.regionalCollected)} raccolte,{" "}
                {percentArticle(one.format(cov.regionalShare * 100))}
                {pct(cov.regionalShare)} del totale stimato.
              </li>
              <li>Per molte leggi statali in vigore la fonte offre solo il testo originale: le modifiche successive non si vedono.</li>
              <li>Gli atti abrogati senza una nota datata e i rinvii impliciti («la legge citata») sfuggono ai controlli.</li>
              <li>Alcune citazioni lunghe sono riportate solo in parte: il link porta al testo intero.</li>
            </ul>
          </section>

          <section id="fonti" className={styles.section}>
            <p className={styles.eyebrow}>Fonti e licenze</p>
            <h2>Da dove vengono i testi</h2>
            <p className={styles.prose}>
              Molte fonti regionali non hanno una licenza aperta o vietano l&apos;uso commerciale: per questo pubblichiamo brevi citazioni e
              link, non i testi.
            </p>
            <div className={styles.tableScroll} role="region" aria-label="Fonti e licenze" tabIndex={0}>
              <table className={`${styles.table} ${styles.sourcesTable}`}>
                <caption>Fonti e licenze</caption>
                <thead>
                  <tr>
                    <th scope="col">Fonte</th>
                    <th scope="col">Licenza</th>
                    <th scope="col">Uso commerciale</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.sources.map((s) => (
                    <tr key={s.url + s.name}>
                      <th scope="row">
                        <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a>
                      </th>
                      <td>
                        {s.licenseUrl ? <a href={s.licenseUrl} target="_blank" rel="noreferrer">{s.license}</a> : s.license}
                        {s.checkedOn ? <small>verificata il {italianDate(s.checkedOn)}</small> : null}
                      </td>
                      <td>{s.commercialUse ? "Sì" : "No"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={styles.note}>
              Copertura: {pct(cov.analyzedShareAll)} degli atti, {pct(cov.analyzedShareInForce)} di quelli in vigore. Atti statali dal 1861:{" "}
              {integer.format(cov.stateActs)}, di cui {integer.format(cov.stateInForce)} in vigore e {integer.format(cov.stateRepealed)}{" "}
              abrogati.
            </p>
          </section>
        </div>
      </div>
      <StudyNewsletterCta />
    </main>
  );
}
