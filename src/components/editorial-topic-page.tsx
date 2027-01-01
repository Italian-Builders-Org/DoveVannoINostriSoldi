import Link from "next/link";
import dossier from "@/components/dossier/dossier.module.css";
import { Indice, Sezione } from "@/components/dossier/parti";
import { JsonLd } from "@/components/json-ld";
import { SezioneGrafica } from "@/components/tema";
import { integer } from "@/lib/format";
import {
  amountColumnKeys,
  formatIntegratedAmountCell,
} from "@/lib/integrated-dataset-insight-core";
import {
  selectIntegratedDataset,
  type IntegratedDatasetResult,
} from "@/lib/integrated-public-view";
import type { EditorialDatasetPreview, EditorialTopic } from "@/lib/integrated-editorial";
import { editorialSectionHub } from "@/lib/editorial-page-metadata";
import { breadcrumbStructuredData } from "@/lib/page-metadata";
import { sintesiTema } from "@/lib/temi";
import { testoPulito } from "@/lib/temi/base";
import { isTechnicalTableColumn, tableColumnLabel } from "@/lib/integrated-table-presentation";
import styles from "./editorial-topic-page.module.css";

function previewColumns(
  result: IntegratedDatasetResult,
  preferred: EditorialDatasetPreview["columns"],
): readonly Readonly<{ key: string; label: string }>[] {
  const populated = result.dataset.headers.filter((header) =>
    !isTechnicalTableColumn(header) &&
    result.rows.some((row) => row.cells[header] !== null && row.cells[header] !== ""),
  );
  if (!preferred || preferred.length === 0) {
    return populated.slice(0, 5).map((key) => ({ key, label: tableColumnLabel(key) }));
  }
  return preferred
    .filter((column) => result.dataset.headers.includes(column.key) && !isTechnicalTableColumn(column.key))
    .slice(0, 5);
}

function cellValue(value: string | null, amount: boolean): string {
  if (value === null || value.trim() === "" || /^n[.\/]?d\.?$/i.test(value.trim())) return "Non disponibile";
  if (amount) {
    const formatted = formatIntegratedAmountCell(value);
    if (formatted !== null) return formatted;
  }
  return testoPulito(value);
}

function sourceDate(value: string): string {
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(`${value}T00:00:00Z`),
  );
}

export default async function EditorialTopicPage({ topic }: { topic: EditorialTopic }) {
  const topicPath = `/${topic.section}/${topic.slug}` as const;
  const [sintesi, results] = await Promise.all([
    sintesiTema(`${topic.section}/${topic.slug}`),
    Promise.all(topic.datasets.map((dataset) => selectIntegratedDataset({ datasetId: dataset.id, limit: 3 }))),
  ]);
  const hub = editorialSectionHub(topic.section);
  const cercabile = results.findIndex((result) => result.dataset.queryable && result.dataset.publicRows > 0);

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <JsonLd
        data={breadcrumbStructuredData([
          { name: "Home", path: "/" },
          { name: hub.label, path: hub.path },
          { name: topic.title, path: topicPath },
        ])}
      />
      <header className="page-intro">
        <h1>{topic.title}</h1>
        <p>{topic.introduction}</p>
      </header>
      <dl className="stat-strip">
        {sintesi.cifre.map((cifra) => (
          <div key={cifra.nome}>
            <dt>{cifra.nome}</dt>
            <dd>{cifra.valore}</dd>
            {cifra.nota && <span className="stat-note">{cifra.nota}</span>}
          </div>
        ))}
      </dl>
      <Indice voci={[...sintesi.sezioni.map((s) => [s.id, s.breve] as const), ["dati", "Dati e fonti"]]} />

      {sintesi.sezioni.map((sezione) => <SezioneGrafica key={sezione.id} sezione={sezione} />)}

      {topic.featuredExploration ? (
        <Sezione id="approfondire" titolo={topic.featuredExploration.title}>
          <p>{topic.featuredExploration.description}</p>
          <p><Link href={topic.featuredExploration.href} prefetch={false}>Apri la ricerca</Link></p>
        </Sezione>
      ) : null}

      <Sezione id="dati" titolo="Dati e fonti">
        {cercabile >= 0 && (
          <form action={`/dati/${results[cercabile].dataset.id}`} method="get" role="search" className={styles.cerca}>
            <label htmlFor="cerca-righe">Cerca in {integer(results[cercabile].dataset.publicRows)} righe: un ente, un nome, un oggetto</label>
            <div>
              <input className="input" id="cerca-righe" name="q" type="search" maxLength={200} required />
              <button className="btn btn-primary" type="submit">Cerca</button>
            </div>
          </form>
        )}
        <details className={styles.limitsDetails}>
          <summary>Che cosa non dimostra da solo</summary>
          <ul>
            {topic.readingNotes.map((note) => <li key={note}>{note}</li>)}
          </ul>
        </details>
        <h3>Anteprima dei dati</h3>
        {results.map((result, index) => {
          const configured = topic.datasets[index];
          const columns = previewColumns(result, configured.columns);
          const amounts = amountColumnKeys(columns.map((column) => column.key), result.rows);
          const { sourceMetadata } = result.dataset;
          return (
            <details className={styles.dataset} key={result.dataset.id}>
              <summary>
                <span>
                  <strong>{configured.label}</strong>
                  <small>{integer(result.dataset.sourceRows)} {result.dataset.sourceRows === 1 ? "riga" : "righe"}{result.dataset.queryable ? "" : ", non ancora pubblicate"}</small>
                </span>
              </summary>
              <div className={styles.datasetBody}>
                {!result.dataset.queryable && configured.catalogBoundary ? <p>{configured.catalogBoundary}</p> : null}
                <dl className={styles.datasetMetadata}>
                  <div><dt>Chi pubblica</dt><dd>{sourceMetadata.holder}</dd></div>
                  <div><dt>Periodo</dt><dd>{sourceMetadata.referencePeriod ?? "Non indicato"}</dd></div>
                  <div><dt>Ultimo controllo</dt><dd><time dateTime={sourceMetadata.checkedAt}>{sourceDate(sourceMetadata.checkedAt)}</time></dd></div>
                </dl>
                {result.rows.length > 0 && columns.length > 0 ? (
                  <div className={`table-scroll ${styles.tableWrap}`} role="region" aria-label={`Prime righe: ${configured.label}`} tabIndex={0}>
                    <table className="table">
                      <thead>
                        <tr>
                          {columns.map((column) => <th scope="col" key={column.key} className={amounts.has(column.key) ? "num" : undefined}>{column.label}</th>)}
                          <th scope="col">Fonte</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.rows.map((row) => {
                          const fonte = row.sourceUrls[0] ?? sourceMetadata.canonicalUrls[0];
                          return (
                            <tr key={row.id}>
                              {columns.map((column) => <td key={column.key} className={amounts.has(column.key) ? "num" : undefined}>{cellValue(row.cells[column.key], amounts.has(column.key))}</td>)}
                              <td>{fonte ? <a href={fonte} target="_blank" rel="noreferrer">Apri fonte</a> : "URL non disponibile"}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : null}
                <p><Link prefetch={false} href={`/dati/${result.dataset.id}`}>{result.dataset.queryable ? "Vedi tutte le righe" : "Fonte e copertura"}</Link></p>
              </div>
            </details>
          );
        })}
        <p className={dossier.nota}>
          I dati vengono dai siti e dai file pubblicati dagli enti. <Link href="/fonti/copertura" prefetch={false}>Come li abbiamo raccolti</Link>.
        </p>
      </Sezione>
    </main>
  );
}
