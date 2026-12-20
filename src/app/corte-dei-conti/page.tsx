import { CorteGlossario } from "@/components/corte-dei-conti/glossario";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { CorteDeiContiArchiveInteractive } from "@/components/corte-dei-conti/archive-interactive";
import { CorteDeiContiKpiStrip } from "@/components/corte-dei-conti/kpi-strip";
import styles from "@/components/corte-dei-conti/corte-dei-conti.module.css";
import { DATA_PATH, STUDY_PATH } from "@/lib/corte-dei-conti";
import { CorteDeiContiUnavailableError, loadCorteDeiContiSummary } from "@/lib/corte-dei-conti-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

const title = "Corte dei conti: delibere sui bilanci degli enti locali";
const description =
  "Oltre 10.700 delibere PRSE, PRSP e PRSS dal 2020 al 2026: cerca per ente o testo, filtra per gravità e criticità, apri il P.Q.M. e il link all'atto ufficiale.";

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
        <p className="eyebrow">Controlli · Corte dei conti</p>
        <h1>Archivio delle delibere</h1>
        <p>Dati temporaneamente non disponibili: senza le tabelle verificate non mostriamo elenchi né totali.</p>
      </div>
    </main>
  );
}

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function CorteDeiContiArchivePage({ searchParams }: PageProps) {
  const params = await searchParams;
  const enteKey = first(params.ente).trim() || null;
  let summary;
  try {
    summary = await loadCorteDeiContiSummary();
  } catch (error) {
    if (error instanceof CorteDeiContiUnavailableError) return <Unavailable />;
    throw error;
  }

  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Controlli · Corte dei conti</p>
        <h1>Delibere su equilibrio, disavanzo e sanità degli enti locali</h1>
        <p className={styles.dek}>
          Delibere sui bilanci di enti locali ed enti sanitari (sigle PRSE, PRSP e PRSS) depositate tra il 2020 e il 2026 dalle Sezioni regionali di controllo. Ogni scheda
          riporta sintesi, esito, temi citati, dispositivo (P.Q.M.) e link alla banca dati ufficiale.
        </p>
        <CorteDeiContiKpiStrip summary={summary} />
      </header>

      <details className={styles.note}>
        <summary>
          <strong>Cosa significano delibera, PRSE, PRSP, PRSS e le altre parole</strong>
        </summary>
        <CorteGlossario className={styles.glossary} />
      </details>

      <aside className={styles.crossNav}>
        <strong>Approfondimento.</strong> Serie storica, geografia dei controlli, Comuni con più controlli e focus sanità nello{" "}
        <Link href={STUDY_PATH}>studio sui bilanci locali</Link>.
      </aside>

      <aside className={styles.note}>
        <strong>Fonte.</strong> Banca dati pubblica della Corte dei conti (
        <a href="https://banchedati.corteconti.it/" rel="noopener noreferrer" target="_blank">
          banchedati.corteconti.it
        </a>
        ). Gravità e temi sono ricavati dal testo delle delibere: indicano ciò che l&apos;atto cita, non un danno
        quantificato. Il testo ufficiale resta quello della banca dati.
      </aside>

      <Suspense fallback={<p className={styles.summaryLine}>Caricamento filtri…</p>}>
        <CorteDeiContiArchiveInteractive summary={summary} initialEnteKey={enteKey} />
      </Suspense>
    </main>
  );
}