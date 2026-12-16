import type { Metadata } from "next";
import Link from "next/link";

import { beneficiaries, KIND_LABEL, ranking, type Kind, type TaxCreditNataleSnapshot } from "@/lib/tax-credit-natale";
import { loadTaxCreditNatale, TaxCreditNataleUnavailableError } from "@/lib/tax-credit-natale-store";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "./tax-credit-natale.module.css";

const PATH = "/studi/tax-credit-film-natale";
const title = "Tax credit ai film di Natale: quanto ha riconosciuto lo Stato dal 2014 al 2024";
const description =
  "Film, serie TV e opere per lo streaming con il Natale nel titolo: il credito d'imposta riconosciuto dal Ministero della Cultura titolo per titolo e anno per anno, chi lo ha ricevuto e le nuove aliquote decise nel 2026.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
};

// One verified snapshot per instance, read at request time from dvns_snapshots.
export const dynamic = "force-dynamic";

const euro = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const two = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const mn = (value: number) => `${(value >= 1e7 ? one : two).format(value / 1e6)} mln`;
const pct = (part: number, whole: number) => `${Math.round((100 * part) / whole)}%`;
const KINDS: Kind[] = ["cinema", "web", "tv"];
const MEASURE: Record<string, string> = {
  produzione: "Produzione",
  distribuzione: "Distribuzione nelle sale",
  "investitori esterni": "Investitori esterni",
  sviluppo: "Sviluppo del progetto",
};

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <p className="eyebrow">Studio · Cinema e audiovisivo</p>
        <h1>Tax credit ai film di Natale</h1>
        <p>Dati temporaneamente non disponibili: senza lo snapshot verificato non mostriamo numeri.</p>
      </div>
    </main>
  );
}

function Legend() {
  return (
    <ul className={styles.legend} aria-label="Legenda">
      {KINDS.map((kind) => (
        <li key={kind} className={styles[kind]}>
          <span className={styles.swatch} aria-hidden="true" />
          {KIND_LABEL[kind]}
        </li>
      ))}
    </ul>
  );
}

