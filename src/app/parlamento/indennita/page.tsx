import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import { getDeputiesVsWagesComparison } from "@/lib/deputati-indennita-salari";

import { IndemnityWagesChart, type IndexChartLine } from "./indemnity-wages-chart";
import styles from "./indennita.module.css";

export const metadata = publicPageMetadata({
  path: "/parlamento/indennita",
  title: "Indennità dei deputati e salari degli italiani dal 2005",
  description:
    "Indennità lorda dei deputati e retribuzioni contrattuali ISTAT dal 2005 a oggi, in valori nominali e al netto dei prezzi, con i gradini decisi dalla Camera e le fonti.",
});

// Built once from versioned snapshots: no per-request work.
export const dynamic = "force-static";

const euro = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
const euroRound = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0, useGrouping: "always" });
const oneDecimal = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

function signedPct(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 0) return "0,0%";
  return `${rounded > 0 ? "+" : "−"}${oneDecimal.format(Math.abs(rounded))}%`;
}

const FREQUENCY = { monthly: "mensile", quarterly: "trimestrale", annual: "annuo" } as const;
const NATURE = {
  gross: "Lordo",
  "net-before-local-surtaxes": "Netto prima delle addizionali",
  allowance: "Rimborso",
  withholding: "Trattenuta",
} as const;

const INDEMNITY_LINE = { label: "Indennità lorda dei deputati", color: "var(--chart-primary)", isMain: true } as const;
const PRICES_LINE: IndexChartLine = { key: "prices", label: "Prezzi al consumo (FOI)", color: "var(--chart-tertiary)", dash: "2 4" };

const WAGES_SERIES = {
  nominal: [
    { ...INDEMNITY_LINE, key: "indemnityNominal" },
    { key: "contractualNominal", label: "Retribuzioni contrattuali dei dipendenti", color: "var(--chart-category-amber)", dash: "6 4" },
    PRICES_LINE,
  ],
  real: [
    { ...INDEMNITY_LINE, key: "indemnityReal" },
    { key: "contractualReal", label: "Retribuzioni contrattuali dei dipendenti", color: "var(--chart-category-amber)", dash: "6 4" },
  ],
};

const TOP_STYLES = {
  magistratura: { color: "var(--chart-category-amber)", dash: "6 4" },
  "carriera-prefettizia": { color: "var(--chart-category-teal)", dash: "4 2" },
  "carriera-diplomatica": { color: "var(--chart-category-magenta)", dash: "8 3 2 3" },
} as const;

function stepStart(step: { fromYear: number | null; fromDate: string | null }): string {
  if (step.fromDate) {
    const [year, month, day] = step.fromDate.split("-");
    return `${day}/${month}/${year}`;
  }
  return step.fromYear === null ? "prima della riduzione" : String(step.fromYear);
}

