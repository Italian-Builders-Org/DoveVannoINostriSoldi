import Link from "next/link";

import { comuniAnagrafe, medianFor } from "@/lib/comuni-anagrafe-store";
import { publicPageMetadata } from "@/lib/page-metadata";

import { ComuniSearch } from "../comuni-search";
import base from "../dissesto/dissesto.module.css";
import styles from "./anagrafe.module.css";
import { date, euroPerResident, integer, millions } from "./format";

const title = "Anagrafe e stato civile: quanto spendono i Comuni";
const description =
  "Spesa per abitante dei Comuni per anagrafe, stato civile ed elezioni, dai rendiconti 2021-2025, a confronto con i Comuni di dimensione simile.";

export const metadata = publicPageMetadata({ path: "/comuni/anagrafe", image: "/og/comuni-anagrafe.jpg", title, description });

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
      <header className={base.hero}>
        <p className={base.eyebrow}><Link href="/comuni">Comuni</Link></p>
        <h1>{title}</h1>
        <ul className={styles.tags}><li>Elezioni comprese</li><li>{data.years[0]}-{year}</li></ul>
        <div className={styles.search}>
          <ComuniSearch hrefPrefix="/comuni/anagrafe/" pickOnly />
        </div>
      </header>

      <dl className={styles.stats}>
        <div><dt>Spesa {year}</dt><dd>{millions(total.correnti)}</dd><span>corrente, impegnata</span></div>
        <div><dt>Personale</dt><dd>{millions(total.personale)}</dd><span>{Math.round((total.personale / total.correnti) * 100)}% della spesa</span></div>
        <div><dt>Confrontabili</dt><dd>{integer(comparable)}</dd><span>su {integer(comuni.length)} Comuni</span></div>
        <div><dt>Con rendiconto</dt><dd>{integer(total.conRendiconto)}</dd><span>nel {year}</span></div>
      </dl>

      <section id="simili" className={base.section} aria-labelledby="simili-title">
        <h2 id="simili-title">Mediana per abitante</h2>
        <div className={`table-scroll ${base.tableScroll}`} role="region" aria-labelledby="simili-title" tabIndex={0}>
          <table className={`${base.table} ${base.areaTable} ${styles.table}`}>
            <thead>
              <tr>
                <th scope="col">Abitanti</th>
                <th scope="col" className={base.num}>Comuni</th>
                {data.years.map((item) => (
                  <th key={item} scope="col" className={base.num}>{item}{data.voteYears.includes(item) ? <small>voto</small> : null}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bands.map((band) => (
                <tr key={band}>
                  <th scope="row">{band.replace(" abitanti", "")}</th>
                  <td className={base.num}>{integer(data.medians.find((row) => row.anno === year && row.fascia === band)?.comuni ?? 0)}</td>
                  {data.years.map((item) => <td key={item} className={base.num}>{euroPerResident(medianFor(data, item, band))}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="esclusi" className={base.section} aria-labelledby="esclusi-title">
        <h2 id="esclusi-title">Non confrontabili</h2>
        <div className={`table-scroll ${base.tableScroll}`} role="region" aria-labelledby="esclusi-title" tabIndex={0}>
          <table className={base.table}>
            <thead><tr><th scope="col">Motivo</th><th scope="col" className={base.num}>Comuni</th></tr></thead>
            <tbody>
              {excluded.map(([cause, items]) => (
                <tr key={cause}><th scope="row">{cause}</th><td className={base.num}>{integer(items)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="metodo" className={base.section} aria-labelledby="metodo-title">
        <h2 id="metodo-title">Metodo e fonti</h2>
        <div className={base.prose}>
          <ul>
            <li>Impegni correnti del Programma 07, Missione 1: elezioni, anagrafe e stato civile insieme.</li>
            <li>La spesa per abitante non misura la produttività degli uffici.</li>
            <li>Carte d&apos;identità per Comune, addetti all&apos;anagrafe e pratiche per addetto: non pubblicati.</li>
            <li>Confrontabile: stipendi nel programma sia nel {year} sia nel {data.baseYear}, anno senza voto nazionale.</li>
            <li>Voto nazionale: {data.voteYears.join(", ")} (<a href={data.voteSource} target="_blank" rel="noreferrer">Eligendo</a>).</li>
            <li>Popolazione ISTAT {data.populationYear} per tutti gli anni.</li>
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
      </section>
    </main>
  );
}
