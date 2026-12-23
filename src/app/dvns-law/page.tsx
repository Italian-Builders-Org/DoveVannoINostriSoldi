import type { Metadata } from "next";
import Link from "next/link";

import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "./dvns-law.module.css";
import { HUB_PATH, integer, NORMATIVA_PATH, STUDIO_V1_PATH } from "./shared";
import { loadDvnsLawVersioningMeta } from "@/lib/dvns-law-versioning";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

const title = "DVNS Law";
const description =
  "Due strumenti sulle leggi italiane: l'audit degli errori nei rinvii e l'archivio storico versionato della normativa da Normattiva.";

export const revalidate = 86_400;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${HUB_PATH}` },
  openGraph: { type: "website", title, description, url: `${PUBLIC_SITE_URL}${HUB_PATH}`, locale: "it_IT" },
};

export default function DvnsLawHubPage() {
  let meta = null;
  try {
    meta = loadDvnsLawVersioningMeta();
  } catch {
    meta = null;
  }

  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Leggi</p>
        <h1>{title}</h1>
        <p className={styles.dek}>
          Qui trovi due percorsi distinti: l&apos;analisi degli errori nei testi di legge già pubblicata, e il nuovo archivio storico della
          normativa italiana tratto da Normattiva.
        </p>
      </header>

      <div className={styles.hubPaths}>
        <Link href={STUDIO_V1_PATH} className={styles.hubPath}>
          <p className={styles.eyebrow}>Percorso 1</p>
          <h2>Studio v1</h2>
          <p>
            Rinvii a norme abrogate, date sbagliate e refusi nelle leggi italiane. Due analisi, verifica su Normattiva, oltre quattromila
            errori documentati con link alle fonti.
          </p>
          <span className={styles.pathMeta}>Apri l&apos;audit completo</span>
        </Link>

        <Link href={NORMATIVA_PATH} className={styles.hubPath}>
          <p className={styles.eyebrow}>Percorso 2</p>
          <h2>Il GitHub della normativa italiana</h2>
          <p>
            Per la prima volta puoi confrontare la stessa disposizione tra date diverse, navigare le versioni e vedere chi ha modificato cosa,
            su dati pubblici verificati sull&apos;intero corpus.
          </p>
          <span className={styles.pathMeta}>
            {meta
              ? `${integer.format(meta.corpus_acts)} atti · vetrina di ${integer.format(meta.featured_acts_count)} leggi simbolo`
              : "Apri l'esploratore"}
          </span>
        </Link>
      </div>

      <section className={styles.section} id="newsletter">
        <StudyNewsletterCta
          title="Il report di DVNS Law"
          text="Gli approfondimenti sugli errori nelle leggi e sulla normativa versionata sono nella newsletter DVNS. Iscriviti e leggili."
        />
      </section>
    </main>
  );
}