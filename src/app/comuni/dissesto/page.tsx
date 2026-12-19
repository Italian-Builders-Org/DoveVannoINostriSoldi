import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import { ITALY_REGIONS_VIEWBOX, italyRegionGeometry } from "@/data/generated/italy-regions";
import { procedureLabel, studyView, type GroupDistribution, type StudyView, type ValidationRow } from "@/lib/comuni-dissesto";
import { ComuniDissestoUnavailableError, loadComuniDissesto } from "@/lib/comuni-dissesto-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import { OfficialList, type OfficialListRow } from "./official-list";
import styles from "./dissesto.module.css";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

const PATH = "/comuni/dissesto";
const title = "Comuni in dissesto o riequilibrio: dove sono e cosa dicono i conti di cassa";
const description =
  "L'elenco ufficiale della Corte dei conti dei Comuni in dissesto o in riequilibrio al 31 dicembre 2025, con i segnali di cassa SIOPE di tutti i Comuni: anticipazioni di tesoreria, rimborso dei prestiti, ritardi nei pagamenti e investimenti, e quanto si sovrappongono all'elenco.";

export const metadata = publicPageMetadata({
  path: "/comuni/dissesto",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

// One verified snapshot per instance, read at request time from dvns_snapshots. Everything shown is precomputed by the ETL.
export const dynamic = "force-dynamic";

const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const pct = (value: number | null, digits = 1) =>
  value === null ? "n.d." : `${value.toLocaleString("it-IT", { minimumFractionDigits: 0, maximumFractionDigits: digits })}%`;
const ratioPct = (value: number | null) => (value === null ? "n.d." : pct(Math.round(value * 1000) / 10));
const euro = (value: number | null) => (value === null ? "n.d." : `${integer.format(value)} €`);
const days = (value: number | null) => (value === null ? "n.d." : `${value > 0 ? "+" : ""}${one.format(value)} giorni`);
const billions = (cents: number) => `${one.format(cents / 100 / 1e9)} miliardi`;
const date = (iso: string) => iso.split("-").reverse().join("/");
const AREAS = ["Nord", "Centro", "Sud e Isole"] as const;

function shortRegion(name: string): string {
  if (name.startsWith("Trentino")) return "Trentino-Alto Adige";
  if (name.startsWith("Friuli")) return "Friuli-Venezia Giulia";
  if (name.startsWith("Valle")) return "Valle d'Aosta";
  return name;
}

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <p className="eyebrow">Studio · Comuni</p>
        <h1>Comuni in dissesto o riequilibrio</h1>
        <p>Dati temporaneamente non disponibili: senza lo snapshot verificato non mostriamo numeri.</p>
      </div>
    </main>
  );
}

/** Share of the region's Comuni in the official list (named plus declared as not named). */
function regionShare(region: GroupDistribution): number {
  return ((region.inProcedure + (region.notNamed ?? 0)) / region.municipalities) * 100;
}

function mapClass(share: number): string {
  if (share === 0) return "0";
  if (share < 2) return "1";
  if (share < 5) return "2";
  if (share < 10) return "3";
  if (share < 20) return "4";
  return "5";
}

const MAP_LEGEND: [string, string][] = [["0", "nessuno"], ["1", "meno del 2%"], ["2", "2-5%"], ["3", "5-10%"], ["4", "10-20%"], ["5", "20% e oltre"]];

