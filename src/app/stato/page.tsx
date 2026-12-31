import { publicPageMetadata } from "@/lib/page-metadata";
import { logSafeErrorMessage } from "@/lib/data/openbdap-response";
import { isStateAnnualAccount } from "@/lib/data/state-annual-account";
import { resolveStateSpendingSnapshot } from "@/lib/data/resolve-state-spending";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import dossier from "@/components/dossier/dossier.module.css";
import { miliardi } from "@/components/dossier/formato";
import { Indice, Sezione } from "@/components/dossier/parti";
import {
  StateSpendingHistoryFallback,
  StateSpendingHistorySection,
} from "@/components/state-spending-history-section";
import {
  StatePaymentPeriodUnavailableError,
  type StateSpendingSnapshot,
} from "@/lib/bdap-payments";
import { DEBT_MISSION } from "@/lib/bilancio-stato";
import {
  parseStateOverviewSelection,
  STATE_CONSUNTIVO_YEAR,
} from "@/lib/data/state-overview-period";
import { exactEuro, fromJanuaryTo, integer } from "@/lib/format";
import { StateMissionsHistory } from "@/components/bilancio-stato/sections";
import { Avviso, FontiRilascio, Voci } from "./parti";
import styles from "./stato.module.css";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

const PAGE_DATA_BUDGET_MS = 8_000;

export const metadata = publicPageMetadata({
  path: "/stato",
  title: "Spese dello Stato",
  description:
    "Quanto paga lo Stato, per quali funzioni e attraverso quali ministeri, dai dati della Ragioneria generale dello Stato.",
});

const isDebt = (code: string | null) => code !== null && Number(code) === Number(DEBT_MISSION);

function Periodo({ annuale }: Readonly<{ annuale: boolean }>) {
  return (
    <nav className={styles.periodo} aria-label="Periodo dei pagamenti">
      <Link prefetch={false} href="/stato" aria-current={annuale ? undefined : "page"}>Ultimo mese pubblicato</Link>
      <Link prefetch={false} href={`/stato?anno=${STATE_CONSUNTIVO_YEAR}`} aria-current={annuale ? "page" : undefined}>Conti definitivi {STATE_CONSUNTIVO_YEAR}</Link>
    </nav>
  );
}

function Dashboard({ snapshot, copia }: Readonly<{ snapshot: StateSpendingSnapshot; copia: string | null }>) {
  const annuale = snapshot.period.releaseKind === "consuntivo";
  const periodo = annuale ? `nel ${snapshot.period.year}` : `${fromJanuaryTo(snapshot.period.monthName)} ${snapshot.period.year}`;
  const debito = snapshot.missions.find((m) => isDebt(m.code))?.value ?? 0;
  const senzaDebito = snapshot.missions.filter((m) => !isDebt(m.code));
  const query = snapshot.period.month === null ? `anno=${snapshot.period.year}` : `anno=${snapshot.period.year}&mese=${snapshot.period.month}`;
  const scarto = Math.max(Math.abs(snapshot.consistency.administrationDifferencePct ?? 0), Math.abs(snapshot.consistency.economicDifferencePct ?? 0));
  const voci: (readonly [string, string])[] = [["missioni", "Per che cosa"], ["ministeri", "Quali ministeri"]];
  if (!annuale) voci.push(["mesi", "Mese per mese"]);
  if (snapshot.economicCategories.length > 0) voci.push(["tipi", "Tipi di spesa"]);
  if (snapshot.paymentMethods.length > 0) voci.push(["canali", "Come si paga"]);
  voci.push(["missioni-nel-tempo", "Dal 2015"], ["fonti", "Fonti"]);

  return (
    <>
      {copia && <Avviso annuale={isStateAnnualAccount(snapshot.sources.mission)} anno={snapshot.period.year} data={copia} />}
      <div className="stat-strip" data-totale={snapshot.totalPaid}>
        <div><span className="stat-label">Pagato {periodo}</span><strong className="stat-value">{miliardi(snapshot.totalPaid * 100)}</strong><span className="stat-note">{exactEuro(snapshot.totalPaid)}</span></div>
        <div><span className="stat-label">Per il debito pubblico</span><strong className="stat-value">{miliardi(debito * 100)}</strong><span className="stat-note">interessi e prestiti restituiti</span></div>
        <div><span className="stat-label">Per tutto il resto</span><strong className="stat-value">{miliardi((snapshot.totalPaid - debito) * 100)}</strong><span className="stat-note">{integer(senzaDebito.length)} missioni</span></div>
        {snapshot.administrations.length > 0 && <div><span className="stat-label">Ministeri</span><strong className="stat-value">{integer(snapshot.counts.administrations)}</strong><span className="stat-note">con la loro spesa in dettaglio</span></div>}
      </div>
      <Indice voci={voci} />

      <Sezione id="missioni" titolo="Per che cosa paga lo Stato">
        <p>Il bilancio divide la spesa in missioni, cioè grandi scopi. Il debito pubblico, che da solo vale {miliardi(debito * 100)}, è fuori dal grafico; le quote sono calcolate sul resto.</p>
        <Voci voci={senzaDebito} totale={snapshot.totalPaid - debito} />
        <p className={dossier.nota}>Molti soldi passano ad altri enti prima di arrivare ai servizi: le Regioni ricevono quelli per la sanità, l&apos;INPS una parte di quelli per le pensioni. {annuale ? "" : "I pagamenti sono sommati dal 1° gennaio."}</p>
      </Sezione>

      {snapshot.administrations.length > 0 && (
        <Sezione id="ministeri" titolo="Quali ministeri pagano">
          <p>Aprendo un ministero si vede per quali scopi ha speso. Il Ministero dell&apos;economia è il primo perché paga anche il debito e i trasferimenti a Regioni ed enti.</p>
          <Voci
            voci={snapshot.administrations.map((a) => ({ ...a, href: a.code ? `/stato/amministrazioni/${encodeURIComponent(a.code)}?${query}` : undefined }))}
            totale={snapshot.totalPaid}
            mostra={snapshot.administrations.length}
          />
        </Sezione>
      )}

      {!annuale && <Suspense fallback={<StateSpendingHistoryFallback />}><StateSpendingHistorySection /></Suspense>}

      {snapshot.economicCategories.length > 0 && (
        <Sezione id="tipi" titolo="Che tipo di spesa è"><p>Stipendi, trasferimenti, acquisti, investimenti: lo stesso totale diviso per natura della spesa.</p><Voci voci={snapshot.economicCategories} totale={snapshot.totalPaid} /></Sezione>
      )}
      {snapshot.paymentMethods.length > 0 && (
        <Sezione id="canali" titolo="Come si paga"><p>Gli strumenti con cui i pagamenti sono stati eseguiti.</p><Voci voci={snapshot.paymentMethods} totale={snapshot.totalPaid} /></Sezione>
      )}
      {scarto >= 0.005 && <p className={dossier.nota}>I file della fonte divisi per missione, per ministero e per tipo di spesa non danno lo stesso totale: la differenza massima è {scarto.toLocaleString("it-IT", { maximumFractionDigits: 2 })}%.</p>}
    </>
  );
}

