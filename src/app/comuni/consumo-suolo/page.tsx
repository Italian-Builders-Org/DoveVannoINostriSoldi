import Link from "next/link";

import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { ITALY_REGIONS_VIEWBOX, italyRegionGeometry } from "@/data/generated/italy-regions";
import { euroPerAbitante, quotaCalaAumenta, quotaSuolo, righeElenco, type Blocco, type ConsumoSuolo } from "@/lib/comuni-consumo-suolo-contract";
import { loadConsumoSuolo } from "@/lib/comuni-consumo-suolo-store";
import { publicPageMetadata } from "@/lib/page-metadata";
import { DocumentUnavailableError } from "@/lib/receipt-document-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import base from "../dissesto/dissesto.module.css";
import { ConsumoSuoloList } from "./comuni-list";
import styles from "./consumo-suolo.module.css";

const PATH = "/comuni/consumo-suolo";
const title = "Consumo di suolo: dove si costruisce mentre gli abitanti calano";
const description =
  "Suolo consumato, abitanti e permessi di costruire Comune per Comune: dove il cemento aumenta anche se la popolazione cala, dai dati ISPRA, ISTAT e MEF.";

export const metadata = publicPageMetadata({
  path: PATH,
  image: "/og/comuni-consumo-suolo.jpg",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

// One verified snapshot per instance; every total is computed by the ETL.
export const dynamic = "force-dynamic";

const FIRST_ROWS = 25;
const TOP_ROWS = 10;
const STRONG_FALL = 0.95;
const PRESS_2025 = "https://www.isprambiente.gov.it/files2025/area-stampa/comunicati-stampa/2025-comunicato-stampa-consumo-di-suolo-2.pdf";
const PRESS_2026 = "https://www.isprambiente.gov.it/files2026/area-stampa/comunicati-stampa/consumo-suolo-cs.pdf";
const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const two = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (value: number | null) => (value === null ? "n.d." : `${one.format(value)}%`);
const euro = (value: number | null) => (value === null ? "n.d." : `${integer.format(value)} €`);
const signed = (value: number) => `${value > 0 ? "+" : ""}${integer.format(value)}`;
const date = (iso: string) => iso.split("-").reverse().join("/");

const MAP_CLASSES = [
  { key: "1", from: 0, label: "meno di 50%" },
  { key: "2", from: 50, label: "50-65%" },
  { key: "3", from: 65, label: "65-75%" },
  { key: "4", from: 75, label: "75-85%" },
  { key: "5", from: 85, label: "85% e oltre" },
] as const;
const mapClass = (share: number) => MAP_CLASSES.findLast((item) => share >= item.from)?.key ?? "1";

function Bar({ share }: { share: number }) {
  return <span className={styles.bar} aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, share))}%` }} /></span>;
}

function Groups({ data }: { data: ConsumoSuolo }) {
  const { national } = data;
  return (
    <ul className={styles.groups}>
      {data.groups.filter((group) => group.id !== "nonConfrontabile").map((group) => {
        const comuni = (group.comuni / national.confrontabili) * 100;
        const ettari = (group.ettariAggiunti / national.ettariAggiunti) * 100;
        return (
          <li key={group.id} data-group={group.id}>
            <h3>{group.name}</h3>
            <dl>
              <div data-misura="comuni"><dt>Comuni</dt><dd><Bar share={comuni} /></dd><dd>{pct(comuni)}</dd></div>
              <div data-misura="ettari"><dt>Nuovi ettari</dt><dd><Bar share={ettari} /></dd><dd>{pct(ettari)}</dd></div>
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

function RegionMap({ data }: { data: ConsumoSuolo }) {
  const byCode = new Map(data.byRegion.map((region) => [region.code, region]));
  return (
    <figure className={base.mapFigure} aria-labelledby="mappa-caption">
      <figcaption id="mappa-caption">
        <strong>Comuni con abitanti in calo e suolo consumato in aumento</strong>
        <span>Su 100 Comuni della Regione, {data.change[0]}-{data.change[1]}</span>
      </figcaption>
      <svg className={base.mapSvg} viewBox={ITALY_REGIONS_VIEWBOX} role="img" aria-label="Mappa delle Regioni per quota di Comuni con abitanti in calo e suolo consumato in aumento. Gli stessi dati sono nella tabella accanto.">
        {italyRegionGeometry.map((geometry) => {
          const region = byCode.get(geometry.code);
          const share = region ? quotaCalaAumenta(region) : null;
          return (
            <path key={geometry.code} d={geometry.path} data-share-class={share === null ? "0" : mapClass(share)} data-region={geometry.code}>
              <title>{`${region?.name ?? geometry.code}: ${pct(share)}`}</title>
            </path>
          );
        })}
      </svg>
      <ul className={base.legend} aria-label="Legenda">
        {MAP_CLASSES.map((item) => <li key={item.key}><i data-share-class={item.key} aria-hidden="true" />{item.label}</li>)}
      </ul>
    </figure>
  );
}

function BlockTable({ rows, head, label }: { rows: Array<Blocco & { key: string; name: string }>; head: string; label: string }) {
  return (
    <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label={label} tabIndex={0}>
      <table className={`${base.table} ${styles.compact}`}>
        <thead>
          <tr>
            <th scope="col">{head}</th>
            <th scope="col" className={base.num}>Comuni</th>
            <th scope="col" className={base.num}>Nuovi ettari</th>
            <th scope="col" className={base.num}>Suolo</th>
            <th scope="col" className={base.num}>Permessi</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} data-block={row.key}>
              <th scope="row">{row.name}</th>
              <td className={base.num}>{pct(quotaCalaAumenta(row))}</td>
              <td className={base.num}>{integer.format(row.ettariAggiunti)}</td>
              <td className={base.num}>{pct(quotaSuolo(row))}</td>
              <td className={base.num}>{euro(euroPerAbitante(row))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function ConsumoSuoloPage() {
  let data;
  try {
    data = await loadConsumoSuolo();
  } catch (error) {
    if (!(error instanceof DocumentUnavailableError)) throw error;
    return (
      <main className="shell page">
        <div className="page-intro">
          <h1>{title}</h1>
          <p>Dati temporaneamente non disponibili: senza i dati verificati non mostriamo numeri.</p>
        </div>
      </main>
    );
  }

  const [start, end] = data.change;
  const { national } = data;
  const latest = data.soilYears[data.soilYears.length - 1];
  const group = (id: string) => data.groups.find((item) => item.id === id) as ConsumoSuolo["groups"][number];
  const both = group("calaAumenta");
  const growing = group("cresceAumenta");
  const regions = [...data.byRegion].sort((a, b) => (quotaCalaAumenta(b) ?? 0) - (quotaCalaAumenta(a) ?? 0));
  const maxYear = Math.max(...data.annual.map((row) => row.ettari));
  const at = (year: number) => data.soilYears.indexOf(year);
  const falling = data.comuni.filter((row) => row.gruppo === "calaAumenta");
  const strong = falling.filter((row) => row.abitanti2015 !== null && row.abitanti2023 < row.abitanti2015 * STRONG_FALL).length;
  const added = (row: ConsumoSuolo["comuni"][number]) => (row.ettari * (row.quote[at(end)] - row.quote[at(start)])) / 100;
  const top = [...falling].sort((a, b) => added(b) - added(a)).slice(0, TOP_ROWS);
  const regionName = new Map(data.byRegion.map((region) => [region.code, region.name]));
  const rows = righeElenco(data);
  const zero = data.permitsIfZero;
  // Shares have two decimals: this is the smallest increase that the source can show.
  const smallest = data.comuni.filter((row) => row.gruppo === "calaAumenta" && Math.round((row.quote[at(end)] - row.quote[at(start)]) * 100) === 1).length;
  const permitPeriod = `${data.permitYears[0]}-${data.permitYears[data.permitYears.length - 1]}`;

  return (
    <main className={`shell ${base.report}`}>
      <header className={base.hero}>
        <p className={base.eyebrow}><Link href="/studi">Studi</Link></p>
        <h1>In {integer.format(quotaCalaAumenta(national) ?? 0)} Comuni su 100 gli abitanti calano e il suolo consumato aumenta</h1>
        <p className={base.dek}>
          Tra il {start} e il {end} l&apos;Italia ha perso {one.format((national.abitantiInizio - national.abitantiFine) / 1e6)} milioni di abitanti e ha coperto altri{" "}
          {integer.format(national.ettariAggiunti)} ettari di terreno, al netto di quelli ripristinati. Il {pct((both.ettariAggiunti / national.ettariAggiunti) * 100)} è
          in Comuni dove gli abitanti diminuiscono.
        </p>
      </header>
      <dl className={base.stats}>
        <div><dt>Comuni in questa situazione</dt><dd>{integer.format(both.comuni)}</dd><span>su {integer.format(national.confrontabili)}</span></div>
        <div><dt>Nuovo suolo consumato</dt><dd>{integer.format(national.ettariAggiunti)} ettari</dd><span>dal {start} al {end}</span></div>
        <div><dt>Suolo consumato in Italia</dt><dd>{two.format(quotaSuolo(national))}%</dd><span>della superficie, nel {latest}</span></div>
        <div><dt>Permessi di costruire</dt><dd>{one.format(national.permessi.euro / 1e9)} miliardi</dd><span>all&apos;anno ai Comuni, media {permitPeriod}</span></div>
      </dl>

      <section id="incrocio" className={base.section} aria-labelledby="incrocio-title">
        <h2 id="incrocio-title">Il {integer.format((both.ettariAggiunti / national.ettariAggiunti) * 100)}% del nuovo suolo consumato è dove gli abitanti diminuiscono</h2>
        <Groups data={data} />
        <p className={base.note}>
          Gli ettari sono al netto dei terreni ripristinati: una quota negativa vuol dire che in quei Comuni il suolo ripristinato supera quello nuovo. Il totale non arriva a 100 perché{" "}
          {integer.format(group("nonConfrontabile").comuni)} Comuni con i confini cambiati non sono in nessun gruppo.
        </p>
        <div className={base.prose}>
          <p>
            In {integer.format(strong)} dei {integer.format(both.comuni)} Comuni con meno abitanti e più suolo consumato il calo della popolazione supera il 5%.
          </p>
          <p>
            Il suolo consumato non è solo case. ISPRA conta edifici, strade, piazzali, cave, cantieri e pannelli solari a terra: questi ultimi nel 2024 hanno occupato{" "}
            <a href={PRESS_2025} target="_blank" rel="noreferrer">oltre 1.700 ettari</a>, per l&apos;80% prima usati dall&apos;agricoltura.
          </p>
        </div>
      </section>

      <section id="anni" className={base.section} aria-labelledby="anni-title">
        <h2 id="anni-title">Ogni anno si consumano tra {integer.format(Math.min(...data.annual.map((row) => row.ettari)))} e {integer.format(maxYear)} ettari</h2>
        <ul className={styles.years} aria-label="Nuovo suolo consumato per anno, al netto dei ripristini">
          {data.annual.map((row) => (
            <li key={row.year} data-year={row.year}><span>{row.year}</span><Bar share={(row.ettari / maxYear) * 100} /><b>{integer.format(row.ettari)} ettari</b></li>
          ))}
        </ul>
        <p className={base.note}>
          Per i Comuni i dati confrontabili arrivano al {end}. A livello nazionale ISPRA ha già misurato altri 78 km² (7.800 ettari) nel{" "}
          <a href={PRESS_2025} target="_blank" rel="noreferrer">2024</a> e quasi 9.500 ettari nel <a href={PRESS_2026} target="_blank" rel="noreferrer">2025</a>, al netto dei ripristini.
        </p>
      </section>

      <section id="regioni" className={base.section} aria-labelledby="regioni-title">
        <h2 id="regioni-title">In {regions[0].name} succede in {integer.format(quotaCalaAumenta(regions[0]) ?? 0)} Comuni su 100</h2>
        <div className={base.mapLayout}>
          <RegionMap data={data} />
          <BlockTable rows={regions.map((region) => ({ key: region.code, ...region }))} head="Regione" label="Suolo consumato, abitanti e permessi per Regione" />
        </div>
        <p className={base.note}>
          «Comuni» è la quota di Comuni con abitanti in calo e suolo consumato in aumento. «Suolo» è la quota di territorio già consumata nel {latest}. «Permessi» sono gli
          euro per abitante accertati ogni anno dai Comuni per i permessi di costruire, media {permitPeriod}.
        </p>
      </section>

      <section id="permessi" className={base.section} aria-labelledby="permessi-title">
        <h2 id="permessi-title">Dove gli abitanti calano i permessi di costruire portano {euro(euroPerAbitante(both))} a testa, dove crescono {euro(euroPerAbitante(growing))}</h2>
        <div className={base.prose}>
          <p>
            Chi costruisce paga al Comune gli oneri di urbanizzazione e un contributo sul costo di costruzione. Il confronto è tra Comuni in cui il suolo consumato è comunque
            aumentato. I dati non dicono se un Comune autorizza nuove costruzioni per incassare: si paga anche per ristrutturare o ampliare edifici esistenti, senza
            consumare altro suolo.
          </p>
        </div>
        <BlockTable rows={data.byBand.map((band) => ({ key: band.name, ...band }))} head="Abitanti" label="Suolo consumato e permessi per grandezza del Comune" />
        <p className={base.note}>
          Importi accertati nei rendiconti: euro totali diviso abitanti totali, non la media dei singoli Comuni. {integer.format(national.comuni - national.permessi.comuni)} Comuni non hanno
          la voce in nessuno dei tre anni: {integer.format(zero.neverDelivered)} non hanno mai consegnato il rendiconto, gli altri lo hanno consegnato senza quella voce. Non li contiamo come zero.
          Se la voce assente valesse zero, le due medie sarebbero {euro(euroPerAbitante({ permessi: zero.calaAumenta }))} e {euro(euroPerAbitante({ permessi: zero.cresceAumenta }))}.
        </p>
      </section>

      <section id="dove" className={base.section} aria-labelledby="dove-title">
        <h2 id="dove-title">I dieci Comuni con meno abitanti e più ettari consumati</h2>
        <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label="Comuni con abitanti in calo e più ettari consumati" tabIndex={0}>
          <table className={`${base.table} ${styles.compact}`}>
            <thead>
              <tr>
                <th scope="col">Comune</th>
                <th scope="col" className={base.num}>Nuovi ettari</th>
                <th scope="col" className={base.num}>Abitanti</th>
                <th scope="col" className={base.num}>Suolo nel {start}</th>
                <th scope="col" className={base.num}>Nel {end}</th>
              </tr>
            </thead>
            <tbody>
              {top.map((row) => (
                <tr key={row.istat} data-top={row.istat}>
                  <th scope="row">{row.name}</th>
                  <td className={base.num}>{integer.format(added(row))}</td>
                  <td className={base.num}>{signed(row.abitanti2023 - (row.abitanti2015 ?? row.abitanti2023))}</td>
                  <td className={base.num}>{pct(row.quote[at(start)])}</td>
                  <td className={base.num}>{pct(row.quote[at(end)])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={base.note}>Un Comune con un territorio molto grande può consumare più ettari anche con una crescita piccola in percentuale.</p>
      </section>

      <section id="cerca" className={base.section} aria-labelledby="cerca-title">
        <h2 id="cerca-title">Cerca il tuo Comune</h2>
        <ConsumoSuoloList
          first={rows.slice(0, FIRST_ROWS)}
          total={rows.length}
          regions={data.byRegion.map(({ code }) => [code, regionName.get(code) ?? code] as const)}
          groups={data.groups.map(({ id, name }) => [id, name] as const)}
        />
        <p className={base.note}>
          Abitanti e suolo consumato sono del {latest}; la variazione degli abitanti e i nuovi ettari vanno dal {start} al {end}. «n.d.» vuol dire che il dato non è
          pubblicato o che i confini sono cambiati, non che vale zero.
        </p>
      </section>

      <section id="metodo" className={base.section} aria-labelledby="metodo-title">
        <h2 id="metodo-title">Metodo, limiti e fonti</h2>
        <div className={base.prose}>
          <ul>
            <li>
              La quota di suolo consumato la calcola ISPRA e la pubblica ISTAT per ogni Comune. Gli ettari sono la quota per la superficie del Comune, al netto dei terreni
              tornati naturali.
            </li>
            <li>
              La variazione si ferma al {end}. I valori del {latest} vengono da un&apos;edizione successiva, che ha ricalcolato le mappe: confrontandoli con il {end}, Puglia e
              Trentino-Alto Adige sembrerebbero aver liberato oltre 1.600 ettari ciascuna. Per questo il {latest} serve solo a dire quanto suolo è consumato oggi.
            </li>
            <li>
              Fino al {end} le quote hanno due decimali: un aumento molto piccolo può non vedersi, mentre un aumento pubblicato non può nascere dall&apos;arrotondamento. In{" "}
              {integer.format(smallest)} dei {integer.format(both.comuni)} Comuni con meno abitanti e più suolo consumato è quello minimo, 0,01 punti.
            </li>
            <li>Un Comune ha gli abitanti in calo se al 31 dicembre {end} ne aveva meno che al 31 dicembre {start}.</li>
            <li>
              {integer.format(group("nonConfrontabile").comuni)} Comuni non hanno il confronto sugli abitanti perché in questi anni ne è nato uno nuovo da una parte del loro
              territorio: Mappano, vicino a Torino, e Misiliscemi, vicino a Trapani.
            </li>
            <li>I permessi di costruire sono la voce di entrata con questo nome nei rendiconti. La media usa gli anni in cui la voce è presente.</li>
          </ul>
        </div>
        <ul className={base.sources}>
          {data.sources.map((source) => (
            <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer">{source.label}</a>, {source.owner}</li>
          ))}
        </ul>
        <p className={base.note}>Dati letti il {date(data.observedAt)}.</p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
