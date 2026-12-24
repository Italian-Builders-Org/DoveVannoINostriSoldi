import Link from "next/link";

import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { ITALY_REGIONS_VIEWBOX, italyRegionGeometry } from "@/data/generated/italy-regions";
import { righeElenco, STATI, VOCI, type Blocco, type BloccoRegione, type GruppoPerStato, type RigaElenco, type StatoComune } from "@/lib/comuni-riscossione-contract";
import { nomeRegione } from "@/lib/comuni-riscossione-elenco";
import { ComuniRiscossioneUnavailableError, loadComuniRiscossione } from "@/lib/comuni-riscossione-store";
import { publicPageMetadata } from "@/lib/page-metadata";
import { PUBLIC_SITE_URL } from "@/lib/site";

import base from "../dissesto/dissesto.module.css";
import { ComuniRiscossioneList } from "./comuni-list";
import styles from "./riscossione.module.css";

const PATH = "/comuni/riscossione";
const title = "IMU, TARI e multe: quanto riescono a incassare i Comuni";
const description =
  "Quanto i Comuni incassano entro l'anno di IMU, TARI e multe, Regione per Regione e Comune per Comune, dai rendiconti 2023-2025 pubblicati dal MEF.";

export const metadata = publicPageMetadata({
  path: PATH,
  image: "/og/comuni-riscossione.jpg",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

// One verified snapshot per instance; every total is computed by the ETL.
export const dynamic = "force-dynamic";

const LARGE_CITY = 200_000;
const FIRST_ROWS = 25;
const LABEL = { imu: "IMU", tari: "TARI", multe: "Multe e sanzioni", totale: "Totale" } as const;
const STATE_LABEL: Record<StatoComune, string> = { ordinario: "Altri Comuni", riequilibrio: "In riequilibrio", dissesto: "In dissesto" };
const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const two = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2 });
const pct = (value: number | null) => (value === null ? "n.d." : `${one.format(value)}%`);
const round = (value: number | null) => (value === null ? "n.d." : `${integer.format(value)}%`);
const miliardi = (value: number) => `${one.format(value / 1e9)} miliardi`;
const date = (iso: string) => iso.split("-").reverse().join("/");

const MAP_CLASSES = [
  { key: "1", from: 0, label: "meno di 60%" },
  { key: "2", from: 60, label: "60-70%" },
  { key: "3", from: 70, label: "70-75%" },
  { key: "4", from: 75, label: "75-80%" },
  { key: "5", from: 80, label: "80% e oltre" },
] as const;
const mapClass = (rate: number) => MAP_CLASSES.findLast((item) => rate >= item.from)?.key ?? "1";

function Bar({ rate }: { rate: number | null }) {
  return <span className={styles.bar} aria-hidden="true"><span style={{ width: `${Math.min(100, rate ?? 0)}%` }} /></span>;
}

