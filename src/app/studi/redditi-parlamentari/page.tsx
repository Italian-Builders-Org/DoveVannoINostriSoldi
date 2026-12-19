import type { Metadata } from "next";
import Link from "next/link";

import { ParlamentariStudyEditorial } from "@/components/parlamentari-redditi/editorial";
import { ParlamentariKpiStrip } from "@/components/parlamentari-redditi/kpi-strip";
import { ParlamentariMethodologySection } from "@/components/parlamentari-redditi/methodology-section";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { DATA_PATH, STUDY_PATH } from "@/lib/parlamentari-redditi";
import { loadParlamentariRedditi, ParlamentariRedditiUnavailableError } from "@/lib/parlamentari-redditi-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "@/components/parlamentari-redditi/parlamentari-redditi.module.css";

const title = "Redditi dei parlamentari: cosa dicono le dichiarazioni ufficiali";
const description =
  "Top 10, Governo Meloni, confronti tra gruppi e maggiori variazioni anno su anno dai documenti di Camera, Senato e Governo, con metodo e fonti.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${STUDY_PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${STUDY_PATH}`, locale: "it_IT" },
};

export const dynamic = "force-dynamic";

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <p className="eyebrow">Studio · Parlamento e trasparenza</p>
        <h1>Redditi dei parlamentari</h1>
        <p>Dati temporaneamente non disponibili: senza le dichiarazioni verificate non mostriamo cifre.</p>
      </div>
    </main>
  );
}

export default async function RedditiParlamentariStudyPage() {
  let data;
  try {
    data = await loadParlamentariRedditi();
  } catch (error) {
    if (error instanceof ParlamentariRedditiUnavailableError) return <Unavailable />;
    throw error;
  }

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/studi">Studi</Link> <span aria-hidden="true">/</span> <span>Redditi dei parlamentari</span>
      </nav>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Leggi e istituzioni</p>
        <h1>Redditi e dichiarazioni dei parlamentari</h1>
        <p className={styles.dek}>
          Le Camere pubblicano ogni anno le dichiarazioni nella scheda di ogni eletto. Qui trovi una lettura sintetica
          dei numeri più recenti: chi guadagna di più, come si muovono i redditi tra il 2025 e il 2026 e come variano
          i gruppi parlamentari.
        </p>
        <ParlamentariKpiStrip data={data} />
      </header>

      <aside className={styles.crossNav}>
        Per cercare un nome, filtrare tutti i profili o aprire ogni PDF vai alla{" "}
        <Link href={DATA_PATH}>banca dati interattiva</Link> ({data.totals.parlamentari} parlamentari).
      </aside>

      <ParlamentariStudyEditorial data={data} />

      <ParlamentariMethodologySection data={data} />

      <section className={styles.ctaPanel} aria-labelledby="apri-archivio">
        <h2 id="apri-archivio">Esplora tutti i profili</h2>
        <p className={styles.prose}>
          Nella banca dati puoi consultare l&apos;elenco completo, la serie storica 2022-2026 di ogni parlamentare e i
          link diretti ai documenti ufficiali.
        </p>
        <Link href={DATA_PATH} className="btn btn-primary">
          Apri la banca dati dei parlamentari
        </Link>
      </section>

      <StudyNewsletterCta />
    </main>
  );
}