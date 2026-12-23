import type { DvnsLawGlobalStats } from "@/lib/dvns-law-versioning";

import styles from "../dvns-law.module.css";
import { integer } from "../shared";

function BarChart({
  id,
  title,
  hint,
  rows,
  labelKey,
  valueKey,
}: {
  id: string;
  title: string;
  hint: string;
  rows: ReadonlyArray<Record<string, string | number>>;
  labelKey: string;
  valueKey: string;
}) {
  const max = Math.max(...rows.map((r) => Number(r[valueKey]) || 0), 1);
  return (
    <figure className={styles.chart} aria-labelledby={id}>
      <figcaption>
        <strong id={id}>{title}</strong>
        <span>{hint}</span>
      </figcaption>
      <ol className={styles.kinds}>
        {rows.map((row) => {
          const value = Number(row[valueKey]) || 0;
          const label = String(row[labelKey]);
          return (
            <li key={label}>
              <span className={styles.kindLabel}>{label}</span>
              <span className={styles.kindPlot}>
                <span className={styles.stack} style={{ width: `${Math.max((value / max) * 82, value ? 0.8 : 0)}%` }}>
                  <span className={`${styles.segment} ${styles.toneState}`} style={{ flexGrow: 1 }} />
                </span>
                <b>{integer.format(value)}</b>
              </span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}

function RankingTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: { key: string; label: string; numeric?: boolean }[];
  rows: ReadonlyArray<Record<string, string | number | null>>;
}) {
  return (
    <div className={styles.tableScroll} role="region" aria-label={caption} tabIndex={0}>
      <table className={`${styles.table} ${styles.richiami}`}>
        <thead>
          <tr>
            <th scope="col" className={styles.num}>
              #
            </th>
            {columns.map((col) => (
              <th key={col.key} scope="col" className={col.numeric ? styles.num : undefined}>
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={String(row.codice ?? index)}>
              <td className={styles.num}>{integer.format(index + 1)}</td>
              {columns.map((col) => {
                const raw = row[col.key];
                const content =
                  col.numeric && typeof raw === "number"
                    ? integer.format(raw)
                    : raw === null || raw === undefined || raw === ""
                      ? "n.d."
                      : String(raw);
                if (col.key === "titolo") {
                  return (
                    <th key={col.key} scope="row">
                      {content}
                      {row.codice ? <small>{String(row.codice)}</small> : null}
                    </th>
                  );
                }
                return (
                  <td key={col.key} className={col.numeric ? styles.num : undefined}>
                    {content}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const REPEALED_LABELS: Record<string, string> = {
  "": "In vigore (nessuna abrogazione indicata)",
  testo: "Abrogazione di testo",
  elenco: "Abrogazione da elenco",
};

export function NormativaGlobalStats({ stats }: { stats: DvnsLawGlobalStats }) {
  const topTipo = stats.by_tipo.slice(0, 10);
  const decades = [...stats.by_decade].sort((a, b) => a.decade.localeCompare(b.decade));
  const repealedRows = Object.entries(stats.repealed_breakdown).map(([key, acts]) => ({
    label: REPEALED_LABELS[key] ?? (key || "Altro"),
    acts,
  }));

  return (
    <section id="panoramica" className={styles.section}>
      <p className={styles.eyebrow}>Panoramica sul corpus</p>
      <h2>Classifiche e distribuzioni su tutti gli atti</h2>
      <p className={styles.prose}>
        Le tabelle e i grafici seguenti usano l&apos;intero archivio di Normattiva nel perimetro del progetto, non solo le 46 leggi
        dell&apos;esploratore.
      </p>

      <ol
        className={styles.cols}
        style={{ gridTemplateColumns: `repeat(${Math.min(decades.length, 12)}, minmax(0, 1fr))` }}
      >
        {decades.map((row) => {
          const max = Math.max(...decades.map((d) => d.acts));
          const height = Math.max((row.acts / max) * 100, 2);
          return (
            <li key={row.decade}>
              <DecadeCol row={row} height={height} />
            </li>
          );
        })}
      </ol>
      <p className={styles.axisNote}>Distribuzione degli atti per decennio di pubblicazione in Gazzetta Ufficiale.</p>

      <BarChart
        id="tipo-chart"
        title="Atti per tipo (prime dieci categorie)"
        hint="Conteggio su tutto il corpus"
        rows={topTipo as unknown as Record<string, string | number>[]}
        labelKey="tipo"
        valueKey="acts"
      />

      <BarChart
        id="repealed-chart"
        title="Stato abrogazioni"
        hint="Quanti atti risultano abrogati o ancora in vigore nel corpus"
        rows={repealedRows as unknown as Record<string, string | number>[]}
        labelKey="label"
        valueKey="acts"
      />

      <h3 className={styles.richiamiTitle}>Leggi più riscritte d&apos;Italia</h3>
      <RankingTable
        caption="Leggi più riscritte"
        columns={[
          { key: "titolo", label: "Atto" },
          { key: "commits_count", label: "Versioni", numeric: true },
          { key: "diffs_count", label: "Diff nel corpus", numeric: true },
        ]}
        rows={stats.top_most_modified_acts}
      />

      <h3 className={styles.richiamiTitle}>Decreti e leggi omnibus (collegamenti inversi)</h3>
      <RankingTable
        caption="Fonti con più collegamenti inversi"
        columns={[
          { key: "titolo", label: "Atto" },
          { key: "links_count", label: "Collegamenti inversi", numeric: true },
          { key: "acts_modified", label: "Atti toccati", numeric: true },
        ]}
        rows={stats.top_omnibus_sources.map((row) => ({
          codice: (row as { source_codice?: string }).source_codice ?? row.codice,
          titolo: row.titolo,
          links_count: (row as { links_count?: number }).links_count ?? 0,
          acts_modified: (row as { acts_modified?: number }).acts_modified ?? 0,
        }))}
      />

      <h3 className={styles.richiamiTitle}>Commit più grandi</h3>
      <RankingTable
        caption="Commit con più nodi toccati"
        columns={[
          { key: "titolo", label: "Versione" },
          { key: "effective_date", label: "Data vigenza" },
          { key: "diffs_count", label: "Diff nel commit", numeric: true },
        ]}
        rows={stats.top_biggest_commits.map((c) => ({
          codice: c.act_codice,
          titolo: c.summary || c.titolo,
          effective_date: c.effective_date,
          diffs_count: c.diffs_count,
        }))}
      />
    </section>
  );
}

function DecadeCol({ row, height }: { row: { decade: string; acts: number }; height: number }) {
  return (
    <>
      <div className={styles.colPlot}>
        <b>{integer.format(row.acts)}</b>
        <div className={styles.colStack} style={{ height: `${height}%` }}>
          <span className={`${styles.colSegment} ${styles.toneState}`} style={{ flexGrow: 1 }} />
        </div>
      </div>
      <span className={styles.colLabel}>{row.decade}</span>
    </>
  );
}