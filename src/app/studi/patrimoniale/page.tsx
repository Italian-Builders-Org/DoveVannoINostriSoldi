import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import { pctOfGdp, scenarioTable, variantTable, type PatrimonialeSnapshot } from "@/lib/patrimoniale";
import { loadPatrimoniale, PatrimonialeUnavailableError } from "@/lib/patrimoniale-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "./patrimoniale.module.css";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

const PATH = "/studi/patrimoniale";
const title = "Patrimoniale: quanto potrebbe rendere e chi la pagherebbe";
const description =
  "Come è distribuita la ricchezza delle famiglie italiane, quali imposte sul patrimonio esistono già, cosa propongono gli atti in Parlamento, scenari di gettito dichiarati come ipotesi e il confronto con Svizzera, Norvegia, Spagna e Francia.";

export const metadata = publicPageMetadata({
  path: "/studi/patrimoniale",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

// One verified snapshot per instance, read at request time from dvns_snapshots.
export const dynamic = "force-dynamic";

const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const two = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
const pct = (value: number, digits = 1) => `${value.toLocaleString("it-IT", { minimumFractionDigits: 0, maximumFractionDigits: digits })}%`;
const bn = (value: number) => `${one.format(value)} miliardi`;
const mn = (value: number) => `${integer.format(value)} milioni`;
const euroK = (k: number) => (k === 1000 ? "1 milione" : k >= 1000 ? `${one.format(k / 1000).replace(/,0$/u, "")} milioni` : `${integer.format(Math.round(k * 1000))} euro`);
const quarter = (period: string) => period.replace(/^(\d{4})-Q(\d)$/u, "$2° trimestre $1");

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <p className="eyebrow">Studio · Fisco e ricchezza</p>
        <h1>Patrimoniale</h1>
        <p>Dati temporaneamente non disponibili: senza lo snapshot verificato non mostriamo numeri.</p>
      </div>
    </main>
  );
}