function RegionMap({ regions }: { regions: GroupDistribution[] }) {
  const byCode = new Map(regions.map((region) => [String(region.key), region]));
  return (
    <figure className={styles.mapFigure} aria-labelledby="mappa-caption">
      <figcaption id="mappa-caption">
        <strong>Quota dei Comuni della Regione in dissesto o riequilibrio</strong>
        <span>al 31 dicembre 2025, Comuni nominati e non nominati nella Relazione</span>
      </figcaption>
      <svg className={styles.mapSvg} viewBox={ITALY_REGIONS_VIEWBOX} role="img" aria-label="Mappa delle Regioni per quota di Comuni in procedura. Gli stessi dati sono nella tabella che segue.">
        {italyRegionGeometry.map((geometry) => {
          const region = byCode.get(geometry.code);
          const share = region ? regionShare(region) : 0;
          return (
            <path key={geometry.code} d={geometry.path} data-share-class={mapClass(share)} data-region={geometry.code}>
              <title>{`${shortRegion(geometry.name)}: ${pct(Math.round(share * 10) / 10)}`}</title>
            </path>
          );
        })}
      </svg>
      <ul className={styles.legend} aria-label="Legenda">
        {MAP_LEGEND.map(([key, label]) => <li key={key}><i data-share-class={key} aria-hidden="true" />{label}</li>)}
      </ul>
    </figure>
  );
}

