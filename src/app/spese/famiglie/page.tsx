import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import { auuByRegion, auuByYear } from "@/lib/assegno-unico-summary";
import {
  amounts,
  EU,
  famigliePensioni as data,
  fertility,
  fertilityRanking,
  geoLabel,
  headline,
  netComparison,
  perHead,
  ranking,
  trend,
} from "@/lib/famiglie-pensioni";
import { inpsAssegnoUnicoData as auuData, inpsAssegnoUnicoMetadata as auuMeta } from "@/lib/inps-assegno-unico-snapshot";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "./famiglie.module.css";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

const PATH = "/spese/famiglie";
const title = "Famiglie e figli: quanto spende l'Italia";
const description =
  "Assegno unico INPS 2022-2024 e spesa per famiglie e figli a confronto con vecchiaia e superstiti in Italia e nei 27 Paesi UE dal 2012, dai conti Eurostat della protezione sociale.";

export const metadata = publicPageMetadata({
  path: "/spese/famiglie",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

// Snapshot statici verificati al caricamento del modulo: nessuna lettura per richiesta.
const YEAR = 2024;
const NET_YEAR = 2023;
const AUU_FULL_YEAR = 2023;

const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const two = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0 });
const pct = (value: number) => `${two.format(value)}%`;
const bn = (mioEur: number) => `${one.format(mioEur / 1000)} miliardi`;
const bnMilli = (milli: number) => `${one.format(milli / 1e12)} miliardi`;
const mln = (n: number) => `${two.format(n / 1e6)} milioni`;
const flagText = (flag: string | null) =>
  flag ? ` (${[...flag].map((letter) => data.flags[letter]).filter(Boolean).join(", ")})` : "";
const flaggedNumber = (value: number, flag: string | null) => (
  <>
    {two.format(value)}
    {flag ? <sup>{flag}</sup> : null}
  </>
);
const date = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
// Nomi regionali INPS ripuliti solo per la lettura.
const regionLabel = (name: string) => ({ "Trentino-Alto-Adige": "Trentino-Alto Adige", "Valle d'Aosta/Vallee d'Aoste": "Valle d'Aosta" })[name] ?? name;

type Point = { year: number; value: number; flag: string | null };

function LineChart({ it, eu, label, max }: { it: Point[]; eu: Point[]; label: string; max: number }) {
  const width = 340;
  const height = 190;
  const left = 30;
  const right = 44;
  const top = 12;
  const bottom = 24;
  const years = it.map((p) => p.year);
  const x = (year: number) => left + ((year - years[0]) / (years.at(-1)! - years[0])) * (width - left - right);
  const y = (value: number) => top + (1 - value / max) * (height - top - bottom);
  const ticks = [0, max / 2, max];
  const path = (points: Point[]) => points.map((p, i) => `${i ? "L" : "M"}${x(p.year).toFixed(1)},${y(p.value).toFixed(1)}`).join("");
  // Eurostat marca con b il primo anno dopo una revisione contabile: quel punto non va collegato al precedente.
  const splitAtBreaks = (points: Point[]) => {
    const segments: Point[][] = [];
    for (const point of points) {
      if (segments.length === 0 || point.flag?.includes("b")) segments.push([]);
      segments.at(-1)!.push(point);
    }
    return segments;
  };
  // L'ultimo anno è una stima Eurostat: tratteggiato e separato dal resto.
  const solid = (points: Point[]) => points.filter((p) => !p.flag?.includes("e"));
  const solidSegments = (points: Point[]) => splitAtBreaks(solid(points));
  const tailSegments = (points: Point[]) => {
    const estimates = splitAtBreaks(points.filter((p) => p.flag?.includes("e")));
    const anchor = solid(points).at(-1);
    if (anchor && estimates[0] && !estimates[0][0]?.flag?.includes("b")) estimates[0] = [anchor, ...estimates[0]];
    return estimates;
  };
  return (
    <svg className={styles.chart} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      {ticks.map((t) => (
        <g key={t}>
          <line className={styles.grid} x1={left} x2={width - right} y1={y(t)} y2={y(t)} />
          <text x={left - 6} y={y(t) + 4} textAnchor="end">{t.toLocaleString("it-IT")}</text>
        </g>
      ))}
      {[years[0], 2016, 2020, years.at(-1)!].map((year) => (
        <text key={year} x={x(year)} y={height - 6} textAnchor="middle">{year}</text>
      ))}
      {[{ points: eu, cls: styles.eu, dot: styles.dotEu, name: "UE a 27" }, { points: it, cls: styles.it, dot: styles.dotIt, name: "Italia" }].map(({ points, cls, dot, name }) => (
        <g key={name}>
          {solidSegments(points).map((segment, index) => (
            <path key={`solid-${index}`} className={`${styles.line} ${cls}`} d={path(segment)} />
          ))}
          {tailSegments(points).map((segment, index) => (
            <path key={`estimate-${index}`} className={`${styles.line} ${styles.estimate} ${cls}`} d={path(segment)} />
          ))}
          {points.map((p) => (
            <circle key={p.year} className={dot} cx={x(p.year)} cy={y(p.value)} r={p.year === YEAR ? 4 : 2.5}>
              <title>{`${name} ${p.year}: ${pct(p.value)} del PIL${flagText(p.flag)}`}</title>
            </circle>
          ))}
          <text className={styles.valueLabel} x={x(points.at(-1)!.year) + 7} y={y(points.at(-1)!.value) + 4}>
            {two.format(points.at(-1)!.value)}
          </text>
        </g>
      ))}
    </svg>
  );
}

