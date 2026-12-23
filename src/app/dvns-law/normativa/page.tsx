import type { Metadata } from "next";
import Link from "next/link";

import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { PUBLIC_SITE_URL } from "@/lib/site";

import { DVNS_LAW_REPOSITORY, ERRORI_PATH, HUB_PATH, integer, NORMATIVA_PATH } from "../shared";
import {
  BudgetReach, BulkRepeal, ChangeCalendar, CommitLog, ConstitutionMap, DecadeMosaic, DiffCard, LawStripes, RepealedWaffle, TypeBars,
} from "./figures";
import styles from "./normativa.module.css";
import { constitutionalReforms, examples, formatDate, studio } from "./studio";
import { WaitlistForm } from "./waitlist-form";

const title = "Il GitHub della normativa italiana";
const { corpus } = studio;
const description = `${integer.format(corpus.acts)} atti dello Stato dal 1861 a oggi, versione per versione: che cosa è cambiato, quando e per effetto di quale legge.`;

export const revalidate = 86_400;

export const metadata: Metadata = {
  title: `${title} · DVNS Law`,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${NORMATIVA_PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${NORMATIVA_PATH}`, locale: "it_IT" },
};

const FIGURES = [
  ["Atti dello Stato", corpus.acts, "leggi, decreti e regolamenti"],
  ["Versioni ricostruite", corpus.versions, "una per ogni testo entrato in vigore"],
  ["Articoli e commi distinti", corpus.nodes, "ogni testo diverso salvato una volta"],
  ["Modifiche confrontate", corpus.diffs, "con le parole aggiunte e tolte"],
  ["Collegamenti tra leggi", corpus.links, "da chi modifica a chi è modificato"],
] as const;

const ANALOGY = [
  ["Repository", "Una legge", "Il testo con tutta la sua storia, dal primo giorno."],
  ["Commit", "Una versione", "Il testo entrato in vigore in una certa data."],
  ["Diff", "Il confronto", "Le parole aggiunte e quelle tolte tra due versioni."],
  ["Autore", "La legge che modifica", "L'atto per effetto del quale il testo è cambiato."],
] as const;

export default function NormativaPage() {
  const changed = studio.constitution.changed.length;
  const regionalReform = constitutionalReforms().find((r) => r.date === "2001-11-08")!;
  const [environment, enterprise, sport, budget] = examples;
  const latestBudget = studio.budget_laws.at(-1)!;
  const code = studio.laws[0];
  const royal = studio.by_type.rows[0];
  const bulk = studio.bulk_repealers.reduce((sum, r) => sum + r.acts, 0);

  return (
    <main className={`shell ${styles.page}`}>
      <header className={styles.hero}>
        <div>
          <p className={styles.eyebrow}><Link href={HUB_PATH}>DVNS Law</Link> · Studio</p>
          <h1>{title}</h1>
          <p className={styles.dek}>
            Abbiamo ricostruito {integer.format(corpus.acts)} atti dello Stato, dal 1861 a oggi, versione per versione. Per ogni modifica si vede
            che cosa è cambiato, quando e, dove la fonte lo indica, per effetto di quale legge.
          </p>
          <p className={styles.actions}>
            <a href="#lancio" className="btn btn-primary">Entra in lista d&apos;attesa</a>
            <a href={DVNS_LAW_REPOSITORY} className="btn btn-secondary" target="_blank" rel="noreferrer">Il progetto su GitHub</a>
          </p>
        </div>
        <DiffCard example={environment} title="Costituzione, articolo 9" />
      </header>

      <dl className={styles.stats}>
        {FIGURES.map(([label, value, note]) => (
          <div key={label}><dt>{label}</dt><dd>{integer.format(value)}</dd><span>{note}</span></div>
        ))}
      </dl>

      <section className={styles.section} aria-labelledby="archivio">
        <h2 id="archivio">165 anni di leggi, tutte insieme</h2>
        <p>
          Il picco è negli anni Venti e Trenta del Novecento, quando gran parte delle norme passava per regio decreto. Dagli anni Settanta gli
          atti pubblicati calano a ogni decennio.
        </p>
        <DecadeMosaic />
        <div className={styles.pair}><TypeBars /><RepealedWaffle /></div>
        <p>
          Il tipo di atto più numeroso è il regio decreto: {Math.round((royal.acts / studio.by_type.total) * 100)} atti su 100. Molti sono
          stati eliminati in blocco: i tre atti «taglia-norme» più grandi hanno circa {integer.format(Math.round(bulk / 1000) * 1000)} collegamenti
          ad atti più vecchi.
        </p>
        <BulkRepeal />
      </section>

      <section className={styles.section} aria-labelledby="come-funziona">
        <h2 id="come-funziona">Come funziona</h2>
        <p>
          Chi scrive software usa GitHub per sapere chi ha cambiato una riga, quando e perché. Una legge ha lo stesso bisogno: quelle
          più usate cambiano decine o centinaia di volte, per effetto di altre leggi.
        </p>
        <ol className={styles.analogy}>
          {ANALOGY.map(([git, law, text]) => (
            <li key={git}><span>{git}</span><strong>{law}</strong><p>{text}</p></li>
          ))}
        </ol>
        <CommitLog limit={6} />
      </section>

      <section className={styles.section} aria-labelledby="codici">
        <h2 id="codici">I codici cambiano di continuo</h2>
        <p>
          Il {code.name} è del {code.since.slice(0, 4)}, ma il testo di oggi è il risultato di {integer.format(code.changes.length)} modifiche.
          Contiamo solo le versioni in cui il testo risulta diverso dalla precedente.
        </p>
        <LawStripes />
        <ChangeCalendar />
      </section>

      <section className={styles.section} aria-labelledby="costituzione">
        <h2 id="costituzione">La Costituzione, articolo per articolo</h2>
        <p>
          In quasi ottant&apos;anni sono cambiati {changed} articoli su {studio.constitution.articles}. La riforma più ampia è quella entrata in
          vigore nel novembre 2001, che ha toccato {regionalReform.articles.length} articoli sui rapporti tra Stato, Regioni ed enti locali.
        </p>
        <ConstitutionMap />
        <h3>Prima e dopo, parola per parola</h3>
        <div className={styles.examples}>
          <DiffCard example={enterprise} />
          <DiffCard example={sport} />
          <DiffCard example={budget} />
        </div>
        <p className={styles.note}>In verde e sottolineate le parole aggiunte, in rosso e barrate quelle tolte. Abbiamo ripristinato le lettere accentate, che la fonte scrive con l&apos;apostrofo.</p>
      </section>

      <section className={styles.section} aria-labelledby="effetti">
        <h2 id="effetti">Una legge ne cambia cento</h2>
        <p>
          Partendo da una legge si può vedere anche che cosa ha modificato altrove. Quella di bilancio per il {latestBudget.year} è collegata a{" "}
          {integer.format(latestBudget.acts)} altri atti. Chi legge solo il suo testo non vede come cambiano gli altri.
        </p>
        <BudgetReach />
      </section>

      <section className={styles.section} aria-labelledby="metodo">
        <h2 id="metodo">Come l&apos;abbiamo costruito</h2>
        <ol className={styles.method}>
          <li><strong>Raccolta.</strong> Partiamo dai testi pubblici di Normattiva, la banca dati ufficiale delle leggi dello Stato.</li>
          <li><strong>Scomposizione.</strong> Dividiamo ogni versione in articoli, commi e lettere.</li>
          <li><strong>Confronto.</strong> Mettiamo in fila le versioni e segniamo le parole aggiunte e tolte.</li>
          <li><strong>Collegamento.</strong> Uniamo ogni modifica alla legge che l&apos;ha prodotta, quando la fonte la indica.</li>
          <li><strong>Controllo.</strong> Verifichiamo l&apos;intero archivio con controlli automatici e a campione sul testo ufficiale.</li>
        </ol>
        <h3>Che cosa non dice</h3>
        <ul className={styles.method}>
          <li>Il testo ufficiale resta quello della Gazzetta Ufficiale. Questo è uno studio, non un parere legale.</li>
          <li>L&apos;archivio copre gli atti dello Stato pubblicati su Normattiva, non le leggi regionali.</li>
          <li>Alcune modifiche dipendono da come la fonte ha riorganizzato il testo e non da una riforma. Le stiamo separando.</li>
          <li>Le modifiche che entrano in vigore dopo il {formatDate(studio.as_of)} non sono nei grafici sulle singole leggi.</li>
        </ul>
        <p>
          Codice e metodo sono su <a href={DVNS_LAW_REPOSITORY} target="_blank" rel="noreferrer">GitHub</a>. Lo studio sugli errori è in{" "}
          <Link href={ERRORI_PATH}>Gli errori nelle leggi</Link>.
        </p>
        <p className={styles.note}>
          Fonte: <a href="https://www.normattiva.it" target="_blank" rel="noreferrer">Normattiva</a>. Dati al {formatDate(studio.as_of)}.
        </p>
      </section>

      <section className={styles.launch} id="lancio" aria-labelledby="lancio-titolo">
        <div>
          <h2 id="lancio-titolo">A gennaio 2027 nasce una piattaforma da questo lavoro</h2>
          <p>
            Questo studio resta qui, aperto a tutti come il resto di DVNS. La piattaforma sarà un progetto separato, su un altro sito, e
            partirà con un accesso su invito. Lascia la tua email per sapere quando parte e chiedere di provarla.
          </p>
          <p>È pensata per chi lavora con le leggi ogni giorno:</p>
          <ul>
            <li><strong>Studi legali</strong> che devono sapere quale testo valeva in una certa data.</li>
            <li><strong>Startup AI e legal tech</strong> che lavorano con gli studi legali e hanno bisogno di testi datati e verificabili.</li>
            <li><strong>Uffici legali e pubbliche amministrazioni</strong> che seguono le norme mentre cambiano.</li>
          </ul>
        </div>
        <WaitlistForm />
      </section>

      <StudyNewsletterCta />
    </main>
  );
}