function RegionTable({ regions }: { regions: GroupDistribution[] }) {
  const sorted = [...regions].sort((a, b) => regionShare(b) - regionShare(a));
  return (
    <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="regioni-tabella" tabIndex={0}>
      <table className={`${styles.table} ${styles.regionTable}`}>
        <caption id="regioni-tabella">Procedure attive al 31 dicembre 2025 per Regione</caption>
        <thead>
          <tr>
            <th scope="col">Regione</th>
            <th scope="col" className={styles.num}>Comuni</th>
            <th scope="col" className={styles.num}>In dissesto</th>
            <th scope="col" className={styles.num}>In riequilibrio</th>
            <th scope="col" className={styles.num}>Non nominati</th>
            <th scope="col" className={styles.num}>Quota</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((region) => (
            <tr key={String(region.key)} data-region-row={String(region.key)}>
              <th scope="row">{shortRegion(region.name ?? String(region.key))}</th>
              <td className={styles.num}>{integer.format(region.municipalities)}</td>
              <td className={styles.num}>{integer.format(region.dissesti ?? 0)}</td>
              <td className={styles.num}>{integer.format(region.riequilibri ?? 0)}</td>
              <td className={styles.num}>{region.notNamed ? integer.format(region.notNamed) : "-"}</td>
              <td className={styles.num}>{pct(Math.round(regionShare(region) * 10) / 10)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SignalTable({ groups, caption, label }: { groups: GroupDistribution[]; caption: string; label: (group: GroupDistribution) => string }) {
  const id = caption.toLowerCase().replace(/[^a-z]+/gu, "-");
  return (
    <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby={id} tabIndex={0}>
      <table className={`${styles.table} ${styles.signalTable}`}>
        <caption id={id}>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Gruppo</th>
            <th scope="col" className={styles.num}>Comuni</th>
            <th scope="col" className={styles.num}>Con anticipazioni nel 2025</th>
            <th scope="col" className={styles.num}>Anticipazioni per abitante</th>
            <th scope="col" className={styles.num}>Mediana anticipazioni / entrate correnti (chi le usa)</th>
            <th scope="col" className={styles.num}>Mediana rimborso prestiti / entrate correnti</th>
            <th scope="col" className={styles.num}>Mediana investimenti per abitante</th>
            <th scope="col" className={styles.num}>Mediana ritardo pagamenti</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <tr key={String(group.key)}>
              <th scope="row">{label(group)}</th>
              <td className={styles.num}>{integer.format(group.municipalities)}</td>
              <td className={styles.num}>{integer.format(group.withAdvances2025)} ({pct(group.withAdvances2025Share)})</td>
              <td className={styles.num}>{euro(group.advancesPerCapita2025 === null ? null : Math.round(group.advancesPerCapita2025))}</td>
              <td className={styles.num}>{ratioPct(group.medianAdvanceShareUsers)}</td>
              <td className={styles.num}>{ratioPct(group.medianRepaymentShare)}</td>
              <td className={styles.num}>{euro(group.medianCapitalPerCapita === null ? null : Math.round(group.medianCapitalPerCapita))}</td>
              <td className={styles.num}>{days(group.medianDelay2025)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Histogram({ data }: { data: StudyView }) {
  const bins = data.distributions.advanceShareHistogram;
  const max = Math.max(...bins.map((bin) => bin.inProcedure + bin.notInProcedure), 1);
  const label = (from: number, to: number | null) =>
    to === null ? `${integer.format(from * 100)}% e oltre` : `${integer.format(from * 100)}-${integer.format(to * 100)}%`;
  return (
    <figure className={styles.figure} aria-labelledby="istogramma-caption">
      <figcaption id="istogramma-caption">
        <strong>Anticipazioni di tesoreria incassate nel 2025 in rapporto alle entrate correnti</strong>
        <span>Comuni che le hanno usate · la parte scura sono i Comuni dell&apos;elenco ufficiale</span>
      </figcaption>
      <div className={styles.bars}>
        {bins.map((bin) => {
          const total = bin.inProcedure + bin.notInProcedure;
          return (
            <div className={styles.barRow} key={bin.from}>
              <span>{label(bin.from, bin.to)}</span>
              <strong>{integer.format(total)} Comuni, {integer.format(bin.inProcedure)} in procedura</strong>
              <span className={styles.track} aria-hidden="true">
                <span className={styles.trackHigh} style={{ width: `${(bin.inProcedure / max) * 100}%` }} />
                <span className={styles.trackRest} style={{ width: `${(bin.notInProcedure / max) * 100}%` }} />
              </span>
            </div>
          );
        })}
      </div>
      <p className={styles.note}>
        Un rapporto oltre il 100% non è un errore: SIOPE registra flussi lordi mensili e la stessa anticipazione può essere presa e
        restituita più volte nell&apos;anno.
      </p>
    </figure>
  );
}

function ValidationTable({ rows }: { rows: ValidationRow[] }) {
  return (
    <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="validazione-tabella" tabIndex={0}>
      <table className={`${styles.table} ${styles.validationTable}`}>
        <caption id="validazione-tabella">Quanti Comuni con ciascun segnale sono nell&apos;elenco ufficiale</caption>
        <thead>
          <tr>
            <th scope="col">Segnale</th>
            <th scope="col" className={styles.num}>Comuni con il segnale</th>
            <th scope="col" className={styles.num}>di cui in procedura</th>
            <th scope="col" className={styles.num}>Comuni senza il segnale in procedura</th>
            <th scope="col" className={styles.num}>Comuni in procedura con il segnale</th>
            <th scope="col" className={styles.num}>Con il segnale ma non in procedura</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} data-validation={row.id}>
              <th scope="row">{row.label}</th>
              <td className={styles.num}>{integer.format(row.withSignal)}</td>
              <td className={styles.num}>{integer.format(row.withSignalInProcedure)} ({pct(row.withSignalShare)})</td>
              <td className={styles.num}>{integer.format(row.withoutSignalInProcedure)} su {integer.format(row.withoutSignal)} ({pct(row.withoutSignalShare)})</td>
              <td className={styles.num}>{integer.format(row.intercepted)} su {integer.format(row.procedureWithData)}</td>
              <td className={styles.num}>{integer.format(row.falsePositives)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function ComuniDissestoStudy() {
  let data: StudyView;
  try {
    data = studyView(await loadComuniDissesto());
  } catch (error) {
    if (error instanceof ComuniDissestoUnavailableError) return <Unavailable />;
    throw error;
  }
  const totals = data.officialMeta.totals;
  const regionName = new Map(data.distributions.byRegion.map((region) => [String(region.key), shortRegion(region.name ?? String(region.key))]));
  const south = data.distributions.byArea.find((area) => area.key === "Sud e Isole");
  const southCount = (south?.inProcedure ?? 0) + data.officialMeta.gaps.filter((gap) => Number(gap.regionCode) >= 13).reduce((sum, gap) => sum + gap.missing, 0);
  const inhabitants = data.official.reduce((sum, row) => sum + (row.istatPopulation ?? 0), 0);
  const withMass = data.official.filter((row) => row.passiveMassEuro !== null);
  const mass = withMass.reduce((sum, row) => sum + (row.passiveMassEuro ?? 0), 0);
  const advances = data.validation.signals.find((row) => row.id === "anticipazioni-2025")!;
  const months2026 = data.siope.years["2026"]?.latestMonth ?? 9;
  const summary = data.signals.summary;
  const listRows: OfficialListRow[] = data.official.map((row) => ({
    istat: row.istat,
    name: row.name,
    sourceName: row.sourceName,
    region: regionName.get(row.regionCode) ?? row.regionCode,
    province: row.province,
    status: procedureLabel(row),
    procedure: row.procedure,
    years: row.years,
    inhabitants: row.inhabitants,
    passiveMassEuro: row.passiveMassEuro,
    sourceRef: row.sourceRef,
  }));
  const listRegions = [...new Set(listRows.map((row) => row.region))].sort((a, b) => a.localeCompare(b, "it"));
  const pactNames = data.official.filter((row) => row.pact).map((row) => row.name);
  const areaGroups = AREAS.map((area) => data.distributions.byArea.find((group) => group.key === area)).filter((group): group is GroupDistribution => Boolean(group));

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/studi">Studi</Link> <span aria-hidden="true">/</span> <Link href="/comuni">Comuni</Link> <span aria-hidden="true">/</span> <span>Dissesto e riequilibrio</span>
      </nav>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Finanza dei Comuni · procedure al {date(data.reference.procedureDate)}</p>
        <h1>
          {integer.format(totals.comuni)} Comuni in dissesto o riequilibrio: il {pct(Math.round((southCount / totals.comuni) * 100), 0)} è nel Mezzogiorno
        </h1>
        <p className={styles.dek}>
          Secondo la Corte dei conti, al 31 dicembre 2025 erano attive {integer.format(totals.procedures)} procedure di crisi finanziaria in{" "}
          {integer.format(totals.comuni)} Comuni: {integer.format(totals.dissesti)} dissesti, {integer.format(totals.riequilibri)} piani di
          riequilibrio e {totals.rejectedPlans} piani respinti. {integer.format(southCount)} di questi Comuni sono nel Mezzogiorno. Accanto
          all&apos;elenco mostriamo alcuni segnali di cassa di tutti i Comuni italiani e quanto si sovrappongono all&apos;elenco: sono fatti
          descrittivi, non previsioni.
        </p>
        <dl className={styles.stats}>
          <div><dt>Comuni in procedura</dt><dd>{integer.format(totals.comuni)}</dd><span>{integer.format(totals.named)} nominati nella Relazione</span></div>
          <div><dt>Abitanti</dt><dd>{one.format(inhabitants / 1e6)} milioni</dd><span>nei Comuni nominati (ISTAT)</span></div>
          <div><dt>Massa passiva</dt><dd>{one.format(mass / 1e9)} miliardi</dd><span>indicata per {integer.format(withMass.length)} Comuni</span></div>
          <div><dt>Anticipazioni di tesoreria</dt><dd>{integer.format(summary.withAdvances2025)}</dd><span>Comuni che le hanno incassate nel 2025</span></div>
        </dl>
      </header>

      <section className={styles.section} id="elenco" aria-labelledby="elenco-title">
        <p className={styles.eyebrow}>01 · L&apos;elenco ufficiale</p>
        <h2 id="elenco-title">Dove sono i Comuni in dissesto o in riequilibrio</h2>
        <div className={styles.prose}>
          <p>
            Il <strong>dissesto</strong> è dichiarato da un Comune che non può più garantire le funzioni e i servizi indispensabili o
            pagare i debiti già scaduti: la gestione dei debiti passati va a un organo straordinario di liquidazione. Il <strong>piano di riequilibrio
            pluriennale</strong> è la procedura che un Comune in squilibrio può attivare per evitarlo, con un piano di rientro controllato
            dalla Corte dei conti. Sono stati di legge: in questa pagina li attribuiamo solo ai Comuni che la Corte elenca, con la fonte.
          </p>
          <p>
            L&apos;elenco viene dalla <em>{data.reference.title}</em> della Sezione delle autonomie (deliberazione n.{" "}
            {data.reference.deliberation}, depositata il {date(data.reference.depositDate)}), con i dati al{" "}
            {date(data.reference.procedureDate)}. Le procedure sono concentrate in Sicilia, Calabria e Campania; nel Nord sono quasi
            assenti.
          </p>
        </div>
        <div className={styles.mapLayout}>
          <RegionMap regions={data.distributions.byRegion} />
          <RegionTable regions={data.distributions.byRegion.filter((region) => (region.dissesti ?? 0) + (region.riequilibri ?? 0) + (region.notNamed ?? 0) > 0)} />
        </div>
        <p className={styles.note}>
          Le Regioni senza procedure attive non sono in tabella. «Non nominati» sono i Comuni che i totali nazionali della Relazione
          contano ma che le tabelle regionali non elencano per nome: vedi i limiti.
        </p>
      </section>

      <section className={styles.section} id="cerca" aria-labelledby="cerca-title">
        <p className={styles.eyebrow}>02 · Cerca un Comune</p>
        <h2 id="cerca-title">L&apos;elenco completo, Comune per Comune</h2>
        <div className={styles.prose}>
          <p>
            Per ogni Comune riportiamo la procedura, l&apos;anno in cui è stata attivata, gli abitanti e la massa passiva come li indica
            la Corte dei conti. Il nome apre la scheda del Comune nella Mappa dei Comuni, con i suoi conti di cassa.
          </p>
        </div>
        <OfficialList rows={listRows} regions={listRegions} notNamed={totals.notNamed} />
      </section>

      <section className={styles.section} id="segnali" aria-labelledby="segnali-title">
        <p className={styles.eyebrow}>03 · I segnali di cassa</p>
        <h2 id="segnali-title">Anticipazioni di tesoreria, prestiti, ritardi e investimenti in tutti i Comuni</h2>
        <div className={styles.prose}>
          <p>
            Quando la cassa non basta per pagare stipendi e fornitori, un Comune può chiedere al proprio tesoriere un&apos;anticipazione,
            da restituire entro l&apos;anno. Usarla non è un illecito né, da solo, un segno di crisi: molti Comuni la usano per pochi giorni
            in attesa di un trasferimento. Usarla molto, o tutti gli anni, indica però una cassa in tensione. Nel 2025 l&apos;hanno incassata{" "}
            {integer.format(summary.withAdvances2025)} Comuni su {integer.format(summary.withData2025)}, per {billions(summary.advances2025Cents)} di
            euro lordi; {integer.format(summary.withAdvancesThreeYears)} l&apos;hanno incassata in tutti e tre gli anni osservati.
          </p>
          <p>Per ogni Comune calcoliamo, dai dati di cassa SIOPE e dalla Piattaforma dei crediti commerciali:</p>
          <ul>
            <li><strong>anticipazioni di tesoreria</strong> incassate (Entrate, Titolo 7) in rapporto alle entrate correnti (Titoli 1, 2 e 3) e per abitante, nel 2025;</li>
            <li><strong>anni con anticipazioni</strong> tra 2024, 2025 e 2026, quest&apos;ultimo solo da gennaio a {months2026 === 9 ? "settembre" : `mese ${months2026}`};</li>
            <li><strong>rimborso dei prestiti</strong> pagato (Uscite, Titolo 4) in rapporto alle entrate correnti, nel 2025;</li>
            <li><strong>ritardo medio dei pagamenti</strong> ai fornitori nel 2025, in giorni rispetto alla scadenza (negativo vuol dire in anticipo);</li>
            <li><strong>spesa in conto capitale</strong> pagata (Uscite, Titolo 2) per abitante, nel 2025.</li>
          </ul>
          <p>
            In questa pagina i segnali sono mostrati per gruppi di Comuni: area, fascia di popolazione e Regione. Nella{" "}
            <Link href="/comuni" prefetch={false}>scheda di ogni Comune</Link> trovi i suoi valori accanto alla mediana dei Comuni simili.
          </p>
        </div>
        <SignalTable groups={areaGroups} caption="Segnali di cassa 2025 per area" label={(group) => String(group.key)} />
        <SignalTable groups={data.distributions.byPopulationBand} caption="Segnali di cassa 2025 per fascia di popolazione (abitanti)" label={(group) => String(group.label ?? group.key)} />
        <details className={styles.details}>
          <summary>Segnali di cassa 2025 per Regione</summary>
          <SignalTable groups={[...data.distributions.byRegion].sort((a, b) => String(a.key).localeCompare(String(b.key)))} caption="Segnali di cassa 2025 per Regione" label={(group) => shortRegion(group.name ?? String(group.key))} />
        </details>
        <Histogram data={data} />
      </section>

      <section className={styles.section} id="validazione" aria-labelledby="validazione-title">
        <p className={styles.eyebrow}>04 · Segnali ed elenco</p>
        <h2 id="validazione-title">
          Tra chi usa le anticipazioni, il {pct(advances.withSignalShare)} è in procedura; tra chi non le usa, il {pct(advances.withoutSignalShare)}
        </h2>
        <div className={styles.prose}>
          <p>
            Abbiamo confrontato ciascun segnale con l&apos;elenco ufficiale. Dei {integer.format(advances.withSignal)} Comuni che nel 2025 hanno
            incassato anticipazioni di tesoreria, {integer.format(advances.withSignalInProcedure)} sono in dissesto o in riequilibrio. Il segnale
            riguarda quindi {integer.format(advances.intercepted)} dei {integer.format(advances.procedureWithData)} Comuni in procedura con dati SIOPE, e
            accende anche {integer.format(advances.falsePositives)} Comuni che in procedura non sono.
          </p>
          <p>
            È una correlazione nello stesso periodo, non una previsione: molte procedure sono state attivate anni prima e la
            mancanza di cassa può esserne la conseguenza oltre che la causa. Per questo non classifichiamo i Comuni che non sono
            nell&apos;elenco: per loro i valori sono segnali da approfondire, non un giudizio.
          </p>
        </div>
        <ValidationTable rows={data.validation.signals} />
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="validazione-aree" tabIndex={0}>
          <table className={`${styles.table} ${styles.areaTable}`}>
            <caption id="validazione-aree">Anticipazioni 2025 ed elenco ufficiale, per area</caption>
            <thead>
              <tr>
                <th scope="col">Area</th>
                <th scope="col" className={styles.num}>In procedura tra chi usa anticipazioni</th>
                <th scope="col" className={styles.num}>In procedura tra chi non le usa</th>
                <th scope="col" className={styles.num}>Comuni in procedura con il segnale</th>
              </tr>
            </thead>
            <tbody>
              {AREAS.map((area) => {
                const row = data.validation.byArea[area];
                return row ? (
                  <tr key={area}>
                    <th scope="row">{area}</th>
                    <td className={styles.num}>{pct(row.withSignalShare)} ({integer.format(row.withSignalInProcedure)} su {integer.format(row.withSignal)})</td>
                    <td className={styles.num}>{pct(row.withoutSignalShare)} ({integer.format(row.withoutSignalInProcedure)} su {integer.format(row.withoutSignal)})</td>
                    <td className={styles.num}>{integer.format(row.intercepted)} su {integer.format(row.procedureWithData)}</td>
                  </tr>
                ) : null;
              })}
            </tbody>
          </table>
        </div>
        <div className={styles.callout}>
          <h3>Perché guardiamo la cassa</h3>
          <p>
            Lo spunto metodologico viene dallo studio della Banca d&apos;Italia sulle crisi finanziarie dei Comuni (Questioni di Economia e
            Finanza n. 1078, novembre 2026), secondo cui i parametri di deficitarietà previsti dalla legge hanno intercettato solo il{" "}
            {pct(data.validation.legalParametersRecallPct)} dei Comuni entrati in riequilibrio o in dissesto tra il 2010 e il 2023. Lo stesso studio indica le anticipazioni registrate
            in SIOPE come un dato utile per un primo controllo frequente della liquidità, da approfondire poi con i bilanci. I segnali di questa pagina sono un nostro indicatore descrittivo: non riproducono il modello
            della Banca d&apos;Italia, che non pubblica punteggi per Comune.
          </p>
        </div>
      </section>

      <section className={styles.section} id="limiti" aria-labelledby="limiti-title">
        <p className={styles.eyebrow}>Metodo e limiti</p>
        <h2 id="limiti-title">Come abbiamo lavorato e cosa manca</h2>
        <div className={styles.prose}>
          <ul>
            <li>
              L&apos;elenco è letto dalle tabelle regionali della Relazione, che hanno formati diversi, e abbinato ai codici ISTAT per nome
              all&apos;interno della Regione. Ogni massa passiva è controllata contro il valore pro capite pubblicato. Le correzioni sono
              dichiarate: {data.officialMeta.nameFixes.map((fix) => `«${fix.source}» è ${fix.istatName}`).join("; ")}; {data.officialMeta.additions.length} Comuni
              senza tabella regionale ({data.officialMeta.additions.map((item) => item.name).join(", ")}) vengono dai riepiloghi o dal testo.
            </li>
            <li>
              I totali nazionali della Relazione contano {integer.format(totals.comuni)} Comuni, le tabelle ne nominano {integer.format(totals.named)}.{" "}
              {data.officialMeta.gaps.map((gap) => gap.reason).join(" ")}
            </li>
            <li>
              {pactNames.join(" e ")} {pactNames.length === 1 ? "è" : "sono"} in riequilibrio e {pactNames.length === 1 ? "ha" : "hanno"} anche
              firmato un Patto con il Governo; {data.officialMeta.pacts.join(", ")} {data.officialMeta.pacts.length === 1 ? "ha" : "hanno"} solo
              il Patto e non è nell&apos;elenco.
            </li>
            <li>
              I flussi SIOPE sono di cassa, lordi e mensili: la stessa anticipazione può essere presa e restituita più volte, e gli
              incassi non ancora attribuiti a un titolo (da regolarizzare) restano fuori. Un anno senza movimenti SIOPE è un dato
              mancante, non uno zero. Il 2026 arriva fino a {months2026 === 9 ? "settembre" : `mese ${months2026}`}.
            </li>
            <li>
              I Comuni SIOPE sono collegati a ISTAT per codice fiscale; {integer.format(data.siope.linkedByName)} che in SIOPE usano un altro
              codice fiscale sono collegati per nome nella Regione. {integer.format(data.siope.unmatchedCount)} enti SIOPE di Comuni soppressi per
              fusione restano esclusi. Per i Comuni nati da una fusione recente mancano gli anni precedenti.
            </li>
            <li>
              La mediana dei Comuni simili usa la stessa area e la stessa fascia di popolazione; se il gruppo ha meno di 30 Comuni si usa
              la sola fascia di popolazione in tutta Italia.
            </li>
            <li>
              <strong>Sviluppo successivo.</strong> I parametri di deficitarietà strutturale (P1-P8), il disavanzo, i residui e i Comuni
              senza rendiconto vengono dai rendiconti BDAP: il catalogo OpenBDAP è in manutenzione e li aggiungeremo quando sarà di nuovo
              disponibile.
            </li>
          </ul>
        </div>
        <h3 className={styles.subtitle}>Fonti</h3>
        <ul className={styles.sources}>
          {data.sources.map((source) => (
            <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer">{source.label}</a> · {source.owner} · {source.license}</li>
          ))}
        </ul>
        <details className={styles.details}>
          <summary>Impronte dei file usati</summary>
          <ul className={styles.provenance}>
            {data.provenance.map((item) => (
              <li key={item.key}><code>{item.path.split("/").at(-1)}</code> · SHA-256 <code>{item.sha256.slice(0, 16)}…</code></li>
            ))}
          </ul>
        </details>
        <p className={styles.note}>Versione {data.version} dello studio.</p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
