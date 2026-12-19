import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import { notFound } from "next/navigation";
import { parseHealthYear } from "@/lib/health-public-spending";
import { compactEuro, integer, longDate, percent } from "@/lib/format";
import { ssnCceSnapshot as data } from "@/lib/ssn-cce-snapshot";
import type { SsnCceMetricId } from "@/lib/data/ssn-cce-contract";
import { SsnAccountingComparison } from "./ssn-accounting-comparison";
import HospitalBeds from "./hospital-beds";
import { HealthPublicOverview } from "./health-public-overview";
import { EurostatShaHealthPanel } from "./eurostat-sha-health-panel";
import styles from "./sanita.module.css";

export const metadata = publicPageMetadata({
  path: "/spese/sanita",
  title: "Spesa pubblica per la sanità e serie storica",
  description:
    "Andamento della spesa sanitaria PA Eurostat COFOG e dettaglio del Conto Economico SSN OpenBDAP, con anni, fonti e perimetri distinti.",
  alternates: { canonical: "/spese/sanita" },
});

const metricOrder: SsnCceMetricId[] = [
  "productionCosts",
  "personnelCost",
  "healthcareWorkServices",
  "nonHealthcareWorkServices",
  "purchasedServices",
];

const metricTitle: Record<SsnCceMetricId, string> = {
  productionCosts: "Totale costi della produzione",
  personnelCost: "Totale Costo del personale",
  healthcareWorkServices: "Prestazioni di lavoro sanitarie e sociosanitarie",
  nonHealthcareWorkServices: "Prestazioni di lavoro non sanitarie",
  purchasedServices: "Acquisti di servizi",
};

function euro(cents: number): number {
  return cents / 100;
}

function share(value: number, denominator: number): string {
  return percent(denominator === 0 ? 0 : (value / denominator) * 100, 1);
}

function sourceMetric(metric: SsnCceMetricId) {
  const definition = data.metrics.find((item) => item.id === metric);
  if (!definition) {
    throw new Error("Definizione metrica SSN mancante: " + metric);
  }
  return definition;
}

