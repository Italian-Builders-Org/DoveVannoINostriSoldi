import type { Metadata } from "next";
import Link from "next/link";

import { ParlamentariDatabaseInteractive } from "@/components/parlamentari-redditi/database";
import { ParlamentariKpiStrip } from "@/components/parlamentari-redditi/kpi-strip";
import { DATA_PATH, STUDY_PATH } from "@/lib/parlamentari-redditi";
import { loadParlamentariRedditi, ParlamentariRedditiUnavailableError } from "@/lib/parlamentari-redditi-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "@/components/parlamentari-redditi/parlamentari-redditi.module.css";

const title = "Redditi dei parlamentari: banca dati ufficiale";
const description =
  "Cerca per nome o gruppo, filtra per anno e camera, confronta i redditi dichiarati ufficialmente da Camera, Senato e Governo e apri il PDF di ogni dichiarazione.";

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
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/istituzioni">Istituzioni</Link> <span aria-hidden="true">/</span>{" "}
        <span>Redditi dei parlamentari</span>
      </nav>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Parlamento · Banca dati</p>
        <h1>Redditi dichiarati dei parlamentari</h1>
        <p className={styles.dek}>
          Dichiarazioni patrimoniali e dei redditi pubblicate da Camera, Senato e Governo: tutti i profili della XIX
          legislatura in un unico elenco consultabile, con link alle schede ufficiali e ai PDF.
        </p>
        <ParlamentariKpiStrip data={data} />
      </header>

      <aside className={styles.note}>
        <strong>Da dove vengono i numeri.</strong> Ogni importo è letto dalla sezione «Documentazione patrimoniale»
        della scheda ufficiale o dal PDF allegato (L. 441/1982 e DL 149/2013). Per il confronto usiamo il reddito di
        riferimento: imponibile (rigo RN4) se dichiarato, altrimenti complessivo (rigo RN1). Se una dichiarazione manca,
        lo segnaliamo senza stimare il valore.
      </aside>

      <aside className={styles.crossNav}>
        Per classifiche commentate, confronti tra gruppi e metodo leggi lo{" "}
        <Link href={STUDY_PATH}>studio editoriale sui redditi dei parlamentari</Link>.
      </aside>

      <ParlamentariDatabaseInteractive data={data} />
    </main>
  );
}