import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import {
  beneficiaries,
  boxOfficeRows,
  externalInvestors,
  KIND_LABEL,
  platformTitles,
  QUALITY_LABEL,
  ranking,
  SECTOR_LABEL,
  type BoxOfficeRow,
  type Kind,
  type Sector,
  type TaxCreditNataleSnapshot,
} from "@/lib/tax-credit-natale";
import { loadTaxCreditNatale, TaxCreditNataleUnavailableError } from "@/lib/tax-credit-natale-store";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "./tax-credit-natale.module.css";

const PATH = "/studi/tax-credit-film-natale";
const title = "Tax credit ai film di Natale: quanto ha riconosciuto lo Stato dal 2014 al 2024";
const description =
  "Film, serie TV e opere per lo streaming di Natale: il credito d'imposta riconosciuto dal Ministero della Cultura titolo per titolo, quanto vale rispetto ai biglietti venduti, chi lo ha ricevuto e le nuove aliquote decise nel 2026.";

export const metadata = publicPageMetadata({
  path: "/studi/tax-credit-film-natale",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

// One verified snapshot per instance, read at request time from dvns_snapshots.
export const dynamic = "force-dynamic";

const euro = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const two = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const mn = (value: number) => `${(value >= 1e7 ? one : two).format(value / 1e6)} mln`;
const pct = (part: number, whole: number) => `${Math.round((100 * part) / whole)}%`;
/** Euro amounts per ticket or per euro: cents below 100, whole euro above. */
const unit = (value: number) => `${value >= 100 ? euro.format(value) : two.format(value)} €`;
const KINDS: Kind[] = ["cinema", "web", "tv"];
const MEASURE: Record<string, string> = {
  produzione: "Produzione",
  distribuzione: "Distribuzione nelle sale",
  "investitori esterni": "Investitori esterni",
  sviluppo: "Sviluppo del progetto",
};
const MEASURE_CLASS: Record<string, string> = {
  produzione: "production",
  distribuzione: "distribution",
  "investitori esterni": "investors",
  sviluppo: "development",
};
const SECTOR_ORDER: Sector[] = ["banca", "assicurazione", "altra_impresa", "societa_pubblica", "non_identificata"];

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

/** Box office cell: a partial figure is a floor, a missing one says so. */
function Takings({ row }: { row: BoxOfficeRow }) {
  const box = row.boxOffice;
  if (box.eur === null) return <>non trovato<small>{box.note}</small></>;
  return (
    <>
      {box.quality === "parziale" ? "almeno " : ""}
      {euro.format(box.eur)} €<small>{box.note}</small>
    </>
  );
}

function PerSpectator({ rows }: { rows: BoxOfficeRow[] }) {
  const counted = rows.filter((row) => row.perSpectator !== null);
  const max = Math.max(...counted.map((row) => row.perSpectator!));
  return (
    <figure className={`${styles.figure} ${styles.rankFigure}`} aria-labelledby="spettatore-caption">
      <figcaption id="spettatore-caption">
        <strong>Credito d&apos;imposta per spettatore</strong>
        <span>euro di credito per ogni biglietto staccato in Italia, film usciti in sala</span>
      </figcaption>
      <ol className={styles.rank} data-per-spectator>
        {counted.map((row) => (
          <li key={row.key} className={styles.cinema}>
            <span>
              {row.title} <span className={styles.meta}>· {euro.format(row.boxOffice.spectators!)} spettatori</span>
            </span>
            <strong>{unit(row.perSpectator!)}</strong>
            <span className={styles.rankTrack} aria-hidden="true">
              <span className={styles.rankBar} style={{ width: `max(2px, ${(100 * row.perSpectator!) / max}%)` }} />
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

function BoxOfficeTable({ rows }: { rows: BoxOfficeRow[] }) {
  return (
    <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Credito, incassi e spettatori per film" tabIndex={0}>
      <table className={`${styles.table} ${styles.boxTable}`}>
        <thead>
          <tr>
            <th scope="col">Film</th>
            <th scope="col" className={styles.num}>Credito</th>
            <th scope="col">Incasso in Italia</th>
            <th scope="col" className={styles.num}>Credito per euro incassato</th>
            <th scope="col" className={styles.num}>Spettatori</th>
            <th scope="col" className={styles.num}>Credito per spettatore</th>
            <th scope="col">Fonti</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} data-quality={row.boxOffice.quality}>
              <th scope="row">
                {row.title}
                <small>{QUALITY_LABEL[row.boxOffice.quality]}</small>
              </th>
              <td className={styles.num}>{euro.format(row.creditEur)} €</td>
              <td className={styles.takings}><Takings row={row} /></td>
              <td className={styles.num}>
                {row.perEuro === null ? "non calcolabile" : `${row.boxOffice.quality === "parziale" ? "al massimo " : ""}${unit(row.perEuro)}`}
              </td>
              <td className={styles.num}>{row.boxOffice.spectators === null ? "non trovati" : euro.format(row.boxOffice.spectators)}</td>
              <td className={styles.num}>{row.perSpectator === null ? "non calcolabile" : unit(row.perSpectator)}</td>
              <td className={styles.links}>
                {row.boxOffice.source ? <a href={row.boxOffice.source.url}>{row.boxOffice.source.label}</a> : null}
                {row.boxOffice.spectatorsSource && row.boxOffice.spectatorsSource.url !== row.boxOffice.source?.url ? (
                  <a href={row.boxOffice.spectatorsSource.url}>LUMIERE</a>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Measures({ data }: { data: TaxCreditNataleSnapshot }) {
  const total = data.totals.creditEur;
  const rows = Object.entries(data.byMeasure).sort((a, b) => b[1] - a[1]);
  return (
    <figure className={styles.figure} aria-labelledby="voci-caption">
      <figcaption id="voci-caption">
        <strong>A chi va il credito</strong>
        <span>quota del credito per voce degli elenchi</span>
      </figcaption>
      <div className={styles.split} aria-hidden="true">
        {rows.map(([measure, amount]) => (
          <span key={measure} className={styles[MEASURE_CLASS[measure] ?? "development"]} style={{ flexGrow: amount }} />
        ))}
      </div>
      <ul className={styles.splitRows}>
        {rows.map(([measure, amount]) => (
          <li key={measure} className={styles[MEASURE_CLASS[measure] ?? "development"]}>
            <span className={styles.swatch} aria-hidden="true" />
            <span>{MEASURE[measure] ?? measure}</span>
            <strong>{amount >= 1e6 ? mn(amount) : `${euro.format(amount)} €`} · {pct(amount, total)}</strong>
          </li>
        ))}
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

  const box = boxOfficeRows(data);
  const counted = box.filter((row) => row.perSpectator !== null);
  const topSpectator = counted[0];
  const exact = box.filter((row) => row.boxOffice.quality === "totale");
  const partial = box.filter((row) => row.boxOffice.quality === "parziale");
  const missing = box.filter((row) => row.boxOffice.eur === null);
  const overTakings = exact.filter((row) => row.perEuro! > 1).sort((a, b) => b.perEuro! - a.perEuro!);
  const exactCredit = exact.reduce((sum, row) => sum + row.creditEur, 0);
  const exactTakings = exact.reduce((sum, row) => sum + row.boxOffice.eur!, 0);
  const platform = platformTitles(data);
  const platformCredit = platform.reduce((sum, row) => sum + row.creditEur, 0);
  const covid = platform.filter((row) => row.boxOffice?.quality === "niente_sala");
  const investors = externalInvestors(data);
  const bySector = SECTOR_ORDER.map((sector) => ({
    sector,
    amount: investors.filter((item) => item.sector === sector).reduce((sum, item) => sum + item.investedEur, 0),
    count: investors.filter((item) => item.sector === sector).length,
  })).filter((slot) => slot.count > 0);
  const banks = bySector.find((slot) => slot.sector === "banca");
  const casino = investors.find((item) => item.sector === "societa_pubblica");
  const added = data.titles.filter((item) => item.grantzyEur !== undefined && !new RegExp(data.keyword, "iu").test(item.title));
  const repeatedGrantzy = data.grantzy.differences.reduce((sum, item) => sum + item.repeatedEur, 0);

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
          a {totals.titles} film, serie e opere per il web di Natale. In {overTakings.length} film usciti al cinema il credito è
          più alto dell&apos;incasso in sala. Il credito non arriva come un bonifico: le imprese lo usano per pagare
          meno tasse, anche negli anni successivi.
        </p>
        <dl className={styles.stats}>
          <div><dt>Credito riconosciuto</dt><dd>{mn(totals.creditEur)}</dd><span>euro, {first}-{last}</span></div>
          <div><dt>Titoli</dt><dd>{totals.titles}</dd><span>film, serie e opere web di Natale</span></div>
          <div><dt>Più credito per spettatore</dt><dd>{unit(topSpectator.perSpectator!)}</dd><span>{topSpectator.title}</span></div>
          <div><dt>Credito più alto dell&apos;incasso</dt><dd>{overTakings.length} film</dd><span>su {exact.length} con l&apos;incasso completo</span></div>
        </dl>
      </header>

      <section className={styles.section} id="titoli" aria-labelledby="titoli-title">
        <p className={styles.eyebrow}>01 · Titolo per titolo</p>
        <h2 id="titoli-title">Quanto credito ha avuto ogni film</h2>
        <p className={styles.prose}>
          In testa c&apos;è {top.title} con {mn(top.creditEur)} di euro. Contiamo i titoli con Natale, Babbo Natale o Christmas nel
          nome e, da questa versione, anche {added.length} film e serie usciti per le feste senza Natale nel titolo, come{" "}
          {added.filter((item) => item.release.channel === "sala").slice(0, 3).map((item) => item.title).join(", ").replace(/, ([^,]*)$/u, " e $1")}. Per molti titoli il credito non va solo a chi produce: lo
          ricevono anche il distributore e banche o aziende che hanno messo soldi nel film come investitori esterni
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

      <section className={styles.section} id="incassi" aria-labelledby="incassi-title">
        <p className={styles.eyebrow}>02 · Credito e biglietti</p>
        <h2 id="incassi-title">Quanto credito per ogni biglietto venduto</h2>
        <div className={styles.prose}>
          <p>
            Per i {box.length} film pensati per la sala mettiamo il credito accanto a due misure. Gli spettatori vengono tutti dalla
            stessa banca dati europea, quindi sono il confronto più omogeneo. L&apos;incasso in euro arriva invece da fonti diverse e
            non sempre copre tutta la programmazione.
          </p>
          <p>
            {topSpectator.title} ha avuto {unit(topSpectator.perSpectator!)} di credito per ogni spettatore.
            {overTakings.length > 0 ? (
              <>
                {" "}In {overTakings.length} film il credito supera l&apos;incasso:{" "}
                {overTakings.map((row, index) => (
                  <span key={row.key}>
                    {index ? (index === overTakings.length - 1 ? " e " : ", ") : ""}
                    {row.title} ({unit(row.perEuro!)}{index ? "" : " di credito per ogni euro incassato"})
                  </span>
                ))}
                .
              </>
            ) : null}{" "}
            Nei {exact.length} film con l&apos;incasso completo, in media, ogni euro di biglietti ha avuto{" "}
            {two.format(exactCredit / exactTakings)} € di credito.
          </p>
        </div>
        <PerSpectator rows={box} />
        <h3 className={styles.subtitle}>Film per film</h3>
        <p className={styles.note}>
          Per {partial.length} film l&apos;incasso è parziale: è un minimo, quindi il credito per euro incassato è un massimo. Per{" "}
          {missing.length} film l&apos;incasso non si trova e mostriamo solo il credito.
        </p>
        <BoxOfficeTable rows={box} />
        <aside className={styles.callout} aria-labelledby="limiti-title" id="limiti">
          <h3 id="limiti-title">I limiti di questo confronto</h3>
          <ul>
            <li>
              Gli incassi vengono da fonti diverse: MYmovies, Wikipedia e dati Cinetel ripresi da siti di settore. Alcuni sono fermi
              alle prime settimane o all&apos;anno solare. Accanto a ogni film trovi la fonte e cosa dice.
            </li>
            <li>
              Gli spettatori sono quelli di <a href={data.boxOfficeSources.lumiere.url}>LUMIERE</a>, la banca dati
              dell&apos;Osservatorio europeo dell&apos;audiovisivo, che per l&apos;Italia usa i dati Cinetel.
            </li>
            <li>Gli importi del credito sono quelli degli elenchi ufficiali del Ministero della Cultura.</li>
            <li>
              Rispetto alla prima versione di questo studio i titoli sono di più, quindi anche i totali sono diversi.
            </li>
          </ul>
        </aside>
      </section>

      <section className={styles.section} id="beneficiari" aria-labelledby="beneficiari-title">
        <p className={styles.eyebrow}>03 · Chi lo riceve</p>
        <h2 id="beneficiari-title">Produttori, distributori e investitori esterni</h2>
        <div className={styles.prose}>
          <p>
            La parte più grande va a chi produce il film. Il distributore riceve un credito per portarlo nelle sale. Poi ci sono gli
            investitori esterni: imprese che mettono soldi in un film e in cambio ottengono un credito d&apos;imposta, anche se
            fanno tutt&apos;altro mestiere.
          </p>
          <p>
            Su {mn(external)} di euro andati agli investitori esterni,{" "}
            {banks ? `${mn(banks.amount)} vanno a banche e società finanziarie` : null}
            {casino ? `, ${euro.format(casino.investedEur)} euro al casinò del Comune di Campione d'Italia` : null}. Tra gli altri ci
            sono un salumificio, un panificio industriale, un albergo e una pasticceria.
          </p>
        </div>
        <Measures data={data} />
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Investitori esterni" tabIndex={0}>
          <table className={`${styles.table} ${styles.investorTable}`}>
            <caption>Investitori esterni</caption>
            <thead>
              <tr><th scope="col">Società</th><th scope="col">Settore</th><th scope="col">Film</th><th scope="col" className={styles.num}>Credito</th></tr>
            </thead>
            <tbody>
              {investors.map((item) => (
                <tr key={item.key}>
                  <th scope="row">{item.name}</th>
                  <td>
                    {SECTOR_LABEL[item.sector]}
                    {item.activity ? <small>{item.activity}</small> : null}
                  </td>
                  <td>{item.titles.join(", ")}</td>
                  <td className={styles.num}>{euro.format(item.investedEur)} €</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              {bySector.map((slot) => (
                <tr key={slot.sector}>
                  <th scope="row" colSpan={3}>{SECTOR_LABEL[slot.sector]} · {slot.count} società</th>
                  <td className={styles.num}>{euro.format(slot.amount)} €</td>
                </tr>
              ))}
            </tfoot>
          </table>
        </div>
        <p className={styles.note}>
          Il settore lo abbiamo indicato noi, in base all&apos;attività nota di ogni società. Quelle segnate come non identificate
          compaiono negli elenchi solo con il nome, senza altre informazioni.
        </p>
        <details className={styles.details}>
          <summary>Tutti i beneficiari</summary>
          <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Tutti i beneficiari" tabIndex={0}>
            <table className={`${styles.table} ${styles.investorTable}`}>
              <thead>
                <tr><th scope="col">Società</th><th scope="col">Voci</th><th scope="col" className={styles.num}>Titoli</th><th scope="col" className={styles.num}>Credito</th></tr>
              </thead>
              <tbody>
                {data.beneficiaries.map((item) => (
                  <tr key={item.key}>
                    <th scope="row">{item.name}</th>
                    <td>{Object.keys(item.byMeasure).map((measure) => MEASURE[measure] ?? measure).join(", ")}</td>
                    <td className={styles.num}>{item.titles.length}</td>
                    <td className={styles.num}>{euro.format(item.creditEur)} €</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className={styles.section} id="anni" aria-labelledby="anni-title">
        <p className={styles.eyebrow}>04 · Anno per anno</p>
        <h2 id="anni-title">Quando è stato riconosciuto</h2>
        <p className={styles.prose}>
          L&apos;anno è quello dell&apos;elenco ministeriale in cui compare il credito, non quello dell&apos;uscita del film. Il {peak.year} è
          l&apos;anno con più credito per opere natalizie.
        </p>
        <Years data={data} />
      </section>

      <section className={styles.section} id="tipo" aria-labelledby="tipo-title">
        <p className={styles.eyebrow}>05 · Sala, streaming e TV</p>
        <h2 id="tipo-title">I titoli che non sono passati dal cinema</h2>
        <p className={styles.prose}>
          {platform.length} titoli non sono mai usciti in sala e valgono {mn(platformCredit)} di euro di credito.{" "}
          Di questi, {platform.length - covid.length} sono nati per Netflix, Prime Video o la Rai.{" "}
          {covid.length > 0 ? `Altri ${covid.length} erano film per il cinema, usciti direttamente in streaming nel 2020 con le sale chiuse per il Covid.` : null}{" "}
          Per questi titoli un confronto con gli incassi non ha senso.
          {web ? ` Gli elenchi classificano come opere per il web ${web.titles} titoli, per ${mn(web.creditEur)} di euro (${pct(web.creditEur, totals.creditEur)} del totale).` : null}
        </p>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Titoli usciti senza sala" tabIndex={0}>
          <table className={`${styles.table} ${styles.platformTable}`}>
            <thead>
              <tr><th scope="col">Titolo</th><th scope="col">Dove è uscito</th><th scope="col">Tipo negli elenchi</th><th scope="col" className={styles.num}>Credito</th></tr>
            </thead>
            <tbody>
              {platform.map((item) => (
                <tr key={item.key}>
                  <th scope="row">{item.title}</th>
                  <td>{item.release.where}</td>
                  <td>{KIND_LABEL[item.kind]}</td>
                  <td className={styles.num}>{euro.format(item.creditEur)} €</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Split data={data} />
      </section>

      <section className={styles.section} id="aliquote" aria-labelledby="aliquote-title">
        <p className={styles.eyebrow}>06 · Le regole</p>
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
        <p className={styles.eyebrow}>07 · Metodo e limiti</p>
        <h2 id="metodo-title">Cosa contano questi numeri e cosa no</h2>
        <ul className={styles.prose}>
          <li>
            Sono crediti riconosciuti, non soldi usciti in un anno preciso: l&apos;impresa li usa nel tempo e una parte può non essere
            mai usata. Sono quindi una stima di quanto lo Stato rinuncia a incassare.
          </li>
          <li>
            Entrano i titoli con Natale, Babbo Natale, Christmas o Santa Claus nel titolo stampato negli elenchi, più{" "}
            {added.length} film e serie di Natale senza la parola nel titolo: {added.map((item) => item.title).join(", ")}. Abbiamo
            escluso questi titoli.{" "}
            {data.excluded.map((item, index) => (
              <span key={item.title}>{index ? " " : ""}{item.title}, {mn(item.creditEur)}: {item.reason}</span>
            ))}
          </li>
          <li>
            Gli elenchi si sovrappongono: la stessa domanda può comparire in due anni, oppure prima come richiesta preventiva e poi come
            definitiva. Abbiamo tenuto un solo importo per credito ed escluso {mn(data.repeatedEur)} di euro di importi ripetuti.
          </li>
          {data.grantzy.differences.length > 0 ? (
            <li>
              Abbiamo ricontrollato una per una sugli elenchi del Ministero le righe raccolte da Grantzy. Tornano tutte, ma per{" "}
              {data.grantzy.differences.map((item) => item.title).join(" e ")} Grantzy somma due volte lo stesso credito, che compare
              in due elenchi: qui lo contiamo una volta sola, quindi {euro.format(repeatedGrantzy)} euro in meno.
            </li>
          ) : null}
          <li>Gli elenchi del 2025 e del 2026 non sono ancora pubblicati: i titoli natalizi più recenti non sono inclusi.</li>
          <li>
            Il credito per spettatore divide tutto il credito del film, comprese distribuzione e investitori esterni, per gli
            spettatori in Italia. Non tiene conto delle vendite all&apos;estero, della TV e dello streaming.
          </li>
        </ul>
      </section>

      <section className={styles.section} id="fonti" aria-labelledby="fonti-title">
        <p className={styles.eyebrow}>Fonti</p>
        <h2 id="fonti-title">Documenti e dati</h2>
        <ul className={styles.sources} data-official-sources>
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
        <ul className={styles.sources}>
          <li>
            L&apos;elenco dei titoli, le righe degli elenchi ministeriali per ogni film e gli incassi sono stati raccolti da{" "}
            <a href={data.grantzy.url}>Grantzy</a>, che ringraziamo.
          </li>
          <li>
            Spettatori in Italia: <a href={data.boxOfficeSources.lumiere.url}>{data.boxOfficeSources.lumiere.label}</a>.
          </li>
          <li>Incassi: la fonte di ogni cifra è nella tabella dei film, nella sezione Credito e biglietti.</li>
        </ul>
      </section>

      <section className={styles.section} id="partner" aria-labelledby="partner-title">
        <p className={styles.eyebrow}>Partner</p>
        <h2 id="partner-title">Partner dell&apos;analisi</h2>
        <p className={styles.prose}>
          Abbiamo preparato questa analisi in collaborazione con <a href={data.grantzy.url}>Grantzy</a>, che ha raccolto
          l&apos;elenco dei titoli, le righe degli elenchi ministeriali film per film e gli incassi.
        </p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
