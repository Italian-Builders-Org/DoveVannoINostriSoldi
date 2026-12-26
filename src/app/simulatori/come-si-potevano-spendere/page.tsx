import Link from "next/link";

import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { publicPageMetadata } from "@/lib/page-metadata";
import { parseImportoEuro } from "@/lib/simulatori/spesa-alternativa-engine";
import { loadSimulatoriSpesaAlternativa, SimulatoriSpesaAlternativaUnavailableError } from "@/lib/simulatori/spesa-alternativa-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "../simulatori.module.css";
import { SpesaAlternativaClient } from "./SpesaAlternativaClient";

const PATH = "/simulatori/come-si-potevano-spendere";
const title = "Come si potevano spendere: quanto vale una cifra pubblica";
const description =
  "Scrivi un importo e vedi a quanti posti all'asilo, scuole, autobus, stipendi o borse di studio corrisponde, con i costi presi da documenti ufficiali.";

export const metadata = publicPageMetadata({
  path: PATH,
  image: "/og/simulatore-spesa.jpg",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
});

// The amount comes from ?importo=; the snapshot (about 9 KB) is read once per instance.
export const dynamic = "force-dynamic";

const DEFAULT = 10_000_000;

export default async function ComeSiPotevanoSpenderePage({ searchParams }: { searchParams: Promise<{ importo?: string | string[] }> }) {
  let snapshot;
  try {
    snapshot = await loadSimulatoriSpesaAlternativa();
  } catch (error) {
    if (!(error instanceof SimulatoriSpesaAlternativaUnavailableError)) throw error;
    return (
      <main className={`shell ${styles.report}`}>
        <header className={styles.hero}>
          <h1>Come si potevano spendere</h1>
          <p className={styles.dek}>Dati non disponibili in questo momento.</p>
          <p><Link href="/simulatori">Torna ai simulatori</Link></p>
        </header>
      </main>
    );
  }
  const { importo } = await searchParams;
  const requested = typeof importo === "string" ? parseImportoEuro(importo.slice(0, 40)) : null;

  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <h1>Con questi soldi si potevano pagare…</h1>
        <p className={styles.dek}>
          Scrivi una cifra e guarda a quante scuole, autobus o stipendi pubblici corrisponde.
        </p>
      </header>
      <SpesaAlternativaClient
        voci={snapshot.voci}
        riferimenti={snapshot.riferimenti}
        fonti={snapshot.fonti}
        iniziale={new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2, useGrouping: "always" }).format(requested ?? DEFAULT)}
      />
      <section className={styles.section} aria-labelledby="fonti">
        <h2 id="fonti">Come leggere i risultati e fonti</h2>
        <div className={styles.prose}>
          <p>
            Il risultato è la cifra divisa per il costo indicato nella scheda, arrotondata. Un&apos;opera vera può costare molto di più o molto di meno.
          </p>
          <p>Per scuole, asili e Case della Comunità è calcolata solo la costruzione. Personale e manutenzione si pagano ogni anno e qui non ci sono.</p>
        </div>
        <ul className={styles.sources}>
          {snapshot.fonti.map((fonte) => (
            <li key={fonte.id}><a href={fonte.url} target="_blank" rel="noreferrer">{fonte.titolo}</a>, {fonte.editore}</li>
          ))}
        </ul>
        <p className={styles.note}>Costi ricontrollati sui documenti il {snapshot.observedAt.split("-").reverse().join("/")}.</p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
