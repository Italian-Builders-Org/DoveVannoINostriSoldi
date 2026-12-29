import Link from "next/link";
import { integer } from "@/lib/format";
import { getEditorialTopics, type EditorialTopic } from "@/lib/integrated-editorial";
import { getIntegratedDataOverview } from "@/lib/integrated-public-view";
import styles from "./integrated-domain-hub.module.css";

const DOMAIN_LABELS: Record<string, string> = {
  appointments: "Incarichi nominativi",
  procurement: "Appalti e fornitori",
  consultancies: "Consulenze e incarichi",
  personnel: "Personale e organi",
  operations: "Spese operative",
  transparency: "Trasparenza",
  oversight: "Controlli e atti",
  benchmarks: "Confronti",
  evidence: "Segnalazioni",
  sources: "Indici delle fonti",
  entities: "Enti",
  "state-accounts": "Conti dello Stato",
  projects: "Progetti",
  "candidate-batches": "Casi da verificare",
};

const EVIDENCE_LABELS: Record<string, string> = {
  "documented-fact": "Fatto documentato",
  "missing-data": "Dato mancante",
  "verified-difference": "Scostamento verificato",
  "needs-explanation": "Richiede una spiegazione",
  "official-finding": "Accertamento ufficiale",
};

function publicationLabel(publication: string): string {
  if (publication === "rows") return "Righe consultabili";
  if (publication === "source-index") return "Indice consultabile";
  if (publication === "catalog-only") return "Solo catalogo";
  return "Materiale derivato";
}

type RelatedView = Readonly<{
  href: string;
  title: string;
  summary: string;
  metric: string;
}>;

type IntegratedDomainHubProps = Readonly<{
  title: string;
  introduction: string;
  domains: readonly string[];
  editorialSection: EditorialTopic["section"];
  interpretation: string;
  related?: readonly RelatedView[];
}>;

export default async function IntegratedDomainHub({
  title,
  introduction,
  domains,
  editorialSection,
  interpretation,
  related = [],
}: IntegratedDomainHubProps) {
  const overview = await getIntegratedDataOverview();
  const selected = overview.datasets.filter((dataset) => domains.includes(dataset.domain));
  const publicRows = selected.reduce((sum, dataset) => sum + dataset.publicRows, 0);
  const sourceRows = selected.reduce((sum, dataset) => sum + dataset.sourceRows, 0);
  const queryable = selected.filter((dataset) => dataset.queryable).length;
  const topics = getEditorialTopics(editorialSection);

  return (
    <main className={`shell page ${styles.page}`}>
      <header className={styles.intro}>
        <h1>{title}</h1>
        <p>{introduction}</p>
      </header>

      <section className="stat-strip stat-overview" aria-label={`Copertura: ${title}`}>
        <div>
          <span className="stat-label">Raccolte di dati</span>
          <span className="stat-value">{integer(selected.length)}</span>
        </div>
        <div>
          <span className="stat-label">Consultabili sul sito</span>
          <span className="stat-value">{integer(queryable)}</span>
        </div>
        <div>
          <span className="stat-label">Righe nei file originali</span>
          <span className="stat-value">{integer(sourceRows)}</span>
        </div>
        <div>
          <span className="stat-label">Righe consultabili</span>
          <span className="stat-value">{integer(publicRows)}</span>
        </div>
      </section>

      <aside className="notice">
        <p>{interpretation}</p>
      </aside>

      <section className={styles.explore} aria-labelledby="argomenti">
        <div className={styles.sectionHeading}>
          <h2 id="argomenti">Argomenti</h2>
        </div>
        <div className={styles.features}>
          {topics.map((topic) => (
            <article className={styles.feature} key={topic.slug}>
              <div className={styles.featureMetric}>
                <strong>{topic.primaryMetric}</strong>
                <span>{topic.primaryLabel}</span>
              </div>
              <div className={styles.featureCopy}>
                <div className={styles.featureTitle}>
                  <h3><Link href={`/${topic.section}/${topic.slug}`}>{topic.title}</Link></h3>
                </div>
                <p>{topic.hubSummary}</p>
                <ul>
                  {topic.facts.slice(0, 2).map((fact) => (
                    <li key={`${topic.slug}-${fact.label}`}>
                      <strong>{fact.value}</strong> {fact.label.toLocaleLowerCase("it-IT")}
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
          {related.map((view) => (
            <article className={styles.feature} key={view.href}>
              <div className={styles.featureMetric}>
                <strong>{view.metric}</strong>
              </div>
              <div className={styles.featureCopy}>
                <div className={styles.featureTitle}><h3><Link href={view.href}>{view.title}</Link></h3></div>
                <p>{view.summary}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <details className={styles.register}>
        <summary>
          <span>
            <strong>Tutte le raccolte di dati ({integer(selected.length)})</strong>
            <small>Righe, fonti e limiti di ciascuna</small>
          </span>
        </summary>
        <div
          className={`table-scroll ${styles.tableWrap}`}
          role="region"
          aria-label={`Raccolte di dati: ${title}`}
          tabIndex={0}
        >
          <table className="table">
            <caption className={styles.visuallyHidden}>Raccolte di dati: {title}</caption>
            <thead>
              <tr>
                <th scope="col">Raccolta</th>
                <th scope="col">Area</th>
                <th scope="col">Stato</th>
                <th scope="col" className="num">Righe</th>
                <th scope="col">Evidenza</th>
                <th scope="col">Apri</th>
              </tr>
            </thead>
            <tbody>
              {selected.map((dataset) => (
                <tr key={dataset.id}>
                  <th scope="row">{dataset.title}</th>
                  <td>{DOMAIN_LABELS[dataset.domain] ?? dataset.domain}</td>
                  <td>{publicationLabel(dataset.publication)}</td>
                  <td className="num">{integer(dataset.sourceRows)}</td>
                  <td>{EVIDENCE_LABELS[dataset.evidenceLabel] ?? dataset.evidenceLabel}</td>
                  <td><Link href={`/dati/${dataset.id}`}>Dati e fonti</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <section className={`panel ${styles.more}`}>
        <h2 className="panel-title">Catalogo completo</h2>
        <p>Le {integer(overview.totals.datasets)} raccolte di dati del sito, con fonti e copertura.</p>
        <div>
          <Link href="/dati">Tutti i dati</Link>
          <Link href="/fonti/copertura">Copertura completa</Link>
          <Link href="/fonti/catalogo">Catalogo delle fonti</Link>
        </div>
      </section>
    </main>
  );
}