export default async function HealthSpendingPage({ searchParams }: PageProps<"/spese/sanita">) {
  const year = parseHealthYear((await searchParams).anno);
  if (year === null) notFound();
  const national = data.national.values;
  const production = national.productionCosts;
  const personnelShare = share(national.personnelCost, production);
  const healthcareWorkShare = share(national.healthcareWorkServices, production);
  const comparisonData = metricOrder.map((metric) => {
    const definition = sourceMetric(metric);
    return {
      id: metric,
      label: metricTitle[metric],
      sourceLabel: definition.label,
      code: definition.code,
      valueCents: national[metric],
      detailPresent: data.detailCoverage.present[metric],
      detailMissing: data.detailCoverage.missing[metric],
    };
  });

  return (
    <main className="shell page">
      <header className="page-intro">
        <p className="eyebrow">Italia · Spesa pubblica</p>
        <h1>Quanto spendiamo per la sanità</h1>
        <p>
          La spesa delle amministrazioni pubbliche per la funzione Sanità, anno per anno secondo Eurostat.
          A seguire, i costi del personale e dei servizi degli enti SSN secondo OpenBDAP, con un perimetro distinto.
        </p>
        <p className={styles.links}>
          <a href="#health-history-title">Andamento della spesa PA ↓</a>
          <a href="#sha-health-title">Chi paga (SHA Eurostat) ↓</a>
          <Link className="link-arrow" href="/spese/sanita/storico">Serie storica dei costi SSN · 2012-2024</Link>
          <Link className="link-arrow" href="/spese/sanita/dispositivi">Spesa per dispositivi medici · 2018-2021</Link>
          <a href="#ssn-accounting-title">Dettaglio SSN · 2024 ↓</a>
          <Link className="link-arrow" href={`/spese/panoramica?anno=${year}#pa-split-title`}>Quadro della spesa italiana</Link>
        </p>
      </header>

      <HealthPublicOverview year={year} />

      <EurostatShaHealthPanel year={year} />

      <section className="panel" aria-labelledby="ssn-accounting-title">
        <h2 className="panel-title" id="ssn-accounting-title">Conto Economico SSN · dettaglio 2024</h2>
        <p>Un confronto tra voci contabili del consuntivo 2024 degli enti del Servizio Sanitario Nazionale.
          Il dataset misura costi di competenza economica. Il dettaglio seguente resta riferito al 2024,
          indipendentemente dall’anno selezionato per la spesa PA COFOG.</p>
        <p>Perimetro e classificazione differiscono dalla serie Eurostat: non sommare gli importi.
          {" "}<Link className="link-arrow" href="/spese/sanita/storico">Consulta l’andamento dei costi SSN dal 2012 al 2024</Link></p>
      </section>

      <div className={`stat-strip ${styles.stats}`}>
        <div>
          <span className="stat-label">Totale Costo del personale · 2024</span>
          <span className="stat-value">{compactEuro(euro(national.personnelCost))}</span>
          <span className="stat-note">{personnelShare} dei costi della produzione</span>
        </div>
        <div>
          <span className="stat-label">Prestazioni di lavoro sanitarie</span>
          <span className="stat-value">{compactEuro(euro(national.healthcareWorkServices))}</span>
          <span className="stat-note">voce BA1350 · {healthcareWorkShare} dei costi della produzione</span>
        </div>
        <div>
          <span className="stat-label">Enti di dettaglio esposti</span>
          <span className="stat-value">{integer(data.detailCoverage.entityCount)}</span>
          <span className="stat-note">21 righe aggregate restano separate</span>
        </div>
      </div>

      <section className="panel" aria-labelledby="categories-title">
        <div className={styles.sectionHead}>
          <div>
            <h2 className="panel-title" id="categories-title">
              Le voci contabili a confronto
            </h2>
            <p>
              Costi nazionali del Servizio Sanitario Nazionale. Valori esatti, codici e copertura nella tabella.
            </p>
          </div>
          <span className="tag tag-neutral">2024 · consuntivo</span>
        </div>
        <SsnAccountingComparison data={comparisonData} />
        <p className={styles.note}>
          “Acquisti di servizi” comprende più servizi sanitari e non sanitari, oltre alle sole
          prestazioni di lavoro. Importi arrotondati in tabella; valori esatti nel dataset.
        </p>
      </section>

      <section className="panel" aria-labelledby="asl-cash-title">
        <h2 className="panel-title" id="asl-cash-title">Cerchi i pagamenti delle ASL?</h2>
        <p>I pagamenti di cassa SIOPE delle aziende sanitarie locali sono disponibili dal 2024 al 2026. Il 2026 è parziale. Misurano uscite di denaro e restano separati dai costi di competenza economica di questa pagina.</p>
        <div className={styles.sectionHead}>
          <Link className="btn" href="/enti?q=ASL">Cerca una ASL</Link>
          <Link className="btn secondary" href="/dati/siope-uscite-asl">Consulta i movimenti SIOPE</Link>
        </div>
      </section>

      <HospitalBeds />

      <section className="panel" aria-labelledby="medical-devices-title">
        <h2 className="panel-title" id="medical-devices-title">Dispositivi medici</h2>
        <p>Ricerca i dispositivi presenti nella spesa rilevata dalle aziende sanitarie dal 2018 al 2021. Puoi consultare numero di repertorio, anagrafica BD/RDM, classificazione CND e aggregati per territorio o fabbricante.</p>
        <p>Questi importi non sono prezzi unitari e non vanno sommati automaticamente ai costi del Conto Economico SSN o ai pagamenti SIOPE.</p>
        <Link className="btn btn-primary" href="/spese/sanita/dispositivi">Esplora i dispositivi medici</Link>
      </section>

      <section className="panel" aria-labelledby="regions-title">
        <div className={styles.sectionHead}>
          <div>
            <h2 className="panel-title" id="regions-title">
              Dove sono registrati i costi
            </h2>
            <p>
              La Regione e le Province autonome sono quelle dichiarate da OpenBDAP. Questi sono gli
              aggregati ufficiali del dataset SSN_CCE_REG_VOCCN_001; i codici 041 (P. A. Bolzano) e
              042 (P. A. Trento) restano separati come nella fonte.
            </p>
          </div>
          <span className="tag tag-neutral">{integer(data.coverage.regions)} codici geografici</span>
        </div>
        <div className="table-scroll" role="region" aria-label="Aggregati regionali del Conto Economico SSN" tabIndex={0}>
          <table className="table">
            <caption className={styles.visuallyHidden}>Aggregati per codice geografico OpenBDAP</caption>
            <thead>
              <tr>
                <th scope="col">Territorio</th>
                <th scope="col" className="num">Costi produzione</th>
                <th scope="col" className="num">Personale</th>
                <th scope="col" className="num">Prestazioni lavoro sanitarie</th>
                <th scope="col" className="num">Prestazioni lavoro non sanitarie</th>
                <th scope="col" className="num">Acquisti di servizi</th>
                <th scope="col" className="num">Enti di dettaglio</th>
              </tr>
            </thead>
            <tbody>
              {data.regions.map((region) => (
                <tr key={region.code}>
                  <th scope="row">
                    {region.name}
                    <small>codice {region.code}</small>
                  </th>
                  <td className="num">{compactEuro(euro(region.values.productionCosts))}</td>
                  <td className="num">{compactEuro(euro(region.values.personnelCost))}</td>
                  <td className="num">{compactEuro(euro(region.values.healthcareWorkServices))}</td>
                  <td className="num">{compactEuro(euro(region.values.nonHealthcareWorkServices))}</td>
                  <td className="num">{compactEuro(euro(region.values.purchasedServices))}</td>
                  <td className="num">{integer(region.detailEntityCount)}</td>
                </tr>
              ))}
              <tr className={styles.totalRow}>
                <th scope="row">Totale nazionale ufficiale</th>
                <td className="num">{compactEuro(euro(national.productionCosts))}</td>
                <td className="num">{compactEuro(euro(national.personnelCost))}</td>
                <td className="num">{compactEuro(euro(national.healthcareWorkServices))}</td>
                <td className="num">{compactEuro(euro(national.nonHealthcareWorkServices))}</td>
                <td className="num">{compactEuro(euro(national.purchasedServices))}</td>
                <td
                  className="num"
                  aria-label="Non applicabile: il totale nazionale è un aggregato, senza conteggio enti"
                >
                  <span aria-hidden="true">n.a.</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" aria-labelledby="entities-title">
        <div className={styles.sectionHead}>
          <div>
            <h2 className="panel-title" id="entities-title">
              Dettaglio per ente
            </h2>
            <p>
              Elenco completo dei {integer(data.detailCoverage.entityCount)} enti di
              dettaglio, alfabetico per codice geografico e Codice Ente SSN.
            </p>
          </div>
        </div>
        <div className="table-scroll" role="region" aria-label="Dettaglio per ente del Conto Economico SSN" tabIndex={0}>
          <table className="table" id="enti-dettaglio">
            <caption className={styles.visuallyHidden}>Tutti gli enti e le articolazioni contabili presenti nel dataset</caption>
            <thead>
              <tr>
                <th scope="col">Ente</th>
                <th scope="col">Territorio</th>
                <th scope="col" className="num">Costi produzione</th>
                <th scope="col" className="num">Personale</th>
                <th scope="col" className="num">Prestazioni lavoro sanitarie</th>
                <th scope="col" className="num">Prestazioni lavoro non sanitarie</th>
                <th scope="col" className="num">Acquisti di servizi</th>
              </tr>
            </thead>
            <tbody>
              {data.entities.map((entity) => (
                <tr key={entity.id}>
                  <th scope="row">
                    {entity.name}
                    <details className="table-details"><summary>Codici nella fonte</summary><div>SSN <code>{entity.codeSsn}</code></div><div>BDAP <code>{entity.codeBdap}</code></div></details>
                  </th>
                  <td>{entity.region}</td>
                  <td className="num">{entity.missing.productionCosts ? "Non disponibile" : compactEuro(euro(entity.values.productionCosts))}</td>
                  <td className="num">{entity.missing.personnelCost ? "Non disponibile" : compactEuro(euro(entity.values.personnelCost))}</td>
                  <td className="num">{entity.missing.healthcareWorkServices ? "Non disponibile" : compactEuro(euro(entity.values.healthcareWorkServices))}</td>
                  <td className="num">{entity.missing.nonHealthcareWorkServices ? "Non disponibile" : compactEuro(euro(entity.values.nonHealthcareWorkServices))}</td>
                  <td className="num">{entity.missing.purchasedServices ? "Non disponibile" : compactEuro(euro(entity.values.purchasedServices))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <details className="data-details">
        <summary>Fonti, definizioni e limiti</summary>
      <div className="notice">
        <strong>Le etichette sono quelle di OpenBDAP</strong>
        <p>
          La fonte non pubblica una voce chiamata “gettonisti” o “cooperative”. BA2080 è il
          <em> Totale Costo del personale</em>; BA1350 è “Consulenze, Collaborazioni, Interinale e
          altre prestazioni di lavoro sanitarie e sociosanitarie”. Non trasformiamo una voce
          aggregata in un tipo di contratto e non deduciamo qualità o frodi.
        </p>
      </div>

      <div className={styles.columns}>
        <section className="panel" aria-labelledby="limits-title">
          <h2 className="panel-title" id="limits-title">Come leggere il confronto</h2>
          <p className={styles.bodyCopy}>{data.methodology.comparability}</p>
          <p className={styles.bodyCopy}>{data.methodology.interpretation}</p>
        </section>
        <section className="panel" aria-labelledby="source-title">
          <h2 className="panel-title" id="source-title">Fonte e riproducibilità</h2>
          <p className={styles.bodyCopy}>
            {data.source.title} · osservazione {longDate(data.source.dataObservedAt)} · pubblicazione
            {" "}{longDate(data.observation.publishedAt)}.
          </p>
          <p className={styles.bodyCopy}><a className="link-external" href={data.source.datasets.entities.landingUrl} target="_blank" rel="noreferrer">Apri la scheda OpenBDAP enti</a><br /><a className="link-external" href={data.source.datasets.national.landingUrl} target="_blank" rel="noreferrer">Scheda aggregato nazionale</a><br /><a className="link-external" href={data.source.datasets.regional.landingUrl} target="_blank" rel="noreferrer">Scheda aggregato regionale</a></p>
          <code className={styles.hash}>enti sha256:{data.source.datasets.entities.sourceSha256}<br />nazionale sha256:{data.source.datasets.national.sourceSha256}<br />regionale sha256:{data.source.datasets.regional.sourceSha256}</code>
        </section>
      </div>

      </details>
      <div className="notice">
        <strong>Non è un conto di pagamenti</strong>
        <p>
          Questo conto economico non sostituisce una contabilità dei pagamenti.
          Per i pagamenti dei Comuni vai a <Link href="/spese">Soldi</Link>; per l’invalidità civile
          ai dati <Link href="/spese/invalidita">INPS</Link>. Fonti e ambiti diversi.
        </p>
      </div>

    </main>
  );
}
