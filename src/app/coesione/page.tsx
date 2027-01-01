import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import { BarreSoldi, Legenda } from "@/components/barre-soldi";
import dossier from "@/components/dossier/dossier.module.css";
import { importo } from "@/components/dossier/formato";
import { BarreCifre } from "@/components/grafici-cifre";
import { CohesionHistoryChart } from "@/components/charts/cohesion-history-chart";
import { compactEuro, exactEuro, integer, longDate, percent } from "@/lib/format";
import {
  deriveOpenCoesioneDimension,
  openCoesionePaymentCostRatio,
  openCoesioneSnapshot as snapshot,
  type OpenCoesioneDimensionMetrics,
} from "@/lib/opencoesione-snapshot";
import { pnrrChildcareMeta } from "@/lib/pnrr-childcare-snapshot";
import styles from "./coesione.module.css";

export const metadata = publicPageMetadata({
  path: "/coesione",
  title: "Fondi e progetti",
  description:
    "Costo previsto, pagamenti e progetti delle politiche di coesione in Italia, per tema, natura e stato, con la serie storica OpenCoesione.",
});

/** The snapshot keeps money in cents; every figure on the page starts here. */
function euros(cents: number): number {
  return cents / 100;
}

function share(paid: number, cost: number): number {
  return cost > 0 ? (paid / cost) * 100 : 0;
}

