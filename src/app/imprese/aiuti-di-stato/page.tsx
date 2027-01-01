import Link from "next/link";
import type { ReactNode } from "react";

import { ITALY_REGIONS_VIEWBOX, italyRegionGeometry } from "@/data/generated/italy-regions";
import { compactEuroFromCents, exactEuro, integer, longDate } from "@/lib/format";
import { publicPageMetadata } from "@/lib/page-metadata";
import { rnaAiutiStatoData, rnaAiutiStatoMetadata } from "@/lib/rna-aiuti-stato-snapshot";
import { billionsFromCents, buildRnaView, moreThanHundreds, RNA_PLAIN_FORMS, shareLabel, type RnaNamed, type RnaSectorGroup } from "@/lib/rna-aiuti-stato-view";
import { PUBLIC_SITE_URL } from "@/lib/site";

import base from "../../comuni/dissesto/dissesto.module.css";
import styles from "./aiuti-di-stato.module.css";

const PATH = "/imprese/aiuti-di-stato";
const title = "Aiuti di Stato alle imprese: chi li concede e quanto valgono";
const description =
  "Gli aiuti di Stato concessi dal 2016 per anno, ente, misura, società, regione, settore e dimensione dell'impresa, con le garanzie contate a parte. Dati del Registro Nazionale degli Aiuti di Stato.";

