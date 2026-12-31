import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { anagrafeByIpa, comuniAnagrafe, medianFor } from "@/lib/comuni-anagrafe-store";
import { publicPageMetadata } from "@/lib/page-metadata";

import { ComuniSearch } from "../../comuni-search";
import base from "../../dissesto/dissesto.module.css";
import styles from "../anagrafe.module.css";
import { date, euro, euroPerResident, integer } from "../format";

const IPA_CODE = /^[A-Za-z0-9_]{1,40}$/;

export const revalidate = false;
export function generateStaticParams() { return []; }

type PageProps = { params: Promise<{ ente: string }> };

async function comuneFor(params: PageProps["params"]) {
  const { ente } = await params;
  const comune = IPA_CODE.test(ente) ? anagrafeByIpa(ente) : null;
  if (!comune) notFound();
  return { ente, comune };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { ente, comune } = await comuneFor(params);
  return publicPageMetadata({
    path: `/comuni/anagrafe/${ente}`,
    title: `${comune.comune}: spesa per anagrafe e stato civile`,
    description: `Spesa per abitante di ${comune.comune} per elezioni, anagrafe e stato civile, a confronto con i Comuni di dimensione simile.`,
    robots: { index: false, follow: true },
  });
}

export default async function AnagrafeComunePage({ params }: PageProps) {
  const { ente, comune } = await comuneFor(params);
  const data = comuniAnagrafe();
  const year = data.latestYear;
  const latest = comune.anni.find((item) => item.anno === year)!;
  const median = medianFor(data, year, comune.fascia);
  const peers = data.medians.find((row) => row.anno === year && row.fascia === comune.fascia)?.comuni ?? 0;
  const series = comune.anni.map((item) => ({ ...item, mediana: medianFor(data, item.anno, comune.fascia) }));
  const scale = Math.max(1, ...series.flatMap((item) => [item.perAbitante ?? 0, item.mediana ?? 0]));
  const width = (value: number | null) => `${Math.max(0, ((value ?? 0) / scale) * 100)}%`;

  return (
    <main className={`shell ${base.report}`}>
      <header className={base.hero}>
        <p className={base.eyebrow}><Link href="/comuni/anagrafe">Anagrafe</Link></p>
        <h1>{comune.comune}</h1>
        <ul className={styles.tags}>
          <li>{comune.regione}</li>
          <li>{integer(comune.abitanti)} abitanti</li>
          {comune.gestioneAssociata ? <li>Gestione associata</li> : null}
          {comune.confrontabile ? null : <><li data-excluded="">Non confrontabile</li><li>{comune.esito}</li></>}
        </ul>
        <div className={styles.search}>
          <ComuniSearch hrefPrefix="/comuni/anagrafe/" pickOnly />
        </div>
      </header>

      <dl className={styles.stats}>
        <div><dt>Per abitante {year}</dt><dd>{euroPerResident(latest.perAbitante)}</dd><span>{latest.stato === "Presente" ? "elezioni comprese" : latest.stato}</span></div>
        <div><dt>Mediana simili</dt><dd>{euroPerResident(median)}</dd><span>{integer(peers)} Comuni, {comune.fascia}</span></div>
        <div><dt>Spesa {year}</dt><dd>{euro(latest.correnti)}</dd><span>corrente, impegnata</span></div>
        <div><dt>Personale</dt><dd>{euro(latest.personale)}</dd><span>nel programma</span></div>
      </dl>

      <section className={base.section} aria-labelledby="serie-title">
        <h2 id="serie-title">Per abitante, {data.years[0]}-{year}</h2>
        <ul className={styles.legend}>
          <li><i className={styles.own} aria-hidden="true" />{comune.comune}</li>
          <li><i className={styles.peer} aria-hidden="true" />Mediana simili</li>
        </ul>
        <ul className={styles.chart}>
          {series.map((item) => (
            <li key={item.anno} data-year={item.anno}>
              <span className={styles.year}>{item.anno}{data.voteYears.includes(item.anno) ? <small>voto</small> : null}</span>
              <span className={styles.bar}>
                <span aria-hidden="true"><span className={styles.own} style={{ width: width(item.perAbitante) }} /></span>
                <span>{euroPerResident(item.perAbitante)}</span>
              </span>
              <span className={styles.bar}>
                <span aria-hidden="true"><span className={styles.peer} style={{ width: width(item.mediana) }} /></span>
                <span><span className="sr-only">Mediana </span>{euroPerResident(item.mediana)}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className={base.section} aria-labelledby="importi-title">
        <h2 id="importi-title">Importi</h2>
        <div className={`table-scroll ${base.tableScroll}`} role="region" aria-labelledby="importi-title" tabIndex={0}>
          <table className={`${base.table} ${base.areaTable} ${styles.table}`}>
            <thead>
              <tr>
                <th scope="col">Anno</th>
                <th scope="col" className={base.num}>Spesa corrente</th>
                <th scope="col" className={base.num}>Personale</th>
                <th scope="col" className={base.num}>Beni e servizi</th>
                <th scope="col" className={base.num}>Investimenti</th>
                <th scope="col">Stato</th>
              </tr>
            </thead>
            <tbody>
              {comune.anni.map((item) => (
                <tr key={item.anno}>
                  <th scope="row">{item.anno}</th>
                  <td className={base.num}>{euro(item.correnti)}</td>
                  <td className={base.num}>{euro(item.personale)}</td>
                  <td className={base.num}>{euro(item.beniServizi)}</td>
                  <td className={base.num}>{euro(item.capitale)}</td>
                  <td>{item.stato}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <nav className={styles.links} aria-label="Altre pagine del Comune">
          <Link className="btn btn-secondary" href={`/comuni/confronta?ente=${ente}`} prefetch={false}>Confronta</Link>
          <Link className="btn btn-secondary" href={`/comuni?ente=${ente}`} prefetch={false}>Scheda Comune</Link>
        </nav>
        <p className={base.note}>
          La spesa per abitante non misura la produttività. Fonte: <a href={data.sources.find((source) => source.id === `rendiconto-${year}`)?.url} target="_blank" rel="noreferrer">rendiconti OpenBDAP {data.years[0]}-{year}</a>, letti il {date(data.observedAt)}. Popolazione ISTAT {data.populationYear}.
        </p>
      </section>
    </main>
  );
}