function Ranking({ data }: { data: TaxCreditNataleSnapshot }) {
  const rows = ranking(data);
  return (
    <figure className={`${styles.figure} ${styles.rankFigure}`} aria-labelledby="classifica-caption">
      <figcaption id="classifica-caption">
        <strong>Credito d&apos;imposta riconosciuto per titolo</strong>
        <span>euro, somma degli elenchi ufficiali 2014-2024</span>
      </figcaption>
      <Legend />
      <ol className={styles.rank}>
        {rows.map((row) => (
          <li key={row.key} className={styles[row.kind]}>
            <span>
              {row.title} <span className={styles.meta}>· {KIND_LABEL[row.kind]} · {row.years.join(", ")}</span>
            </span>
            <strong>{euro.format(row.creditEur)} €</strong>
            <span className={styles.rankTrack} aria-hidden="true">
              <span className={styles.rankBar} style={{ width: `${row.widthPct}%` }} />
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

function Years({ data }: { data: TaxCreditNataleSnapshot }) {
  const max = Math.max(...data.byYear.map((year) => year.creditEur));
  return (
    <figure className={styles.figure} aria-labelledby="anni-caption">
      <figcaption id="anni-caption">
        <strong>Credito riconosciuto per anno dell&apos;elenco</strong>
        <span>milioni di euro</span>
      </figcaption>
      <div className={styles.years} aria-hidden="true">
        {data.byYear.map((year) => (
          <div className={styles.yearCol} key={year.year}>
            <span className={styles.yearValue} data-year-value>{one.format(year.creditEur / 1e6)}</span>
            <span className={styles.yearBar} style={{ height: `${(year.creditEur / max) * 82}%` }} />
          </div>
        ))}
      </div>
      <div className={styles.yearLabels} aria-hidden="true">
        {data.byYear.map((year) => (
          <span key={year.year} data-year-label>
            <span className={styles.yearFull}>{year.year}</span>
            <span className={styles.yearShort}>’{String(year.year).slice(2)}</span>
          </span>
        ))}
      </div>
      <details className={styles.details}>
        <summary>I dati in tabella</summary>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Credito per anno" tabIndex={0}>
          <table className={styles.table}>
            <thead><tr><th scope="col">Anno dell&apos;elenco</th><th scope="col" className={styles.num}>Credito riconosciuto</th></tr></thead>
            <tbody>
              {data.byYear.map((year) => (
                <tr key={year.year}><th scope="row">{year.year}</th><td className={styles.num}>{euro.format(year.creditEur)} €</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

function Split({ data }: { data: TaxCreditNataleSnapshot }) {
  const total = data.totals.creditEur;
  const kinds = KINDS.filter((kind) => data.byKind[kind]);
  return (
    <figure className={styles.figure} aria-labelledby="tipo-caption">
      <figcaption id="tipo-caption">
        <strong>Cinema, web e TV</strong>
        <span>quota del credito per tipo di opera</span>
      </figcaption>
      <div className={styles.split} aria-hidden="true">
        {kinds.map((kind) => (
          <span key={kind} className={styles[kind]} style={{ flexGrow: data.byKind[kind]!.creditEur }} />
        ))}
      </div>
      <ul className={styles.splitRows}>
        {kinds.map((kind) => {
          const slot = data.byKind[kind]!;
          return (
            <li key={kind} className={styles[kind]}>
              <span className={styles.swatch} aria-hidden="true" />
              <span>{KIND_LABEL[kind]} · {slot.titles} titoli</span>
              <strong>{mn(slot.creditEur)} · {pct(slot.creditEur, total)}</strong>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

export default async function TaxCreditNataleStudy() {
  let data: TaxCreditNataleSnapshot;
  try {
    data = await loadTaxCreditNatale();
  } catch (error) {
    if (error instanceof TaxCreditNataleUnavailableError) return <Unavailable />;
    throw error;
  }
  const { totals } = data;
  const top = ranking(data)[0];
  const first = data.byYear[0].year;
  const last = data.byYear.at(-1)!.year;
  const peak = data.byYear.reduce((best, year) => (year.creditEur > best.creditEur ? year : best));
  const web = data.byKind.web;
  const external = data.byMeasure["investitori esterni"] ?? 0;
  const lists = data.sources.lists;

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/studi">Studi</Link> <span aria-hidden="true">/</span> <span>Tax credit ai film di Natale</span>
      </nav>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Cinema e audiovisivo · dati al {data.observedAt.split("-").reverse().join("/")}</p>
        <h1>{title}</h1>
        <p className={styles.dek}>
          Dal {first} al {last} il Ministero della Cultura ha riconosciuto {mn(totals.creditEur)} di euro di credito d&apos;imposta
          a {totals.titles} film, serie e opere per il web con il Natale nel titolo. Il credito non è un bonifico: le imprese lo usano
          per pagare meno tasse, anche negli anni successivi.
        </p>
        <dl className={styles.stats}>
          <div><dt>Credito riconosciuto</dt><dd>{mn(totals.creditEur)}</dd><span>euro, {first}-{last}</span></div>
          <div><dt>Titoli</dt><dd>{totals.titles}</dd><span>con Natale, Babbo Natale o Christmas nel titolo</span></div>
          <div><dt>Il titolo con più credito</dt><dd>{mn(top.creditEur)}</dd><span>{top.title}</span></div>
          <div><dt>Anno record</dt><dd>{peak.year}</dd><span>{mn(peak.creditEur)} di euro negli elenchi</span></div>
        </dl>
      </header>

      <section className={styles.section} id="titoli" aria-labelledby="titoli-title">
        <p className={styles.eyebrow}>01 · Titolo per titolo</p>
        <h2 id="titoli-title">Quanto credito ha avuto ogni film</h2>
        <p className={styles.prose}>
          In testa c&apos;è {top.title} con {mn(top.creditEur)} di euro. Per molti titoli il credito non va solo a chi produce:
          lo ricevono anche il distributore e banche o aziende che hanno messo soldi nel film come investitori esterni
          ({mn(external)} in tutto).
        </p>
        <Ranking data={data} />
        <details className={styles.details}>
          <summary>Chi ha ricevuto il credito, riga per riga</summary>
          <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Beneficiari per titolo" tabIndex={0}>
            <table className={`${styles.table} ${styles.titleTable}`}>
              <thead>
                <tr><th scope="col">Titolo</th><th scope="col">Anno</th><th scope="col">Voce</th><th scope="col">Beneficiario</th><th scope="col" className={styles.num}>Credito</th></tr>
              </thead>
              <tbody>
                {data.titles.flatMap((item) =>
                  item.rows.map((row, index) => (
                    <tr key={`${item.key}-${index}`}>
                      {index === 0 ? (
                        <th scope="rowgroup" rowSpan={item.rows.length}>
                          {item.title}
                          <small>{KIND_LABEL[item.kind]} · {beneficiaries(item).length} beneficiari · {euro.format(item.creditEur)} €</small>
                        </th>
                      ) : null}
                      <td>{row.year}</td>
                      <td>{MEASURE[row.measure] ?? row.measure}</td>
                      <td>{row.company}</td>
                      <td className={styles.num}>{euro.format(row.amountEur)} €</td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className={styles.section} id="anni" aria-labelledby="anni-title">
        <p className={styles.eyebrow}>02 · Anno per anno</p>
        <h2 id="anni-title">Quando è stato riconosciuto</h2>
        <p className={styles.prose}>
          L&apos;anno è quello dell&apos;elenco ministeriale in cui compare il credito, non quello dell&apos;uscita del film. Il {peak.year} è
          l&apos;anno con più credito per opere natalizie.
        </p>
        <Years data={data} />
      </section>

      <section className={styles.section} id="tipo" aria-labelledby="tipo-title">
        <p className={styles.eyebrow}>03 · Sala, streaming e TV</p>
        <h2 id="tipo-title">Il Natale passa anche dalle piattaforme</h2>
        <p className={styles.prose}>
          {web
            ? `Dal 2023 ${web.titles} titoli sono opere per il web, cioè per le piattaforme di streaming: valgono ${mn(web.creditEur)} di euro, ${pct(web.creditEur, totals.creditEur)} del totale.`
            : null}{" "}
          La classificazione è quella degli elenchi: produzione di film, di opere TV o di opere web.
        </p>
        <Split data={data} />
      </section>

      <section className={styles.section} id="aliquote" aria-labelledby="aliquote-title">
        <p className={styles.eyebrow}>04 · Le regole</p>
        <h2 id="aliquote-title">Come funziona il credito e cosa cambia dal 2026</h2>
        <div className={styles.prose}>
          <p>
            Il tax credit copre una parte delle spese ammesse per produrre o distribuire un&apos;opera. L&apos;impresa non riceve denaro:
            usa il credito per pagare meno imposte.
          </p>
          <p>
            Il {data.rates.decree} modifica il {data.rates.amends}. Per i film ({data.rates.article.toLowerCase()}) le aliquote scendono così:
          </p>
        </div>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Aliquote del credito per i film" tabIndex={0}>
          <table className={`${styles.table} ${styles.rates}`}>
            <thead><tr><th scope="col">Chi produce</th><th scope="col" className={styles.num}>Prima</th><th scope="col" className={styles.num}>Dopo</th></tr></thead>
            <tbody>
              {data.rates.rows.map((row) => (
                <tr key={row.who}><th scope="row">{row.who}</th><td className={styles.num}>{row.before}%</td><td className={styles.num}>{row.after}%</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.note}>Percentuali del costo ammesso. Il decreto riduce anche le aliquote per le parti di costo più alte e i tetti per impresa.</p>
      </section>

      <section className={styles.section} id="metodo" aria-labelledby="metodo-title">
        <p className={styles.eyebrow}>05 · Metodo e limiti</p>
        <h2 id="metodo-title">Cosa contano questi numeri e cosa no</h2>
        <ul className={styles.prose}>
          <li>
            Sono crediti riconosciuti, non soldi usciti in un anno preciso: l&apos;impresa li usa nel tempo e una parte può non essere
            mai usata. Sono quindi una stima di quanto lo Stato rinuncia a incassare.
          </li>
          <li>
            Entrano solo i titoli con Natale, Babbo Natale, Christmas o Santa Claus nel titolo stampato negli elenchi. Abbiamo
            escluso questi titoli.{" "}
            {data.excluded.map((item, index) => (
              <span key={item.title}>{index ? " " : ""}{item.title}, {mn(item.creditEur)}: {item.reason}</span>
            ))}
          </li>
          <li>
            Gli elenchi si sovrappongono: la stessa domanda può comparire in due anni, oppure prima come richiesta preventiva e poi come
            definitiva. Abbiamo tenuto un solo importo per credito ed escluso {mn(data.repeatedEur)} di euro di importi ripetuti.
          </li>
          <li>Gli elenchi del 2025 e del 2026 non sono ancora pubblicati: i titoli natalizi più recenti non sono inclusi.</li>
          <li>Incassi e spettatori dei singoli film non sono inclusi in questa versione.</li>
        </ul>
      </section>

      <section className={styles.section} id="fonti" aria-labelledby="fonti-title">
        <p className={styles.eyebrow}>Fonti</p>
        <h2 id="fonti-title">Documenti ufficiali</h2>
        <ul className={styles.sources}>
          <li>
            Ministero della Cultura, Direzione generale Cinema e audiovisivo,{" "}
            <a href={data.sources.listsPage}>elenchi dei beneficiari del tax credit</a>:{" "}
            {lists.map((list, index) => (
              <span key={list.year}>{index ? ", " : ""}<a href={list.url}>{list.year}</a></span>
            ))}
            .
          </li>
          <li>
            <a href={data.sources.decree.url}>{data.rates.decree}</a>, che modifica il {data.rates.amends}.
          </li>
        </ul>
        <p className={styles.note}>Ogni file è stato scaricato e controllato con la sua impronta SHA-256: se il Ministero lo cambia, i numeri non vengono pubblicati finché non li ricontrolliamo.</p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