function Bands({ data }: { data: PatrimonialeSnapshot }) {
  const total = data.distribution.totalBn;
  const max = Math.max(...data.distribution.bands.map((band) => Math.max(band.householdsPct, (band.wealthBn / total) * 100)));
  return (
    <figure className={styles.figure} aria-labelledby="fasce-caption">
      <figcaption id="fasce-caption">
        <strong>Quota di famiglie e quota di ricchezza netta, per fascia di ricchezza</strong>
        <span>{quarter(data.distribution.period)} · conti distributivi BCE</span>
      </figcaption>
      <div className={styles.bars}>
        {data.distribution.bands.map((band) => {
          const share = (band.wealthBn / total) * 100;
          return (
            <div className={styles.barRow} key={band.group} data-band={band.group}>
              <span>{band.label}</span>
              <strong>{pct(share)} della ricchezza</strong>
              <span className={styles.pair} aria-hidden="true">
                <span className={styles.pairPeople} style={{ width: `${(band.householdsPct / max) * 100}%` }} />
                <span className={styles.pairWealth} style={{ width: `${(Math.max(share, 0.3) / max) * 100}%` }} />
              </span>
            </div>
          );
        })}
      </div>
      <p className={styles.legend}><span className={styles.legendPeople}>quota delle famiglie</span><span className={styles.legendWealth}>quota della ricchezza netta</span></p>
      <details className={styles.details}>
        <summary>I dati in tabella</summary>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Ricchezza per fascia" tabIndex={0}>
          <table className={styles.table}>
            <thead><tr><th scope="col">Fascia</th><th scope="col" className={styles.num}>Famiglie</th><th scope="col" className={styles.num}>Ricchezza netta</th><th scope="col" className={styles.num}>Media per famiglia</th><th scope="col" className={styles.num}>Soglia di ingresso</th></tr></thead>
            <tbody>
              {data.distribution.bands.map((band) => (
                <tr key={band.group}>
                  <th scope="row">{band.label}</th>
                  <td className={styles.num}>{band.householdsPct}%</td>
                  <td className={styles.num}>{bn(band.wealthBn)}</td>
                  <td className={styles.num}>{euroK(band.perHouseholdK)}</td>
                  <td className={styles.num}>{band.thresholdK === null ? "" : euroK(band.thresholdK)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

function Composition({ data }: { data: PatrimonialeSnapshot }) {
  const { all, top10 } = data.composition;
  const shares = all.items.map((item) => {
    const top = top10.items.find((t) => t.id === item.id)?.valueBn ?? 0;
    return { ...item, top, topShare: (top / item.valueBn) * 100 };
  });
  return (
    <figure className={styles.figure} aria-labelledby="composizione-caption">
      <figcaption id="composizione-caption">
        <strong>Quanta parte di ogni tipo di bene è del 10% più ricco</strong>
        <span>miliardi di euro e quota del decimo decile · {quarter(data.distribution.period)}</span>
      </figcaption>
      <div className={styles.bars}>
        {shares.filter((item) => item.valueBn >= 100).sort((a, b) => b.topShare - a.topShare).map((item) => (
          <div className={styles.barRow} key={item.id} data-asset={item.id}>
            <span>{item.label}</span>
            <strong>{pct(item.topShare, 0)} di {bn(item.valueBn)}</strong>
            <span className={styles.track} aria-hidden="true"><span className={styles.trackHigh} style={{ width: `${item.topShare}%` }} /></span>
          </div>
        ))}
      </div>
      <p className={styles.note}>
        Il 10% più ricco ha quasi tutte le partecipazioni in società non quotate e meno di metà delle case: una patrimoniale sui più ricchi
        colpirebbe soprattutto quote di imprese, che non hanno un prezzo di mercato.
      </p>
    </figure>
  );
}

/** The six OECD parts of taxes on property, in drawing order; 4500 and 4600 share one colour and one legend entry. */
const PROPERTY_SEGMENTS = [
  { codes: ["4100"], key: "immobili", label: "Imposte ricorrenti sugli immobili", hint: "voce 4100, in Italia l'IMU" },
  { codes: ["4200"], key: "netto", label: "Imposte ricorrenti sul patrimonio netto", hint: "voce 4200, la patrimoniale in senso stretto" },
  { codes: ["4300"], key: "successioni", label: "Imposte su successioni e donazioni", hint: "voce 4300" },
  { codes: ["4400"], key: "transazioni", label: "Imposte sulle transazioni finanziarie e di capitale", hint: "voce 4400, in Italia registro, bollo, ipotecarie e catastali" },
  { codes: ["4500", "4600"], key: "altre", label: "Altre imposte sul patrimonio", hint: "voci 4500 e 4600" },
] as const;

/** Two decimals for display; a published hair below zero (refunds) reads as 0,00, not -0,00. */
const pct2 = (value: number) => `${two.format(Math.abs(value) < 0.005 ? 0 : value)}%`;

function PropertyTaxes({ data }: { data: PatrimonialeSnapshot }) {
  const rows = data.international.composition;
  const max = Math.max(...rows.map((row) => row.pct4000));
  const segment = (row: (typeof rows)[number], codes: readonly string[]) => codes.reduce((sum, code) => sum + row.parts[code as keyof typeof row.parts], 0);
  return (
    <figure className={styles.figure} aria-labelledby="proprieta-caption">
      <figcaption id="proprieta-caption">
        <strong>Gettito delle imposte sul patrimonio, per tipo di imposta</strong>
        <span>percentuale del PIL · ultimo anno disponibile fino al 2024 · OCSE, voci 4100-4600</span>
      </figcaption>
      <ul className={styles.stackLegend} aria-label="Legenda">
        {PROPERTY_SEGMENTS.map((s) => (
          <li key={s.key}><span className={styles[`seg_${s.key}`]} aria-hidden="true" /><span>{s.label} <small>({s.hint})</small></span></li>
        ))}
      </ul>
      <div className={styles.stackRows} aria-hidden="true">
        {rows.map((row) => (
          <div className={`${styles.stackRow} ${row.code === "ITA" || row.code === "OECD_REP" ? styles.stackRowStrong : ""}`} key={row.code} data-stack={row.code}>
            <span className={styles.stackName}>{row.name}{row.year !== 2024 ? <small> {row.year}</small> : null}</span>
            <span className={styles.stackBar}>
              {PROPERTY_SEGMENTS.map((s) => {
                const value = segment(row, s.codes);
                return value > 0 ? <span key={s.key} className={styles[`seg_${s.key}`]} style={{ width: `${(value / max) * 100}%` }} title={`${s.label}: ${pct2(value)}`} /> : null;
              })}
            </span>
            <strong className={styles.stackTotal}>{pct2(row.pct4000)}</strong>
          </div>
        ))}
      </div>
      <details className={styles.details}>
        <summary>I dati in tabella</summary>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="proprieta-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.stackTable}`}>
            <caption id="proprieta-tabella">Imposte sul patrimonio per tipo, in percentuale del PIL. Ogni riga usa un solo anno.</caption>
            <thead>
              <tr>
                <th scope="col">Paese</th>
                <th scope="col">Anno</th>
                <th scope="col" className={styles.num}>Immobili (4100)</th>
                <th scope="col" className={styles.num}>Patrimonio netto (4200)</th>
                <th scope="col" className={styles.num}>Successioni (4300)</th>
                <th scope="col" className={styles.num}>Transazioni (4400)</th>
                <th scope="col" className={styles.num}>Altre (4500, 4600)</th>
                <th scope="col" className={styles.num}>Totale (4000)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.code} className={row.code === "ITA" ? styles.highlight : undefined} data-stack-row={row.code}>
                  <th scope="row">{row.name}</th>
                  <td>{row.year}</td>
                  {PROPERTY_SEGMENTS.map((s) => <td className={styles.num} key={s.key} data-part={s.key} data-value={segment(row, s.codes)}>{pct2(segment(row, s.codes))}</td>)}
                  <td className={styles.num} data-total={row.pct4000}>{pct2(row.pct4000)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

function ItalyPropertyDetail({ data }: { data: PatrimonialeSnapshot }) {
  const detail = data.international.italyDetail;
  const names: Record<string, string> = {
    "4100": "Imposte ricorrenti sugli immobili",
    "4200": "Imposte ricorrenti sul patrimonio netto",
    "4300": "Imposte su successioni e donazioni",
    "4400": "Imposte sulle transazioni finanziarie e di capitale",
    "4500": "Altre imposte una tantum sul patrimonio",
    "4600": "Altre imposte ricorrenti sul patrimonio",
  };
  return (
    <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="italia-voci" tabIndex={0}>
      <table className={`${styles.table} ${styles.italyTable}`}>
        <caption id="italia-voci">Italia, {detail.year}: le imposte dentro ogni voce, in milioni di euro</caption>
        <thead><tr><th scope="col">Voce OCSE e imposta</th><th scope="col" className={styles.num}>Milioni di euro</th><th scope="col" className={styles.num}>Quota del totale</th></tr></thead>
        <tbody>
          {detail.categories.map((category) => [
            <tr key={category.code} className={styles.categoryRow} data-italy-category={category.code}>
              <th scope="row">{category.code} · {names[category.code]}</th>
              <td className={styles.num}>{integer.format(category.mn)}</td>
              <td className={styles.num}>{pct((category.mn / detail.totalMn) * 100, 1)}</td>
            </tr>,
            ...(category.taxes.length
              ? category.taxes.map((tax) => (
                  <tr key={`${category.code}-${tax.id}`} data-italy-tax={tax.id}>
                    <th scope="row" className={styles.taxName}>{tax.label}<small lang="en">OCSE: {tax.oecdLabel}</small></th>
                    <td className={styles.num}>{integer.format(tax.mn)}</td>
                    <td className={styles.num}>{pct((tax.mn / detail.totalMn) * 100, 1)}</td>
                  </tr>
                ))
              : [<tr key={`${category.code}-nd`}><td className={styles.taxName} colSpan={3}>L&apos;OCSE non pubblica il dettaglio per imposta</td></tr>]),
          ])}
          <tr className={styles.categoryRow}>
            <th scope="row">4000 · Totale imposte sul patrimonio</th>
            <td className={styles.num} data-italy-total={detail.totalMn}>{integer.format(detail.totalMn)}</td>
            <td className={styles.num}>100%</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export default async function PatrimonialeStudy() {
  let data: PatrimonialeSnapshot;
  try {
    data = await loadPatrimoniale();
  } catch (error) {
    if (error instanceof PatrimonialeUnavailableError) return <Unavailable />;
    throw error;
  }
  const d = data.distribution;
  const s = data.scenarios;
  const avs = data.proposals.avs;
  const intl = data.international;
  const gdp = data.gdp2025Mn;
  const table = scenarioTable(s);
  const variants = variantTable(s);
  const first = data.shareSeries[0];
  const level = (k: number) => data.tail.levels.find((l) => l.thresholdK === k)!;
  const cell = (k: number, rate: number) => s.grid.find((c) => c.thresholdK === k && c.ratePct === rate)!;
  const avsRevenue = Object.fromEntries(avs.revenue.map((r) => [r.variant, r.revenueBn]));
  const swissPersons = intl.series.at(-1)?.CHE ?? 0;
  const norwayPersons = intl.series.at(-1)?.NOR ?? 0;
  const source = (id: string) => {
    const found = data.sources.find((s) => s.id === id);
    if (!found) throw new Error(`patrimoniale: fonte ${id} assente`);
    return found.url;
  };
  const oecdCountries = intl.composition.filter((row) => row.code !== "OECD_REP");
  const italyComposition = oecdCountries.find((row) => row.code === "ITA")!;
  const italyPropertyRank = oecdCountries.findIndex((row) => row.code === "ITA") + 1;
  const countryCount = oecdCountries.length;
  const olderRows = oecdCountries.filter((row) => row.year !== 2024);
  const italyMainShare = ((italyComposition.parts["4100"] + italyComposition.parts["4400"]) / italyComposition.pct4000) * 100;
  const seriesYears = [1995, 2000, 2005, 2010, 2015, 2017, 2018, 2020, 2022, 2024];
  const regions = [...data.territory.regions].sort((a, b) => b.ratioMain - a.ratioMain);
  const italy = data.euroArea.find((row) => row.area === "IT")!;
  const italyRank = data.euroArea.filter((row) => row.area !== "I10").findIndex((row) => row.area === "IT") + 1;
  const countries = data.euroArea.filter((row) => row.area !== "I10").length;

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/studi">Studi</Link> <span aria-hidden="true">/</span> <span>Patrimoniale</span>
      </nav>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Fisco e ricchezza · dati al {data.observedAt.split("-").reverse().join("/")}</p>
        <h1>{title}</h1>
        <p className={styles.dek}>
          Le famiglie italiane possiedono {bn(d.totalBn)} di euro di ricchezza netta, e il {pct(d.top10Pct)} è del 10% più ricco. Una
          patrimoniale sopra il milione di euro con aliquota dell&apos;1% darebbe in teoria {bn(cell(1000, 1).revenueBn)}; con le case ai
          valori catastali e le imprese esenti scende a {bn(variants.rows[0].cells.at(-1)!.revenueBn)}. Nei Paesi che la applicano
          davvero l&apos;incasso va dallo {pct(intl.series.at(-1)?.FRA ?? 0, 2)} all&apos;{pct(swissPersons, 2)} del PIL. Questo studio mostra
          numeri e ipotesi, senza prendere posizione.
        </p>
        <dl className={styles.stats}>
          <div><dt>Ricchezza netta delle famiglie</dt><dd>{one.format(d.totalBn / 1000)} mila mld</dd><span>{quarter(d.period)}, BCE</span></div>
          <div><dt>Quota del 10% più ricco</dt><dd>{pct(d.top10Pct)}</dd><span>era il {pct(first.top10Pct)} nel {first.period.slice(0, 4)}</span></div>
          <div><dt>Famiglie sopra 1 milione</dt><dd>{one.format(level(1000).households / 1e6)} milioni</dd><span>stima del modello, {pct((level(1000).households / (d.households * 1e6)) * 100)} delle famiglie</span></div>
          <div><dt>Quota della metà più povera</dt><dd>{pct(d.bottom50Pct)}</dd><span>della ricchezza netta, BCE</span></div>
        </dl>
      </header>

      <section className={styles.section} id="esistenti" aria-labelledby="esistenti-title">
        <p className={styles.eyebrow}>01 · Cosa c&apos;è già</p>
        <h2 id="esistenti-title">Le imposte sul patrimonio che l&apos;Italia applica già</h2>
        <div className={styles.prose}>
          <p>
            In Italia non esiste un&apos;imposta sul patrimonio complessivo, ma diversi beni sono già tassati per il solo fatto di
            possederli: le case con l&apos;IMU, i conti e gli investimenti con l&apos;imposta di bollo, gli immobili e le attività
            all&apos;estero con IVIE e IVAFE. Nel 2018, secondo la Banca d&apos;Italia, queste imposte valevano circa{" "}
            {integer.format(data.existingContext.ricottiTotalBn)} miliardi.
          </p>
        </div>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="esistenti-tabella" tabIndex={0}>
          <table className={styles.table}>
            <caption id="esistenti-tabella">Gettito delle imposte sul patrimonio già in vigore, milioni di euro</caption>
            <thead><tr><th scope="col">Imposta</th><th scope="col">Anno</th><th scope="col" className={styles.num}>Gettito</th><th scope="col" className={styles.num}>Quota del PIL 2025</th><th scope="col">Come è misurato</th></tr></thead>
            <tbody>
              {data.existingTaxes.map((tax) => (
                <tr key={tax.id} data-tax={tax.id}>
                  <th scope="row">{tax.label}</th>
                  <td>{tax.year}</td>
                  <td className={styles.num}>{one.format(tax.valueMn).replace(/,0$/u, "")}</td>
                  <td className={styles.num}>{pct(tax.pctGdp, 3)}</td>
                  <td>{tax.basis}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.note}>
          Fonti: MEF, Bollettino delle entrate tributarie di dicembre 2025, e analisi delle dichiarazioni IRPEF 2024. Le voci non vanno
          sommate: hanno anni e criteri di misura diversi. Il bollo comprende tutte le sue forme, non solo conti e investimenti; nel 2025 è
          cresciuto soprattutto perché la legge di bilancio ha cambiato il modo di versare il bollo sui prodotti assicurativi. Nelle statistiche OCSE l&apos;Italia risulta
          quasi a zero tra le imposte ricorrenti sul patrimonio netto ({pct(intl.ranking.find((r) => r.code === "ITA")?.pct4200 ?? 0, 3)} del PIL),
          perché IMU e bollo sono classificati come imposte sugli immobili e sulle transazioni.
        </p>
      </section>

      <section className={styles.section} id="distribuzione" aria-labelledby="distribuzione-title">
        <p className={styles.eyebrow}>02 · La ricchezza</p>
        <h2 id="distribuzione-title">Come è distribuita la ricchezza delle famiglie</h2>
        <div className={styles.prose}>
          <p>
            Le {one.format(d.households)} milioni di famiglie italiane hanno in media {euroK(d.meanK)} di ricchezza netta, ma la metà ne ha
            meno di {euroK(d.medianK)}. Il 10% più ricco possiede il {pct(d.top10Pct)} del totale, il 5% più ricco il {pct(d.top5Pct)}, la
            metà più povera il {pct(d.bottom50Pct)}. Per entrare nel 10% più ricco servono {euroK(d.bands.at(-1)!.thresholdK!)}.
          </p>
          <p>
            Dal {first.period.slice(0, 4)} la quota del 10% più ricco è salita di {one.format(d.top10Pct - first.top10Pct)} punti. Tra i{" "}
            {countries} Paesi dell&apos;area euro con questi conti l&apos;Italia è {italyRank}ª per concentrazione al vertice ({pct(italy.top10Pct)}{" "}
            contro il {pct(data.euroArea.find((row) => row.area === "I10")?.top10Pct ?? 0)} della media dell&apos;area).
          </p>
        </div>
        <Bands data={data} />
        <div className={styles.split}>
          <Composition data={data} />
          <figure className={styles.figure} aria-labelledby="serie-caption">
            <figcaption id="serie-caption">
              <strong>Quota della ricchezza del 10% più ricco</strong>
              <span>quarto trimestre di ogni anno · BCE</span>
            </figcaption>
            <div className={styles.bars}>
              {data.shareSeries.map((point) => (
                <div className={styles.barRow} key={point.period} data-period={point.period}>
                  <span>{point.period.endsWith("Q4") ? point.period.slice(0, 4) : quarter(point.period)}</span>
                  <strong>{pct(point.top10Pct)}</strong>
                  <span className={styles.track} aria-hidden="true"><span className={styles.trackHigh} style={{ width: `${point.top10Pct}%` }} /></span>
                </div>
              ))}
            </div>
          </figure>
        </div>
        <details className={styles.details}>
          <summary>Il confronto con l&apos;area euro</summary>
          <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Concentrazione della ricchezza nell'area euro" tabIndex={0}>
            <table className={styles.table}>
              <thead><tr><th scope="col">Paese</th><th scope="col" className={styles.num}>10% più ricco</th><th scope="col" className={styles.num}>5% più ricco</th><th scope="col" className={styles.num}>50% più povero</th><th scope="col" className={styles.num}>Indice di Gini</th></tr></thead>
              <tbody>
                {data.euroArea.map((row) => (
                  <tr key={row.area} className={row.area === "IT" ? styles.highlight : undefined} data-area={row.area}>
                    <th scope="row">{row.name}</th>
                    <td className={styles.num}>{pct(row.top10Pct)}</td>
                    <td className={styles.num}>{pct(row.top5Pct)}</td>
                    <td className={styles.num}>{pct(row.bottom50Pct)}</td>
                    <td className={styles.num}>{one.format(row.gini)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className={styles.section} id="chi" aria-labelledby="chi-title">
        <p className={styles.eyebrow}>03 · Chi la pagherebbe</p>
        <h2 id="chi-title">Quante famiglie sopra ogni soglia, e dove</h2>
        <div className={styles.prose}>
          <p>
            La BCE pubblica la ricchezza per decili ma non dice quante famiglie superano 1, 2 o 5 milioni. Per stimarlo abbiamo descritto
            il 10% più ricco con una distribuzione di Pareto, la forma usata di norma per i patrimoni più alti, calibrata su due numeri
            pubblicati: la soglia d&apos;ingresso nel decile e la sua ricchezza media. Il modello ricostruisce la quota del 5% più ricco al{" "}
            {pct(data.tail.check.modelPct)}, contro il {pct(data.tail.check.publishedPct)} pubblicato.
          </p>
        </div>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="soglie-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.levelsTable}`}>
            <caption id="soglie-tabella">Famiglie con ricchezza netta sopra la soglia, stima del modello</caption>
            <thead><tr><th scope="col">Soglia</th><th scope="col" className={styles.num}>Famiglie</th><th scope="col" className={styles.num}>Quota delle famiglie</th><th scope="col" className={styles.num}>La loro ricchezza</th></tr></thead>
            <tbody>
              {data.tail.levels.map((row) => (
                <tr key={row.thresholdK} data-level={row.thresholdK}>
                  <th scope="row">{euroK(row.thresholdK)}{row.extrapolated ? <small className={styles.flag}>estrapolato</small> : null}</th>
                  <td className={styles.num}>{integer.format(Math.round(row.households / 1000) * 1000)}</td>
                  <td className={styles.num}>{pct((row.households / (d.households * 1e6)) * 100, 2)}</td>
                  <td className={styles.num}>{bn(row.wealthBn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.note}>
          Sono famiglie, non persone: una patrimoniale individuale, come quelle in discussione, colpirebbe meno contribuenti perché il
          patrimonio di una coppia si divide in due. Oltre i {euroK(data.tail.check.thresholdK)} il modello va oltre l&apos;ultimo dato che
          possiamo verificare, e più la soglia è alta più la stima è incerta.
        </p>
        <h3 className={styles.subtitle}>Il territorio</h3>
        <div className={styles.prose}>
          <p>
            Secondo l&apos;indagine della Banca d&apos;Italia sul 2022, una famiglia del Nord ha in media{" "}
            {integer.format(data.territory.areas[0].meanEuro)} euro di ricchezza netta, una del Centro{" "}
            {integer.format(data.territory.areas[1].meanEuro)}, una del Sud e delle Isole {integer.format(data.territory.areas[2].meanEuro)}.
            Le mediane sono molto più vicine ({integer.format(data.territory.areas[0].medianEuro)}, {integer.format(data.territory.areas[1].medianEuro)} e{" "}
            {integer.format(data.territory.areas[2].medianEuro)} euro): la differenza tra le medie viene soprattutto dai patrimoni più alti, più frequenti al Nord.
          </p>
        </div>
        <details className={styles.details}>
          <summary>Case per regione: valore di mercato e valore usato per l&apos;IMU</summary>
          <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Valore delle abitazioni per regione" tabIndex={0}>
            <table className={styles.table}>
              <thead><tr><th scope="col">Regione</th><th scope="col" className={styles.num}>Case delle persone fisiche</th><th scope="col" className={styles.num}>Abitazione principale media</th><th scope="col" className={styles.num}>Valore di mercato su valore IMU</th></tr></thead>
              <tbody>
                {regions.map((row) => (
                  <tr key={row.region} data-region={row.region}>
                    <th scope="row">{row.region}</th>
                    <td className={styles.num}>{bn(row.valueBn)}</td>
                    <td className={styles.num}>{integer.format(row.mainHomeEuro)} euro</td>
                    <td className={styles.num}>{two.format(row.ratioMain)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.note}>Fonte: Agenzia delle Entrate e MEF, Gli immobili in Italia 2026, anno d&apos;imposta 2023, tabelle 2.2 e 3.7.</p>
        </details>
      </section>

      <section className={styles.section} id="proposte" aria-labelledby="proposte-title">
        <p className={styles.eyebrow}>04 · Le proposte</p>
        <h2 id="proposte-title">Cosa c&apos;è in Parlamento</h2>
        <div className={styles.prose}>
          <p>
            Nella XIX legislatura non c&apos;è una proposta di legge sulla patrimoniale in esame. Ci sono due atti.
          </p>
          <ul>
            <li>
              L&apos;emendamento {avs.act.replace("A.C. 3174-bis, emendamento ", "")} di {avs.group} alla legge di bilancio 2027. Introduce
              un&apos;imposta sul patrimonio netto delle persone fisiche oltre {euroK(avs.exemptEuro / 1000)} di euro, con aliquote del{" "}
              {avs.schedule.map((step) => pct(step.ratePct)).join(", ")} su scaglioni che partono da{" "}
              {avs.schedule.map((step) => euroK(step.fromK)).join(", ")}. La prima casa è esente fino a{" "}
              {integer.format(avs.mainHomeExemptEuro)} euro, IMU, IVIE, IVAFE e bollo si detraggono dall&apos;imposta, e il totale non può
              superare il {avs.capPctIncome}% del reddito. Il testo non indica il gettito. {avs.status}.
            </li>
            <li>
              Il disegno di legge {data.proposals.s2102.act}, «{data.proposals.s2102.title}», di {data.proposals.s2102.initiative.toLowerCase()},
              presentato al Senato il 19 novembre 2026. {data.proposals.s2102.status}.
            </li>
          </ul>
        </div>
      </section>

      <section className={styles.section} id="scenari" aria-labelledby="scenari-title">
        <p className={styles.eyebrow}>05 · Scenari</p>
        <h2 id="scenari-title">Quanto potrebbe rendere: tre leve</h2>
        <div className={styles.prose}>
          <p>
            Il gettito dipende da tre scelte: la soglia, l&apos;aliquota e cosa si conta nel patrimonio. La prima tabella applica
            un&apos;aliquota unica alla parte di patrimonio sopra la soglia, valutando tutto ai prezzi di mercato. Sono ipotesi, non
            previsioni: non tengono conto di chi sposta i beni, li sottovaluta o se ne va.
          </p>
        </div>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="scenari-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.scenarioTable}`}>
            <caption id="scenari-tabella">Gettito teorico annuo, miliardi di euro (tra parentesi la quota del PIL)</caption>
            <thead>
              <tr>
                <th scope="col">Soglia per famiglia</th>
                {table.columns.map((rate) => <th scope="col" className={styles.num} key={rate}>Aliquota {pct(rate)}</th>)}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row) => (
                <tr key={row.thresholdK} data-scenario-row={row.thresholdK}>
                  <th scope="row">{euroK(row.thresholdK)}</th>
                  {row.cells.map((c, index) => (
                    <td className={styles.num} key={index} data-revenue={c?.revenueBn}>{c ? `${one.format(c.revenueBn)} (${pct(pctOfGdp(c.revenueBn, gdp), 2)})` : "n.d."}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className={styles.prose}>
          <p>
            Nessun Paese incassa cifre simili. La Svizzera, dove l&apos;imposta parte da poche decine di migliaia di franchi, raccoglie
            dalle persone l&apos;{pct(swissPersons, 2)} del PIL, la Norvegia lo {pct(norwayPersons, 2)}. La seconda tabella mostra quanto
            pesano due scelte che quasi tutti i sistemi fanno, con aliquota dell&apos;{pct(s.variantRatePct)}:
          </p>
          <ul>
            <li>
              Valutare le case come per l&apos;IMU: il valore di mercato è in media {two.format(data.existingContext.ratioVsmVip)} volte
              quello catastale e le case sono il {pct(s.housingSharePct)} dei beni del 10% più ricco.
            </li>
            <li>Esentare imprese e partecipazioni non quotate, come fa la Spagna per le imprese di famiglia: sono il {pct(s.businessSharePct)} dei beni del 10% più ricco.</li>
          </ul>
        </div>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="varianti-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.scenarioTable}`}>
            <caption id="varianti-tabella">Gettito teorico con aliquota dell&apos;{pct(s.variantRatePct)}, miliardi di euro</caption>
            <thead>
              <tr>
                <th scope="col">Soglia per famiglia</th>
                {variants.columns.map((v) => <th scope="col" className={styles.num} key={v.id}>{v.label}{v.erosionPct ? ` (base −${pct(v.erosionPct)})` : ""}</th>)}
              </tr>
            </thead>
            <tbody>
              {variants.rows.map((row) => (
                <tr key={row.thresholdK} data-variant-row={row.thresholdK}>
                  <th scope="row">{euroK(row.thresholdK)}</th>
                  {row.cells.map((c, index) => <td className={styles.num} key={index}>{c ? one.format(c.revenueBn) : "n.d."}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className={styles.warning}>
          <p>
            Applicata alla stessa distribuzione, l&apos;imposta dell&apos;emendamento {avs.act.replace("A.C. 3174-bis, emendamento ", "")} darebbe in
            teoria {bn(avsRevenue.piena)} con tutto ai valori di mercato e {bn(avsRevenue.catastoImprese)} con case al catasto e imprese
            esenti. Il calcolo è per famiglia e non considera l&apos;esenzione della prima casa, le detrazioni di IMU e bollo e il tetto
            sul reddito, che riducono ancora l&apos;imposta. Tutti i patrimoni colpiti stanno nella parte estrapolata della distribuzione,
            sopra {euroK(data.tail.check.thresholdK)}: è la stima più incerta della pagina.
          </p>
        </div>
        <p className={styles.note}>{s.note}</p>
      </section>

      <section className={styles.section} id="effetti" aria-labelledby="effetti-title">
        <p className={styles.eyebrow}>06 · Effetti</p>
        <h2 id="effetti-title">Perché l&apos;incasso reale è più basso</h2>
        <div className={styles.prose}>
          <p>
            Le fonti ufficiali che abbiamo non misurano quante persone o quanti capitali si spostano per una patrimoniale. Mostrano però
            quanto il gettito dipenda dalle regole, e quali scelte lo riducono.
          </p>
          <ul>
            <li>
              In Francia l&apos;imposta sulla fortuna rendeva lo {pct(intl.series.find((r) => r.year === 2017)?.FRA ?? 0, 2)} del PIL nel
              2017. Dal 2018 è limitata agli immobili e rende lo {pct(intl.series.find((r) => r.year === 2018)?.FRA ?? 0, 2)}: è bastato
              togliere dalla base titoli e partecipazioni.
            </li>
            <li>
              In Spagna l&apos;imposta temporanea sulle grandi fortune ha reso {integer.format(intl.spain.itsgf2023Mn)} milioni nel 2023,{" "}
              {integer.format(intl.spain.itsgf2024Mn)} nel 2024 e circa {integer.format(intl.spain.itsgf2025Mn)} nel 2025. Nel 2024 le due
              imposte insieme hanno reso {two.format(intl.spain.revenue2024Euro / 1e9)} miliardi; le regioni possono ridurre quella ordinaria
              fino ad azzerarla, come fa Madrid con una riduzione del 100%.
            </li>
            <li>
              Le case hanno un valore catastale e le azioni quotate un prezzo, ma le imprese non quotate no: nel 10% più ricco valgono il{" "}
              {pct(s.businessSharePct)} dei beni. Ogni sistema le stima in modo diverso, e le stime sono il punto più facile da contestare.
            </li>
            <li>
              Una base catastale tratterebbe in modo diverso case con lo stesso valore: il rapporto tra valore di mercato e valore IMU va da{" "}
              {two.format(regions.at(-1)!.ratioMain)} in {regions.at(-1)!.region} a {two.format(regions[0].ratioMain)} in {regions[0].region}.
            </li>
            <li>
              Chi ha un patrimonio alto e un reddito basso deve vendere beni per pagare. Per questo l&apos;emendamento AVS mette un tetto al{" "}
              {avs.capPctIncome}% del reddito, come fa la Spagna, dove imposta sul patrimonio e IRPEF insieme non possono superare il{" "}
              {intl.spain.capPctIncome}% della base IRPF.
            </li>
            <li>
              Chi ha case e investimenti paga già IMU e bollo. Se diventano detraibili, come prevede l&apos;emendamento AVS, il gettito netto
              della nuova imposta scende di quanto i contribuenti ne pagano già.
            </li>
          </ul>
        </div>
      </section>

      <section className={styles.section} id="imposte-patrimonio" aria-labelledby="imposte-patrimonio-title">
        <p className={styles.eyebrow}>07 · Negli altri Paesi</p>
        <h2 id="imposte-patrimonio-title">Quanto incassano i Paesi da tutte le imposte sul patrimonio</h2>
        <p className={styles.subhead}>Gettito in percentuale del PIL, diviso per tipo di imposta · OCSE, voci 4100-4600</p>
        <div className={styles.prose}>
          <p>
            «Patrimoniale» si usa per cose molto diverse: l&apos;IMU sulla casa, l&apos;imposta di registro quando si compra un immobile, le
            successioni, un prelievo annuo sul patrimonio netto. Il grafico le separa. In Italia nel {italyComposition.year} queste imposte valgono
            il {pct(italyComposition.pct4000, 2)} del PIL, {italyPropertyRank}° posto su {countryCount} Paesi OCSE. Il {pct(italyMainShare, 0)} viene da due
            voci: l&apos;IMU (voce 4100) e le imposte su atti e transazioni come registro e bollo (voce 4400). La patrimoniale in senso stretto, la voce
            4200, vale lo {pct(italyComposition.parts["4200"], 3)}.
          </p>
        </div>
        <PropertyTaxes data={data} />
        <p className={styles.note}>
          Il grafico segue la figura 4 dell&apos;Osservatorio sui conti pubblici italiani, che usa gli stessi dati OCSE per il {intl.ocpiFigure.year}.
          Lì la voce «altre tasse» mette insieme il patrimonio netto (4200) e le transazioni ({intl.ocpiFigure.otherIncludes}); qui sono separate, così
          si vede quanto pesa la patrimoniale vera e propria. Per ogni Paese l&apos;anno è l&apos;ultimo in cui l&apos;OCSE pubblica il totale e tutte le
          voci{olderRows.length ? `: per ${olderRows.map((row) => `${row.name} (${row.year})`).join(", ")} il dettaglio più recente è precedente al 2024` : ""}. Fonti:{" "}
          <a href={source("ocseComposizione")} target="_blank" rel="noreferrer">dati OCSE per Paese</a>,{" "}
          <a href={source("ocpiEuropa")} target="_blank" rel="noreferrer">Osservatorio CPI, Le imposte patrimoniali in Europa</a>.
        </p>
        <h3 className={styles.subtitle} id="italia-per-imposta">Che cosa c&apos;è dentro ogni voce, in Italia</h3>
        <ItalyPropertyDetail data={data} />
        <p className={styles.note}>
          Sotto ogni nome c&apos;è l&apos;etichetta originale dell&apos;OCSE. Queste cifre riguardano tutte le amministrazioni pubbliche e seguono la
          classificazione OCSE, quindi non coincidono con il bilancio dello Stato: per il {intl.italyDetail.mef.year} il Bollettino delle entrate del
          MEF riporta {integer.format(intl.italyDetail.mef.registroMn)} milioni di imposta di registro, {integer.format(intl.italyDetail.mef.bolloMn)} di
          bollo, {integer.format(intl.italyDetail.mef.ipotecarieMn)} di imposte ipotecarie e {integer.format(intl.italyDetail.mef.catastaliMn)} di diritti
          catastali. La riga OCSE «Registration tax» è quasi il doppio del registro MEF e l&apos;OCSE non pubblica che cosa contenga oltre
          all&apos;imposta di registro: va letta come voce OCSE, non come gettito del solo registro. Fonti:{" "}
          <a href={source("ocseItaliaDettaglio")} target="_blank" rel="noreferrer">dati OCSE per l&apos;Italia, per imposta</a>,{" "}
          <a href={source("mef")} target="_blank" rel="noreferrer">Bollettino delle entrate tributarie, dicembre 2025</a>.
        </p>
      </section>

      <section className={styles.section} id="estero" aria-labelledby="estero-title">
        <p className={styles.eyebrow}>08 · La patrimoniale in senso stretto</p>
        <h2 id="estero-title">Quanto incassano i Paesi dalle imposte ricorrenti sul patrimonio netto</h2>
        <p className={styles.subhead}>Gettito in percentuale del PIL · Persone fisiche e società · OCSE, voce 4200</p>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="ocse-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.oecdTable}`}>
            <caption id="ocse-tabella">Imposte ricorrenti sul patrimonio netto per Paese, in percentuale del PIL. Le due colonne usano lo stesso anno.</caption>
            <thead>
              <tr>
                <th scope="col">Paese</th>
                <th scope="col">Anno</th>
                <th scope="col" className={styles.num}>Voce 4200, persone fisiche e società</th>
                <th scope="col" className={styles.num}>Di cui persone fisiche (voce 4210)</th>
              </tr>
            </thead>
            <tbody>
              {intl.ranking.map((row) => (
                <tr key={row.code} className={row.code === "ITA" ? styles.highlight : undefined} data-oecd={row.code}>
                  <th scope="row">{row.name}</th>
                  <td data-year-cell>{row.year}</td>
                  <td className={styles.num} data-pct4200={row.pct4200}>{pct(row.pct4200, 3)}</td>
                  <td className={styles.num} data-pct4210={row.pct4210 ?? "nd"}>
                    {row.pct4210 === null ? <abbr title={`Dato delle persone fisiche non pubblicato dall'OCSE per il ${row.year}`}>n.d.</abbr> : pct(row.pct4210, 3)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.note}>
          Per ogni Paese l&apos;anno è l&apos;ultimo disponibile fino al 2024, uguale per le due colonne. «n.d.» vuol dire che l&apos;OCSE non
          pubblica il dato delle persone fisiche per quell&apos;anno; uno 0 è invece un valore pubblicato. Dove le persone fisiche sono a 0, come in
          Lussemburgo, Belgio e Italia, il gettito della voce 4200 viene dalle società (voce 4220). La media OCSE della voce 4210 risulta più
          alta di quella della 4200: sono due medie pubblicate separatamente, da non leggere come parte e totale. Gli altri Paesi OCSE non hanno
          gettito in questa voce, o ne hanno meno dello 0,001% del PIL. Dati OCSE: {" "}
          <a href={data.sources.find((s) => s.id === "ocse")!.url} target="_blank" rel="noreferrer">voce 4200</a>,{" "}
          <a href={data.sources.find((s) => s.id === "ocse4210")!.url} target="_blank" rel="noreferrer">voce 4210</a>.
        </p>
        <div className={styles.callout} id="che-cosa-conta">
          <h3>Che cosa conta come patrimoniale?</h3>
          <p>Nelle statistiche dell&apos;OCSE ci sono tre voci diverse, e ognuna risponde a una domanda diversa.</p>
          <ul>
            <li>
              La voce 4000 dice quanto si incassa in tutto dalle imposte sulla proprietà e sui suoi trasferimenti. Comprende, tra le altre, le
              imposte sugli immobili come l&apos;IMU, quelle sulle successioni e donazioni e quelle su certe transazioni.
            </li>
            <li>
              La voce 4200 dice quanto si incassa dai prelievi ricorrenti sul patrimonio netto, cioè su quello che si possiede meno i debiti. È
              una parte della 4000 e comprende sia le persone fisiche sia le società. L&apos;IMU non ci rientra, perché colpisce gli immobili senza
              sottrarre i debiti, e nemmeno l&apos;imposta sulle successioni, che si paga una volta sola, quando il patrimonio passa di mano.
            </li>
            <li>
              La voce 4210 dice quanta parte di quel gettito viene dalle persone fisiche. È la più adatta per discutere di una patrimoniale
              personale, ma il codice da solo non dice da quale soglia si paga: per parlare di «grandi patrimoni» servono anche le regole di ogni
              Paese. La voce corrispondente per le società è la 4220.
            </li>
          </ul>
          <p className={styles.note}>
            Fonte: <a href={data.sources.find((s) => s.id === "ocseGuida")!.url} target="_blank" rel="noreferrer">guida OCSE alla classificazione delle imposte</a>, paragrafi 48-53.
          </p>
        </div>
        <h3 className={styles.subtitle} id="esempio-italiano">Perché sull&apos;Italia circolano cifre tanto diverse</h3>
        <div className={styles.prose}>
          <p>
            Dipende da cosa si conta e rispetto a cosa. Nella stessa banca dati OCSE la voce 4200 vale lo{" "}
            {pct(intl.italyExample.oecd.at(-1)!.pct4200, 3)} del PIL nel {intl.italyExample.oecd.at(-1)!.year}, mentre la 4000, che comprende
            anche l&apos;IMU e le successioni, vale il {pct(intl.italyExample.oecd.at(-1)!.pct4000, 3)}. L&apos;Osservatorio sui conti pubblici
            italiani, con una propria elaborazione su dati Eurostat, stimava per il {intl.italyExample.ocpi.year} il{" "}
            {pct(intl.italyExample.ocpi.pctGdp, 1)} del PIL e il {pct(intl.italyExample.ocpi.pctTaxRevenue, 1)} delle entrate tributarie.
          </p>
        </div>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="esempio-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.exampleTable}`}>
            <caption id="esempio-tabella">Imposte sul patrimonio in Italia secondo fonti e definizioni diverse</caption>
            <thead>
              <tr>
                <th scope="col">Fonte e voce</th>
                <th scope="col">In percentuale di</th>
                {intl.italyExample.oecd.map((row) => <th scope="col" className={styles.num} key={row.year}>{row.year}</th>)}
              </tr>
            </thead>
            <tbody>
              <tr data-example="4200">
                <th scope="row">OCSE, voce 4200: prelievi ricorrenti sul patrimonio netto</th>
                <td>PIL</td>
                {intl.italyExample.oecd.map((row) => <td className={styles.num} key={row.year}>{pct(row.pct4200, 3)}</td>)}
              </tr>
              <tr data-example="4000">
                <th scope="row">OCSE, voce 4000: tutte le imposte sulla proprietà</th>
                <td>PIL</td>
                {intl.italyExample.oecd.map((row) => <td className={styles.num} key={row.year}>{pct(row.pct4000, 3)}</td>)}
              </tr>
              <tr data-example="ocpi-pil">
                <th scope="row">Osservatorio CPI, imposte patrimoniali (elaborazione su dati Eurostat)</th>
                <td>PIL</td>
                {intl.italyExample.oecd.map((row) => <td className={styles.num} key={row.year}>{row.year === intl.italyExample.ocpi.year ? pct(intl.italyExample.ocpi.pctGdp, 1) : "non calcolato"}</td>)}
              </tr>
              <tr data-example="ocpi-entrate">
                <th scope="row">Osservatorio CPI, imposte patrimoniali (elaborazione su dati Eurostat)</th>
                <td>Entrate tributarie (gettito erariale complessivo)</td>
                {intl.italyExample.oecd.map((row) => <td className={styles.num} key={row.year}>{row.year === intl.italyExample.ocpi.year ? pct(intl.italyExample.ocpi.pctTaxRevenue, 1) : "non calcolato"}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
        <p className={styles.note}>
          Le prime due righe vengono dalla stessa banca dati e misurano cose diverse. Le ultime due sono un&apos;elaborazione distinta, con un
          proprio perimetro: non vanno lette come la stessa misura delle cifre OCSE, e la percentuale sulle entrate tributarie ha un
          denominatore diverso dal PIL. Fonti: <a href={data.sources.find((s) => s.id === "ocseItalia")!.url} target="_blank" rel="noreferrer">dati OCSE per l&apos;Italia</a>,{" "}
          <a href={data.sources.find((s) => s.id === "ocpi")!.url} target="_blank" rel="noreferrer">Osservatorio CPI, tavola 1</a>.
        </p>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="paesi-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.countryTable}`}>
            <caption id="paesi-tabella">Quattro sistemi a confronto</caption>
            <thead><tr><th scope="col">Paese</th><th scope="col">Chi paga</th><th scope="col">Aliquote</th><th scope="col">Gettito dalle persone</th></tr></thead>
            <tbody>
              <tr data-country="Svizzera">
                <th scope="row">Svizzera<small>imposte cantonali e comunali</small></th>
                <td>Residenti oltre una soglia che va da {integer.format(intl.switzerland.thresholdFromChf)} a 402.000 franchi di patrimonio netto (coniugi senza figli, 2024)</td>
                <td>Progressive nella maggior parte dei cantoni, fisse in nove; nessuna imposta federale dal {intl.switzerland.federalAbolished}</td>
                <td>{two.format(intl.local2024.CHE)} miliardi di franchi nel 2024, {pct(swissPersons, 2)} del PIL</td>
              </tr>
              <tr data-country="Norvegia">
                <th scope="row">Norvegia<small>formuesskatt</small></th>
                <td>Patrimonio oltre {integer.format(intl.norway.municipalThresholdNok)} corone (2026), il doppio per i coniugi; {integer.format(intl.norway.taxpayers2024)} contribuenti nel 2024</td>
                <td>{pct(intl.norway.municipalRatePct, 2)} al comune e {pct(intl.norway.stateRatePct, 2)} allo Stato, {pct(intl.norway.stateTopRatePct, 2)} oltre {integer.format(intl.norway.stateThresholdNok)} corone; sconti sul valore di case e azioni</td>
                <td>{one.format(intl.local2024.NOR)} miliardi di corone nel 2024, {pct(norwayPersons, 2)} del PIL</td>
              </tr>
              <tr data-country="Spagna">
                <th scope="row">Spagna<small>Impuesto sobre el Patrimonio e imposta sulle grandi fortune</small></th>
                <td>Patrimonio oltre {integer.format(intl.spain.exemptEuro)} euro, prima casa esente fino a {integer.format(intl.spain.mainHomeEuro)}; {integer.format(intl.spain.declarants2024)} dichiaranti nel 2024; imposta aggiuntiva oltre {integer.format(intl.spain.itsgfAboveEuro / 1e6)} milioni</td>
                <td>Dallo 0,2% al {pct(intl.spain.topRatePct)}; le regioni possono ridurla fino ad azzerarla, come Madrid</td>
                <td>{two.format(intl.spain.revenue2024Euro / 1e9)} miliardi di euro nel 2024, {pct(intl.series.at(-1)?.ESP ?? 0, 2)} del PIL</td>
              </tr>
              <tr data-country="Francia">
                <th scope="row">Francia<small>imposta sulla fortuna immobiliare (IFI) dal 2018</small></th>
                <td>Solo il patrimonio immobiliare netto; {integer.format(intl.france.ifiTaxpayers2025)} contribuenti nel 2025</td>
                <td>Progressive; scaglioni invariati dalla creazione nel 2018</td>
                <td>{mn(intl.france.ifi2025Mn)} di euro nel 2025, {pct(intl.series.at(-1)?.FRA ?? 0, 2)} del PIL nel 2024</td>
              </tr>
            </tbody>
          </table>
        </div>
        <details className={styles.details}>
          <summary>Serie storica dal 1995</summary>
          <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Imposte sul patrimonio delle persone, quota del PIL" tabIndex={0}>
            <table className={styles.table}>
              <thead><tr><th scope="col">Anno</th><th scope="col" className={styles.num}>Svizzera</th><th scope="col" className={styles.num}>Norvegia</th><th scope="col" className={styles.num}>Spagna</th><th scope="col" className={styles.num}>Francia</th><th scope="col" className={styles.num}>Italia</th></tr></thead>
              <tbody>
                {intl.series.filter((row) => seriesYears.includes(row.year)).map((row) => (
                  <tr key={row.year}>
                    <th scope="row">{row.year}</th>
                    {(["CHE", "NOR", "ESP", "FRA", "ITA"] as const).map((code) => <td className={styles.num} key={code}>{row[code] === null || row[code] === undefined ? "n.d." : pct(row[code] as number, 2)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.note}>OCSE, Revenue Statistics, voce 4210 (imposte ricorrenti sul patrimonio netto delle persone), quota del PIL.</p>
        </details>
      </section>

      <section className={styles.section} id="metodo" aria-labelledby="metodo-title">
        <p className={styles.eyebrow}>Metodo e limiti</p>
        <h2 id="metodo-title">Come abbiamo lavorato</h2>
        <div className={styles.prose}>
          <ul>
            <li>Ogni documento è scaricato dalla fonte ufficiale e bloccato con la sua impronta SHA-256. Prima di pubblicare, il programma controlla che ogni cifra citata sia davvero nel testo del documento: se una fonte cambia, il calcolo si ferma.</li>
            <li>La distribuzione viene dai conti distributivi della BCE ({quarter(d.period)}), che riportano l&apos;indagine della Banca d&apos;Italia ai totali dei conti nazionali. Le fasce sono per famiglia e ai valori di mercato.</li>
            <li>Sopra la soglia del 10% più ricco ({euroK(data.tail.thresholdK)}) usiamo una distribuzione di Pareto con parametro {two.format(data.tail.alpha)}, ricavato dalla ricchezza media del decile. Il modello riproduce la quota del 5% più ricco con uno scarto di {one.format(Math.abs(data.tail.check.gapPts))} punti; oltre quella soglia è un&apos;estrapolazione.</li>
            <li>Le riduzioni della base nelle varianti usano la composizione dei beni dell&apos;intero 10% più ricco e il rapporto medio nazionale tra valore di mercato e valore IMU delle abitazioni principali. Sono approssimazioni dichiarate.</li>
            <li>Gli scenari non includono effetti di comportamento, evasione, costi di accertamento e contenzioso: sono tetti teorici, non previsioni di incasso.</li>
          </ul>
        </div>
        <h3 className={styles.subtitle}>Fonti</h3>
        <ul className={styles.sources}>
          {data.sources.map((source) => (
            <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer">{source.label}</a> · {source.owner} · {source.license}</li>
          ))}
        </ul>
        <p className={styles.note}>Versione {data.version} dello studio.</p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