type PageProps = {
  searchParams: Promise<{ anno?: string | string[] }>;
};

export default async function StateSpendingPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const selection = parseStateOverviewSelection(params.anno);
  if (selection.kind === "invalid") notFound();

  let snapshot: StateSpendingSnapshot | null = null;
  let staleRead = false;
  let fallbackAcquiredAt: string | null = null;

  try {
    const resolved = await resolveStateSpendingSnapshot(
      selection.kind === "year" ? { year: selection.year } : {},
      { budgetMs: PAGE_DATA_BUDGET_MS },
    );
    snapshot = resolved.snapshot;
    staleRead = resolved.serveMode === "stale";
    fallbackAcquiredAt = resolved.verifiedCopyAsOf;
  } catch (error) {
    // Logged for operators: readers get the explanation below, not a parse or network message.
    if (!(error instanceof StatePaymentPeriodUnavailableError)) {
      console.warn("stato:", logSafeErrorMessage(error));
    }
  }

  const annuale = snapshot
    ? snapshot.period.releaseKind === "consuntivo"
    : selection.kind === "year" && selection.year === STATE_CONSUNTIVO_YEAR;

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Dove vanno i soldi dello Stato</h1>
        <p>I pagamenti del bilancio dello Stato: per quali scopi, attraverso quali ministeri e come sono cambiati negli anni.</p>
      </header>
      <Periodo annuale={annuale} />

      {snapshot
        ? <Dashboard snapshot={snapshot} copia={staleRead ? snapshot.observedAt : fallbackAcquiredAt} />
        : <p className={dossier.nota} role="status" data-share-hidden>Il portale della Ragioneria in questo momento non risponde. I <Link prefetch={false} href={`/stato?anno=${STATE_CONSUNTIVO_YEAR}`}>conti definitivi del {STATE_CONSUNTIVO_YEAR}</Link> restano consultabili.</p>}

      {/* Committed, verified snapshot: it stays readable when OpenBDAP is down and reads no source per request. */}
      <Sezione id="missioni-nel-tempo" titolo="Le 34 missioni nel 2015 e dal 2022 al 2024">
        <StateMissionsHistory />
        <p>Altri confronti: <Link prefetch={false} href="/stato/legislature">la spesa per legislatura</Link>, <Link prefetch={false} href="/spese/legge-di-bilancio">la legge di bilancio</Link> e <Link prefetch={false} href="/spese/territoriale">la spesa statale per territorio</Link>.</p>
      </Sezione>

      {snapshot && <FontiRilascio dati={[snapshot.sources.mission, snapshot.sources.missionAdministration, snapshot.sources.administrationEconomic]} periodo={annuale ? `conti definitivi ${snapshot.period.year}` : `${snapshot.period.monthName} ${snapshot.period.year}`} letto={fallbackAcquiredAt ?? snapshot.observedAt} />}
    </main>
  );
}