function RegionMap({ regions }: { regions: BloccoRegione[] }) {
  const byCode = new Map(regions.map((region) => [region.code, region]));
  return (
    <figure className={base.mapFigure} aria-labelledby="mappa-caption">
      <figcaption id="mappa-caption">
        <strong>Quota incassata entro l&apos;anno</strong>
        <span>IMU, TARI e multe insieme</span>
      </figcaption>
      <svg className={base.mapSvg} viewBox={ITALY_REGIONS_VIEWBOX} role="img" aria-label="Mappa delle Regioni per quota incassata. Gli stessi dati sono nella tabella accanto.">
        {italyRegionGeometry.map((geometry) => {
          const rate = byCode.get(geometry.code)?.totale.tasso ?? 0;
          return (
            <path key={geometry.code} d={geometry.path} data-share-class={mapClass(rate)} data-region={geometry.code}>
              <title>{`${nomeRegione(geometry.code)}: ${pct(rate)}`}</title>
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

function RegionTable({ regions }: { regions: BloccoRegione[] }) {
  return (
    <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label="Quota incassata per Regione" tabIndex={0}>
      <table className={`${base.table} ${styles.compact}`}>
        <thead>
          <tr>
            <th scope="col">Regione</th>
            {(["totale", ...VOCI] as const).map((key) => <th key={key} scope="col" className={base.num}>{key === "multe" ? "Multe" : LABEL[key]}</th>)}
          </tr>
        </thead>
        <tbody>
          {[...regions].sort((a, b) => (b.totale.tasso ?? 0) - (a.totale.tasso ?? 0)).map((region) => (
            <tr key={region.code} data-region-row={region.code}>
              <th scope="row">{region.name}</th>
              {(["totale", ...VOCI] as const).map((key) => <td key={key} className={base.num}>{pct(region[key].tasso)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cities({ rows }: { rows: RigaElenco[] }) {
  const value = (rate: number | null) => (rate === null ? "n.d." : `${one.format(rate)}%`);
  return (
    <ul className={styles.cities}>
      {[...rows].sort((a, b) => (b[9] ?? 0) - (a[9] ?? 0)).map((row) => (
        <li key={row[0]} data-city={row[0]}>
          <span>{row[1]}</span>
          <Bar rate={row[9]} />
          <b>{value(row[9])}</b>
          <small>IMU {value(row[6])}, TARI {value(row[7])}, multe {value(row[8])}</small>
        </li>
      ))}
    </ul>
  );
}

function StateComparison({ states }: { states: Record<StatoComune, Blocco> }) {
  return (
    <div className={styles.compare}>
      {(["totale", ...VOCI] as const).map((key) => (
        <div key={key}>
          <h3>{LABEL[key]}</h3>
          <dl>
            {STATI.map((state) => (
              <div key={state} data-state={state}>
                <dt>{STATE_LABEL[state]} <b>{pct(states[state][key].tasso)}</b></dt>
                <dd><Bar rate={states[state][key].tasso} /></dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

function GroupTable({ groups, label }: { groups: GruppoPerStato[]; label: string }) {
  return (
    <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label={`Quota incassata per ${label.toLowerCase()} e stato dei conti`} tabIndex={0}>
      <table className={`${base.table} ${base.regionTable}`}>
        <thead>
          <tr>
            <th scope="col">{label}</th>
            {STATI.map((state) => <th key={state} scope="col" className={base.num}>{STATE_LABEL[state]}</th>)}
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <tr key={group.name}>
              <th scope="row">{group.name}</th>
              {STATI.map((state) => {
                const block = group.states[state];
                return <td key={state} className={base.num}>{pct(block.totale.tasso)} <small>({integer.format(block.conRendiconto)})</small></td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function ComuniRiscossionePage() {
  let data;
  try {
    data = await loadComuniRiscossione();
  } catch (error) {
    if (!(error instanceof ComuniRiscossioneUnavailableError)) throw error;
    return (
      <main className="shell page">
        <div className="page-intro">
          <h1>{title}</h1>
          <p>Dati temporaneamente non disponibili: senza i dati verificati non mostriamo numeri.</p>
        </div>
      </main>
    );
  }

  const year = data.latestYear;
  const now = data.national[String(year)];
  const states = data.byState[String(year)];
  const missing = now.totale.accertato - now.totale.riscosso;
  const byRate = [...data.byRegion].sort((a, b) => (a.totale.tasso ?? 0) - (b.totale.tasso ?? 0));
  const worst = byRate.slice(0, 3);
  const best = byRate[byRate.length - 1];
  const rows = righeElenco(data);
  const trentino = data.byRegion.find((region) => region.code === "04");
  const notNamed = data.crisis.official.dissesto - data.crisis.named.dissesto;

  return (
    <main className={`shell ${base.report}`}>
      <header className={base.hero}>
        <p className={base.eyebrow}><Link href="/studi">Studi</Link></p>
        <h1>Su 100 euro di IMU, TARI e multe, i Comuni ne incassano {integer.format(now.totale.tasso ?? 0)} entro l&apos;anno</h1>
        <p className={base.dek}>
          Nel {year} dovevano incassare {miliardi(now.totale.accertato)} di euro. Al 31 dicembre ne mancavano {one.format(missing / 1e9)}. In{" "}
          {best.name} la quota incassata è il {pct(best.totale.tasso)}, in {worst[0].name} il {pct(worst[0].totale.tasso)}.
        </p>
      </header>
      <dl className={base.stats}>
        <div><dt>Da incassare nel {year}</dt><dd>{miliardi(now.totale.accertato)}</dd><span>IMU, TARI e multe accertate</span></div>
        <div><dt>Incassati entro l&apos;anno</dt><dd>{miliardi(now.totale.riscosso)}</dd><span>{pct(now.totale.tasso)} del totale</span></div>
        <div><dt>Non ancora incassati</dt><dd>{miliardi(missing)}</dd><span>una parte arriva negli anni dopo</span></div>
        <div><dt>Il Comune a metà classifica</dt><dd>{pct(now.totale.mediana)}</dd><span>tra i {integer.format(now.totale.completi)} con tutte e tre le voci</span></div>
      </dl>

      <section id="voci" className={base.section} aria-labelledby="voci-title">
        <h2 id="voci-title">Dell&apos;IMU arriva l&apos;{round(now.imu.tasso)}, delle multe il {round(now.multe.tasso)}</h2>
        <ul className={styles.voices}>
          {VOCI.map((voce) => (
            <li key={voce} data-voce={voce}>
              <h3>{LABEL[voce]}</h3>
              <strong>{round(now[voce].tasso)}</strong>
              <Bar rate={now[voce].tasso} />
              <p>{miliardi(now[voce].riscosso)} incassati su {one.format(now[voce].accertato / 1e9)}</p>
            </li>
          ))}
        </ul>
        <div className={`${base.prose} ${styles.afterChart}`}>
          <p>
            Tra i soldi non incassati, oltre all&apos;evasione, ci sono rate che scadono l&apos;anno dopo, pagamenti in ritardo, ricorsi e
            cartelle in riscossione. Nel {year} i Comuni hanno incassato altri {miliardi(now.totale.residui)} di euro arretrati, dovuti per
            gli anni precedenti, che nella percentuale non sono contati.
          </p>
        </div>
        <h3 className={base.subtitle}>Gli ultimi tre anni</h3>
        <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label="Quota incassata per anno" tabIndex={0}>
          <table className={`${base.table} ${styles.years}`}>
            <thead><tr><th scope="col">Voce</th>{data.years.map((item) => <th key={item} scope="col" className={base.num}>{item}</th>)}</tr></thead>
            <tbody>
              {([...VOCI, "totale"] as const).map((key) => (
                <tr key={key}><th scope="row">{LABEL[key]}</th>{data.years.map((item) => <td key={item} className={base.num}>{pct(data.national[String(item)][key].tasso)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={base.note}>
          Nel 2024 i Comuni hanno incassato {two.format(data.national["2024"].imu.residui / 1e9)} miliardi di IMU arretrata, contro {two.format(data.national["2023"].imu.residui / 1e9)}{" "}
          nel 2023 e {two.format(data.national["2025"].imu.residui / 1e9)} nel 2025. Una parte dell&apos;IMU del 2023 può quindi
          essere entrata nei conti l&apos;anno dopo: conviene confrontare il 2025 con il 2024.
        </p>
      </section>

      <section id="regioni" className={base.section} aria-labelledby="regioni-title">
        <h2 id="regioni-title">Le quote più basse sono in {worst[0].name}, {worst[1].name} e {worst[2].name}</h2>
        <div className={base.mapLayout}>
          <RegionMap regions={data.byRegion} />
          <RegionTable regions={data.byRegion} />
        </div>
        {trentino ? (
          <p className={base.note}>
            In Trentino-Alto Adige la TARI compare nei rendiconti di {integer.format(trentino.tari.comuni)} Comuni su {integer.format(trentino.comuni)}. Dove la
            tariffa sui rifiuti la incassa direttamente il gestore, nel bilancio del Comune non c&apos;è.
          </p>
        ) : null}
      </section>

      <section id="citta" className={base.section} aria-labelledby="citta-title">
        <h2 id="citta-title">Le città con più di 200.000 abitanti</h2>
        <Cities rows={rows.filter((row) => row[3] > LARGE_CITY && row[9] !== null)} />
        <p className={base.note}>La barra mostra le tre voci insieme, nel {year}.</p>
      </section>

      <section id="dissesto" className={base.section} aria-labelledby="dissesto-title">
        <h2 id="dissesto-title">I Comuni con i conti in difficoltà incassano meno</h2>
        <StateComparison states={states} />
        <div className={`${base.prose} ${styles.afterChart}`}>
          <p>
            La differenza più grande è sulla TARI e, nei Comuni in riequilibrio, sulle multe. I dati non dicono se questi Comuni sono in
            difficoltà perché incassano poco o se incassano poco perché sono in difficoltà.
          </p>
          <p>
            Il dato sui Comuni in dissesto è parziale: {integer.format(states.dissesto.comuni - states.dissesto.conRendiconto)} su{" "}
            {integer.format(states.dissesto.comuni)} non hanno ancora un rendiconto {year} pubblicato. Tra gli altri Comuni ne mancano{" "}
            {integer.format(states.ordinario.comuni - states.ordinario.conRendiconto)} su {integer.format(states.ordinario.comuni)}.
          </p>
        </div>
        <details className={base.details}>
          <summary>Confronto tra Comuni della stessa zona e della stessa grandezza</summary>
          <GroupTable groups={data.byArea} label="Zona" />
          <GroupTable groups={data.byBand} label="Abitanti" />
          <p className={base.note}>Tre voci insieme. Tra parentesi il numero di Comuni con il rendiconto.</p>
        </details>
        <p className={base.note}>
          L&apos;elenco è quello della Corte dei conti al {date(data.crisis.referenceDate)}, lo stesso dello{" "}
          <Link href="/comuni/dissesto" prefetch={false}>studio sui Comuni in dissesto</Link>. Contiamo {integer.format(data.crisis.named.dissesto)} Comuni in dissesto su{" "}
          {integer.format(data.crisis.official.dissesto)}: gli altri {integer.format(notNamed)} la Corte non li elenca per nome.
        </p>
      </section>

      <section id="cerca" className={base.section} aria-labelledby="cerca-title">
        <h2 id="cerca-title">Cerca il tuo Comune</h2>
        <ComuniRiscossioneList first={rows.slice(0, FIRST_ROWS)} total={rows.length} year={year} regions={data.byRegion.map((region) => region.code)} />
        <p className={base.note}>
          «n.d.» vuol dire che la voce non è nel rendiconto, non che l&apos;incasso è zero. Il totale somma le voci presenti. Nei Comuni piccoli
          bastano pochi pagamenti per spostare di molto la percentuale.
        </p>
      </section>

      <section id="metodo" className={base.section} aria-labelledby="metodo-title">
        <h2 id="metodo-title">Metodo, limiti e fonti</h2>
        <div className={base.prose}>
          <ul>
            <li>La percentuale divide gli incassi dell&apos;anno (riscossioni in conto competenza) per gli importi accertati nello stesso anno.</li>
            <li>IMU e TARI sono le categorie 06, 51 e 61 delle entrate tributarie. La TARI può essere registrata in due categorie e le sommiamo.</li>
            <li>
              «Multe e sanzioni» comprende tutte le entrate da controllo e repressione delle irregolarità: soprattutto Codice della strada, ma
              anche altre sanzioni. I rendiconti pubblicati non permettono di separarle.
            </li>
            <li>Le percentuali di gruppo pesano gli importi: un Comune grande conta più di uno piccolo.</li>
            {data.above100.length > 0 ? (
              <li>
                In {integer.format(data.above100.length)} casi il rendiconto riporta incassi più alti dell&apos;accertato:{" "}
                {data.above100.map((row) => `${row.name} (${LABEL[row.voice]} ${row.year}, ${round(row.rate)} di ${integer.format(row.assessed)} euro)`).join(" e ")}. Li
                lasciamo come sono.
              </li>
            ) : null}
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
