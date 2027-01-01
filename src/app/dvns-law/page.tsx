import type { Metadata } from "next";
import Link from "next/link";

import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "./dvns-law.module.css";
import { DecadeMosaic } from "./normativa/figures";
import figures from "./normativa/normativa.module.css";
import { studio } from "./normativa/studio";
import { DVNS_LAW_REPOSITORY, ERRORI_PATH, HUB_PATH, integer, NORMATIVA_PATH } from "./shared";

const title = "DVNS Law";
const description = "Due studi sulle leggi italiane: gli errori nei testi e la storia di come cambiano, dal 1861 a oggi.";

export const revalidate = 86_400;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${HUB_PATH}` },
  openGraph: { type: "website", title, description, url: `${PUBLIC_SITE_URL}${HUB_PATH}`, locale: "it_IT" },
};

export default function DvnsLawHubPage() {
  return (
    <main className={`shell ${styles.report} ${styles.hub}`}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Leggi</p>
        <h1>{title}</h1>
        <p className={styles.dek}>
          Due studi sulle leggi italiane: nel primo ricostruiamo come sono cambiate dal 1861 a oggi, nel secondo cerchiamo gli errori nei testi.
        </p>
      </header>

      <div className={styles.hubPaths}>
        <Link href={NORMATIVA_PATH} className={styles.hubPath}>
          <figure className={styles.hubFigure}><DecadeMosaic compact /></figure>
          <h2>Il GitHub della normativa italiana</h2>
          <p>
            {integer.format(studio.corpus.acts)} atti e {integer.format(studio.corpus.versions)} versioni, dal 1861 a oggi. Che cosa è cambiato, quando e quale legge l&apos;ha deciso.
          </p>
          <span className={`${styles.pathMeta} link-arrow`}>Come cambiano le leggi</span>
        </Link>

        <Link href={ERRORI_PATH} className={styles.hubPath}>
          <figure className={`${styles.hubFigure} ${figures.diff}`}>
            <p>Il Codice dell&apos;ambiente, all&apos;articolo 171, cita la «legge 26 giugno 1990, <del>n.&nbsp;1651</del> <ins>n.&nbsp;165</ins>».</p>
          </figure>
          <h2>Gli errori nelle leggi</h2>
          <p>Oltre quattromila tra rinvii a norme abrogate, date sbagliate e refusi. Per ognuno ci sono la frase esatta e il link alla fonte.</p>
          <span className={`${styles.pathMeta} link-arrow`}>Leggi lo studio sugli errori</span>
        </Link>
      </div>

      <p className={styles.note}>
        Il codice e i risultati dello studio sugli errori sono su{" "}
        <a href={DVNS_LAW_REPOSITORY} target="_blank" rel="noreferrer">GitHub</a>. Il codice dello studio sulla normativa sarà
        pubblicato lì a gennaio 2027.
      </p>

      <section className={styles.section} id="newsletter">
        <StudyNewsletterCta
          title="Gli studi di DVNS Law"
          text="Gli approfondimenti sugli errori e sulla storia delle leggi escono nella newsletter di DVNS."
        />
      </section>
    </main>
  );
}