export default function FamigliePage() {
  const h = headline(data, YEAR);
  const rank = ranking(data, YEAR);
  const itRank = rank.findIndex((row) => row.geo === "IT") + 1;
  const famRank = [...rank].sort((a, b) => b.family - a.family).findIndex((row) => row.geo === "IT") + 1;
  const oldRank = [...rank].sort((a, b) => b.oldSurvivors - a.oldSurvivors).findIndex((row) => row.geo === "IT") + 1;
  const maxRatio = Math.max(...rank.map((row) => row.ratio));
  const itTrend = trend(data, "IT");
  const euTrend = trend(data, EU);
  const first = itTrend[0];
  const y2021 = itTrend.find((row) => row.year === 2021)!;
  const y2022 = itTrend.find((row) => row.year === 2022)!;
  const est = itTrend.at(-1)!;
  const eur2021 = amounts(data, "IT", 2021);
  const eur2022 = amounts(data, "IT", 2022);
  const eurAuuYear = amounts(data, "IT", AUU_FULL_YEAR);
  const heads = perHead(data, YEAR);
  const itHead = heads.find((row) => row.geo === "IT")!;
  const euHead = heads.find((row) => row.geo === EU)!;
  const itHeadRank = heads.filter((row) => row.geo !== EU).sort((a, b) => b.ratio - a.ratio).findIndex((row) => row.geo === "IT") + 1;
  const net = netComparison(data, NET_YEAR);
  const fert = fertility(data);
  const itFert = fert.it.at(-1)!;
  const euFert = fert.eu.at(-1)!;
  const lowerFert = fertilityRanking(data, itFert.year).filter((row) => row.value < itFert.value).length;
  const sources = Object.values(data.series);
  const fertByGeo = new Map(fertilityRanking(data, itFert.year).map((row) => [row.geo, row.value]));
  const famByGeo = new Map(rank.map((row) => [row.geo, row.family]));
  const [plFam, plFert, bgFam, bgFert] = [famByGeo.get("PL")!, fertByGeo.get("PL")!, famByGeo.get("BG")!, fertByGeo.get("BG")!];
  const pointsOf = (rows: typeof itTrend, key: "oldSurvivors" | "family") =>
    rows.map((row) => ({ year: row.year, value: row[key], flag: key === "oldSurvivors" ? row.oldSurvivorsFlag : row.familyFlag }));

  const auuYears = auuByYear(auuData.observations);
  const auu = auuYears.find((row) => row.year === AUU_FULL_YEAR)!;
  const auuLast = auuYears.at(-1)!;
  const auuMax = Math.max(...auuYears.map((row) => row.amountMilli));
  const regions = auuByRegion(auuData.observations, AUU_FULL_YEAR);
  const regionMax = regions[0].euroPerMonth;
  const inps = auuMeta.source.assets;

  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Spese · Protezione sociale · INPS ed Eurostat</p>
        <h1>{title}</h1>
        <p className={styles.dek}>
          Quanto paga l&apos;assegno unico, quanto pesa la spesa per famiglie e figli rispetto a quella per vecchiaia e superstiti,
          e come si colloca l&apos;Italia fra i 27 Paesi UE.
        </p>
        <dl className={styles.stats}>
          <div><dt>Assegno unico erogato</dt><dd>{bnMilli(auu.amountMilli)}</dd><span>nel {AUU_FULL_YEAR}, a {mln(auu.households)} di nuclei (INPS)</span></div>
          <div><dt>Famiglie e figli</dt><dd>{pct(h.it.family)}</dd><span>del PIL nel {YEAR}; media UE {pct(h.eu.family)}</span></div>
          <div><dt>Vecchiaia e superstiti</dt><dd>{pct(h.it.oldSurvivors)}</dd><span>del PIL nel {YEAR}; media UE {pct(h.eu.oldSurvivors)}</span></div>
          <div><dt>Rapporto fra le due</dt><dd>{one.format(h.it.ratio)} a 1</dd><span>{itRank}ª su 27; media UE {one.format(h.eu.ratio)} a 1</span></div>
        </dl>
      </header>

      <section className={styles.section} id="assegno-unico" aria-labelledby="auu-title">
        <p className={styles.eyebrow}>01 · Assegno unico e universale</p>
        <h2 id="auu-title">Quanto ha pagato l&apos;INPS, anno per anno</h2>
        <figure className={styles.figure} aria-labelledby="auu-caption">
          <figcaption id="auu-caption">
            <strong>Assegno unico erogato, in miliardi di euro</strong>
            <span>
              Il {auuLast.year} è parziale: in media {one.format(auuLast.monthsPerHousehold)} mensilità pagate per nucleo, contro{" "}
              {one.format(auu.monthsPerHousehold)} nel {auu.year}. Il {auuYears[0].year} parte da marzo.
            </span>
          </figcaption>
          <div className={styles.bars}>
            {auuYears.map((row) => (
              <div className={styles.ratioRow} key={row.year} data-partial={row.year === auuLast.year}>
                <span>{row.year}{row.year === auuLast.year ? " (parziale)" : ""}</span>
                <span className={styles.ratioTrack} aria-hidden="true">
                  <span className={styles.ratioFill} style={{ width: `${(row.amountMilli / auuMax) * 100}%` }} />
                </span>
                <strong>{one.format(row.amountMilli / 1e12)}</strong>
              </div>
            ))}
          </div>
          <details className={styles.details}>
            <summary>Importi e nuclei per anno</summary>
            <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Assegno unico per anno" tabIndex={0}>
              <table className={`${styles.table} ${styles.ratioTable}`}>
                <thead>
                  <tr>
                    <th scope="col">Anno</th>
                    <th scope="col" className={styles.num}>Nuclei</th>
                    <th scope="col" className={styles.num}>di cui con figli disabili</th>
                    <th scope="col" className={styles.num}>Mensilità medie</th>
                    <th scope="col" className={styles.num}>Erogato</th>
                    <th scope="col" className={styles.num}>Euro al mese per nucleo</th>
                  </tr>
                </thead>
                <tbody>
                  {auuYears.map((row) => (
                    <tr key={row.year}>
                      <th scope="row">{row.year}</th>
                      <td className={styles.num}>{int.format(row.households)}</td>
                      <td className={styles.num}>{int.format(row.householdsWithDisability)}</td>
                      <td className={styles.num}>{one.format(row.monthsPerHousehold)}</td>
                      <td className={styles.num}>{bnMilli(row.amountMilli)}</td>
                      <td className={styles.num}>{int.format(row.euroPerMonth)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <p className={styles.note}>
            Fonte: INPS, open data assegno unico nuclei 2022-2024. Solo assegno a domanda: sono esclusi i nuclei che lo ricevevano con il reddito
            di cittadinanza. L&apos;importo al mese è l&apos;erogato diviso per le mensilità pagate: è l&apos;unico valore confrontabile fra anni
            di durata diversa.
          </p>
        </figure>

        <figure className={styles.figure} aria-labelledby="auu-region-caption">
          <figcaption id="auu-region-caption">
            <strong>Euro al mese per nucleo, per regione, {AUU_FULL_YEAR}</strong>
            <span>L&apos;importo dipende da ISEE e numero di figli, e mancano i nuclei con reddito di cittadinanza: non misura la generosità della regione.</span>
          </figcaption>
          <div className={styles.bars}>
            {regions.map((row) => (
              <div className={styles.ratioRow} key={row.region}>
                <span>{regionLabel(row.region)}</span>
                <span className={styles.ratioTrack} aria-hidden="true">
                  <span className={styles.ratioFill} style={{ width: `${(row.euroPerMonth / regionMax) * 100}%` }} />
                </span>
                <strong>{int.format(row.euroPerMonth)}</strong>
              </div>
            ))}
          </div>
          <details className={styles.details}>
            <summary>I dati in tabella</summary>
            <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Assegno unico per regione" tabIndex={0}>
              <table className={`${styles.table} ${styles.ratioTable}`}>
                <thead>
                  <tr>
                    <th scope="col">Regione</th>
                    <th scope="col" className={styles.num}>Nuclei</th>
                    <th scope="col" className={styles.num}>Erogato, milioni di euro</th>
                    <th scope="col" className={styles.num}>Euro al mese per nucleo</th>
                  </tr>
                </thead>
                <tbody>
                  {regions.map((row) => (
                    <tr key={row.region}>
                      <th scope="row">{regionLabel(row.region)}</th>
                      <td className={styles.num}>{int.format(row.households)}</td>
                      <td className={styles.num}>{int.format(row.amountMilli / 1e9)}</td>
                      <td className={styles.num}>{int.format(row.euroPerMonth)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </figure>
      </section>

      <section className={styles.section} id="europa" aria-labelledby="europa-title">
        <p className={styles.eyebrow}>02 · Famiglie e pensioni in Europa</p>
        <h2 id="europa-title">Per ogni euro alle famiglie, quanti a vecchiaia e superstiti</h2>
        <ul className={styles.verdict}>
          <li>
            <strong>La spesa italiana è più sbilanciata verso gli anziani della media UE.</strong>
            {oldRank === 1 ? "Prima" : `${oldRank}ª`} su 27 per vecchiaia e superstiti, {famRank}ª per famiglie e figli.
          </li>
          <li>
            <strong>Il sostegno alle famiglie non è «quasi inesistente».</strong>
            {bn(h.it.familyMioEur)} di euro nel {YEAR}, in crescita dal {first.year}; ma sotto la media UE in quota di PIL.
          </li>
          <li>
            <strong>Una parte della distanza è età e tasse.</strong>
            Per persona il rapporto scende a {one.format(itHead.ratio)} a 1 ({itHeadRank}ª su 27); al netto delle tasse resta circa il doppio della media UE.
          </li>
        </ul>
        <figure className={styles.figure} aria-labelledby="rapporto-caption">
          <figcaption id="rapporto-caption">
            <strong>Spesa per vecchiaia e superstiti divisa per spesa per famiglie e figli, {YEAR}</strong>
            <span>27 Paesi UE dal più sbilanciato verso gli anziani; in grigio la media UE</span>
          </figcaption>
          <div className={styles.bars}>
            {[...rank, { ...h.eu, geo: EU }].sort((a, b) => b.ratio - a.ratio).map((row) => (
              <div className={styles.ratioRow} key={row.geo} data-focus={row.geo === "IT"} data-eu={row.geo === EU}>
                <span>{geoLabel(data, row.geo)}</span>
                <span className={styles.ratioTrack} aria-hidden="true">
                  <span className={styles.ratioFill} style={{ width: `${(row.ratio / maxRatio) * 100}%` }} />
                </span>
                <strong>{one.format(row.ratio)}</strong>
              </div>
            ))}
          </div>
          <p className={styles.note}>
            Fonte: Eurostat, spr_exp_func. Dati {YEAR} provvisori per Italia, media UE e alcuni Paesi. Per Irlanda e Lussemburgo il PIL è
            gonfiato da multinazionali e frontalieri: le quote sono basse per entrambe le voci, il rapporto resta confrontabile.
          </p>
          <details className={styles.details}>
            <summary>I dati in tabella</summary>
            <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Spesa per funzione nei Paesi UE" tabIndex={0}>
              <table className={`${styles.table} ${styles.ratioTable}`}>
                <thead>
                  <tr>
                    <th scope="col">Paese</th>
                    <th scope="col" className={styles.num}>Vecchiaia e superstiti, % PIL</th>
                    <th scope="col" className={styles.num}>Famiglie e figli, % PIL</th>
                    <th scope="col" className={styles.num}>Rapporto</th>
                  </tr>
                </thead>
                <tbody>
                  {[...rank, { ...h.eu, geo: EU }].map((row) => (
                    <tr key={row.geo} className={row.geo === "IT" || row.geo === EU ? styles.focusRow : undefined}>
                      <th scope="row">{geoLabel(data, row.geo)}{row.flag ? " *" : ""}</th>
                      <td className={styles.num}>{two.format(row.oldSurvivors)}</td>
                      <td className={styles.num}>{two.format(row.family)}</td>
                      <td className={styles.num}>{one.format(row.ratio)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={styles.note}>* dato provvisorio per la fonte.</p>
          </details>
        </figure>
      </section>

      <section className={styles.section} id="tempo" aria-labelledby="tempo-title">
        <p className={styles.eyebrow}>03 · Nel tempo</p>
        <h2 id="tempo-title">La distanza si è ridotta dal {y2022.year}</h2>
        <p className={styles.prose}>
          Il rapporto italiano, intorno a {one.format(first.ratio)} a 1 fino al 2020, scende a {one.format(h.it.ratio)} nel {YEAR}: la spesa per
          famiglie sale da {pct(y2021.family)} a {pct(y2022.family)} del PIL con l&apos;assegno unico. Il picco del 2020 per le pensioni è il crollo del PIL.
        </p>
        <figure className={styles.figure} aria-labelledby="tempo-caption">
          <figcaption id="tempo-caption">
            <strong>Spesa in percentuale del PIL, Italia e media UE, {first.year}-{est.year}</strong>
            <span>Scale diverse per le due voci. Tratteggiato il {est.year}, stimato da Eurostat.</span>
          </figcaption>
          <div className={styles.multiples}>
            <div>
              <h3>Vecchiaia e superstiti</h3>
              <LineChart it={pointsOf(itTrend, "oldSurvivors")} eu={pointsOf(euTrend, "oldSurvivors")} max={20} label="Spesa per vecchiaia e superstiti in percentuale del PIL, Italia e UE" />
            </div>
            <div>
              <h3>Famiglie e figli</h3>
              <LineChart it={pointsOf(itTrend, "family")} eu={pointsOf(euTrend, "family")} max={3} label="Spesa per famiglie e figli in percentuale del PIL, Italia e UE" />
            </div>
          </div>
          <ul className={styles.legend}>
            <li><span className={`${styles.swatch} ${styles.swatchIt}`} aria-hidden="true" />Italia</li>
            <li><span className={`${styles.swatch} ${styles.swatchEu}`} aria-hidden="true" />Media UE a 27</li>
          </ul>
          <details className={styles.details}>
            <summary>I dati in tabella</summary>
            <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Serie storica Italia e UE" tabIndex={0}>
              <table className={`${styles.table} ${styles.ratioTable}`}>
                <thead>
                  <tr>
                    <th scope="col">Anno</th>
                    <th scope="col" className={styles.num}>Italia, vecchiaia e superstiti</th>
                    <th scope="col" className={styles.num}>Italia, famiglie e figli</th>
                    <th scope="col" className={styles.num}>UE, vecchiaia e superstiti</th>
                    <th scope="col" className={styles.num}>UE, famiglie e figli</th>
                  </tr>
                </thead>
                <tbody>
                  {itTrend.map((row, i) => (
                    <tr key={row.year}>
                      <th scope="row">{row.year}</th>
                      <td className={styles.num}>{flaggedNumber(row.oldSurvivors, row.oldSurvivorsFlag)}</td>
                      <td className={styles.num}>{flaggedNumber(row.family, row.familyFlag)}</td>
                      <td className={styles.num}>{flaggedNumber(euTrend[i].oldSurvivors, euTrend[i].oldSurvivorsFlag)}</td>
                      <td className={styles.num}>{flaggedNumber(euTrend[i].family, euTrend[i].familyFlag)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={styles.note}>
              Lettere dopo i valori Eurostat: b = interruzione della serie storica, e = stimato, p = provvisorio.
            </p>
          </details>
        </figure>
      </section>

      <section className={styles.section} id="correzioni" aria-labelledby="correzioni-title">
        <p className={styles.eyebrow}>04 · Tre correzioni</p>
        <h2 id="correzioni-title">Età della popolazione, tasse e contabilità</h2>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Rapporto corretto per età e tasse" tabIndex={0}>
          <table className={`${styles.table} ${styles.ratioTable}`}>
            <thead>
              <tr>
                <th scope="col">Rapporto vecchiaia e superstiti / famiglie e figli</th>
                <th scope="col" className={styles.num}>Italia</th>
                <th scope="col" className={styles.num}>Media UE</th>
              </tr>
            </thead>
            <tbody>
              <tr><th scope="row">In % del PIL, {YEAR}</th><td className={styles.num}>{one.format(h.it.ratio)}</td><td className={styles.num}>{one.format(h.eu.ratio)}</td></tr>
              <tr><th scope="row">Per persona (65+ contro minori), {YEAR}</th><td className={styles.num}>{one.format(itHead.ratio)}</td><td className={styles.num}>{one.format(euHead.ratio)}</td></tr>
              <tr><th scope="row">Lordo, {NET_YEAR}</th><td className={styles.num}>{one.format(net.it.oldGross / net.it.familyGross)}</td><td className={styles.num}>{one.format(net.eu.oldGross / net.eu.familyGross)}</td></tr>
              <tr><th scope="row">Al netto di imposte e contributi, {NET_YEAR}</th><td className={styles.num}>{one.format(net.it.oldNet / net.it.familyNet)}</td><td className={styles.num}>{one.format(net.eu.oldNet / net.eu.familyNet)}</td></tr>
            </tbody>
          </table>
        </div>
        <div className={styles.compare}>
          <div>
            <h3>Età</h3>
            <p>
              Anziani {one.format(itHead.elders)}% della popolazione (UE {one.format(euHead.elders)}%), minori {one.format(itHead.minors)}% (UE{" "}
              {one.format(euHead.minors)}%). Dividiamo ogni voce per la sua fascia d&apos;età.
            </p>
          </div>
          <div>
            <h3>Tasse</h3>
            <p>
              Sulle pensioni si pagano IRPEF e addizionali: la quota italiana scende da {pct(net.it.oldGross)} a {pct(net.it.oldNet)} del PIL. Per le
              famiglie quasi nulla: da {pct(net.it.familyGross)} a {pct(net.it.familyNet)}.
            </p>
          </div>
        </div>
        <h3 className={styles.subtitle}>L&apos;assegno unico ha anche spostato soldi da un conto all&apos;altro</h3>
        <p className={styles.prose}>
          Il decreto legislativo 230 del 2021 (art. 10) ha tolto premio alla nascita, assegno ai nuclei con tre figli minori, assegni al nucleo per
          chi ha figli e le detrazioni IRPEF per i figli sotto i 21 anni. Le detrazioni, per il manuale ESSPROS, sono benefici fiscali e restano
          fuori dalla spesa sociale; l&apos;assegno unico invece è contato. Per questo il salto da {bn(eur2021.familyMioEur)} a{" "}
          {bn(eur2022.familyMioEur)} fra il {y2021.year} e il {y2022.year} non è tutto spesa nuova. L&apos;articolo 13 copre parte del costo con le
          maggiori entrate IRPEF.
        </p>
        <p className={styles.note}>
          Calcoli nostri su Eurostat spr_exp_func, spr_net_func e demo_pjanind. Le pensioni di vecchiaia comprendono anche quelle anticipate e
          quelle ai superstiti vanno anche a vedove e orfani giovani: la correzione per età è un&apos;approssimazione. Popolazione UE {YEAR}:
          stima provvisoria.
        </p>
      </section>

      <section className={styles.section} id="natalita" aria-labelledby="natalita-title">
        <p className={styles.eyebrow}>05 · Natalità</p>
        <h2 id="natalita-title">Pochi figli, da anni</h2>
        <dl className={styles.stats}>
          <div><dt>Figli per donna, Italia</dt><dd>{two.format(itFert.value)}</dd><span>nel {itFert.year}; {two.format(fert.it[0].value)} nel {fert.it[0].year}</span></div>
          <div><dt>Media UE</dt><dd>{two.format(euFert.value)}</dd><span>ultimo dato pubblicato, {euFert.year}</span></div>
          <div><dt>Paesi UE con meno figli</dt><dd>{lowerFert}</dd><span>su 27, nel {itFert.year}</span></div>
        </dl>
        <p className={styles.note}>
          Nessun legame causale: la Polonia spende {pct(plFam)} del PIL per famiglie e figli e ha {two.format(plFert)} figli per donna, la
          Bulgaria spende {pct(bgFam)} e ne ha {two.format(bgFert)}. Fonte: Eurostat demo_find.
        </p>
      </section>

      <section className={styles.section} id="fonti" aria-labelledby="fonti-title">
        <p className={styles.eyebrow}>06 · Fonti e limiti</p>
        <h2 id="fonti-title">Da dove vengono i numeri</h2>
        <ul className={styles.sources}>
          <li>
            <strong>Perimetri diversi.</strong> L&apos;assegno unico INPS a domanda ({bnMilli(auu.amountMilli)} nel {AUU_FULL_YEAR}) è una parte della
            funzione Eurostat famiglie e figli ({bn(eurAuuYear.familyMioEur)}), che comprende anche maternità, congedi e asili nido pubblici. I due
            numeri non si sottraggono e non si sommano al bilancio dello Stato.
          </li>
          <li>
            <strong>Vecchiaia e superstiti</strong> non comprende le pensioni di invalidità. Per le pensioni INPS vedi{" "}
            <Link href="/spese/pensioni">Pensioni e pensionati</Link>; per i costi delle singole misure{" "}
            <Link href="/studi/leggi-alla-prova">Leggi alla prova</Link>.
          </li>
          <li>
            INPS, <a href={inps.nuclei.packageLandingUrl}>assegno unico, nuclei 2022-2024</a> e{" "}
            <a href={inps.figli_disabilita.packageLandingUrl}>figli con disabilità 2022-2024</a>, pubblicati il{" "}
            {date(auuMeta.source.publicationDate)}, licenza CC BY. SHA-256 <code>{inps.nuclei.sha256.slice(0, 12)}…</code>
          </li>
          {sources.map((s) => (
            <li key={`${s.datasetCode}-${s.unit}`}>
              Eurostat, <a href={s.landingUrl}>{s.datasetCode}</a>, {s.label.toLowerCase()} ({s.unit}), aggiornato il {date(s.sourceUpdated)}.{" "}
              <a href={s.url}>Risposta API acquisita</a>, SHA-256 <code>{s.sha256.slice(0, 12)}…</code>
            </li>
          ))}
          <li>
            Eurostat, <a href="https://ec.europa.eu/eurostat/web/products-manuals-and-guidelines/-/ks-gq-22-013">ESSPROS Manual, edizione 2022</a>:
            capitolo 6 e paragrafi 112bis e 112ter.
          </li>
          <li>
            Decreto legislativo 29 dicembre 2021, n. 230, <a href="https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2021-12-29;230">Normattiva</a>,
            articoli 10 e 13; <a href="https://www.gazzettaufficiale.it/eli/gu/2021/12/30/309/sg/pdf">Gazzetta Ufficiale n. 309 del 30 dicembre 2021</a>.
          </li>
        </ul>
        <p className={styles.note}>
          Dati Eurostat CC BY 4.0, acquisiti il {date(data.acquiredAt)}. Dal 2021 i dati italiani sono provvisori e il {est.year} è una stima. Rapporti,
          valori per persona, medie mensili e confronti fra lordo e netto sono calcoli nostri sui valori pubblicati.
        </p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
