import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import {
  fraudShares,
  KIND_LABEL,
  latest,
  monthlySeries,
  nationalChange,
  regionRows,
  typeRows,
  type BuildingKind,
  type SuperbonusSnapshot,
} from "@/lib/superbonus";
import { loadSuperbonus, SuperbonusUnavailableError } from "@/lib/superbonus-store";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { PUBLIC_SITE_URL } from "@/lib/site";
import { ITALY_REGIONS_VIEWBOX, italyRegionGeometry } from "@/data/generated/italy-regions";

import styles from "./superbonus.module.css";

const PATH = "/studi/superbonus";
const title = "Superbonus: quanto costa allo Stato, regione per regione";
const description =
  "Le detrazioni maturate con il Superbonus per ogni regione e per abitante, i condomini contro le case unifamiliari, l'andamento mese per mese e il peso delle frodi, dai report ufficiali ENEA e dai dati dell'Agenzia delle Entrate.";

export const metadata = publicPageMetadata({
  path: "/studi/superbonus",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

// One verified snapshot per instance, read at request time from dvns_snapshots.
export const dynamic = "force-dynamic";

const whole = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const bn = (cents: number) => (cents >= 1e11 || cents <= -1e11 ? `${one.format(cents / 1e11)} mld` : `${one.format(cents / 1e8)} mln`);
const mn = (cents: number) => `${whole.format(cents / 1e8)} mln`;
const pct = (value: number) => `${one.format(value)}%`;
const signed = (text: string, value: number) => (value > 0 ? `+${text}` : value < 0 ? `−${text.replace("-", "")}` : text);
const day = (iso: string) => iso.split("-").reverse().join("/");
const KIND_CLASS: Record<BuildingKind, string> = { condomini: "condo", unifamiliari: "single", indipendenti: "unit", a9: "a9" };

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <p className="eyebrow">Studio · Casa e bonus edilizi</p>
        <h1>Superbonus</h1>
        <p>Dati temporaneamente non disponibili: senza lo snapshot verificato non mostriamo numeri.</p>
      </div>
    </main>
  );
}

