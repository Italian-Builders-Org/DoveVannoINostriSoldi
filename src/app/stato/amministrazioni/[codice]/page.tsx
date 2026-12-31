import type { Metadata } from "next";
import { logSafeErrorMessage } from "@/lib/data/openbdap-response";
import Link from "next/link";
import dossier from "@/components/dossier/dossier.module.css";
import { importo } from "@/components/dossier/formato";
import { Sezione } from "@/components/dossier/parti";
import {
  StateAdministrationNotFoundError,
  StatePaymentPeriodUnavailableError,
  type StateAdministrationSpending,
} from "@/lib/bdap-payments";
import { isStateAnnualAccount } from "@/lib/data/state-annual-account";
import { resolveStateAdministrationSpending } from "@/lib/data/resolve-state-spending";
import { parseReferencePeriod } from "@/lib/data/reference-period";
import { exactEuro, fromJanuaryTo, integer, percent } from "@/lib/format";
import { Avviso, FontiRilascio, nomeAmministrazione, Voci } from "../../parti";
import styles from "../../stato.module.css";

const OPENBDAP_UNAVAILABLE_MESSAGE =
  "Il portale della Ragioneria in questo momento non risponde. Riprova più tardi.";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

export const metadata: Metadata = {
  title: "Spesa di una amministrazione dello Stato",
  description:
    "Quanto paga un ministero e per quali scopi, dai dati della Ragioneria generale dello Stato.",
};

type PageProps = {
  params: Promise<{ codice: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function AdministrationDashboard({ data, copia }: Readonly<{ data: StateAdministrationSpending; copia: string | null }>) {
  const identity = data.administration.identity;
  const annuale = data.period.releaseKind === "consuntivo";
  const totale = data.administration.totalPaid;
  const periodo = annuale ? `nel ${data.period.year}` : `${fromJanuaryTo(data.period.monthName)} ${data.period.year}`;
  const annuali = isStateAnnualAccount(data.sources.missionAdministration);
  const prima = data.missions[0];

  return (
    <>
      <header className="page-intro">
        <h1>{nomeAmministrazione(data.administration.name)}</h1>
        <p>Quanto ha pagato {periodo} e per quali scopi.{identity ? <> Organizzazione, uffici e contatti sono nella <Link href={`/enti/${encodeURIComponent(identity.ipaCode)}`}>scheda dell&apos;ente</Link>.</> : null}</p>
      </header>
      {copia && <Avviso annuale={annuali} anno={data.period.year} data={copia} />}
      <div className="stat-strip" data-totale={totale}>
        <div><span className="stat-label">Pagato {periodo}</span><strong className="stat-value">{importo(totale * 100)}</strong><span className="stat-note">{exactEuro(totale)}</span></div>
        <div><span className="stat-label">Missioni</span><strong className="stat-value">{integer(data.counts.missions)}</strong><span className="stat-note">scopi di spesa</span></div>
        {prima && <div><span className="stat-label">La missione più grande</span><strong className="stat-value">{importo(prima.value * 100)}</strong><span className="stat-note">{nomeAmministrazione(prima.label)}</span></div>}
      </div>
      {data.warnings.length > 0 && !annuali && <ul className={dossier.nota}>{data.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}

      <Sezione id="missioni" titolo="Per quali scopi spende">
        <Voci voci={data.missions} totale={totale} mostra={12} />
      </Sezione>
      {data.economicCategories.length > 0 && <Sezione id="tipi" titolo="Che tipo di spesa è"><Voci voci={data.economicCategories} totale={totale} /></Sezione>}
      {data.economicDetails.length > 0 && <Sezione id="voci" titolo="Le voci più grandi"><Voci voci={data.economicDetails.slice(0, 30)} totale={totale} mostra={10} /></Sezione>}
      {data.paymentMethods.length > 0 && <Sezione id="canali" titolo="Come si paga"><Voci voci={data.paymentMethods} totale={totale} /></Sezione>}
      {Math.abs(data.consistency.economicDifferencePct ?? 0) >= 0.005 && <p className={dossier.nota}>Il file per tipo di spesa dà un totale diverso da quello per missione: la differenza è {percent(data.consistency.economicDifferencePct!, 2)}.</p>}
      <FontiRilascio dati={[data.sources.missionAdministration, data.sources.administrationEconomic]} periodo={annuale ? `conti definitivi ${data.period.year}` : `${data.period.monthName} ${data.period.year}`} letto={copia ?? data.observedAt} />
    </>
  );
}

export default async function AdministrationPage({ params, searchParams }: PageProps) {
  const [{ codice }, rawSearchParams] = await Promise.all([params, searchParams]);
  const query = new URLSearchParams();
  const rawYear = first(rawSearchParams.anno);
  const rawMonth = first(rawSearchParams.mese);
  if (rawYear) query.set("anno", rawYear);
  if (rawMonth) query.set("mese", rawMonth);
  const period = parseReferencePeriod(query);

  let data: StateAdministrationSpending | null = null;
  let staleRead = false;
  let accountAcquiredAt: string | null = null;
  let errorMessage = period.ok ? null : period.error;
  if (period.ok) {
    try {
      const resolved = await resolveStateAdministrationSpending(
        decodeURIComponent(codice),
        period.value,
        { budgetMs: 10_000 },
      );
      data = resolved.data;
      staleRead = resolved.serveMode === "stale";
      accountAcquiredAt = resolved.verifiedCopyAsOf;
    } catch (error) {
      // Not-found and missing-period errors are written for readers; any other
      // failure (maintenance HTML, parse or network error) stays in the log.
      if (error instanceof StateAdministrationNotFoundError || error instanceof StatePaymentPeriodUnavailableError) {
        errorMessage = error.message;
      } else {
        console.warn("stato/amministrazioni:", logSafeErrorMessage(error));
        errorMessage = OPENBDAP_UNAVAILABLE_MESSAGE;
      }
    }
  }

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <p className={styles.torna}><Link prefetch={false} href="/stato">Tutte le spese dello Stato</Link></p>
      {data ? <AdministrationDashboard data={data} copia={staleRead ? data.observedAt : accountAcquiredAt} /> : (
        <header className="page-intro" data-share-hidden>
          <h1>Dati non disponibili</h1>
          <p>{errorMessage ?? "La fonte non ha restituito un risultato utilizzabile."}</p>
        </header>
      )}
    </main>
  );
}
