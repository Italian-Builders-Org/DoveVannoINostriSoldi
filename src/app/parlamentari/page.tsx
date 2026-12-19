import type { Metadata } from "next";
import Link from "next/link";

import { ParlamentariDatabaseInteractive } from "@/components/parlamentari-redditi/database";
import { ParlamentariKpiStrip } from "@/components/parlamentari-redditi/kpi-strip";
import { DATA_PATH, STUDY_PATH } from "@/lib/parlamentari-redditi";
import { loadParlamentariRedditi, ParlamentariRedditiUnavailableError } from "@/lib/parlamentari-redditi-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "@/components/parlamentari-redditi/parlamentari-redditi.module.css";

const title = "Redditi dei parlamentari: la banca dati";
const description =
  "Il reddito imponibile dichiarato da deputati, senatori e membri del Governo dal 2022 al 2026: cerca per nome o gruppo e apri la scheda ufficiale di ogni dichiarazione.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${DATA_PATH}` },
  openGraph: { type: "website", title, description, url: `${PUBLIC_SITE_URL}${DATA_PATH}`, locale: "it_IT" },
};

export const dynamic = "force-dynamic";

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <p className="eyebrow">Parlamento · Trasparenza</p>
        <h1>Redditi dei parlamentari</h1>
        <p>Dati temporaneamente non disponibili: senza le dichiarazioni verificate non mostriamo cifre.</p>
      </div>
    </main>
  );
}

export default async function ParlamentariRedditiDataPage() {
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
        <p className={styles.eyebrow}>Parlamento · Banca dati</p>
        <h1>Redditi dichiarati dei parlamentari</h1>
        <p className={styles.dek}>
          Le dichiarazioni dei redditi che deputati, senatori e membri del Governo della XIX legislatura depositano
          ogni anno, dal 2022 al 2026, con il link alla scheda ufficiale e, dove c&apos;è, al PDF.
        </p>
        <ParlamentariKpiStrip data={data} />
      </header>

      <aside className={styles.note}>
        <strong>Fonti.</strong> Ogni importo viene dalla scheda ufficiale di Camera, Senato o Governo o dal PDF
        allegato, pubblicati in base alla legge 441/1982. Gli importi in elenco sono il reddito imponibile (rigo RN4).
        Se una dichiarazione manca o riporta solo il complessivo (rigo RN1) lo indichiamo, senza stimare.
      </aside>

      <aside className={styles.crossNav}>
        Classifiche, confronto tra gruppi e metodo sono nello{" "}
        <Link href={STUDY_PATH}>studio sui redditi dei parlamentari</Link>. Quanto guadagnano per legge deputati e
        senatori è in <Link href="/parlamento/indennita">Indennità e salari</Link>.
      </aside>

      <ParlamentariDatabaseInteractive data={data} />
    </main>
  );
}