function DimensionTable({
  items,
  label,
}: {
  items: OpenCoesioneDimensionMetrics[];
  label: "tema" | "natura";
}) {
  const heading = label === "tema" ? "Tema" : "Natura della spesa";
  return (
    <div
      className="table-scroll"
      role="region"
      aria-label={`Costo pubblico dei progetti OpenCoesione per ${label}`}
      tabIndex={0}
    >
      <table className="table">
        <thead>
          <tr>
            <th scope="col">{heading}</th>
            <th scope="col" className="num">Costo previsto</th>
            <th scope="col" className="num">Quota del totale</th>
            <th scope="col" className="num">Pagato</th>
            <th scope="col" className="num">Pagato sul costo</th>
            <th scope="col" className="num">Media per progetto</th>
            <th scope="col" className="num">Progetti</th>
            <th scope="col">Fonte</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.slug}>
              <th scope="row">{item.label}</th>
              <td className="num">{compactEuro(euros(item.publicCostCents))}</td>
              <td className="num">{percent(item.publicCostShare * 100)}</td>
              <td className="num">{compactEuro(euros(item.paymentsCents))}</td>
              <td className="num">{percent(item.paymentCostRatio * 100)}</td>
              <td className="num">
                {item.averagePublicCostCents === null
                  ? "Non disponibile"
                  : compactEuro(euros(item.averagePublicCostCents))}
              </td>
              <td className="num">{integer(item.projects)}</td>
              <td>
                {item.sourceUrl ? (
                  <a className="link-external"
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Dettaglio OpenCoesione per ${item.label}, si apre in una nuova scheda`}
                  >
                    Dettaglio
                  </a>
                ) : (
                  "Non disponibile"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DimensionSection({ title, items, label }: {
  title: string;
  items: OpenCoesioneDimensionMetrics[];
  label: "tema" | "natura";
}) {
  return (
    <section>
      <h2>{title}</h2>
      <Legenda resto="Previsto, ancora da pagare" />
      <BarreSoldi
        etichetta={`Costo previsto e pagato per ${label}`}
        voci={items.map((item) => ({
          id: item.slug,
          nome: item.label === "Non disponibile" ? "Non indicato dalla fonte" : item.label,
          finanziato: item.publicCostCents,
          pagato: item.paymentsCents,
          nota: `${integer(item.projects)} progetti`,
        }))}
      />
      <details className="data-details">
        <summary>Tutti i valori per {label}</summary>
        <DimensionTable items={items} label={label} />
      </details>
    </section>
  );
}

/** A signed euro delta, so "we reconciled and it matched" is visible as 0 €. */
function reconciliationLabel(cents: number): string {
  if (cents === 0) return "0 €";
  return `${cents > 0 ? "+" : "−"}${exactEuro(Math.abs(euros(cents)))}`;
}

export default function CohesionPage() {
  const ratio = openCoesionePaymentCostRatio * 100;

  const themes = snapshot.themes
    .map((item) => deriveOpenCoesioneDimension(item, snapshot.totals.publicCostCents))
    .sort((left, right) => right.publicCostCents - left.publicCostCents);
  const natures = snapshot.natures
    .map((item) => deriveOpenCoesioneDimension(item, snapshot.totals.publicCostCents))
    .sort((left, right) => right.publicCostCents - left.publicCostCents);
  const statuses = snapshot.statuses
    .map((item) => deriveOpenCoesioneDimension(item, snapshot.totals.publicCostCents))
    .sort((left, right) => right.projects - left.projects);

  const themesByShare = [...themes]
    .map((theme) => ({
      ...theme,
      paidShare: share(theme.paymentsCents, theme.publicCostCents),
    }))
    .sort((left, right) => right.paidShare - left.paidShare);

  /* The full series starts in 1990; the table only shows the recent years,
     where the numbers actually move. */

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <div className="page-intro">
        <h1>Fondi e progetti finanziati</h1>
        <p>
          {integer(snapshot.totals.projects)} progetti seguiti da OpenCoesione dal 1990 a oggi.
          Dati al {longDate(`${snapshot.referenceDate}T00:00:00Z`)}, controllati il{" "}
          {longDate(snapshot.source.observedAt)}.
        </p>
      </div>

      <div className="stat-strip stat-overview">
        <div>
          <span className="stat-label">Costo previsto</span>
          <span className="stat-value">{compactEuro(euros(snapshot.totals.publicCostCents))}</span>
          <span className="stat-note">
            di cui {compactEuro(euros(snapshot.totals.cohesionPublicCostCents))} da fondi di
            coesione
          </span>
        </div>
        <div>
          <span className="stat-label">Già pagati</span>
          <span className="stat-value">{compactEuro(euros(snapshot.totals.paymentsCents))}</span>
          <span className="stat-note">
            di cui {compactEuro(euros(snapshot.totals.cohesionPaymentsCents))} da fondi di coesione
          </span>
        </div>
        <div>
          <span className="stat-label">Pagato sul costo previsto</span>
          <span className={`stat-value ${styles.paymentRatio}`}>
            {ratio >= 0 && ratio <= 100 && (
              <svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32" fill="none" strokeWidth="5">
                <circle cx="16" cy="16" r="13" stroke="var(--color-neutral-300)" />
                <circle cx="16" cy="16" r="13" stroke="var(--chart-data-primary)"
                  pathLength="100" strokeDasharray={`${ratio} 100`} transform="rotate(-90 16 16)" />
              </svg>
            )}
            {percent(ratio)}
          </span>
          <span className="stat-note">non è l’avanzamento dei lavori</span>
        </div>
        <div>
          <span className="stat-label">Progetti seguiti</span>
          <span className="stat-value">{integer(snapshot.totals.projects)}</span>
          <span className="stat-note">dal 1990 a oggi</span>
        </div>
      </div>

      <section className={styles.tracePanel}>
        <div>
          <span>Approfondimento · Asili PNRR</span>
          <h2>Dai fondi per gli asili alle gare</h2>
          <p>
            {integer(pnrrChildcareMeta.coverage.uniqueProjects)} codici progetto (CUP) per asili e prima infanzia,
            con localizzazioni, finanziamenti, {integer(pnrrChildcareMeta.coverage.tenderRows)} gare
            e aggiudicatari collegati.
          </p>
        </div>
        <div className={styles.traceAction}>
          <strong>{compactEuro(pnrrChildcareMeta.totals.pnrrFundingCents / 100)}</strong>
          <span>finanziamento PNRR registrato</span>
          <Link className="btn btn-primary link-arrow" href="/coesione/asili">Apri Traccia PNRR</Link>
          <Link className="btn btn-secondary link-arrow" href="/pnrr">Tutti i progetti PNRR</Link>
        </div>
      </section>

      <section className={styles.tracePanel}>
        <div>
          <span>Logistica mercati · MASAF</span>
          <h2>Mercati agroalimentari all&apos;ingrosso</h2>
          <p>
            I progetti del PNRR per rinnovare i mercati: graduatoria ufficiale, contributi chiesti e concessi,
            e a che punto sono.
          </p>
        </div>
        <div className={styles.traceAction}>
          <strong>36 progetti</strong>
          <span>nella graduatoria definitiva</span>
          <Link className="btn btn-primary link-arrow" href="/coesione/logistica-mercati">Apri logistica mercati</Link>
          <Link className="btn btn-secondary link-arrow" href="/opere">Opere pubbliche</Link>
        </div>
      </section>

      <div className={`${styles.tables} ${styles.dimensionTables}`}>
        <DimensionSection title="Dove vanno questi soldi" items={themes} label="tema" />
        <DimensionSection title="Come vengono spesi" items={natures} label="natura" />
      </div>

      <section className="panel">
        <h2 className="panel-title">A che punto sono i progetti</h2>
        <BarreCifre
          larghe
          etichetta="Numero di progetti per stato"
          righe={statuses.map((status) => ({
            id: status.slug,
            nome: status.label,
            valore: status.projects,
            cifra: integer(status.projects),
            nota: `${importo(status.publicCostCents)}, pagati al ${percent(status.paymentCostRatio * 100)}`,
          }))}
        />
        <p className={styles.note}>
          Le barre contano i progetti. Accanto, il costo previsto e quanta parte risulta pagata: può superare il 100% quando un
          progetto è costato più del previsto.
        </p>
      </section>

      <div className={`${styles.tables} ${styles.historyTables}`}>
        <section className="panel">
          <h2 className="panel-title">Anno per anno</h2>
          <CohesionHistoryChart data={snapshot.annualSeries} />
        </section>

        <section className="panel">
          <h2 className="panel-title">Quale tema ha pagato di più, in proporzione</h2>
          <ul className={styles.shareList}>
            {themesByShare.map((theme) => (
              <li key={theme.slug}>
                <span>{theme.label}</span>
                <i aria-hidden="true">
                  <b style={{ width: `${Math.min(theme.paidShare, 100)}%` }} />
                </i>
                <b>{percent(theme.paidShare)}</b>
              </li>
            ))}
          </ul>
          <p className={styles.note}>
            Un tema con molti cantieri lunghi paga più tardi: la quota non dice se i lavori vanno bene o male.
          </p>
        </section>
      </div>

      <details className="data-details">
        <summary>Fonti, metodo e verifica</summary>
      <div className="notice">
        <strong>Come leggere questi numeri</strong>
        <p>
          La quota confronta ogni tema con il costo pubblico nazionale. “Pagato sul costo” è soldi
          usciti diviso costo previsto.
        </p>
      </div>

      <div className="notice">
        <strong>Come leggere «pagato»</strong>
        <p>
          “Pagato” significa che i soldi sono usciti. {snapshot.methodology.territorialWarning}
        </p>
      </div>

      <section className="panel">
        <h2 className="panel-title">Fonte e verifica</h2>
        <dl className={styles.sourceGrid}>
          <div>
            <dt>Fonte</dt>
            <dd>{snapshot.source.owner}</dd>
          </div>
          <div>
            <dt>Dataset</dt>
            <dd>{snapshot.source.dataset}</dd>
          </div>
          <div>
            <dt>Licenza</dt>
            <dd>{snapshot.source.license}</dd>
          </div>
          <div>
            <dt>Cadenza dichiarata</dt>
            <dd>{snapshot.source.declaredCadence}</dd>
          </div>
          <div>
            <dt>Controllo automatico</dt>
            <dd>{snapshot.source.platformCheckCadence}</dd>
          </div>
          <div>
            <dt>Ultimo controllo</dt>
            <dd>{longDate(snapshot.source.observedAt)}</dd>
          </div>
        </dl>
        <p className={styles.note}>
          Ricontiamo ogni raggruppamento contro il totale nazionale: differenza sugli stati{" "}
          {reconciliationLabel(snapshot.reconciliation.statuses.publicCostDeltaCents)}, sui temi{" "}
          {reconciliationLabel(snapshot.reconciliation.themes.publicCostDeltaCents)}, sulle nature{" "}
          {reconciliationLabel(snapshot.reconciliation.natures.publicCostDeltaCents)}. La fonte
          arrotonda all&apos;euro: accettiamo al massimo due euro di scarto e nessuna differenza nel
          numero dei progetti.
        </p>
        <div className={styles.actions}>
          <a
            className="btn btn-secondary link-external"
            href={snapshot.source.endpoint}
            target="_blank"
            rel="noreferrer"
          >
            API OpenCoesione
          </a>
          <Link className="btn btn-secondary" href="/api/coesione">
            Dati pronti per altre applicazioni
          </Link>
          <Link className="btn btn-secondary" href="/fonti">
            Registro delle fonti
          </Link>
          <Link className="btn btn-secondary" href="/metodologia">
            Metodologia
          </Link>
        </div>
      </section>
      </details>
    </main>
  );
}
