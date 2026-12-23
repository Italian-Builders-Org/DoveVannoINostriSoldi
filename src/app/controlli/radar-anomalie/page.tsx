import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import { MedicalDeviceSpendingHistoryChart } from "@/components/charts/medical-device-spending-history-chart";
import { buildControlliRadarAnomalie, type RadarPillar } from "@/lib/controlli-radar-anomalie";
import { getMedicalDeviceSpendingHistory } from "@/lib/medical-device-editorial";
import { pnrrProjectMetadata } from "@/lib/pnrr-projects-index";
import styles from "./radar-anomalie.module.css";

export const metadata = publicPageMetadata({
  path: "/controlli/radar-anomalie",
  title: "Radar anomalie: cosa controllare nei dati",
  description:
    "Quattro filoni di screening su appalti, dispositivi medici, salti di valore e catena PNRR, con numeri da fonti ufficiali e limiti espliciti.",
});

export const dynamic = "force-dynamic";

function SeriesBlock({ pillar }: { pillar: RadarPillar }) {
  if (!pillar.series || pillar.series.length === 0) return null;
  const max = Math.max(...pillar.series.map((p) => p.value), 1);
  return (
    <figure>
      <figcaption className="sr-only">Andamento per {pillar.title}</figcaption>
      <ul className={styles.seriesList}>
        {pillar.series.map((point) => (
          <li key={point.label}>
            <span>{point.label}</span>
            <span className={styles.seriesBar} aria-hidden="true">
              <i style={{ width: `${(100 * point.value) / max}%` }} />
            </span>
            <span>{point.display}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function TableBlock({ pillar }: { pillar: RadarPillar }) {
  if (!pillar.table || pillar.table.rows.length === 0) return null;
  return (
    <div className="table-scroll" role="region" aria-label={pillar.table.caption} tabIndex={0}>
      <table className="table">
        <caption className="sr-only">{pillar.table.caption}</caption>
        <thead>
          <tr>
            {pillar.table.headers.map((h) => (
              <th key={h} scope="col" className={h === pillar.table!.headers[0] ? undefined : "num"}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {pillar.table.rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">
                <Link href={`/appalti/operatori?q=${encodeURIComponent(row.primary.replace(/ \(\d+\)$/, ""))}`} prefetch={false}>
                  {row.primary}
                </Link>
              </th>
              {row.cells.map((cell, index) => (
                <td key={index} className="num">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function ControlliRadarAnomaliePage() {
  const model = await buildControlliRadarAnomalie();
  const deviceHistory = getMedicalDeviceSpendingHistory();

  return (
    <main className={`shell page ${styles.page}`}>
      <div className="page-intro">
        <p className="eyebrow">Cosa controllare · Radar anomalie</p>
        <h1>Indicatori statistici da verificare, non accuse</h1>
        <p>
          Quattro filoni di controllo su dati pubblici italiani già caricati su DVNS: sotto soglia e frazionamento,
          dispositivi medici per ASL, salti di valore e catena PNRR. Ogni blocco mostra numeri reali, limiti e cause
          lecite possibili.
        </p>
        <p className={styles.leadLinks}>
          <Link className="link-arrow" href="/controlli">
            Panoramica controlli
          </Link>
          <Link className="link-arrow" href="/controlli/sintesi">
            Sintesi percorsi
          </Link>
          <Link className="link-arrow" href="/metodologia">
            Metodologia generale
          </Link>
        </p>
      </div>

      <section className="notice scope-notice" aria-labelledby="radar-disclaimer-title">
        <h2 id="radar-disclaimer-title" className="panel-title">
          Come leggere questo radar
        </h2>
        <p>{model.disclaimer}</p>
        <p>{model.reviewedNote}</p>
      </section>

      {!model.available ? (
        <section className="notice" role="alert">
          <h2 className="panel-title">Dati appalti non disponibili</h2>
          <p>
            Gli indicatori in Supabase non sono leggibili in questo momento. Le spiegazioni metodologiche restano valide;
            riprovare più tardi per i numeri.
          </p>
        </section>
      ) : (
        <div className={styles.pillarList}>
          {model.pillars.map((pillar, index) => (
            <article key={pillar.id} className={`panel ${styles.pillar}`} aria-labelledby={`pillar-${pillar.id}`}>
              <header className={styles.pillarHeader}>
                <p className="eyebrow">
                  Filone {index + 1} · {pillar.period}
                </p>
                <h2 id={`pillar-${pillar.id}`} className="panel-title">
                  {pillar.title}
                </h2>
                <p>{pillar.lead}</p>
                <p className={styles.metaRow}>
                  <span>
                    <strong>Limiti:</strong> {pillar.limits}
                  </span>
                </p>
              </header>

              <div className={styles.metricGrid} aria-label={`Numeri principali, ${pillar.title}`}>
                {pillar.metrics.map((metric) => (
                  <div key={metric.label}>
                    <span className={styles.metricLabel}>{metric.label}</span>
                    <span className={styles.metricValue}>{metric.display}</span>
                    {metric.hint ? <span className={styles.metricHint}>{metric.hint}</span> : null}
                  </div>
                ))}
              </div>

              {pillar.id === "dispositivi" ? (
                <MedicalDeviceSpendingHistoryChart data={deviceHistory} />
              ) : (
                <SeriesBlock pillar={pillar} />
              )}

              <TableBlock pillar={pillar} />

              <details className="data-details">
                <summary>Falsi positivi e filtri da tenere a mente</summary>
                <ul className={styles.notes}>
                  {pillar.falsePositiveNotes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </details>

              <p className={styles.linkRow}>
                <Link className="link-arrow" href={pillar.deepenHref}>
                  {pillar.deepenLabel}
                </Link>
                {pillar.extraLinks.map((link) => (
                  <Link key={link.href} className="link-arrow" href={link.href}>
                    {link.label}
                  </Link>
                ))}
              </p>
            </article>
          ))}
        </div>
      )}

      <section className="panel" aria-labelledby="fonti-title">
        <h2 id="fonti-title" className="panel-title">
          Fonti ufficiali collegate
        </h2>
        <ul className={styles.fontiList}>
          {model.fonti.map((fonte) => (
            <li key={fonte.id}>
              <a href={fonte.url} rel="noopener noreferrer">
                {fonte.nome}
              </a>
              {" · "}
              {fonte.periodo}
            </li>
          ))}
          <li>
            <a href="http://www.salute.gov.it/portale/temi/p2_6.jsp?lingua=italiano&amp;id=4521&amp;area=registri" rel="noopener noreferrer">
              Ministero della Salute · dispositivi medici e spesa per ASL
            </a>
            {" · "}
            spesa 2018-2021 nel corpus, BD/RDM settembre 2026
          </li>
          <li>
            <a href="https://www.opencup.gov.it/portale/web/opencup/accesso-agli-open-data" rel="noopener noreferrer">
              OpenCUP · open data progetti
            </a>
            {" · "}
            integrazione prodotto DVNS in corso
          </li>
          <li>
            <a href="https://pnrr.italiadomani.gov.it/open-data/project" rel="noopener noreferrer">
              ItaliaDomani / ReGiS · catalogo PNRR
            </a>
            {" · "}
            snapshot {pnrrProjectMetadata.referenceDate}
          </li>
        </ul>
      </section>

      <section className="panel" aria-labelledby="gaps-title">
        <h2 id="gaps-title" className="panel-title">
          Prossimi passi di integrazione dati
        </h2>
        <ul className={styles.notes}>
          {model.gaps.map((gap) => (
            <li key={gap}>{gap}</li>
          ))}
        </ul>
      </section>
    </main>
  );
}