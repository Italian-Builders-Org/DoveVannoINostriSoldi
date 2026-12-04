import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  findReport,
  formatChange,
  formatIndicator,
  REPORT_ID,
  type MobilityHighlight,
  type MobilityReport,
  type MobilityReportsSnapshot,
} from "@/lib/rapporti-mobilita";
import { loadMobilityReports, MobilityReportsUnavailableError } from "@/lib/rapporti-mobilita-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "./rapporto.module.css";

// One verified snapshot per instance, read at request time from dvns_snapshots.
// The segment accepts only the ids in the snapshot (one per city and edition).
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ rapporto: string }> };

const date = (iso: string) => iso.split("-").reverse().join("/");
const pdfPage = (report: MobilityReport, page: number) => `${report.pdf.url}#page=${page}`;

async function snapshotOrNull(): Promise<MobilityReportsSnapshot | null> {
  try {
    return await loadMobilityReports();
  } catch (error) {
    if (error instanceof MobilityReportsUnavailableError) return null;
    throw error;
  }
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { rapporto } = await params;
  if (!REPORT_ID.test(rapporto)) return { title: "Rapporto non trovato" };
  const data = await snapshotOrNull();
  const report = data ? findReport(data, rapporto) : undefined;
  if (!report) return { title: "Rapporti sulla mobilità" };
  const title = `${report.title}: i numeri del rapporto ufficiale`;
  const description = `Gli indicatori principali del ${report.title} (dati ${report.dataYear}) di ${report.publisher}, con la pagina del PDF ufficiale da cui viene ogni numero.`;
  const url = `${PUBLIC_SITE_URL}/mobilita/rapporti/${report.id}`;
  return { title, description, alternates: { canonical: url }, openGraph: { type: "article", title, description, url, locale: "it_IT" } };
}

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <p className="eyebrow">Mobilità · Rapporti ufficiali</p>
        <h1>Rapporti sulla mobilità</h1>
        <p>Dati temporaneamente non disponibili: senza lo snapshot verificato non mostriamo numeri.</p>
      </div>
    </main>
  );
}

function Highlight({ item, report }: { item: MobilityHighlight; report: MobilityReport }) {
  return (
    <div data-highlight={item.id}>
      <dt>{item.label}</dt>
      {/* The value as printed in the quoted sentence, sign and unit included. */}
      <dd>{item.valueText}</dd>
      <dd>
        <blockquote className={styles.quote}>«{item.quote}»</blockquote>{" "}
        <a href={pdfPage(report, item.page)} target="_blank" rel="noreferrer">pagina {item.page} del PDF</a>
      </dd>
    </div>
  );
}

