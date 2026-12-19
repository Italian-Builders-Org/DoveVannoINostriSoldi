import type { Metadata } from "next";
import Link from "next/link";

import { ParlamentariDistributionCharts } from "@/components/parlamentari-redditi/distribution-charts";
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
  "I dieci redditi più alti, i membri del Governo, i gruppi parlamentari e le variazioni tra 2025 e 2026, dalle dichiarazioni depositate a Camera, Senato e Governo.";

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

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Parlamento</p>
        <h1>Redditi e dichiarazioni dei parlamentari</h1>
        <p className={styles.dek}>
          Chi dichiara di più, come cambiano i redditi tra il 2025 e il 2026 e come si collocano i gruppi
          parlamentari. Tutte le cifre sono il reddito imponibile dichiarato.
        </p>
        <ParlamentariKpiStrip data={data} />
      </header>

      <aside className={styles.crossNav}>
        Per cercare un nome e vedere le dichiarazioni di ogni anno c&apos;è la{" "}
        <Link href={DATA_PATH}>banca dati</Link> ({data.totals.parlamentari} profili). Le indennità previste per legge
        sono in <Link href="/parlamento/indennita">Indennità e salari</Link>.
      </aside>

      <ParlamentariDistributionCharts data={data} />

      <ParlamentariStudyEditorial data={data} />

      <ParlamentariMethodologySection data={data} />

      <section className={styles.ctaPanel} aria-labelledby="apri-archivio">
        <h2 id="apri-archivio">Tutti i profili</h2>
        <p className={styles.prose}>
          L&apos;elenco completo, con le dichiarazioni dal 2022 al 2026 di ogni persona e i link ai documenti.
        </p>
        <Link href={DATA_PATH} className="btn btn-primary">
          Apri la banca dati dei parlamentari
        </Link>
      </section>

      <StudyNewsletterCta />
    </main>
  );
}