export const metadata = publicPageMetadata({
  path: PATH,
  image: "/og/aiuti-di-stato.jpg",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

// One URL without parameters, computed at build time from the versioned snapshot.
export const dynamic = "force-static";

const API_PATH = "/api/imprese/aiuti-di-stato";
const TARIFF_SOURCE = "https://www.mase.gov.it/sites/default/files/PNRR/Allegato%201%20DD%20Approv%20Regole%20applicative%20aggiornate.pdf";
const REGULATION_SOURCE = "https://www.gazzettaufficiale.it/eli/gu/2017/07/28/175/sg/pdf";
const CAPACITY_ID = "12527";
const COMMISSION_SOURCE = "https://www.regione.toscana.it/-/commissione-ue-approva-regime-italiano-a-sostegno-della-produzione-di-biometano";
const BOUNDARIES = "https://www.istat.it/storage/cartografia/confini_amministrativi/generalizzati/2026/Limiti01012026_g.zip";
const SECTOR_ROWS = 6;

const view = buildRnaView(rnaAiutiStatoData);
const { source } = rnaAiutiStatoMetadata;

const period = ({ from, to }: { from: number; to: number }) => (from === to ? `${from}` : `${from}-${to}`);
const month = (value: string) => longDate(`${value}-01`).replace(/^\S+\s/u, "");
const dayAndMonth = (value: string) => longDate(value).replace(/ \d+$/u, "");

const MAP_CLASSES = [
  { key: "1", from: 0, label: "meno di 3" },
  { key: "2", from: 3, label: "da 3 a 6" },
  { key: "3", from: 6, label: "da 6 a 10" },
  { key: "4", from: 10, label: "da 10 a 20" },
  { key: "5", from: 20, label: "20 e oltre" },
] as const;
const mapClass = (cents: number) => MAP_CLASSES.findLast((item) => cents / 1e11 >= item.from)?.key ?? "1";

type BarRow = Readonly<{ id: string; name: string; meta?: ReactNode; cents: number; share: number }>;

/** Bars of one list share one scale; the closing row has no bar, because it is a sum of many entries. */
function Bars({ rows, rest, list }: { rows: readonly BarRow[]; rest?: { name: string; cents: number; share: number }; list: string }) {
  const max = Math.max(...rows.map((row) => row.cents));
  return (
    <ul className={styles.bars} data-list={list}>
      {rows.map((row) => (
        <li key={row.id} data-row={row.id}>
          <span className={styles.barName}>{row.name}{row.meta ? <small>{row.meta}</small> : null}</span>
          <span className={styles.track} aria-hidden="true"><span style={{ width: `${(row.cents / max) * 100}%` }} /></span>
          <span className={styles.barValue}><b>{billionsFromCents(row.cents)}</b> <small>{shareLabel(row.share)}</small></span>
        </li>
      ))}
      {rest ? (
        <li data-row="rest" className={styles.rest}>
          <span className={styles.barName}>{rest.name}</span>
          <span />
          <span className={styles.barValue}><b>{billionsFromCents(rest.cents)}</b> <small>{shareLabel(rest.share)}</small></span>
        </li>
      ) : null}
    </ul>
  );
}

function Unit({ children = "Miliardi di euro e quota sul totale" }: { children?: ReactNode }) {
  return <p className={styles.unit}>{children}</p>;
}

function DataTable({ label, head, children, wide = false, textLast = false }: { label: string; head: readonly string[]; children: ReactNode; wide?: boolean; textLast?: boolean }) {
  return (
    <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label={label} tabIndex={0}>
      <table className={`${base.table} ${styles.compact} ${wide ? styles.wide : ""}`}>
        <thead><tr>{head.map((cell, i) => <th key={cell} scope="col" className={i && !(textLast && i === head.length - 1) ? base.num : undefined}>{cell}</th>)}</tr></thead>
        {children}
      </table>
    </div>
  );
}

function OriginalList({ rows, head }: { rows: readonly RnaNamed[]; head: string }) {
  return (
    <dl className={styles.originals}>
      {rows.map((row) => (
        <div key={row.id} data-original={row.id}><dt>{row.name}</dt><dd><span className="sr-only">{head}: </span>{row.originalName}</dd></div>
      ))}
    </dl>
  );
}

function OriginalNames({ rows, summary, head }: { rows: readonly RnaNamed[]; summary: string; head: string }) {
  return (
    <details className={`${base.details} ${styles.details}`}>
      <summary>{summary}</summary>
      <OriginalList rows={rows} head={head} />
    </details>
  );
}

function Year({ year, note }: { year: number; note: string | null }) {
  return <span className={styles.year}>{year}{note ? <small>{note}</small> : null}</span>;
}

/** Drawing order of the years chart: the four parts add up to the year. */
const YEAR_PARTS = [
  { id: "altri", name: "Tutti gli altri aiuti", field: "otherCents" },
  { id: "covid", name: "COVID", field: "covidCents" },
  { id: "ucraina", name: "Ucraina", field: "ukraineCents" },
  { id: "biometano", name: "Biometano (PNRR)", field: "biomethaneCents" },
] as const;

function YearsChart() {
  const max = Math.max(...view.years.map((row) => row.totalCents));
  const width = (cents: number) => ({ width: `${(cents / max) * 100}%` });
  return (
    <figure className={styles.chart} aria-labelledby="anni-caption">
      <figcaption id="anni-caption"><strong>Aiuti concessi per anno, senza garanzie</strong><span>Miliardi di euro. COVID e Ucraina sono gli aiuti concessi con le regole europee di crisi.</span></figcaption>
      <ul className={styles.legend} aria-label="Legenda">
        {YEAR_PARTS.map((part) => <li key={part.id}><i data-form={part.id} aria-hidden="true" />{part.name}</li>)}
        <li><i data-partial aria-hidden="true" />Anno incompleto</li>
      </ul>
      <ol className={styles.years}>
        {view.years.map((row) => (
          <li key={row.year} data-year={row.year}>
            <Year year={row.year} note={row.note} />
            <span className={styles.stack} data-partial={row.note ? true : undefined} aria-hidden="true">
              {YEAR_PARTS.map((part) => (row[part.field] ? <span key={part.id} data-form={part.id} style={width(row[part.field])} /> : null))}
            </span>
            <b>{billionsFromCents(row.totalCents)}</b>
          </li>
        ))}
      </ol>
    </figure>
  );
}

function YearsTable() {
  return (
    <details className={`${base.details} ${styles.details}`}>
      <summary>Tutti i numeri per anno</summary>
      <Unit>Miliardi di euro, senza garanzie. COVID, Ucraina e biometano sono già compresi nelle colonne precedenti.</Unit>
      <DataTable wide label="Aiuti concessi per anno e forma" head={["Anno", ...view.forms.map((row) => row.name), "Totale", "di cui COVID", "di cui Ucraina", "di cui biometano (PNRR)"]}>
        <tbody>
          {view.years.map((row) => (
            <tr key={row.year} data-table-year={row.year}>
              <th scope="row"><Year year={row.year} note={row.note} /></th>
              {RNA_PLAIN_FORMS.map((form) => <td key={form} className={base.num}>{billionsFromCents(row.forms[form])}</td>)}
              <td className={base.num}><strong>{billionsFromCents(row.totalCents)}</strong></td>
              <td className={base.num}>{billionsFromCents(row.covidCents)}</td>
              <td className={base.num}>{billionsFromCents(row.ukraineCents)}</td>
              <td className={base.num}>{billionsFromCents(row.biomethaneCents)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Totale</th>
            {view.forms.map((row) => <td key={row.form} className={base.num}>{billionsFromCents(row.cents)}</td>)}
            <td className={base.num}><strong>{billionsFromCents(view.totalCents)}</strong></td>
            <td className={base.num}>{billionsFromCents(view.covidCents)}</td>
            <td className={base.num}>{billionsFromCents(view.ukraineCents)}</td>
            <td className={base.num}>{billionsFromCents(view.biomethane.totalCents)}</td>
          </tr>
        </tfoot>
      </DataTable>
    </details>
  );
}

function CompaniesTable() {
  const { all } = view.companies;
  const titles = [...new Map(all.map((row) => [row.measure.id, row.measure])).values()];
  return (
    <details className={`${base.details} ${styles.details}`}>
      <summary>Tutte le {all.length} società</summary>
      <Unit>Miliardi di euro, quota sul totale e numero di aiuti, senza garanzie. Sotto ogni nome c&apos;è quello scritto nel Registro.</Unit>
      <DataTable wide textLast label="Società con gli importi più alti" head={["Società", "Miliardi di euro", "Quota", "Aiuti", "Misura principale"]}>
        <tbody className={styles.companies}>
          {all.map((row) => (
            <tr key={row.id} data-company={row.id}>
              <th scope="row">{row.name}<small>{row.originalName}</small></th>
              <td className={base.num}>{billionsFromCents(row.cents)}</td>
              <td className={base.num}>{shareLabel(row.share)}</td>
              <td className={base.num}>{integer(row.aids)}</td>
              <td>{row.measure.name}</td>
            </tr>
          ))}
        </tbody>
      </DataTable>
      <h3 className={styles.listTitle}>Titoli delle misure nel Registro</h3>
      <OriginalList rows={titles} head="Titolo nel Registro" />
    </details>
  );
}

function RegionMap() {
  const byCode = new Map(view.regions.map((region) => [region.code, region]));
  return (
    <figure className={base.mapFigure} aria-labelledby="mappa-caption">
      <figcaption id="mappa-caption"><strong>Aiuti concessi per regione del beneficiario</strong><span>Miliardi di euro, senza garanzie. Totali, non per abitante.</span></figcaption>
      <svg className={`${base.mapSvg} ${styles.map}`} viewBox={ITALY_REGIONS_VIEWBOX} role="img" aria-label="Mappa delle regioni per importo degli aiuti concessi senza garanzie. Gli stessi dati sono nella tabella.">
        {italyRegionGeometry.map((geometry) => {
          const region = byCode.get(geometry.code);
          return (
            <path key={geometry.code} d={geometry.path} data-region={geometry.code} data-share-class={region ? mapClass(region.cents) : "0"}>
              <title>{region ? `${region.name}: ${billionsFromCents(region.cents)} miliardi di euro` : geometry.name}</title>
            </path>
          );
        })}
      </svg>
      <ul className={base.legend} aria-label="Legenda, miliardi di euro">
        {MAP_CLASSES.map((item) => <li key={item.key}><i data-share-class={item.key} aria-hidden="true" />{item.label}</li>)}
      </ul>
      <p className={base.note}>Confini: <a href={BOUNDARIES} target="_blank" rel="noreferrer">ISTAT, 1 gennaio 2026</a>, CC BY 4.0.</p>
    </figure>
  );
}

function RegionTable() {
  return (
    <DataTable label="Aiuti concessi per regione" head={["Regione", "Miliardi di euro", "Quota"]}>
      <tbody>
        {view.regions.map((region) => (
          <tr key={region.code} data-region-row={region.code}>
            <th scope="row">
              {region.name}
              {region.parts.length ? <small>{region.parts.map((part) => `${part.name} ${billionsFromCents(part.cents)}`).join(" e ")}</small> : null}
            </th>
            <td className={base.num}>{billionsFromCents(region.cents)}</td>
            <td className={base.num}>{shareLabel(region.share)}</td>
          </tr>
        ))}
      </tbody>
      <tbody className={styles.otherPlaces}>
        {view.otherPlaces.map((place) => (
          <tr key={place.id} data-region-row={place.id}>
            <th scope="row">{place.name}</th>
            <td className={base.num}>{billionsFromCents(place.cents)}</td>
            <td className={base.num}>{shareLabel(place.share)}</td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  );
}

function Sectors({ group, id, name, edition }: { group: RnaSectorGroup; id: string; name: string; edition: string }) {
  return (
    <div className={styles.sectorGroup} data-sectors={id}>
      <h3>Classificazione {name}</h3>
      <p className={styles.unit}>
        Aiuti registrati nel {period(group)}: {billionsFromCents(group.totalCents)} miliardi di euro. Le quote sono su questo importo.
      </p>
      <Bars list={id} rows={group.rows.slice(0, SECTOR_ROWS).map((row) => ({ id: row.letter, ...row, name: `${row.letter}. ${row.name}` }))} />
      <details className={`${base.details} ${styles.details}`}>
        <summary>Tutte le {group.rows.length} sezioni {name}</summary>
        <DataTable label={`Aiuti concessi per sezione ${name}`} head={[`Sezione (${edition})`, "Miliardi di euro", "Quota"]}>
          <tbody>
            {group.rows.map((row) => (
              <tr key={row.letter}>
                <th scope="row">{row.letter}. {row.name}</th>
                <td className={base.num}>{billionsFromCents(row.cents)}</td>
                <td className={base.num}>{shareLabel(row.share)}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </details>
    </div>
  );
}

function GuaranteesChart() {
  const { years } = view.guarantees;
  const max = Math.max(...years.map((row) => row.frameworkCents + row.otherCents));
  return (
    <figure className={styles.chart} aria-labelledby="garanzie-caption">
      <figcaption id="garanzie-caption"><strong>Garanzie concesse per anno</strong><span>Miliardi di euro di elemento di aiuto. La scala è diversa dal grafico degli anni.</span></figcaption>
      <ul className={styles.legend} aria-label="Legenda">
        <li><i data-form="garanzia-quadro" aria-hidden="true" />Quadri temporanei COVID e Ucraina</li>
        <li><i data-form="garanzia-altra" aria-hidden="true" />Altre garanzie</li>
        <li><i data-partial aria-hidden="true" />Anno incompleto</li>
      </ul>
      <ol className={styles.years}>
        {years.map((row) => (
          <li key={row.year} data-guarantee-year={row.year}>
            <Year year={row.year} note={row.note} />
            <span className={styles.stack} data-partial={row.note ? true : undefined} aria-hidden="true">
              <span data-form="garanzia-quadro" style={{ width: `${(row.frameworkCents / max) * 100}%` }} />
              <span data-form="garanzia-altra" style={{ width: `${(row.otherCents / max) * 100}%` }} />
            </span>
            <b>{billionsFromCents(row.frameworkCents + row.otherCents)}</b>
          </li>
        ))}
      </ol>
      <details className={`${base.details} ${styles.details}`}>
        <summary>Tutti i numeri delle garanzie</summary>
        <Unit>Miliardi di euro. L&apos;importo nominale è un&apos;altra misura e non si somma all&apos;elemento di aiuto.</Unit>
        <DataTable wide label="Garanzie concesse per anno" head={["Anno", "Quadri temporanei, elemento di aiuto", "Altre garanzie, elemento di aiuto", "Altre garanzie, importo nominale"]}>
          <tbody>
            {years.map((row) => (
              <tr key={row.year}>
                <th scope="row"><Year year={row.year} note={row.note} /></th>
                <td className={base.num}>{billionsFromCents(row.frameworkCents)}</td>
                <td className={base.num}>{billionsFromCents(row.otherCents)}</td>
                <td className={base.num}>{billionsFromCents(row.otherNominalCents)}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </details>
    </figure>
  );
}

export default function AiutiDiStatoPage() {
  const { forms, years, bodies, measures, companies, regions, sectors, sizes, guarantees } = view;
  const form = (id: (typeof forms)[number]["form"]) => forms.find((row) => row.form === id)!;
  const [before, last] = years.slice(-2);
  const yearOf = (year: number) => years.find((row) => row.year === year)!;
  const singleAid = view.companies.singleAids[0];
  const topBodies = bodies.rows.slice(0, 3);
  const small = sizes.find((row) => row.id === "pmi")!;
  const large = sizes.find((row) => row.id === "grande")!;
  const noSize = sizes.filter((row) => row !== small && row !== large).reduce((sum, row) => sum + row.share, 0);
  const guaranteeBodies = guarantees.bodies;
  const { period: covered } = rnaAiutiStatoData;

  return (
    <main className={`shell ${base.report} ${styles.page}`}>
      <header className={base.hero}>
        <p className={base.eyebrow}><Link href="/imprese">Imprese</Link></p>
        <h1>In {Math.round(view.months / 12)} anni concessi {billionsFromCents(view.totalCents)} miliardi di aiuti di Stato, garanzie escluse</h1>
        <p className={base.dek}>
          Un aiuto di Stato è un vantaggio dato a un&apos;impresa con risorse pubbliche, come un contributo, uno sconto fiscale o un prestito agevolato. Il Registro nazionale dice
          quanto è stato concesso da {month(covered.from)} al {longDate(view.lastGrantDate)}, non quanto è stato versato. Le garanzie sui prestiti sono contate a parte.
        </p>
      </header>
      <dl className={`stat-strip ${styles.stats}`}>
        <div><dt>Concessi, senza garanzie</dt><dd>{compactEuroFromCents(view.totalCents)}</dd><dd className={`stat-note ${styles.statNote}`}>{exactEuro(view.totalCents / 100)} esatti</dd></div>
        <div><dt>Contributi e sovvenzioni</dt><dd>{compactEuroFromCents(form("sovvenzione").cents)}</dd><dd className={`stat-note ${styles.statNote}`}>il {shareLabel(form("sovvenzione").share)} del totale</dd></div>
        <div><dt>Sconti su tasse e contributi</dt><dd>{compactEuroFromCents(form("agevolazione-fiscale").cents)}</dd><dd className={`stat-note ${styles.statNote}`}>il {shareLabel(form("agevolazione-fiscale").share)} del totale</dd></div>
        <div><dt>Garanzie sui prestiti</dt><dd>{compactEuroFromCents(guarantees.elementCents)}</dd><dd className={`stat-note ${styles.statNote}`}>fuori dal totale</dd></div>
      </dl>

      <section id="anni" className={base.section} aria-labelledby="anni-title">
        <h2 id="anni-title">Nel {last.year} concessi {billionsFromCents(last.totalCents)} miliardi, più della metà per il biometano</h2>
        <div className={styles.split}>
          <YearsChart />
          <aside className={`${base.callout} ${styles.callout}`} aria-labelledby="biometano-title" data-biomethane>
            <h3 id="biometano-title">Perché il {last.year} sale</h3>
            <p>
              Una sola misura, lo sviluppo del biometano previsto dal PNRR, vale {billionsFromCents(last.biomethaneCents)} miliardi nel {last.year}, con {integer(view.biomethane.lastYearAids)} aiuti. Senza questa misura il {last.year} sarebbe a{" "}
              {billionsFromCents(last.totalCents - last.biomethaneCents)} miliardi e il {before.year} a {billionsFromCents(before.totalCents - before.biomethaneCents)}.
            </p>
            <p>
              Non è la spesa di un anno: la tariffa incentivante prevista dal decreto del 15 settembre 2022{" "}
              <a href={TARIFF_SOURCE} target="_blank" rel="noreferrer">dura 15 anni</a>.
            </p>
            <p>
              Nel 2022 la Commissione europea aveva approvato un{" "}
              <a href={COMMISSION_SOURCE} target="_blank" rel="noreferrer">bilancio totale di 1,7 miliardi per i contributi agli investimenti e uno stimato di 2,8 miliardi per le tariffe</a>. Nel Registro la
              misura vale in tutto {billionsFromCents(view.biomethane.totalCents)} miliardi, con {integer(view.biomethane.aids)} aiuti. Non abbiamo trovato un documento che spieghi la differenza.
            </p>
          </aside>
        </div>
        <div className={`${base.prose} ${styles.reasons}`} data-reasons>
          <h3>Perché il totale cambia</h3>
          <p>
            Le regole europee per COVID e Ucraina hanno permesso {billionsFromCents(view.covidCents + view.ukraineCents)} miliardi di aiuti, il {shareLabel(((view.covidCents + view.ukraineCents) / view.totalCents) * 100)} del
            totale: {billionsFromCents(view.covidCents)} per il COVID e {billionsFromCents(view.ukraineCents)} per l&apos;Ucraina. Le <a href="#garanzie">garanzie sui prestiti</a> concesse con le stesse regole sono contate a parte.
          </p>
          <ul>
            <li>
              <strong>2021:</strong> il mercato della capacità elettrica vale {billionsFromCents(view.measureInYear(CAPACITY_ID, 2021))} miliardi e il COVID {billionsFromCents(yearOf(2021).covidCents)}. Un solo aiuto, a{" "}
              {singleAid.company.name}, vale {billionsFromCents(singleAid.cents)} miliardi: è il dato del Registro e non l&apos;abbiamo potuto verificare
            </li>
            <li>
              <strong>2023 e 2024:</strong> gli aiuti COVID arrivano a {billionsFromCents(yearOf(2023).covidCents)} e {billionsFromCents(yearOf(2024).covidCents)} miliardi. Molti sono sconti fiscali e contributi
              automatici, che compaiono nell&apos;anno di registrazione e non in quello della crisi
            </li>
            <li>
              <strong>2025:</strong> gli aiuti per l&apos;Ucraina salgono a {billionsFromCents(yearOf(2025).ukraineCents)} miliardi, soprattutto per gli sgravi sui contributi dei lavoratori al Sud
            </li>
            <li>
              <strong>Primi anni:</strong> il <a href={REGULATION_SOURCE} target="_blank" rel="noreferrer">regolamento del Registro</a> è uscito a luglio 2017, quindi i dati più vecchi possono essere incompleti
            </li>
          </ul>
        </div>
        <YearsTable />
        <p className={base.note}>
          Gli importi non sono corretti per l&apos;inflazione.
          Il {years[0].year} ha {years[0].note} e non si confronta con gli altri anni. Il {last.year} arriva al {dayAndMonth(view.lastGrantDate)}: il totale può ancora salire. I contributi comprendono le tariffe incentivanti per
          l&apos;energia. Gli sconti comprendono crediti d&apos;imposta ed esoneri dai contributi previdenziali. «Misure per il
          finanziamento del rischio» è una categoria del Registro e contiene anche contributi a fondo perduto.
        </p>
      </section>

      <section id="enti" className={base.section} aria-labelledby="enti-title">
        <h2 id="enti-title">Senza garanzie, tre enti concedono metà degli importi</h2>
        <div className={base.prose}>
          <p>
            {topBodies[0].name}, {topBodies[1].name} e {topBodies[2].name} hanno concesso insieme {billionsFromCents(topBodies.reduce((sum, row) => sum + row.cents, 0))} miliardi, il{" "}
            {shareLabel(topBodies.reduce((sum, row) => sum + row.share, 0))} del totale.
          </p>
        </div>
        <Unit />
        <Bars list="enti" rows={bodies.rows} rest={{ ...bodies.rest, name: `Tutti gli altri (oltre ${integer(moreThanHundreds(bodies.rest.members))} nomi di enti)` }} />
        <OriginalNames rows={bodies.rows} summary="Nomi degli enti come sono nel Registro" head="Nome nel Registro" />
        <p className={base.note}>Il Registro distingue uffici e dipartimenti: lo stesso ministero o la stessa Regione può comparire più volte. Qualche ente ha anche due
          grafie: per questo contiamo i nomi e non gli enti.</p>
      </section>

      <section id="misure" className={base.section} aria-labelledby="misure-title">
        <h2 id="misure-title">Le dodici misure più grandi</h2>
        <div className={base.prose}>
          <p>
            Una misura è la norma o il bando con cui l&apos;aiuto viene concesso. La più grande è lo sviluppo del biometano, con il {shareLabel(measures.rows[0].share)} del totale.
          </p>
        </div>
        <Unit />
        <Bars
          list="misure"
          rows={measures.rows.map((row) => ({ ...row, meta: <>{row.body?.name ?? `${integer(row.bodies)} enti`}, <span className={styles.nowrap}>{period(row)}</span></> }))}
          rest={{ ...measures.rest, name: `Tutte le altre misure (${integer(measures.rest.members)})` }}
        />
        <OriginalNames rows={measures.rows} summary="Titoli completi delle misure nel Registro" head="Titolo nel Registro" />
        <p className={base.note}>
          Sono le misure più grandi senza contare le garanzie. Quando più enti usano la stessa misura è scritto quanti sono, contando i nomi nel Registro. Gli anni sono quelli in cui la misura ha aiuti registrati. La stessa misura può avere più codici nel Registro: qui restano separati, come le due righe sui forti consumi
          di elettricità.
        </p>
      </section>

      <section id="societa" className={base.section} aria-labelledby="societa-title">
        <h2 id="societa-title">Alle prime {companies.all.length} società il {shareLabel(companies.share)} degli importi, garanzie escluse</h2>
        <div className={base.prose}>
          <p>
            Sono importi concessi per {billionsFromCents(companies.cents)} miliardi in tutto. Le persone fisiche sono comprese nei totali della pagina, ma non compaiono mai con il nome.
          </p>
        </div>
        <Unit />
        <Bars list="societa" rows={companies.rows.map((row) => ({ ...row, meta: row.measure.name }))} rest={{ ...companies.rest, name: "Tutti gli altri beneficiari" }} />
        {companies.singleAids.map((row) => (
          <p key={row.company.id} className={styles.fact} data-largest-aid={row.measure.id}>
            Quasi tutto l&apos;importo di {row.company.name} è un solo aiuto da {billionsFromCents(row.cents)} miliardi, il {shareLabel(row.measureShare)} della misura «{row.measure.name}».
            Il dato è riportato com&apos;è nel Registro e non l&apos;abbiamo potuto verificare.
          </p>
        ))}
        <CompaniesTable />
        <p className={base.note}>
          Sotto il nome c&apos;è la misura con l&apos;importo più alto. Le società sono distinte per codice fiscale: quelle dello stesso gruppo restano separate. Alcuni importi coprono più
          anni, come quelli del mercato della capacità elettrica e del biometano: non sono la spesa di un anno. Nell&apos;elenco c&apos;è anche un ente pubblico, Aler Milano.
        </p>
      </section>

      <section id="regioni" className={base.section} aria-labelledby="regioni-title">
        <h2 id="regioni-title">{regions[0].name}, {regions[1].name} e {regions[2].name} hanno i totali più alti</h2>
        <div className={base.mapLayout}>
          <RegionMap />
          <RegionTable />
        </div>
        <p className={base.note}>
          Conta la regione di localizzazione del beneficiario. Sono totali e non valori per abitante: una regione con più abitanti e più imprese tende ad avere un importo più alto.
          Trento e Bolzano sono separate nel Registro e qui sono sommate nel Trentino-Alto Adige. «Extra-regio» è la voce statistica europea per ciò che non si può attribuire a una
          regione.
        </p>
      </section>

      <section id="settori" className={base.section} aria-labelledby="settori-title">
        <h2 id="settori-title">Energia e manifattura sono i settori con gli importi più alti</h2>
        <div className={base.prose}>
          <p>
            Il Registro usa due versioni della classificazione europea delle attività, NACE 2 e NACE 2.1. La stessa lettera può indicare attività diverse: i due elenchi non si sommano
            e non si confrontano.
          </p>
        </div>
        <div className={styles.sectors}>
          <Sectors group={sectors.nace2} id="nace2" name="NACE 2" edition="ATECO 2007" />
          <Sectors group={sectors.nace21} id="nace21" name="NACE 2.1" edition="ATECO 2025" />
        </div>
        <p className={base.note}>
          I nomi delle sezioni sono quelli di ATECO 2007 e ATECO 2025, le versioni italiane delle due classificazioni. Per {billionsFromCents(sectors.unknownCents)} miliardi il settore non è
          indicato. L&apos;agricoltura e la pesca comprendono solo gli aiuti passati da questo Registro.
        </p>
      </section>

      <section id="dimensione" className={base.section} aria-labelledby="dimensione-title">
        <h2 id="dimensione-title">Senza garanzie, due terzi degli importi alle piccole e medie imprese</h2>
        <div className={base.prose}>
          <p>
            Alle piccole e medie imprese sono stati concessi {billionsFromCents(small.cents)} miliardi, alle grandi {billionsFromCents(large.cents)}. Il Registro non distingue le micro imprese dalle altre, e per il{" "}
            {shareLabel(noSize)} degli importi la dimensione manca o non è classificata.
          </p>
        </div>
        <Unit />
        <Bars list="dimensione" rows={sizes} />
      </section>

      <section id="garanzie" className={base.section} aria-labelledby="garanzie-title">
        <h2 id="garanzie-title">Garanzie: {billionsFromCents(guarantees.elementCents)} miliardi contati a parte</h2>
        <div className={base.prose}>
          <p>
            Con una garanzia lo Stato non versa soldi all&apos;impresa. L&apos;impresa prende un prestito e, se non lo restituisce, lo Stato copre la parte garantita. Solo in quel caso
            lo Stato paga.
          </p>
        </div>
        <dl className={`stat-strip stat-strip-2 ${styles.guarantees}`}>
          <div>
            <dt>Quadri temporanei COVID e Ucraina</dt>
            <dd>{compactEuroFromCents(guarantees.framework.elementCents)}</dd>
            <dd className={`stat-note ${styles.statNote}`}>Il Registro indica come aiuto quasi tutto l&apos;importo garantito: il nominale è {billionsFromCents(guarantees.framework.nominalCents)} miliardi.</dd>
          </div>
          <div>
            <dt>Altre garanzie</dt>
            <dd>{compactEuroFromCents(guarantees.other.elementCents)}</dd>
            <dd className={`stat-note ${styles.statNote}`}>Qui l&apos;aiuto è molto più basso dell&apos;importo nominale, che è {billionsFromCents(guarantees.other.nominalCents)} miliardi.</dd>
          </div>
        </dl>
        <GuaranteesChart />
        <p className={base.note}>
          Quasi tutte sono registrate da {guaranteeBodies[0].name}, con {billionsFromCents(guaranteeBodies[0].cents)} miliardi, e da {guaranteeBodies[1].name}, con {billionsFromCents(guaranteeBodies[1].cents)}. I
          quadri temporanei sono le regole europee che hanno permesso più aiuti durante il COVID e dopo l&apos;invasione dell&apos;Ucraina.
        </p>
      </section>

      <section id="metodo" className={base.section} aria-labelledby="metodo-title">
        <h2 id="metodo-title">Come leggere questi dati</h2>
        <div className={base.prose}>
          <ul>
            <li>Gli importi sono aiuti concessi, non versati. Le garanzie compaiono solo nella loro sezione.</li>
            <li>
              La misura usata è l&apos;elemento di aiuto, cioè il valore dell&apos;aiuto come se fosse un contributo. Per un prestito è solo il vantaggio per l&apos;impresa, non la somma
              prestata. La somma intera è l&apos;importo nominale: è un&apos;altra misura e non si somma all&apos;elemento di aiuto.
            </li>
            <li>
              {integer(view.nominalOutliers.aids)} aiuti senza garanzie hanno un importo nominale di almeno 100 milioni e oltre 100 volte l&apos;elemento di aiuto: insieme fanno{" "}
              {billionsFromCents(view.nominalOutliers.nominalCents)} miliardi. Sembrano errori di inserimento alla fonte. L&apos;API li riporta come sono nel Registro, e le cifre di questa pagina non ne
              dipendono.
            </li>
            <li>Alcuni importi coprono più anni, come le tariffe incentivanti per l&apos;energia: non sono la spesa di un anno.</li>
            <li>L&apos;anno è quello della concessione. Gli aiuti fiscali automatici compaiono nell&apos;anno di registrazione, successivo alla dichiarazione.</li>
            <li>L&apos;agricoltura e la pesca hanno registri propri, SIAN e SIPA: gli aiuti registrati lì qui non ci sono.</li>
            <li>
              Gli aiuti registrati sono {integer(view.aids)}, garanzie comprese. Non è il numero delle imprese: la stessa impresa può averne più di uno, e un aiuto può avere più
              componenti.
            </li>
            <li>Un importo alto non indica da solo spreco, irregolarità o inefficacia dell&apos;aiuto.</li>
          </ul>
        </div>
      </section>

      <section id="fonte" className={base.section} aria-labelledby="fonte-title">
        <h2 id="fonte-title">Fonte</h2>
        <ul className={base.sources}>
          <li>
            <a href={source.landingUrl} target="_blank" rel="noreferrer">Open data del Registro Nazionale degli Aiuti di Stato</a>, Ministero delle Imprese e del Made in Italy.
            Licenza <a href={source.licenseUrl} target="_blank" rel="noreferrer">CC BY 4.0</a>. Somme, nomi brevi e grafici sono elaborazioni di DoveVannoINostriSoldi.
          </li>
          <li>
            La pagina della fonte è aggiornata al {longDate(source.publicationDate)}. I {integer(source.files)} file sono stati pubblicati tra il {dayAndMonth(source.filesPublishedFrom)} e il{" "}
            {longDate(source.filesPublishedTo)}. Li abbiamo acquisiti il {longDate(source.acquisitionDate)}.
          </li>
          <li><a href={API_PATH}>API con gli stessi dati in JSON</a>: aggregati e società, con garanzie e importi nominali in righe separate.</li>
        </ul>
      </section>
    </main>
  );
}