export default async function MobilityReportPage({ params }: Params) {
  const { rapporto } = await params;
  if (!REPORT_ID.test(rapporto)) notFound();
  const data = await snapshotOrNull();
  if (!data) return <Unavailable />;
  const report = findReport(data, rapporto);
  if (!report) notFound();

  const summary = report.highlights.filter((h) => h.group === "sintesi");
  const gender = report.highlights.filter((h) => h.group === "genere");
  const rows = report.tables.flatMap((t) => t.rows);
  const deaths = rows.find((r) => r.id === "n-morti-totali");
  const deathsTable = report.tables.find((t) => t.rows.some((r) => r.id === "n-morti-totali"));
  const mismatches = rows.filter((r) => !r.changeConsistent);
  const hasTables = (id: string) => report.tables.some((t) => t.section === id);
  const withoutTables = report.sections.filter((s) => !hasTables(s.id));

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/mobilita">Mobilità</Link> <span aria-hidden="true">/</span> <span>{report.title}</span>
      </nav>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Mobilità · Rapporto ufficiale · {report.city} · dati {report.dataYear}</p>
        <h1>{report.title}</h1>
        <p className={styles.dek}>
          Il rapporto annuale di {report.publisher}, giunto alla {report.editionNumber}ª edizione, racconta come si muove {report.city}{" "}
          nel {report.dataYear}. Qui trovi i suoi indicatori principali, ciascuno con la pagina del PDF ufficiale da cui viene.
        </p>
        <ul className={styles.meta}>
          <li>Pubblicato il {date(report.publishedAt)}</li>
          <li>Aggiornato il {date(report.updatedAt)}</li>
          <li>{report.pdf.pages} pagine</li>
        </ul>
        <div className={styles.actions}>
          <a href={report.pdf.url} target="_blank" rel="noreferrer">Apri il PDF ufficiale</a>
          <a href={report.pageUrl} target="_blank" rel="noreferrer">Pagina di presentazione del rapporto</a>
        </div>
        <div className={styles.warning} role="note">
          <p>
            Questa è una lettura editoriale del rapporto ufficiale e non lo sostituisce: grafici, mappe e commenti sono solo nel PDF. {report.rights}
          </p>
        </div>
      </header>

      <section className={styles.section} aria-labelledby="sintesi">
        <p className={styles.eyebrow}>In sintesi</p>
        <h2 id="sintesi">Cosa dice il rapporto sul {report.dataYear}</h2>
        <p className={styles.prose}>Le frasi sono citate testualmente dall&apos;introduzione del rapporto.</p>
        <dl className={styles.stats}>
          {summary.map((item) => <Highlight key={item.id} item={item} report={report} />)}
          {deaths && deathsTable ? (
            <div data-highlight="morti">
              <dt>Morti in incidenti stradali a {report.city}</dt>
              <dd>{formatIndicator(deaths.current, deaths.decimals.current)}</dd>
              <dd>
                {formatChange(deaths.publishedChangePct, deaths.decimals.change)} rispetto ai {formatIndicator(deaths.previous, deaths.decimals.previous)} del{" "}
                {deathsTable.baseYear}. Fonte ISTAT nella tabella del rapporto,{" "}
                <a href={pdfPage(report, deathsTable.pdfPage)} target="_blank" rel="noreferrer">pagina {deathsTable.pdfPage} del PDF</a>
              </dd>
            </div>
          ) : null}
        </dl>
      </section>

      {gender.length ? (
        <section className={styles.section} aria-labelledby="genere">
          <p className={styles.eyebrow}>Focus</p>
          <h2 id="genere">Come si muovono donne e uomini</h2>
          <p className={styles.prose}>
            Il rapporto dedica un focus alle differenze di genere, dall&apos;indagine sugli spostamenti e dai dati sugli incidenti.
          </p>
          <dl className={styles.stats}>
            {gender.map((item) => <Highlight key={item.id} item={item} report={report} />)}
          </dl>
        </section>
      ) : null}

      <section className={styles.section} aria-labelledby="sezioni">
        <p className={styles.eyebrow}>Indice</p>
        <h2 id="sezioni">Le {report.sections.length} sezioni del rapporto</h2>
        <ol className={styles.toc}>
          {report.sections.map((section) => (
            <li key={section.id}>
              <a href={hasTables(section.id) ? `#sezione-${section.id}` : pdfPage(report, section.anchorPage)}
                {...(hasTables(section.id) ? {} : { target: "_blank", rel: "noreferrer" })}>
                <span>{section.id}</span> {section.title}
              </a>
            </li>
          ))}
        </ol>
        {withoutTables.length ? (
          <p className={styles.note}>
            {withoutTables.map((s) => `${s.title} (dalla pagina ${s.anchorPage})`).join(", ")}: senza una tabella riassuntiva nel rapporto,
            il collegamento apre direttamente il PDF.
          </p>
        ) : null}
      </section>

      {report.sections.filter((section) => hasTables(section.id)).map((section) => (
        <section key={section.id} id={`sezione-${section.id}`} className={styles.section} aria-labelledby={`titolo-${section.id}`}>
          <p className={styles.eyebrow}>Sezione {section.id}</p>
          <h2 id={`titolo-${section.id}`}>{section.title}</h2>
          {report.tables.filter((t) => t.section === section.id).map((table) => (
            <div key={table.id}>
              <h3>{table.title}</h3>
              <div className={styles.tableScroll} tabIndex={0} role="region" aria-label={`${table.title}, tabella scorrevole`}>
                <table className={styles.table}>
                  <caption>
                    Il confronto tra il {table.baseYear} e il {table.currentYear}, come pubblicato a{" "}
                    <a href={pdfPage(report, table.pdfPage)} target="_blank" rel="noreferrer">pagina {table.pdfPage} del PDF</a>
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Indicatore</th>
                      <th scope="col" className={styles.num}>{table.currentYear}</th>
                      <th scope="col" className={styles.num}>{table.baseYear}</th>
                      <th scope="col" className={styles.num}>Variazione</th>
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((row) => (
                      <tr key={row.id} data-row={row.id} data-consistent={row.changeConsistent ? "true" : "false"}>
                        <th scope="row">{row.label}</th>
                        <td className={styles.num}>{formatIndicator(row.current, row.decimals.current)}</td>
                        <td className={styles.num}>{formatIndicator(row.previous, row.decimals.previous)}</td>
                        <td className={styles.num}>
                          {formatChange(row.publishedChangePct, row.decimals.change)}
                          {row.changeConsistent ? null : (
                            <span className={styles.flag}>dai valori: {formatChange(row.computedChangePct, 1)}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {table.note ? <p className={styles.note}>Nota del rapporto: {table.note}</p> : null}
            </div>
          ))}
        </section>
      ))}

      <section className={styles.section} aria-labelledby="metodo">
        <p className={styles.eyebrow}>Metodo</p>
        <h2 id="metodo">Come abbiamo letto il rapporto</h2>
        <ul className={styles.prose}>
          <li>
            Il PDF è bloccato con la sua impronta SHA-256 ({report.pdf.sha256.slice(0, 12)}…): se il file pubblicato cambia, il nostro
            aggiornamento si ferma invece di mostrare numeri diversi.
          </li>
          <li>Ogni riga delle tabelle e ogni frase citata viene cercata nel testo della pagina indicata: se non c&apos;è, non la pubblichiamo.</li>
          <li>
            La colonna Variazione riporta il valore stampato nel rapporto. La ricalcoliamo dai due valori tenendo conto degli arrotondamenti:
            {mismatches.length
              ? ` in ${mismatches.length} righe il valore stampato non è compatibile con i numeri della tabella e mostriamo sotto anche quello ricalcolato.`
              : " in tutte le righe il valore stampato è compatibile con i numeri della tabella."}
          </li>
          <li>Le righe con l&apos;asterisco rimandano alla nota della stessa tabella nel rapporto.</li>
        </ul>
      </section>

      <section className={styles.section} aria-labelledby="fonti">
        <p className={styles.eyebrow}>Fonti</p>
        <h2 id="fonti">Fonti</h2>
        <ol className={styles.sources}>
          {data.sources.map((source) => (
            <li key={source.id}>
              <a href={source.url} target="_blank" rel="noreferrer">{source.label}</a>, {source.owner}. {source.license}.
            </li>
          ))}
        </ol>
        <p className={styles.note}>Snapshot {data.version}, verificato il {date(data.observedAt)}.</p>
      </section>
    </main>
  );
}
