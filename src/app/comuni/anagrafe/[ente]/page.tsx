import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { neighbours, peerValues, scaleMax } from "@/lib/comuni-anagrafe-distribution";
import { anagrafeByIpa, comuniAnagrafe, ipaFor, medianFor } from "@/lib/comuni-anagrafe-store";
import { publicPageMetadata } from "@/lib/page-metadata";

import { ComuniSearch } from "../../comuni-search";
import base from "../../dissesto/dissesto.module.css";
import styles from "../anagrafe.module.css";
import { Axis, BarList, Composition, Distribution, YearColumns } from "../charts";
import { date, difference, euro, euroPerResident, integer } from "../format";

const IPA_CODE = /^[A-Za-z0-9_]{1,40}$/;
const BINS = 40;
const NEIGHBOURS = 6;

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
    description: `Stipendi e spesa per abitante di ${comune.comune} per elezioni, anagrafe e stato civile, tra Comuni di dimensione simile.`,
    robots: { index: false, follow: true },
  });
}

export default async function AnagrafeComunePage({ params }: PageProps) {
  const { ente, comune } = await comuneFor(params);
  const data = comuniAnagrafe();
  const year = data.latestYear;
  const latest = comune.anni.find((item) => item.anno === year)!;
  const median = medianFor(data, year, comune.fascia);
  const values = peerValues(data, year, comune.fascia);
  const own = latest.stipendiPerAbitante;
  const max = scaleMax(values);
  const gap = comune.confrontabile && own !== null && median ? difference(own, median) : null;
  const near = own === null ? [] : neighbours(data, comune, NEIGHBOURS);
  const ranked = [comune, ...near]
    .map((item) => ({ item, value: item.anni.find((entry) => entry.anno === year)!.stipendiPerAbitante! }))
    .sort((a, b) => b.value - a.value);

  return (
    <main className={`shell ${base.report}`}>
      <header className={styles.hero}>
        <div>
          <p className={base.eyebrow}><Link href="/comuni/anagrafe">Anagrafe</Link></p>
          <h1>{comune.comune}</h1>
          <ul className={styles.tags}>
            <li>{comune.regione}</li>
            <li>{integer(comune.abitanti)} abitanti</li>
            {comune.gestioneAssociata ? <li>Gestione associata</li> : null}
            {comune.confrontabile ? null : <><li data-excluded="">Non confrontabile</li><li>{comune.esito}</li></>}
          </ul>
        </div>
        <div className={styles.search}>
          <ComuniSearch hrefPrefix="/comuni/anagrafe/" pickOnly />
        </div>
      </header>

      <section className={styles.block} aria-labelledby="simili-title">
        <h2 id="simili-title" className="sr-only">Stipendi per abitante, {year}</h2>
        <dl className={styles.headline}>
          <div>
            <dt>Stipendi per abitante {year}</dt>
            <dd>{euroPerResident(own)}</dd>
            {latest.personale === null ? null : <small>{euro(latest.personale)}</small>}
          </div>
          <div>
            <dt>Mediana simili</dt>
            <dd>{euroPerResident(median)}</dd>
          </div>
          {gap === null ? null : (
            <div>
              <dt>Differenza</dt>
              <dd>{gap}</dd>
            </div>
          )}
          <div>
            <dt>Spesa totale per abitante</dt>
            <dd>{euroPerResident(latest.perAbitante)}</dd>
          </div>
        </dl>
        <Distribution
          values={values}
          max={max}
          bins={BINS}
          median={median}
          own={own === null ? undefined : { value: own, name: comune.comune, compared: comune.confrontabile }}
          label={`${values.length} Comuni simili, mediana ${euroPerResident(median)}; ${comune.comune} ${euroPerResident(own)}`}
        />
        <Axis max={max} />
        <ul className={styles.legend}>
          <li><i data-key="peers" aria-hidden="true" />{integer(values.length)} Comuni, {comune.fascia}</li>
          <li><i data-key="median" aria-hidden="true" />Mediana</li>
        </ul>
      </section>

      <div className={styles.pair}>
        <section className={styles.block} aria-labelledby="serie-title">
          <div className={styles.blockHead}>
            <h2 id="serie-title">Stipendi {data.years[0]}-{year}</h2>
            <ul className={styles.legend}>
              <li><i data-key="own" aria-hidden="true" />{comune.comune}</li>
              <li><i data-key="tick" aria-hidden="true" />Mediana</li>
            </ul>
          </div>
          <YearColumns
            points={comune.anni.map((item) => ({ year: item.anno, value: item.stipendiPerAbitante, median: medianFor(data, item.anno, comune.fascia) }))}
            voteYears={data.voteYears}
            format={euroPerResident}
          />
        </section>

        <section className={styles.block} aria-labelledby="spesa-title">
          <div className={styles.blockHead}>
            <h2 id="spesa-title">Spesa {year}</h2>
          </div>
          <p className={styles.figure}>{euro(latest.correnti)}</p>
          {latest.correnti !== null && latest.personale !== null && latest.beniServizi !== null ? (
            <Composition total={latest.correnti} personale={latest.personale} beniServizi={latest.beniServizi} format={euro} />
          ) : null}
        </section>
      </div>

      {near.length ? (
        <section className={styles.block} aria-labelledby="vicini-title">
          <div className={styles.blockHead}>
            <h2 id="vicini-title">Simili in {comune.regione}</h2>
            <p>stipendi per abitante, {year}</p>
          </div>
          <BarList
            rows={ranked.map(({ item, value }) => {
              const ipa = item === comune ? null : ipaFor(item.codiceIstat);
              return {
                key: item.codiceIstat,
                name: item.comune,
                detail: `${integer(item.abitanti)} abitanti`,
                value,
                text: euroPerResident(value),
                href: ipa ? `/comuni/anagrafe/${ipa}` : undefined,
                own: item === comune,
              };
            })}
          />
        </section>
      ) : null}

      <nav className={styles.links} aria-label="Altre pagine del Comune">
        <Link className="btn btn-secondary" href={`/comuni/confronta?ente=${ente}`} prefetch={false}>Confronta</Link>
        <Link className="btn btn-secondary" href={`/comuni?ente=${ente}`} prefetch={false}>Scheda Comune</Link>
      </nav>

      <details className={`${base.details} ${styles.disclosure}`}>
        <summary>Tabella</summary>
        <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label="Importi per anno" tabIndex={0}>
          <table className={`${base.table} ${base.areaTable}`}>
            <thead>
              <tr>
                <th scope="col">Anno</th>
                <th scope="col" className={base.num}>Abitanti</th>
                <th scope="col" className={base.num}>Spesa corrente</th>
                <th scope="col" className={base.num}>Stipendi</th>
                <th scope="col" className={base.num}>Beni e servizi</th>
                <th scope="col" className={base.num}>Investimenti</th>
                <th scope="col">Stato</th>
              </tr>
            </thead>
            <tbody>
              {comune.anni.map((item) => (
                <tr key={item.anno}>
                  <th scope="row">{item.anno}</th>
                  <td className={base.num}>{item.abitanti === null ? "n.d." : integer(item.abitanti)}</td>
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
      </details>

      <p className={base.note}>
        <a href={data.sources.find((source) => source.id === `rendiconto-${year}`)?.url} target="_blank" rel="noreferrer">OpenBDAP {data.years[0]}-{year}</a>, letti il {date(data.observedAt)}. Popolazione ISTAT al 31 dicembre di ogni anno. La spesa non misura la produttività.
      </p>
    </main>
  );
}