export default function DeputiesIndemnityPage() {
  const data = getDeputiesVsWagesComparison();
  const { headline, baseYear, lastYear } = data;
  const tops = data.publicTops;
  const topsRows = tops.rows.map((row) => ({
    year: row.year,
    prices: row.prices,
    "indemnity:nominal": row.indemnity.nominal,
    "indemnity:real": row.indemnity.real,
    ...Object.fromEntries(tops.groups.flatMap((group) => [
      [`${group.id}:nominal`, row.groups[group.id].nominal],
      [`${group.id}:real`, row.groups[group.id].real],
    ])),
  }));
  const topsLines = (mode: "nominal" | "real"): IndexChartLine[] => [
    { ...INDEMNITY_LINE, key: `indemnity:${mode}` },
    ...tops.groups.map((group) => ({ key: `${group.id}:${mode}`, label: group.label, ...TOP_STYLES[group.id] })),
  ];
  const topsSeries = { nominal: [...topsLines("nominal"), PRICES_LINE], real: topsLines("real") };
  const chartRows = data.rows.map((row) => ({
    year: row.year,
    indemnityNominal: row.indemnityNominal,
    contractualNominal: row.contractualNominal,
    prices: row.prices,
    indemnityReal: row.indemnityReal,
    contractualReal: row.contractualReal,
  }));

  return (
    <main className="shell page">
      <div className="page-intro">
        <h1>Indennità dei deputati e salari degli italiani, dal {baseYear} al {lastYear}</h1>
        <p>
          Al netto dei prezzi, in vent&apos;anni le retribuzioni dei lavoratori dipendenti fissate dai contratti collettivi
          sono rimaste ferme ({signedPct(headline.contractualRealPct)}): sulla carta sono salite del{" "}
          {oneDecimal.format(headline.contractualNominalPct)}%, ma i prezzi sono saliti del {oneDecimal.format(headline.pricesPct)}%.
          L&apos;indennità lorda dei deputati, invece, è scesa da {euro.format(headline.indemnityFirstCents / 100)} a{" "}
          {euro.format(headline.indemnityLastCents / 100)} al mese ed è ferma dal 2012: al netto dei prezzi vale il{" "}
          {oneDecimal.format(Math.abs(headline.indemnityRealPct))}% in meno rispetto al {baseYear}.
        </p>
      </div>

      <dl className="stat-strip">
        <div>
          <dt>Indennità lorda oggi</dt>
          <dd>{euroRound.format(headline.indemnityLastCents / 100)}</dd>
          <span className="stat-note">al mese, adeguamenti sospesi dal {data.freeze.adjustmentsSuspendedFromYear}</span>
        </div>
        <div>
          <dt>Retribuzioni dei dipendenti, al netto dei prezzi</dt>
          <dd>{signedPct(headline.contractualRealPct)}</dd>
          <span className="stat-note">{baseYear}-{lastYear}, contratti collettivi; nominale {signedPct(headline.contractualNominalPct)}</span>
        </div>
        <div>
          <dt>Indennità dei deputati, al netto dei prezzi</dt>
          <dd>{signedPct(headline.indemnityRealPct)}</dd>
          <span className="stat-note">{baseYear}-{lastYear}; nominale {signedPct(headline.indemnityNominalPct)}</span>
        </div>
        <div>
          <dt>Prezzi al consumo {baseYear}-{lastYear}</dt>
          <dd>{signedPct(headline.pricesPct)}</dd>
          <span className="stat-note">indice FOI, lo stesso usato dalla Camera</span>
        </div>
      </dl>

      <div className={styles.sections}>
        <section className="panel" aria-labelledby="confronto">
          <h2 id="confronto" className="panel-title">Il confronto anno per anno</h2>
          <p className={styles.lede}>
            Entrambe le serie partono da 100 nel {baseYear}. L&apos;indennità dei deputati segue i gradini decisi dalla Camera;
            le retribuzioni dei dipendenti sono l&apos;indice ISTAT delle retribuzioni contrattuali per dipendente di tutta
            l&apos;economia, dirigenti esclusi: non riguardano i parlamentari.
          </p>
          <IndemnityWagesChart rows={chartRows} baseYear={baseYear} series={WAGES_SERIES} />
        </section>

        <section className="panel" aria-labelledby="come-leggere">
          <h2 id="come-leggere" className="panel-title">Come leggere il confronto</h2>
          <ul className={styles.points}>
            <li>
              L&apos;indennità è la tariffa istituzionale uguale per tutti i deputati: non è la busta paga della singola
              persona, che cambia con riduzioni, assenze e indennità di carica.
            </li>
            <li>
              Le retribuzioni contrattuali misurano quanto stabiliscono i contratti collettivi, non quanto viene
              effettivamente pagato: straordinari, premi e cambi di qualifica restano fuori.
            </li>
            <li>
              Anche le retribuzioni effettivamente pagate, misurate da ISTAT nel BES, dicono la stessa cosa: dal{" "}
              {data.effectiveWages.fromYear} al {data.effectiveWages.toYear} la retribuzione media annua di un dipendente è passata
              da {euroRound.format(data.effectiveWages.firstEuro)} a {euroRound.format(data.effectiveWages.lastEuro)}
              {" "}({signedPct(data.effectiveWages.nominalPct)}), ma al netto dei prezzi è {signedPct(data.effectiveWages.realPct)}.
              Risente anche di part-time e settori, per questo resta una seconda lente.
            </li>
            <li>
              Confrontiamo andamenti, non livelli: un indice a 100 nel {baseYear} non dice che un deputato e un dipendente
              guadagnassero la stessa cifra.
            </li>
            <li>
              Con l&apos;indice europeo HICP al posto del FOI il risultato cambia poco: al netto dei prezzi l&apos;indennità
              fa {signedPct(headline.indemnityRealHicpPct)} e le retribuzioni contrattuali {signedPct(headline.contractualRealHicpPct)}.
            </li>
            <li>
              Diaria e rimborsi non sono reddito ma sono denaro pubblico: li mostriamo sotto, separati dall&apos;indennità.
              Il costo complessivo della Camera è nella pagina <Link href="/parlamento">Spese di Camera, Senato e Quirinale</Link>.
            </li>
          </ul>
        </section>

        <section className="panel" aria-labelledby="vertici" data-section="vertici">
          <h2 id="vertici" className="panel-title">Indennità e vertici pubblici, dal {tops.baseYear} al {tops.lastYear}</h2>
          <p className={styles.lede}>
            L&apos;indennità dei deputati accanto alle retribuzioni medie di tre gruppi al vertice della pubblica
            amministrazione, calcolate dal Conto Annuale della Ragioneria Generale dello Stato: magistrature e Avvocatura
            dello Stato, carriera prefettizia, carriera diplomatica. Le serie partono dal {tops.baseYear} con base 100 in
            quell&apos;anno: è il primo periodo in cui le medie RGS di questi gruppi sono confrontabili anno su anno.
          </p>
          <IndemnityWagesChart rows={topsRows} baseYear={tops.baseYear} series={topsSeries} />
          <p className={styles.lede}>
            In questa sezione anche l&apos;indennità ha base {tops.baseYear}: per questo le sue variazioni non coincidono con quelle
            dal {baseYear} mostrate sopra.
          </p>
          <ul className={styles.points}>
            <li>
              <strong>Avvertenza (2009-2010).</strong> Nel file RETRIBUZIONE_MEDIA del Conto Annuale, fino al 2009 la colonna
              STIPENDIO di questi gruppi riporta lo stipendio (A015); dal 2010 include anche l&apos;indennità integrativa
              speciale (A020). Il salto del 2010 non va letto come un solo aumento retributivo: per questo il grafico parte
              dal {tops.baseYear}. Il dataset rgs-retribuzioni-medie (API e catalogo MCP) conserva tutti gli anni dal 2007 con la
              stessa avvertenza nei metadati.
            </li>
            <li>
              L&apos;indennità è un importo mensile fissato dalla Camera, uguale per tutti i deputati; le retribuzioni della
              Ragioneria sono medie annue lorde per persona. Gli indici confrontano andamenti: gli importi non sono
              confrontabili tra loro.
            </li>
            <li>
              Una media sale anche quando cambia la composizione del personale, per anzianità, qualifiche o assunzioni
              bloccate, non solo quando aumentano gli importi.
            </li>
            <li>
              Le variazioni cambiano molto con l&apos;anno di partenza: per questo mostriamo la serie anno per anno e non una
              sola percentuale.
            </li>
            <li>
              Le medie della carriera diplomatica non comprendono l&apos;indennità di servizio all&apos;estero: la Ragioneria la
              esclude dal calcolo perché priva di carattere retributivo (
              <a className="link-external" href={tops.methodUrl} target="_blank" rel="noreferrer">nota metodologica «Le retribuzioni medie»</a>,
              pagina 2).
            </li>
            <li>
              Le medie sono rilevate per cassa e dal 2017 comprendono anche gli arretrati di anni precedenti: un picco di un
              solo anno, come quello della carriera prefettizia nel 2022 e nel 2023, può contenerne. La stessa nota avverte
              che le retribuzioni del 2017 sono «poco confrontabili con quelle degli anni precedenti» (pagine 2, 4 e 7).
            </li>
            <li>
              Le serie stanno vicine per anno, ognuna con la sua fonte: il grafico non dice che una abbia determinato
              l&apos;altra.
            </li>
          </ul>
        </section>

        <section className="panel" aria-labelledby="gradini">
          <h2 id="gradini" className="panel-title">I gradini decisi dalla Camera</h2>
          <p className={styles.lede}>
            Ogni riga riporta la frase della pagina ufficiale da cui viene l&apos;importo. Dal {data.freeze.adjustmentsSuspendedFromYear} gli
            adeguamenti automatici sono sospesi, con proroghe fino al {data.freeze.confirmedThroughYear}.
          </p>
          <div className="table-scroll" role="region" aria-labelledby="gradini-tabella" tabIndex={0}>
            <table className="table">
              <caption id="gradini-tabella" className="table-caption">Importi per voce e anno di inizio</caption>
              <thead>
                <tr>
                  <th scope="col">Voce</th>
                  <th scope="col">Dal</th>
                  <th scope="col" className="num">Importo</th>
                </tr>
              </thead>
              <tbody>
                {data.steps.map((step, index) => (
                  <tr key={`${step.componentId}-${step.fromYear ?? "inizio"}-${step.amountCents}`} data-step={step.componentId}>
                    <th scope="row">
                      {step.label}
                      {/* The same sentence often sets two steps: quote it once. */}
                      {index > 0 && data.steps[index - 1]!.evidence === step.evidence
                        ? <span className={styles.evidence}>Stessa frase della riga precedente.</span>
                        : <span className={styles.evidence}>«{step.evidence}»</span>}
                    </th>
                    <td>
                      {stepStart(step)}
                      {step.derived ? <> <span className={styles.badge}>ricavato</span></> : null}
                    </td>
                    <td className="num">{euro.format(step.amountCents / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.lede}>
            «Ricavato» indica un importo calcolato dalla riduzione dichiarata dalla Camera, non citato come cifra.
          </p>
        </section>

        <section className="panel" aria-labelledby="in-vigore">
          <h2 id="in-vigore" className="panel-title">Il trattamento in vigore</h2>
          <p className={styles.lede}>
            Le trattenute escono dall&apos;indennità lorda: non sono somme in più. I rimborsi coprono spese del mandato e non
            entrano nel confronto con i salari.
          </p>
          <div className="table-scroll" role="region" aria-labelledby="in-vigore-tabella" tabIndex={0}>
            <table className="table">
              <caption id="in-vigore-tabella" className="table-caption">Voci pubblicate dalla Camera</caption>
              <thead>
                <tr>
                  <th scope="col">Voce</th>
                  <th scope="col">Natura</th>
                  <th scope="col">Periodicità</th>
                  <th scope="col" className="num">Importo</th>
                </tr>
              </thead>
              <tbody>
                {data.components.map((component) => (
                  <tr key={component.id} data-component={component.id}>
                    <th scope="row">{component.label}</th>
                    <td><span className={styles.badge}>{NATURE[component.grossNet]}</span></td>
                    <td>{FREQUENCY[component.frequency]}</td>
                    <td className="num">{euro.format(component.amountCents / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel" aria-labelledby="fonti">
          <h2 id="fonti" className="panel-title">Fonti</h2>
          <p className={styles.lede}>
            Nel confronto con i vertici della pubblica amministrazione la base degli indici è il {tops.baseYear}, primo anno
            confrontabile nel file RETRIBUZIONE_MEDIA per magistrature, carriera prefettizia e carriera diplomatica (STIPENDIO:
            solo stipendio fino al 2009, stipendio più I.I.S. dal 2010). Le medie RGS dal 2007 restano scaricabili con
            l&apos;avvertenza nei metadati del dataset.
          </p>
          <ul className={styles.sources}>
            {data.sources.map((source) => (
              <li key={source.id} data-source={source.id}>
                <a className="link-external" href={source.url} target="_blank" rel="noreferrer" aria-label={`${source.owner}: ${source.title}, in una nuova scheda`}>
                  {source.owner}: {source.title}
                </a>
                <small>
                  Periodo {source.period} · acquisita il {source.acquiredOn.split("-").reverse().join("/")} · licenza:{" "}
                  {source.license === "not-declared" ? "non dichiarata dalla fonte" : source.license}
                </small>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel" aria-labelledby="non-ancora">
          <h2 id="non-ancora" className="panel-title">Cosa non c&apos;è ancora</h2>
          <ul className={styles.points}>
            <li>
              Senato: la pagina del trattamento economico blocca le richieste automatiche, quindi non pubblichiamo importi
              finché non si possono fissare testo e hash della fonte.
            </li>
            <li>
              Ministri e sottosegretari: le serie sono in lavorazione e non usiamo cifre da fonti non acquisite. Dei
              vertici della pubblica amministrazione ci sono per ora magistrature, carriera prefettizia e carriera
              diplomatica.
            </li>
            <li>
              L&apos;indennità parte dal 2005 perché la pagina della Camera parte da lì.
            </li>
          </ul>
          <div className={styles.links}>
            <Link href="/parlamento">Spese di Camera, Senato e Quirinale</Link>
            <a className="link-external" href="https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/825" target="_blank" rel="noreferrer">
              Lavori in corso su questi dati
            </a>
          </div>
        </section>
      </div>
    </main>
  );
}
