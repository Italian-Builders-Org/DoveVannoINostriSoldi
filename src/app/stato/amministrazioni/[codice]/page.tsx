import type { Metadata } from "next";
import { logSafeErrorMessage } from "@/lib/data/openbdap-response";
import Link from "next/link";
import { SpendingBarChart } from "@/components/charts/spending-bar-chart";
import {
  StateAdministrationNotFoundError,
  StatePaymentPeriodUnavailableError,
  type BdapDataset,
  type StateAdministrationSpending,
} from "@/lib/bdap-payments";
import { isStateAnnualAccount } from "@/lib/data/state-annual-account";
import { resolveStateAdministrationSpending } from "@/lib/data/resolve-state-spending";
import { parseReferencePeriod } from "@/lib/data/reference-period";
import { compactEuro, exactEuro, fromJanuaryTo, integer, longDate, percent } from "@/lib/format";
import localStyles from "./amministrazione.module.css";
import styles from "../../stato.module.css";

const OPENBDAP_UNAVAILABLE_MESSAGE =
  "OpenBDAP non risponde in questo momento (manutenzione o interruzione temporanea della fonte). Riprova più tardi.";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

export const metadata: Metadata = {
  title: "Spesa di una amministrazione dello Stato",
  description:
    "Pagamenti, missioni e categorie economiche di una amministrazione centrale nei dati RGS OpenBDAP.",
};