function Ranking({ data }: { data: SuperbonusSnapshot }) {
  const rows = regionRows(data);
  const national = latest(data).national.deductionsCents / 100 / data.population.total;
  return (
    <figure className={styles.figure} aria-labelledby="regioni-caption">
      <figcaption id="regioni-caption">
        <strong>Detrazioni maturate per abitante</strong>
        <span>euro per residente, lavori conclusi al {day(latest(data).date)}. Media italiana: {whole.format(national)} €</span>
      </figcaption>
      <ol className={styles.rank} data-region-ranking>
        {rows.map((row) => (
          <li key={row.name}>
            <span>
              {row.name} <span className={styles.meta}>· {bn(row.deductionsCents)} in tutto</span>
            </span>
            <strong>{whole.format(row.deductionsPerResidentEur)} €</strong>
            <span className={styles.rankTrack} aria-hidden="true">
              <span className={styles.rankBar} style={{ width: `${row.widthPct}%` }} />
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

function FraudShares({ data }: { data: SuperbonusSnapshot }) {
  const irregular = data.frauds.irregular;
  return (
    <figure className={styles.figure} aria-labelledby="frodi-caption">
      <figcaption id="frodi-caption">
        <strong>Crediti irregolari per tipo di bonus</strong>
        <span>quota sul totale di {bn(irregular.totalCents)} di euro, Agenzia delle Entrate al {day(irregular.date)}</span>
      </figcaption>
      <ol className={styles.rank} data-fraud-shares>
        {fraudShares(data).map((row) => (
          <li key={row.kind}>
            <span>{row.kind === "superbonus" ? <strong>{row.label}</strong> : row.label}</span>
            <strong>{row.pct}%</strong>
            <span className={styles.rankTrack} aria-hidden="true">
              <span className={row.kind === "superbonus" ? styles.rankBar : `${styles.rankBar} ${styles.rankMuted}`} style={{ width: `${row.widthPct}%` }} />
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

const MONTH_NAMES = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const monthName = (ym: string) => `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
/** Months between the first and the last report with no report in the series. */
function missingReports(dates: string[]) {
  const have = new Set(dates.map((date) => date.slice(0, 7)));
  const out: string[] = [];
  const cursor = new Date(`${dates[0].slice(0, 7)}-01T00:00:00Z`);
  const end = dates.at(-1)!.slice(0, 7);
  while (cursor.toISOString().slice(0, 7) < end) {
    const ym = cursor.toISOString().slice(0, 7);
    if (!have.has(ym)) out.push(ym);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return out;
}
const MONTH_SHORT = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const monthLabel = (iso: string) => `${MONTH_SHORT[Number(iso.slice(5, 7)) - 1]} ${iso.slice(2, 4)}`;

/** Choropleth of deductions per resident: five equal-count classes on one sequential hue. */
function RegionMap({ data }: { data: SuperbonusSnapshot }) {
  const rows = regionRows(data);
  const byName = new Map(rows.map((row) => [row.name, row]));
  const sorted = rows.map((row) => row.deductionsPerResidentEur).sort((a, b) => a - b);
  const cuts = [1, 2, 3, 4].map((k) => sorted[Math.floor((k * sorted.length) / 5)]);
  const classOf = (value: number) => cuts.filter((cut) => value >= cut).length;
  const ranges = [0, 1, 2, 3, 4].map((k) => ({
    from: k === 0 ? sorted[0] : cuts[k - 1],
    to: k === 4 ? sorted.at(-1)! : sorted.filter((value) => value < cuts[k]).at(-1)!,
  }));
  return (
    <figure className={`${styles.figure} ${styles.mapFigure}`} aria-labelledby="mappa-caption">
      <figcaption id="mappa-caption">
        <strong>Detrazioni maturate per abitante, per regione</strong>
        <span>euro per residente al {day(latest(data).date)}; più scuro vuol dire di più</span>
      </figcaption>
      <div className={styles.mapLayout}>
        <svg viewBox={ITALY_REGIONS_VIEWBOX} className={styles.map} role="img" aria-label="Mappa delle regioni colorate per detrazioni per abitante" data-region-map>
          {italyRegionGeometry.map((region) => {
            const row = byName.get(region.name.split("/")[0]);
            if (!row) return null;
            return (
              <path key={region.code} d={region.path} className={styles[`map${classOf(row.deductionsPerResidentEur) + 1}`]}>
                <title>{`${row.name}: ${whole.format(row.deductionsPerResidentEur)} € per abitante`}</title>
              </path>
            );
          })}
        </svg>
        <ul className={styles.mapLegend} aria-label="Legenda">
          {ranges.slice().reverse().map((range, index) => (
            <li key={index}>
              <span className={`${styles.mapSwatch} ${styles[`map${5 - index}`]}`} aria-hidden="true" />
              {whole.format(range.from)} - {whole.format(range.to)} €
            </li>
          ))}
        </ul>
      </div>
      <p className={styles.attribution}>Confini: ISTAT, 1 gennaio 2026, CC BY 4.0.</p>
    </figure>
  );
}

/** National deductions month by month: one line, a dot per published report. */
function Monthly({ data }: { data: SuperbonusSnapshot }) {
  const points = monthlySeries(data);
  const W = 560;
  const H = 280;
  const pad = { top: 16, right: 24, bottom: 40, left: 44 };
  const values = points.map((point) => point.deductionsCents / 1e11);
  const min = Math.floor(Math.min(...values) / 2) * 2;
  const max = Math.ceil(Math.max(...values) / 2) * 2;
  const first = Date.parse(points[0].date);
  const span = Date.parse(points.at(-1)!.date) - first;
  const x = (iso: string) => pad.left + ((Date.parse(iso) - first) / span) * (W - pad.left - pad.right);
  const y = (value: number) => pad.top + (1 - (value - min) / (max - min)) * (H - pad.top - pad.bottom);
  const ticks = Array.from({ length: (max - min) / 2 + 1 }, (_, i) => min + 2 * i);
  const line = points.map((point, i) => `${i ? "L" : "M"}${x(point.date).toFixed(1)} ${y(values[i]).toFixed(1)}`).join(" ");
  return (
    <figure className={styles.figure} aria-labelledby="mesi-caption">
      <figcaption id="mesi-caption">
        <strong>Detrazioni maturate, mese per mese</strong>
        <span>miliardi di euro, Italia, un punto per ogni report mensile ENEA</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className={styles.lineChart} role="img" aria-label="Andamento mensile delle detrazioni maturate" data-monthly-chart>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={pad.left} x2={W - pad.right} y1={y(tick)} y2={y(tick)} className={styles.grid} />
            <text x={pad.left - 8} y={y(tick) + 4} textAnchor="end" className={styles.axis}>{tick}</text>
          </g>
        ))}
        <path d={line} className={styles.line} />
        {points.map((point, i) => (
          <g key={point.date}>
            <circle cx={x(point.date)} cy={y(values[i])} r={4} className={styles.dot} />
            <circle cx={x(point.date)} cy={y(values[i])} r={12} className={styles.hit}>
              <title>{`${monthLabel(point.date)}: ${one.format(values[i])} mld di euro`}</title>
            </circle>
            {[1, 4, 7, 10].includes(Number(point.date.slice(5, 7))) ? (
              <text x={x(point.date)} y={H - 12} textAnchor="middle" className={`${styles.axis} ${[4, 10].includes(Number(point.date.slice(5, 7))) ? styles.minor : ""}`}>{monthLabel(point.date)}</text>
            ) : null}
          </g>
        ))}
      </svg>
    </figure>
  );
}

function Types({ data }: { data: SuperbonusSnapshot }) {
  const rows = typeRows(data).filter((row) => row.kind !== "a9");
  const bars = [
    { label: "Edifici", key: "buildingsPct" as const },
    { label: "Spesa", key: "investmentPct" as const },
  ];
  return (
    <figure className={styles.figure} aria-labelledby="tipi-caption">
      <figcaption id="tipi-caption">
        <strong>Quota di edifici e quota di spesa per tipo di edificio</strong>
        <span>percentuale sul totale nazionale al {day(latest(data).date)}</span>
      </figcaption>
      <ul className={styles.legend} aria-label="Legenda">
        {rows.map((row) => (
          <li key={row.kind} className={styles[KIND_CLASS[row.kind]]}>
            <span className={styles.swatch} aria-hidden="true" />
            {KIND_LABEL[row.kind]}
          </li>
        ))}
      </ul>
      {bars.map((bar) => (
        <div key={bar.key} className={styles.splitBlock}>
          <p className={styles.splitLabel}>{bar.label}</p>
          <div className={styles.split} aria-hidden="true">
            {rows.map((row) => (
              <span key={row.kind} className={styles[KIND_CLASS[row.kind]]} style={{ width: `${row[bar.key]}%` }} />
            ))}
          </div>
        </div>
      ))}
      <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Edifici e spesa per tipo" tabIndex={0}>
        <table className={`${styles.table} ${styles.typeTable}`}>
          <thead>
            <tr>
              <th scope="col">Tipo</th>
              <th scope="col" className={styles.num}>Edifici</th>
              <th scope="col" className={styles.num}>Quota edifici</th>
              <th scope="col" className={styles.num}>Spesa</th>
              <th scope="col" className={styles.num}>Quota spesa</th>
              <th scope="col" className={styles.num}>Spesa media per edificio</th>
            </tr>
          </thead>
          <tbody>
            {typeRows(data).map((row) => (
              <tr key={row.kind}>
                <th scope="row">{KIND_LABEL[row.kind]}</th>
                <td className={styles.num}>{whole.format(row.buildings)}</td>
                <td className={styles.num}>{pct(row.buildingsPct)}</td>
                <td className={styles.num}>{bn(row.investmentCents)}</td>
                <td className={styles.num}>{pct(row.investmentPct)}</td>
                <td className={styles.num}>{row.averageEur === null ? "nessun edificio" : `${whole.format(row.averageEur)} €`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

export default async function SuperbonusStudy() {
  let data: SuperbonusSnapshot;
  try {
    data = await loadSuperbonus();
  } catch (error) {
    if (error instanceof SuperbonusUnavailableError) return <Unavailable />;
    throw error;
  }
  const report = latest(data);
  const national = report.national;
  const first = data.reports[0];
  const firstSource = data.sources.reports[0];
  const lastSource = data.sources.reports.at(-1)!;
  const { irregular, blocked } = data.frauds;
  const superShare = irregular.shares.find((row) => row.kind === "superbonus")!.pct;
  const facadeShare = irregular.shares.find((row) => row.kind === "facciate")!.pct;
  const perResident = national.deductionsCents / 100 / data.population.total;
  const rows = regionRows(data);
  const top = rows[0];
  const bottom = rows.at(-1)!;
  const types = typeRows(data);
  const condo = types.find((row) => row.kind === "condomini")!;
  const single = types.find((row) => row.kind === "unifamiliari")!;
  const change = nationalChange(data);
  const ratio = national.deductionsCents / national.concludedCents;
  const concludedPct = (100 * national.concludedCents) / national.admittedCents;
  const largest = rows.reduce((best, row) => (row.deductionsCents > best.deductionsCents ? row : best));
  const points = monthlySeries(data);
  const peak = points.reduce((best, point) => (point.deductionsCents > best.deductionsCents ? point : best));
  const steps = points.slice(1).map((point, i) => ({ date: point.date, buildings: point.buildings - points[i].buildings, deductionsCents: point.deductionsCents - points[i].deductionsCents }));
  const drop = steps.reduce((worst, step) => (step.buildings < worst.buildings ? step : worst));
  const biggest = steps.reduce((best, step) => (step.deductionsCents > best.deductionsCents ? step : best));
  const cleanup = drop.buildings < -1000 ? drop : null;
  const missingMonths = missingReports(points.map((point) => point.date)).map(monthName);
  const growth = rows.slice().sort((a, b) => b.deductionsChangeCents - a.deductionsChangeCents);
  const firstByName = new Map(first.regions.map((region) => [region.name, region]));

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/studi">Studi</Link> <span aria-hidden="true">/</span> <span>Superbonus</span>
      </nav>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Casa e bonus edilizi · dati ENEA al {day(report.date)}</p>
        <h1>{title}</h1>
        <p className={styles.dek}>
          Al {day(report.date)} i lavori conclusi con il Superbonus valgono {bn(national.deductionsCents)} di euro di detrazioni:
          è la cifra che ENEA indica come onere a carico dello Stato. Sono {whole.format(perResident)} euro per ogni residente. In{" "}
          {top.name} si arriva a {whole.format(top.deductionsPerResidentEur)} euro, in {bottom.name} a{" "}
          {whole.format(bottom.deductionsPerResidentEur)}.
        </p>
        <dl className={styles.stats}>
          <div><dt>Detrazioni maturate</dt><dd>{bn(national.deductionsCents)}</dd><span>euro, lavori conclusi</span></div>
          <div><dt>Per abitante</dt><dd>{whole.format(perResident)} €</dd><span>media italiana</span></div>
          <div><dt>Edifici</dt><dd>{whole.format(national.buildings)}</dd><span>con lavori asseverati</span></div>
          <div><dt>Spesa nei condomini</dt><dd>{Math.round(condo.investmentPct)}%</dd><span>con il {Math.round(condo.buildingsPct)}% degli edifici</span></div>
        </dl>
      </header>

      <section className={styles.section} id="regioni" aria-labelledby="regioni-title">
        <p className={styles.eyebrow}>01 · Regione per regione</p>
        <h2 id="regioni-title">Dove sono andate le detrazioni</h2>
        <p className={styles.prose}>
          Il totale più alto è in {largest.name}, con {bn(largest.deductionsCents)} di euro. Diviso per i residenti, in testa ci sono{" "}
          {rows.slice(0, 3).map((row) => row.name).join(", ").replace(/, ([^,]*)$/u, " e $1")}. In fondo{" "}
          {rows.slice(-3).map((row) => row.name).join(", ").replace(/, ([^,]*)$/u, " e $1")}. Per abitante il valore più alto è{" "}
          {one.format(top.deductionsPerResidentEur / bottom.deductionsPerResidentEur)} volte quello più basso.
        </p>
        <RegionMap data={data} />
        <Ranking data={data} />
        <details className={styles.details}>
          <summary>Tutti i numeri per regione</summary>
          <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Superbonus per regione" tabIndex={0}>
            <table className={`${styles.table} ${styles.regionTable}`}>
              <thead>
                <tr>
                  <th scope="col">Regione</th>
                  <th scope="col" className={styles.num}>Edifici</th>
                  <th scope="col" className={styles.num}>Edifici ogni 1.000 abitanti</th>
                  <th scope="col" className={styles.num}>Spesa totale</th>
                  <th scope="col" className={styles.num}>Detrazioni maturate</th>
                  <th scope="col" className={styles.num}>Per abitante</th>
                  <th scope="col" className={styles.num}>Spesa nei condomini</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.name}>
                    <th scope="row">{row.name}</th>
                    <td className={styles.num}>{whole.format(row.buildings)}</td>
                    <td className={styles.num}>{one.format(row.buildingsPer1000)}</td>
                    <td className={styles.num}>{mn(row.investmentCents)}</td>
                    <td className={styles.num}>{mn(row.deductionsCents)}</td>
                    <td className={styles.num}>{whole.format(row.deductionsPerResidentEur)} €</td>
                    <td className={styles.num}>{pct(row.condominiInvestmentPct)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Italia</th>
                  <td className={styles.num}>{whole.format(national.buildings)}</td>
                  <td className={styles.num}>{one.format((1000 * national.buildings) / data.population.total)}</td>
                  <td className={styles.num}>{mn(national.investmentCents)}</td>
                  <td className={styles.num}>{mn(national.deductionsCents)}</td>
                  <td className={styles.num}>{whole.format(perResident)} €</td>
                  <td className={styles.num}>{pct(condo.investmentPct)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </details>
      </section>

      <section className={styles.section} id="edifici" aria-labelledby="edifici-title">
        <p className={styles.eyebrow}>02 · Tipi di edificio</p>
        <h2 id="edifici-title">Pochi condomini, gran parte della spesa</h2>
        <p className={styles.prose}>
          I condomini sono il {Math.round(condo.buildingsPct)}% degli edifici ma assorbono il {Math.round(condo.investmentPct)}% della
          spesa: in media {whole.format(condo.averageEur!)} euro per condominio. Le case unifamiliari sono quasi la metà degli edifici
          e valgono il {Math.round(single.investmentPct)}% della spesa, con {whole.format(single.averageEur!)} euro in media.
        </p>
        <Types data={data} />
      </section>

      <section className={styles.section} id="costo" aria-labelledby="costo-title">
        <p className={styles.eyebrow}>03 · Detrazioni e spesa</p>
        <h2 id="costo-title">Lo Stato restituisce più di quanto si è speso</h2>
        <p className={styles.prose}>
          Per i lavori conclusi la spesa ammessa è di {bn(national.concludedCents)} di euro, le detrazioni maturate{" "}
          {bn(national.deductionsCents)}: {whole.format(Math.round(ratio * 100))} euro di detrazione ogni 100 spesi. Succede perché per
          gran parte dei lavori l&apos;aliquota era del 110%. La detrazione si recupera in quote annuali, quindi pesa sui conti
          pubblici per più anni.
        </p>
        <p className={styles.prose}>
          Il {one.format(concludedPct)}% della spesa ammessa riguarda lavori già conclusi: il costo è quasi tutto maturato.
        </p>
      </section>

      <section className={styles.section} id="variazione" aria-labelledby="variazione-title">
        <p className={styles.eyebrow}>04 · Cosa è cambiato</p>
        <h2 id="variazione-title">Mese per mese: la crescita si è fermata</h2>
        <p className={styles.prose}>
          Dal {day(change.from)} al {day(peak.date)} le detrazioni maturate sono salite di {bn(peak.deductionsCents - points[0].deductionsCents)} di
          euro, con un massimo di {bn(biggest.deductionsCents)} in un solo mese. Dopo il {day(peak.date)} i numeri non crescono più: al {day(change.to)} il totale è{" "}
          {bn(Math.abs(points.at(-1)!.deductionsCents - peak.deductionsCents))} {points.at(-1)!.deductionsCents < peak.deductionsCents ? "più basso" : "più alto"}.
          {cleanup ? (
            <>
              {" "}Nel report del {day(cleanup.date)} spariscono {whole.format(-cleanup.buildings)} edifici e{" "}
              {bn(-cleanup.deductionsCents)} di detrazioni: da maggio 2026 ENEA segnala nei suoi report un lavoro per rendere più
              coerente la banca dati.
            </>
          ) : null}
        </p>
        <Monthly data={data} />
        <dl className={styles.stats}>
          <div><dt>Detrazioni maturate</dt><dd>{signed(bn(change.deductionsCents), change.deductionsCents)}</dd><span>dal {day(change.from)}</span></div>
          <div><dt>Lavori conclusi</dt><dd>{signed(bn(change.concludedCents), change.concludedCents)}</dd><span>euro di spesa ammessa</span></div>
          <div><dt>Spesa totale</dt><dd>{signed(bn(change.investmentCents), change.investmentCents)}</dd><span>euro</span></div>
          <div><dt>Edifici</dt><dd>{signed(whole.format(change.buildings), change.buildings)}</dd><span>pratiche nella banca dati</span></div>
        </dl>
        <p className={styles.prose}>
          Nel periodo la crescita maggiore è in{" "}
          {growth.slice(0, 3).map((row) => `${row.name} (${signed(mn(row.deductionsChangeCents), row.deductionsChangeCents)})`).join(", ").replace(/, ([^,]*)$/u, " e $1")}.
          {missingMonths.length ? ` Non abbiamo trovato sul sito ENEA il report di ${missingMonths.join(", ")}.` : ""}
        </p>
        <details className={styles.details}>
          <summary>Variazione per regione</summary>
          <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Variazione per regione" tabIndex={0}>
            <table className={`${styles.table} ${styles.changeTable}`}>
              <thead>
                <tr>
                  <th scope="col">Regione</th>
                  <th scope="col" className={styles.num}>Detrazioni al {day(change.from)}</th>
                  <th scope="col" className={styles.num}>Detrazioni al {day(change.to)}</th>
                  <th scope="col" className={styles.num}>Differenza</th>
                  <th scope="col" className={styles.num}>Edifici, differenza</th>
                </tr>
              </thead>
              <tbody>
                {growth.map((row) => {
                  const before = firstByName.get(row.name)!;
                  const buildings = row.buildings - before.buildings;
                  return (
                    <tr key={row.name}>
                      <th scope="row">{row.name}</th>
                      <td className={styles.num}>{mn(before.deductionsCents)}</td>
                      <td className={styles.num}>{mn(row.deductionsCents)}</td>
                      <td className={styles.num}>{signed(mn(row.deductionsChangeCents), row.deductionsChangeCents)}</td>
                      <td className={styles.num}>{signed(whole.format(buildings), buildings)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className={styles.section} id="frodi" aria-labelledby="frodi-title">
        <p className={styles.eyebrow}>05 · Frodi</p>
        <h2 id="frodi-title">Frodi sui crediti edilizi: il Superbonus valeva il {superShare}%</h2>
        <p className={styles.prose}>
          Al {day(irregular.date)} l&apos;Agenzia delle Entrate e la Guardia di Finanza avevano individuato {bn(irregular.totalCents)} di
          euro di crediti d&apos;imposta irregolari su tutti i bonus edilizi: {bn(irregular.seizedCents)} sotto sequestro,{" "}
          {bn(irregular.suspendedCents)} sospesi e scartati prima che venissero usati, {bn(irregular.investigatingCents)} in indagini
          ancora aperte (stima). Il Superbonus valeva il {superShare}% di queste irregolarità, il bonus facciate il {facadeShare}%.
        </p>
        <FraudShares data={data} />
        <dl className={styles.stats}>
          <div><dt>Crediti bloccati</dt><dd>oltre {bn(blocked.atLeastCents)}</dd><span>controlli preventivi {blocked.fromYear}-{blocked.toYear}, tutti i bonus edilizi</span></div>
          <div><dt>Comunicazioni esaminate</dt><dd>{blocked.communicationsMillions} mln</dd><span>cessioni e sconti in fattura</span></div>
        </dl>
        <p className={styles.prose}>
          Tra il {blocked.fromYear} e il {blocked.toYear} i controlli preventivi sulle cessioni hanno fermato oltre {bn(blocked.atLeastCents)} di
          euro di crediti inesistenti, secondo l&apos;Agenzia delle Entrate al {day(blocked.date)}. Questa cifra riguarda tutti i bonus
          edilizi: nei documenti ufficiali non c&apos;è una ripartizione per tipo di bonus più recente di quella del {day(irregular.date)}.
        </p>
      </section>

      <section className={styles.section} id="mancano" aria-labelledby="mancano-title">
        <p className={styles.eyebrow}>06 · Dati che mancano</p>
        <h2 id="mancano-title">Cosa non si può sapere dai dati pubblici</h2>
        <ul className={styles.prose}>
          <li>Province e Comuni: ENEA pubblica solo i totali per regione.</li>
          <li>Chi ha beneficiato: non ci sono dati sul reddito dei proprietari né sul numero di famiglie coinvolte.</li>
          <li>Seconde case e immobili vuoti: non si sa quanti edifici erano abitati prima e dopo i lavori.</li>
          <li>Crediti ceduti: i report ENEA non dicono quanta parte delle detrazioni è passata a banche o altri soggetti.</li>
          <li>Frodi aggiornate per tipo di bonus: l&apos;ultima ripartizione pubblicata dall&apos;Agenzia delle Entrate è del {day(irregular.date)}; i dati successivi riguardano tutti i bonus edilizi insieme.</li>
          <li>Risparmio energetico: i report non riportano i consumi prima e dopo i lavori.</li>
        </ul>
      </section>

      <section className={styles.section} id="metodo" aria-labelledby="metodo-title">
        <p className={styles.eyebrow}>Metodo e limiti</p>
        <h2 id="metodo-title">Come leggere questi numeri</h2>
        <ul className={styles.prose}>
          <li>
            Le detrazioni maturate riguardano solo i lavori conclusi. È una stima di ENEA sulle asseverazioni dei tecnici, non la
            cifra effettivamente scalata dalle tasse anno per anno.
          </li>
          <li>
            La spesa totale comprende anche le somme non ammesse a detrazione. ENEA avverte che l&apos;invio di nuovi stati di
            avanzamento può far oscillare i totali.
          </li>
          <li>
            Il Trentino-Alto Adige è una sola riga, come nei report ENEA. La popolazione è quella residente al{" "}
            {day(data.population.referenceDate)} secondo ISTAT; per il Trentino-Alto Adige è la somma delle due Province autonome.
          </li>
          <li>
            In ogni report i quattro tipi di edificio sommano ai totali di ogni regione e le venti regioni sommano al dato
            nazionale, all&apos;edificio e al centesimo. Se un report non torna, la pagina non lo pubblica.
          </li>
        </ul>
      </section>

      <section className={styles.section} id="fonti" aria-labelledby="fonti-title">
        <p className={styles.eyebrow}>Fonti</p>
        <h2 id="fonti-title">Documenti e dati</h2>
        <ul className={styles.sources} data-official-sources>
          <li>
            {data.sources.owner}, <a href={data.sources.page}>pagina Superbonus</a>, report mensili al{" "}
            <a href={firstSource.url}>{firstSource.label}</a> e al <a href={lastSource.url}>{lastSource.label}</a>.
          </li>
          <li>
            <a href={data.population.url}>{data.population.label}</a>.
          </li>
          <li>
            <a href={irregular.url}>{irregular.label}</a>, tabella dei crediti irregolari.
          </li>
          <li>
            <a href={blocked.url}>{blocked.label}</a>, controlli preventivi sui bonus edilizi.
          </li>
        </ul>
        <p className={styles.note}>Ogni file è stato scaricato e controllato con la sua impronta SHA-256: se la fonte lo cambia, i numeri non vengono pubblicati finché non li ricontrolliamo.</p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
