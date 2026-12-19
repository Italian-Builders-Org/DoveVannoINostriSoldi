import { DECLARATION_YEARS, type IncomeBin, type ParlamentariRedditiSnapshot } from "@/lib/parlamentari-redditi";

import { euro, integer } from "./format";
import styles from "./parlamentari-redditi.module.css";

const thousands = (value: number) => `${integer.format(value / 1000)}k`;

function binLabel(bin: IncomeBin): string {
  if (bin.from === 0 && bin.to !== null) return `meno di ${thousands(bin.to)}`;
  if (bin.to === null) return `oltre ${thousands(bin.from)}`;
  return `${thousands(bin.from)}-${thousands(bin.to)}`;
}

/** Bins around the parliamentary allowance, used for the headline share. */
function shareAround(bins: IncomeBin[], from: number, to: number): { count: number; total: number } {
  const total = bins.reduce((sum, b) => sum + b.count, 0);
  const count = bins.filter((b) => b.from >= from && b.to !== null && b.to <= to).reduce((s, b) => s + b.count, 0);
  return { count, total };
}

export function ParlamentariDistributionCharts({ data }: { data: ParlamentariRedditiSnapshot }) {
  const bins = data.distribution[2025];
  const max = Math.max(...bins.map((b) => b.count), 1);
  const around = shareAround(bins, 80_000, 120_000);
  const above150 = bins.filter((b) => b.from >= 150_000).reduce((sum, b) => sum + b.count, 0);
  const pct = around.total ? Math.round((100 * around.count) / around.total) : 0;

  // 2026 is still being filed: the yearly trend stops at the last complete year.
  const trend = DECLARATION_YEARS.filter((year) => year < 2026).map((year) => {
    const kpi = data.yearKpis.find((k) => k.declarationYear === year);
    return { year, median: kpi?.median ?? null, people: kpi?.people ?? 0 };
  });
  const trendMax = Math.max(...trend.map((t) => t.median ?? 0), 1);
  const first = trend[0];
  const last = trend.at(-1);

  return (
    <>
      <section className={styles.section} aria-labelledby="distribuzione-title">
        <h2 id="distribuzione-title">
          {pct}% dichiara tra 80 e 120 mila euro
        </h2>
        <p className={styles.prose}>
          Deputati e senatori ricevono un&apos;indennità quasi uguale, e la maggior parte dei redditi dichiarati si ferma lì
          intorno. Sopra i 150 mila euro ci sono {integer.format(above150)} persone su{" "}
          {integer.format(around.total)}.
        </p>
        <figure className={styles.figure} aria-labelledby="distribuzione-caption">
          <figcaption id="distribuzione-caption">
            <strong>Persone per fascia di reddito imponibile</strong>
            <span>
              Dichiarazioni 2025 (redditi 2024) · {integer.format(around.total)} persone · euro
            </span>
          </figcaption>
          <div className={styles.columns} aria-hidden="true">
            {bins.map((bin) => (
              <div key={bin.from} className={styles.column}>
                <span className={styles.columnValue}>{integer.format(bin.count)}</span>
                <span className={styles.columnBar} style={{ height: `${(100 * bin.count) / max}%` }} />
                <span className={styles.columnLabel}>{binLabel(bin)}</span>
              </div>
            ))}
          </div>
          <table className={styles.srOnly}>
            <caption>Persone per fascia di reddito imponibile, dichiarazioni 2025</caption>
            <thead>
              <tr>
                <th scope="col">Fascia</th>
                <th scope="col">Persone</th>
              </tr>
            </thead>
            <tbody>
              {bins.map((bin) => (
                <tr key={bin.from}>
                  <th scope="row">{binLabel(bin)} euro</th>
                  <td>{integer.format(bin.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </figure>
      </section>

      {first && last && first.median !== null && last.median !== null ? (
        <section className={styles.section} aria-labelledby="andamento-title">
          <h2 id="andamento-title">
            La mediana passa da {euro(first.median)} a {euro(last.median)} tra il {first.year} e il {last.year}
          </h2>
          <figure className={styles.figure} aria-labelledby="andamento-caption">
            <figcaption id="andamento-caption">
              <strong>Reddito imponibile mediano per anno di dichiarazione</strong>
              <span>Camera, Senato e Governo · il 2026 manca perché le dichiarazioni sono ancora parziali</span>
            </figcaption>
            <div className={`${styles.columns} ${styles.columnsShort}`} aria-hidden="true">
              {trend.map((t) => (
                <div key={t.year} className={styles.column}>
                  <span className={styles.columnValue}>{t.median === null ? "n.d." : euro(t.median)}</span>
                  <span
                    className={styles.columnBar}
                    style={{ height: `${t.median === null ? 0 : (100 * t.median) / trendMax}%` }}
                  />
                  <span className={styles.columnLabel}>
                    {t.year}
                    <small>{integer.format(t.people)} persone</small>
                  </span>
                </div>
              ))}
            </div>
            <table className={styles.srOnly}>
              <caption>Reddito imponibile mediano per anno di dichiarazione</caption>
              <thead>
                <tr>
                  <th scope="col">Anno</th>
                  <th scope="col">Mediana</th>
                  <th scope="col">Persone</th>
                </tr>
              </thead>
              <tbody>
                {trend.map((t) => (
                  <tr key={t.year}>
                    <th scope="row">{t.year}</th>
                    <td>{euro(t.median)}</td>
                    <td>{integer.format(t.people)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </figure>
        </section>
      ) : null}
    </>
  );
}