type PageProps = {
  params: Promise<{ codice: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function datasetLabel(dataset: BdapDataset): string {
  return dataset.dimension === "missionAdministration"
    ? "Missioni e amministrazione"
    : "Amministrazione e tipo di spesa";
}

function SourceRow({ dataset }: { dataset: BdapDataset }) {
  const storedAccount = isStateAnnualAccount(dataset);
  const releaseLabel = dataset.releaseKind === "consuntivo"
    ? "Consuntivo annuale"
    : "Rilascio mensile";
  return (
    <div className={styles.provenanceRow}>
      <div>
        <strong>{storedAccount ? "Capitoli del rendiconto" : datasetLabel(dataset)}</strong>
        <small>{releaseLabel} · <code>{dataset.productCode}</code></small>
      </div>
      <div>
        <span>{dataset.title}</span>
        <small>Identificativo <code>{dataset.packageId}</code></small>
      </div>
      <div className={styles.provenanceActions}>
        <a className="link-external" href={dataset.csvUrl} target="_blank" rel="noreferrer" aria-label={`Scarica il CSV RGS ${datasetLabel(dataset)} (si apre in una nuova scheda)`}>CSV RGS</a>
        <a className="link-external" href={dataset.apiUrl} target="_blank" rel="noreferrer" aria-label={`Apri ${storedAccount ? "la scheda" : "l’API"} OpenBDAP ${datasetLabel(dataset)} (si apre in una nuova scheda)`}>{storedAccount ? "Scheda" : "API"}</a>
      </div>
    </div>
  );
}

function AdministrationDashboard({ data }: { data: StateAdministrationSpending }) {
  const maxPaymentMethod = Math.max(...data.paymentMethods.map((method) => method.value), 0);
  const identity = data.administration.identity;
  const isConsuntivo = data.period.releaseKind === "consuntivo";
  const storedAccount = isStateAnnualAccount(data.sources.missionAdministration);
  const totalPaidField = storedAccount ? "Pagato CS" : isConsuntivo ? "Totale pagato" : "Totale Pagato";

  return (
    <>
      <header className={styles.header}>
        <div>
          <span className={styles.kicker}>RGS / OPENBDAP · AMMINISTRAZIONE CENTRALE</span>
          <h1 className={styles.title}>{data.administration.name}</h1>
          <p className={styles.lead}>
            {isConsuntivo
              ? "Pagamenti registrati nel consuntivo annuale, divisi per funzione e tipo di spesa."
              : "Pagamenti registrati da inizio anno, divisi per funzione e tipo di spesa."} Il nome e il
            codice vengono dal rilascio ufficiale OpenBDAP.
          </p>
        </div>

        <aside className={styles.sourceSummary} aria-label="Metadati della fonte">
          <div className={styles.sourceSummaryRow}>
            <span>Periodo</span>
            <strong>{data.period.label}</strong>
          </div>
          <div className={styles.sourceSummaryRow}>
            <span>Fonte</span>
            <strong>RGS · OpenBDAP</strong>
          </div>
          <div className={styles.sourceSummaryRow}>
            <span>Rilascio</span>
            <strong>{longDate(data.sources.missionAdministration.metadataModified)}</strong>
          </div>
          <div className={styles.sourceSummaryRow}>
            <span>Controllato da noi</span>
            <strong>{longDate(data.observedAt)}</strong>
          </div>
          <div className={styles.sourceSummaryRow}>
            <span>Codice OpenBDAP</span>
            <strong>{data.administration.code}</strong>
          </div>
        </aside>
      </header>

      <section className={styles.overview} aria-label="Quadro sintetico">
        <div className={styles.primaryMetric}>
          <div className={styles.metricLabel}>
            <i aria-hidden="true" />
            {isConsuntivo
              ? "Pagamenti del consuntivo annuale"
              : `Pagamenti ${fromJanuaryTo(data.period.monthName)}`}
          </div>
          <strong>{compactEuro(data.administration.totalPaid)}</strong>
          <span>{exactEuro(data.administration.totalPaid)} esatti</span>
          <p>
            Somma del campo ufficiale “{totalPaidField}” per le missioni attribuite a questa
            amministrazione nel rilascio {data.period.label}. {isConsuntivo
              ? "Il consuntivo annuale non viene mescolato con i rilasci mensili."
              : "Il dato mensile è cumulato dal 1° gennaio al mese indicato."}
          </p>
        </div>
        <div className={styles.facts}>
          <div className={styles.fact}>
            <span>Missioni</span>
            <strong>{integer(data.counts.missions)}</strong>
          </div>
          <div className={styles.fact}>
            <span>Categorie economiche</span>
            <strong>{data.counts.economicCategories > 0 ? integer(data.counts.economicCategories) : "Non disponibile"}</strong>
          </div>
          <div className={styles.fact}>
            <span>Dettagli economici</span>
            <strong>{data.counts.economicDetails > 0 ? integer(data.counts.economicDetails) : "Non disponibile"}</strong>
          </div>
          <div className={styles.fact}>
            <span>Collegamento IPA</span>
            <strong>{identity ? "Verificato" : "Non disponibile"}</strong>
          </div>
        </div>
      </section>

      {identity && (
        <div className={`notice ${localStyles.identityNotice}`}>
          <strong>Anagrafica ufficiale collegata</strong>
          <p>
            Il codice e il nome OpenBDAP corrispondono esattamente al Codice IPA {identity.ipaCode}.{" "}
            <Link className="link-arrow" href={`/enti/${encodeURIComponent(identity.ipaCode)}`}>Apri la scheda dell&apos;ente</Link>
          </p>
        </div>
      )}

      {data.warnings.length > 0 && !storedAccount && (
        <div className="notice warning-notice">
          <strong>Un dettaglio della fonte non è disponibile</strong>
          <ul className={localStyles.warningList}>
            {data.warnings.map((warning) => <li key={warning}>{warning}</li>)}
          </ul>
        </div>
      )}

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <div>
            <h2>Per quali funzioni spende</h2>
          </div>
          <p>Le missioni descrivono le finalità principali della spesa pubblica.</p>
        </div>
        <div className={styles.chartGrid}>
          <div className={styles.chartBlock}>
            <div className={styles.chartTitle}>
              <h3>Missioni principali</h3>
              <a className="link-external" href={data.sources.missionAdministration.csvUrl} target="_blank" rel="noreferrer" aria-label="Scarica il CSV RGS delle missioni dell’amministrazione (si apre in una nuova scheda)">CSV</a>
            </div>
            <SpendingBarChart
              data={data.missions}
              ariaLabel={`Missioni di ${data.administration.name} per totale pagato, ${data.period.label}`}
              maxItems={12}
              height={470}
            />
          </div>
          <div className={styles.chartBlock}>
            <div className={styles.chartTitle}>
              <h3>Tipi di spesa</h3>
              {data.sources.administrationEconomic && (
                <a className="link-external" href={data.sources.administrationEconomic.csvUrl} target="_blank" rel="noreferrer" aria-label="Scarica il CSV RGS delle categorie economiche dell’amministrazione (si apre in una nuova scheda)">CSV</a>
              )}
            </div>
            {data.economicCategories.length > 0 ? (
              <SpendingBarChart
                data={data.economicCategories}
                ariaLabel={`Categorie economiche di ${data.administration.name}, ${data.period.label}`}
                maxItems={12}
                height={470}
              />
            ) : (
              <p className={styles.chartCaption}>Il dettaglio economico non è disponibile per questo periodo.</p>
            )}
          </div>
        </div>
      </section>

      {data.economicDetails.length > 0 && (
        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <div><h2>Dettaglio economico</h2></div>
            <p>Le prime voci ordinate per totale pagato nel periodo selezionato.</p>
          </div>
          <div className={`table-scroll ${localStyles.detailTable}`} role="region" aria-label="Dettaglio economico" tabIndex={0}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Voce</th>
                  <th scope="col" className="num">Pagato</th>
                </tr>
              </thead>
              <tbody>
                {data.economicDetails.slice(0, 30).map((item) => (
                  <tr key={`${item.code}:${item.label}`}>
                    <th scope="row">{item.label}<details className="table-details"><summary>Codice nella fonte</summary>{item.code ?? "Non disponibile"}</details></th>
                    <td className="num">{compactEuro(item.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <div><h2>Canali di pagamento</h2></div>
          <p>Le modalità comprese da RGS nel totale pagato. La barra più lunga corrisponde al canale con il totale maggiore.</p>
        </div>
        {data.paymentMethods.length === 0 && (
          <p className={styles.chartCaption}>I canali di pagamento non sono disponibili in questo momento.</p>
        )}
        <div className={styles.methodList}>
          {data.paymentMethods.map((method) => {
            const width = maxPaymentMethod > 0 ? (method.value / maxPaymentMethod) * 100 : 0;
            return (
              <div className={styles.methodRow} key={method.code ?? method.label}>
                <span>{method.label}</span>
                <div className={styles.methodTrack} aria-hidden="true">
                  <i style={{ width: `${width}%` }} />
                </div>
                <strong>{compactEuro(method.value)}</strong>
              </div>
            );
          })}
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <div><h2>Controllo di coerenza</h2></div>
          <p>Confrontiamo i totali dei due file ufficiali senza correggere eventuali differenze.</p>
        </div>
        <div className={styles.qualityGrid}>
          <div className={styles.qualityItem}>
            <span>Totale per missioni</span>
            <strong>{compactEuro(data.consistency.missionTotal)}</strong>
            <small>Valore di riferimento della pagina.</small>
          </div>
          <div className={styles.qualityItem}>
            <span>Totale economico</span>
            <strong>{data.consistency.economicTotal === null ? "non disponibile" : compactEuro(data.consistency.economicTotal)}</strong>
            <small>Somma del file per classificazione economica.</small>
          </div>
          <div className={styles.qualityItem}>
            <span>Differenza</span>
            <strong>{data.consistency.economicDifferencePct === null ? "Non disponibile" : percent(data.consistency.economicDifferencePct, 2)}</strong>
            <small>Scarto percentuale tra i due totali.</small>
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeader}>
          <div><h2>Apri il dato originale</h2></div>
          <p>I file ufficiali RGS usati per costruire questa pagina.</p>
        </div>
        <div className={styles.provenanceList}>
          <SourceRow dataset={data.sources.missionAdministration} />
          {data.sources.administrationEconomic && <SourceRow dataset={data.sources.administrationEconomic} />}
        </div>
      </section>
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
    <main className={`shell ${styles.page}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/">Home</Link><span>→</span>
        <Link href="/stato">Spese dello Stato</Link><span>→</span>
        <span>{data?.administration.name ?? codice}</span>
      </nav>

      {data ? (
        <>
          {staleRead ? (
            <div className="notice" role="status">
              <strong>OpenBDAP non risponde in questo momento.</strong>
              <p>
                Mostriamo i dati RGS letti il {longDate(data.observedAt)}, l&apos;ultima lettura completa.
                Un rilascio più recente comparirà appena OpenBDAP tornerà raggiungibile.
              </p>
            </div>
          ) : null}
          {accountAcquiredAt ? (
            <div className="notice" role="status">
              <strong>OpenBDAP non risponde in questo momento.</strong>
              <p>
                Mostriamo il consuntivo {data.period.year}, dai capitoli del rendiconto RGS acquisiti il {longDate(accountAcquiredAt)}.
                I mesi più recenti, i tipi di spesa e i canali di pagamento torneranno quando OpenBDAP sarà raggiungibile.
              </p>
            </div>
          ) : null}
          <AdministrationDashboard data={data} />
        </>
      ) : (
        <div className={styles.errorState}>
          <h1 className={styles.title}>Spesa dell’amministrazione</h1>
          <strong>Dati non disponibili per questa amministrazione.</strong>
          <p>{errorMessage ?? "La fonte non ha restituito un risultato utilizzabile."}</p>
          <Link className="btn btn-secondary" href="/stato">Torna alle spese dello Stato</Link>
        </div>
      )}
    </main>
  );
}
