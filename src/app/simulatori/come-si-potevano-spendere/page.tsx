import { Suspense } from "react";
import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import {
  loadSimulatoriSpesaAlternativa,
  SimulatoriSpesaAlternativaUnavailableError,
} from "@/lib/simulatori/spesa-alternativa-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import { SpesaAlternativaClient } from "./SpesaAlternativaClient";
import styles from "../simulatori.module.css";

const PATH = "/simulatori/come-si-potevano-spendere";
const title = "Come si potevano spendere: equivalenze per importi pubblici";
const description =
  "Inserisci un importo e confrontalo con costi di riferimento ufficiali (asili, strade, borse di studio e altro). Ordini di grandezza, non giudizi sulla spesa.";

export const metadata = publicPageMetadata({
  path: PATH,
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
});

export const dynamic = "force-dynamic";

function Unavailable() {
  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Simulatore</p>
        <h1>Come si potevano spendere</h1>
        <p>Dati non disponibili in questo momento.</p>
        <p>
          <Link href="/simulatori">Torna ai simulatori</Link>
        </p>
      </header>
    </main>
  );
}

export default async function ComeSiPotevanoSpenderePage() {
  let snapshot;
  try {
    snapshot = await loadSimulatoriSpesaAlternativa();
  } catch (error) {
    if (error instanceof SimulatoriSpesaAlternativaUnavailableError) return <Unavailable />;
    throw error;
  }

  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <h1>Come si potevano spendere</h1>
        <p className={styles.dek}>
          Equivalenze con costi pubblici di riferimento per capire l&apos;ordine di grandezza di un importo. Non suggerisce che la spesa
          originale fosse sbagliata.
        </p>
      </header>
      <section className={styles.car} aria-labelledby="strumento">
        <h2 id="strumento">Inserisci un importo</h2>
        <Suspense fallback={<p className={styles.note}>Caricamento…</p>}>
          <SpesaAlternativaClient
            voci={snapshot.voci}
            riferimenti={snapshot.riferimenti}
            fonti={snapshot.fonti}
            nota={snapshot.notaMetodologica}
          />
        </Suspense>
      </section>
      <section className={styles.section} aria-labelledby="fonti">
        <h2 id="fonti">Fonti primarie</h2>
        <ol className={styles.sources}>
          {snapshot.fonti.map((fonte) => (
            <li key={fonte.id}>
              <a href={fonte.url} target="_blank" rel="noreferrer">{fonte.titolo}</a>
              {fonte.editore ? ` · ${fonte.editore}` : ""}
              {fonte.anno ? `, ${fonte.anno}` : ""}
              {fonte.licenza ? ` · ${fonte.licenza}` : ""}
            </li>
          ))}
        </ol>
        <p className={styles.note}>Dati aggiornati al {snapshot.observedAt.split("-").reverse().join("/")}.</p>
      </section>
    </main>
  );
}