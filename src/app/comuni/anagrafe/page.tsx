import Link from "next/link";

import { peerValues } from "@/lib/comuni-anagrafe-distribution";
import { comuniAnagrafe, medianFor } from "@/lib/comuni-anagrafe-store";
import { publicPageMetadata } from "@/lib/page-metadata";

import { ComuniSearch } from "../comuni-search";
import base from "../dissesto/dissesto.module.css";
import styles from "./anagrafe.module.css";
import { Axis, BarList, Composition, Distribution, YearColumns } from "./charts";
import { date, euroPerResident, integer, millions, wholeNumber } from "./format";

const title = "Anagrafe e stato civile: quanto spendono i Comuni";
const description =
  "Stipendi e spesa per abitante dei Comuni per anagrafe, stato civile ed elezioni, dai rendiconti 2021-2025, tra Comuni di dimensione simile.";
const MAX = 100;
const BINS = 50;

export const metadata = publicPageMetadata({ path: "/comuni/anagrafe", image: "/og/comuni-anagrafe.jpg", title, description });

const shortBand = (band: string) => band.replace(" abitanti", "");

export default function AnagrafePage() {
  const data = comuniAnagrafe();
  const year = data.latestYear;
  const total = data.totals.find((row) => row.anno === year)!;
  const comuni = [...data.comuni.values()];
  const comparable = comuni.filter((comune) => comune.confrontabile).length;
  const bands = [...new Set(data.medians.map((row) => row.fascia))];
  const excluded = [...Map.groupBy(comuni.filter((comune) => !comune.confrontabile), (comune) => comune.esito)]
    .map(([cause, items]) => [cause, items.length] as const)
    .sort((a, b) => b[1] - a[1]);

  return (
    <main className={`shell ${base.report}`}>
      <header className={styles.hero}>
        <div>
          <p className={base.eyebrow}><Link href="/comuni">Comuni</Link></p>
          <h1>Anagrafe, stato civile, elezioni</h1>
        </div>
        <div className={styles.search}>
          <ComuniSearch hrefPrefix="/comuni/anagrafe/" pickOnly />
        </div>
      </header>

      <section id="simili" className={styles.block} aria-labelledby="simili-title">
        <div className={styles.blockHead}>
          <h2 id="simili-title">Stipendi per abitante, {year}</h2>
          <p>{integer(comparable)} Comuni</p>
        </div>
        <ol className={styles.ridge}>
          {bands.map((band) => {
            const values = peerValues(data, year, band);
            const median = medianFor(data, year, band);
            return (
              <li key={band}>
                <span>{shortBand(band)}<small>{integer(values.length)}</small></span>
                <Distribution values={values} max={MAX} bins={BINS} median={median} label={`${band}: ${values.length} Comuni, mediana ${euroPerResident(median)}`} />
                <strong>{euroPerResident(median)}</strong>
              </li>
            );
          })}
        </ol>
        <div className={styles.ridgeAxis}><Axis max={MAX} /></div>
        <ul className={styles.legend}>
          <li><i data-key="peers" aria-hidden="true" />Comuni</li>
          <li><i data-key="median" aria-hidden="true" />Mediana</li>
        </ul>
      </section>

      <section className={styles.block} aria-labelledby="anni-title">
        <div className={styles.blockHead}>
          <h2 id="anni-title">Stipendi {data.years[0]}-{year}</h2>
          <p>mediana, € per abitante</p>
        </div>
        <ul className={styles.multiples}>
          {bands.map((band) => (
            <li key={band}>
              <h3>{shortBand(band)}</h3>
              <YearColumns
                points={data.years.map((item) => ({ year: item, value: medianFor(data, item, band) }))}
                voteYears={data.voteYears}
                format={wholeNumber}
              />
            </li>
          ))}
        </ul>
        <details className={`${base.details} ${styles.disclosure}`}>
          <summary>Tabella</summary>
          <div className={`table-scroll ${base.tableScroll}`} role="region" aria-labelledby="anni-title" tabIndex={0}>
            <table className={`${base.table} ${base.areaTable}`}>
              <thead>
                <tr>
                  <th scope="col">Abitanti</th>
                  {data.years.map((item) => <th key={item} scope="col" className={base.num}>{item}</th>)}
                </tr>
              </thead>
              <tbody>
                {bands.map((band) => (
                  <tr key={band}>
                    <th scope="row">{shortBand(band)}</th>
                    {data.years.map((item) => <td key={item} className={base.num}>{euroPerResident(medianFor(data, item, band))}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <div className={styles.pair}>
        <section className={styles.block} aria-labelledby="spesa-title">
          <div className={styles.blockHead}>
            <h2 id="spesa-title">Spesa {year}</h2>
            <p>{integer(total.conRendiconto)} rendiconti</p>
          </div>
          <p className={styles.figure}>{millions(total.correnti)}</p>
          <Composition total={total.correnti} personale={total.personale} beniServizi={total.beniServizi} format={millions} />
        </section>

        <section id="esclusi" className={styles.block} aria-labelledby="esclusi-title">
          <div className={styles.blockHead}>
            <h2 id="esclusi-title">Non confrontabili</h2>
            <p>{integer(comuni.length - comparable)} su {integer(comuni.length)}</p>
          </div>
          <BarList rows={excluded.map(([cause, items]) => ({ key: cause, name: cause, value: items, text: integer(items) }))} />
        </section>
      </div>

      <details id="metodo" className={`${base.details} ${styles.disclosure} ${styles.method}`}>
        <summary>Metodo e fonti</summary>
        <div className={base.prose}>
          <ul>
            <li>Impegni correnti del Programma 07, Missione 1: elezioni, anagrafe e stato civile insieme.</li>
            <li>Stipendi: redditi da lavoro dipendente del programma. Risentono delle elezioni meno della spesa totale.</li>
            <li>Stipendi e spesa per abitante non misurano la produttività degli uffici.</li>
            <li>Carte d&apos;identità per Comune, addetti all&apos;anagrafe e pratiche per addetto: non pubblicati.</li>
            <li>Confrontabile: stipendi nel programma sia nel {year} sia nel {data.baseYear}, anno senza voto nazionale.</li>
            <li>Voto nazionale: {data.voteYears.join(", ")} (<a href={data.voteSource} target="_blank" rel="noreferrer">Eligendo</a>).</li>
            <li>Popolazione ISTAT al 31 dicembre di ogni anno.</li>
            <li>Mediana dei confrontabili della stessa fascia, almeno cinque.</li>
            <li>Gestione associata: rilevazione OpenCivitas 2023, solo Regioni a statuto ordinario.</li>
          </ul>
        </div>
        <ul className={base.sources}>
          {data.sources.map((source) => (
            <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer">{source.label}</a>, {source.owner}</li>
          ))}
        </ul>
        <p className={base.note}>Dati letti il {date(data.observedAt)}.</p>
      </details>
    </main>
  );
}
