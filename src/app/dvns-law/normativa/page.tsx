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
const description = `${integer.format(corpus.acts)} atti dello Stato dal 1861 a oggi, versione per versione: che cosa è cambiato, quando e quale legge l'ha deciso.`;

export const revalidate = 86_400;

export const metadata: Metadata = {
  title: `${title} · DVNS Law`,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${NORMATIVA_PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${NORMATIVA_PATH}`, locale: "it_IT" },
};

const FIGURES = [
  ["Atti dello Stato", corpus.acts, "leggi, decreti e regolamenti"],
  ["Versioni ricostruite", corpus.versions, "i testi in vigore nel tempo"],
  ["Articoli e commi distinti", corpus.nodes, "i commi sono i paragrafi numerati di un articolo"],
  ["Modifiche confrontate", corpus.diffs, "con le parole aggiunte e quelle tolte"],
  ["Collegamenti trovati", corpus.links, "tra un atto e le leggi o sentenze che lo hanno toccato"],
] as const;

const ANALOGY = [
  ["Repository", "Una legge", "Il testo con tutta la sua storia, dal primo giorno."],
  ["Commit", "Una versione", "Il testo entrato in vigore in una certa data."],
  ["Diff", "Il confronto", "Le parole aggiunte e quelle tolte tra due versioni."],
  ["Autore", "La legge che modifica", "L'atto che ha cambiato il testo."],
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
            Abbiamo ricostruito {integer.format(corpus.acts)} atti dello Stato, dal 1861 a oggi, versione per versione. Di ogni modifica si può vedere che cosa è cambiato e
            quando. Se la fonte lo indica, anche quale legge l&apos;ha decisa.
          </p>
          <p className={styles.actions}>
            <a href="#contatti" className="btn btn-primary">Dicci che cosa ti serve</a>
            <a href="#metodo" className="btn btn-secondary">Come l&apos;abbiamo costruito</a>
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
          Lo Stato ha pubblicato più atti negli anni Venti e Trenta del Novecento, quando gran parte delle norme era emanata con regio decreto.
          Dagli anni Settanta il numero scende a ogni decennio.
        </p>
        <DecadeMosaic />
        <div className={styles.pair}><TypeBars /><RepealedWaffle /></div>
        <p>
          I regi decreti sono il tipo più numeroso: {Math.round((royal.acts / studio.by_type.total) * 100)} atti su 100. Molti atti vecchi sono stati
          abrogati in blocco. Nei tre provvedimenti «taglia-norme» più grandi si contano circa{" "}
          {integer.format(Math.round(bulk / 1000) * 1000)} abrogazioni.
        </p>
        <BulkRepeal />
      </section>

      <section className={styles.section} aria-labelledby="come-funziona">
        <h2 id="come-funziona">Come funziona</h2>
        <p>
          Chi scrive software usa GitHub per sapere chi ha cambiato una riga, quando e perché. Per le leggi servono le stesse
          risposte: quelle più usate sono state modificate decine o centinaia di volte da altre leggi.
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
          Contiamo solo le versioni in cui cambia almeno una parola o un numero.
        </p>
        <LawStripes />
        <ChangeCalendar />
      </section>

      <section className={styles.section} aria-labelledby="costituzione">
        <h2 id="costituzione">La Costituzione, articolo per articolo</h2>
        <p>
          In quasi ottant&apos;anni sono cambiati {changed} articoli su {studio.constitution.articles}. La riforma che ne ha toccati di più è entrata in vigore
          nel novembre 2001: {regionalReform.articles.length} articoli, sui rapporti tra Stato, Regioni ed enti locali.
        </p>
        <ConstitutionMap />
        <h3>Prima e dopo, parola per parola</h3>
        <div className={styles.examples}>
          <DiffCard example={enterprise} />
          <DiffCard example={sport} />
          <DiffCard example={budget} />
        </div>
        <p className={styles.note}>Le parole aggiunte sono in verde e sottolineate, quelle tolte in rosso e barrate. La fonte scrive gli accenti come apostrofi: qui li abbiamo corretti.</p>
      </section>

      <section className={styles.section} aria-labelledby="effetti">
        <h2 id="effetti">Una legge ne cambia molte altre</h2>
        <p>
          L&apos;archivio si può leggere anche al contrario: da una legge si arriva a tutti gli atti che ha modificato. La legge di bilancio per il{" "}
          {latestBudget.year}, per esempio, ne ha modificati {integer.format(latestBudget.acts)}.
        </p>
        <BudgetReach />
      </section>

      <section className={styles.section} aria-labelledby="metodo">
        <h2 id="metodo">Come l&apos;abbiamo costruito</h2>
        <ol className={styles.method}>
          <li><strong>Raccolta.</strong> Partiamo dai testi pubblici di Normattiva, la banca dati ufficiale delle leggi dello Stato.</li>
          <li><strong>Scomposizione.</strong> Dividiamo ogni versione in articoli, commi e lettere.</li>
          <li><strong>Confronto.</strong> Mettiamo le versioni in ordine di data e segniamo le parole aggiunte e quelle tolte.</li>
          <li><strong>Collegamento.</strong> Colleghiamo ogni modifica alla legge che l&apos;ha decisa, quando la fonte la indica.</li>
          <li><strong>Controllo.</strong> Verifichiamo tutto l&apos;archivio con controlli automatici e confrontiamo un campione con il testo di Normattiva.</li>
        </ol>
        <h3>I limiti</h3>
        <ul className={styles.method}>
          <li>Questo studio non è un parere legale. Fa fede il testo pubblicato in Gazzetta Ufficiale.</li>
          <li>L&apos;archivio contiene gli atti dello Stato pubblicati su Normattiva. Le leggi regionali non ci sono.</li>
          <li>Abbiamo escluso le versioni in cui cambia solo la forma. Tra quelle contate può restare qualche riorganizzazione del testo fatta dalla fonte.</li>
          <li>I grafici sulle singole leggi si fermano alle modifiche in vigore al {formatDate(studio.as_of)}.</li>
        </ul>
        <p>
          Il codice di questo studio non è ancora pubblico: lo pubblicheremo a gennaio 2027 su{" "}
          <a href={DVNS_LAW_REPOSITORY} target="_blank" rel="noreferrer">GitHub</a>. Lì trovi già quello dello studio sugli{" "}
          <Link href={ERRORI_PATH}>errori nelle leggi</Link>.
        </p>
        <p className={styles.note}>
          Fonte: <a href="https://www.normattiva.it" target="_blank" rel="noreferrer">Normattiva</a>. Dati al {formatDate(studio.as_of)}.
        </p>
      </section>

      <section className={styles.launch} id="contatti" aria-labelledby="contatti-titolo">
        <div>
          <h2 id="contatti-titolo">Lavori con le leggi? Dicci che cosa ti serve</h2>
          <p>
            Vogliamo capire a chi può servire questo lavoro e come migliorarlo. Cerchiamo persone con cui parlarne, mostrare quello che
            abbiamo trovato e provare a risolvere problemi concreti.
          </p>
          <p>Ci interessa sentire soprattutto:</p>
          <ul>
            <li><strong>Studi legali</strong> che cercano il testo in vigore in una certa data.</li>
            <li><strong>Startup AI e legal tech</strong> che lavorano con gli studi legali e usano i testi delle leggi.</li>
            <li><strong>Uffici legali e pubbliche amministrazioni</strong> che devono restare aggiornati sulle norme.</li>
            <li><strong>Università, ricercatori e giornalisti</strong> che studiano come cambiano le leggi.</li>
          </ul>
        </div>
        <WaitlistForm />
      </section>

      <StudyNewsletterCta />
    </main>
  );
}
