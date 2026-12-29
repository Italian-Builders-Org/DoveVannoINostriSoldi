import Link from "next/link";

import { ScrollRegion } from "@/app/appalti/scroll-region";
import dossier from "@/components/dossier/dossier.module.css";
import { numero, uno } from "@/components/dossier/formato";
import { Collegamenti, Indice, Sezione } from "@/components/dossier/parti";
import {
  auditReviewedAt,
  auditScenarioAssumptions,
  auditScenarios,
  auditSignals,
  centralScenarioBreakdown,
  procurementComparisons,
  procurementServicesAndSupplies2025 as soglia,
  type AuditSignal,
} from "@/lib/audit-data";
import { longDate, percent } from "@/lib/format";
import { municipalityName } from "@/lib/municipality-name";
import { queryOpenCivitasSpendingOutliers } from "@/lib/opencivitas-outliers";
import { openCivitasSnapshot } from "@/lib/opencivitas-snapshot";
import { publicPageMetadata } from "@/lib/page-metadata";
import styles from "./controlli.module.css";

export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/controlli",
  title: "Cosa controllare",
  description:
    "I numeri della spesa pubblica che meritano una verifica: frodi accertate, contratti senza gara, ritardi del PNRR, debiti dei Comuni e spese lontane dalla media.",
});

const FASCE = {
  "meno-di-1.000": "Meno di 1.000 abitanti",
  "1.000-4.999": "Da 1.000 a 4.999",
  "5.000-19.999": "Da 5.000 a 19.999",
  "20.000-o-piu": "20.000 o più",
  "non-disponibile": "Abitanti non disponibili",
} as const;

const SEZIONI = [["segnali", "Dalle relazioni ufficiali"], ["comuni", "Comuni lontani dalla media"], ["affidamenti", "Affidamenti diretti"], ["registri", "Registri da consultare"], ["ipotesi", "Quanto si potrebbe risparmiare"]] as const;

function periodo(data: string): string {
  const parti = data.split("-");
  if (parti.length === 1) return data;
  return new Intl.DateTimeFormat("it-IT", { ...(parti.length === 3 ? { day: "numeric" as const } : {}), month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${parti.length === 2 ? `${data}-01` : data}T00:00:00Z`));
}

function valore(s: AuditSignal): string {
  const testo = s.unit === "percent" ? percent(s.value) : s.unit === "billion-euro" ? `${uno(s.value)} miliardi` : s.unit === "million-euro" ? `${uno(s.value)} milioni` : numero(s.value);
  return s.valueQualifier === "over" ? `oltre ${testo}` : s.valueQualifier === "about" ? `circa ${testo}` : testo;
}

const conSegno = (cents: number) => `${cents > 0 ? "+" : cents < 0 ? "−" : ""}${numero(Math.abs(cents) / 100)} €`;

const serie = Object.values(procurementComparisons).sort((a, b) => b.year - a.year);
const ultimo = serie[0];
// The yearly shares of direct awards have their own section below: the same figure is not shown twice.
const segnali = auditSignals.filter((s) => !s.id.startsWith("procurement-direct-awards"));

export default function ControlsPage() {
  const comuni = queryOpenCivitasSpendingOutliers({ year: openCivitasSnapshot.referenceYear, limit: 15 });
  const massimo = Math.max(...centralScenarioBreakdown.map((v) => v.value));
  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Cosa controllare</h1>
        <p>Numeri che meritano una domanda in più, presi dalle relazioni ufficiali e dai conti dei Comuni. Un valore alto dice dove guardare: per parlare di spreco o di responsabilità servono gli atti.</p>
      </header>
      <Indice voci={SEZIONI} />

      <Sezione id="segnali" titolo="Che cosa segnalano le relazioni ufficiali">
        <p>Sono fenomeni diversi, in anni diversi, e non si possono sommare. Dati rivisti il {longDate(auditReviewedAt)}.</p>
        <ul className={styles.schede} data-segnali>
          {segnali.map((s) => (
            <li key={s.id}>
              <p>{s.area}, {periodo(s.referenceDate)}</p>
              <h3>{s.label}</h3>
              <strong>{valore(s)}</strong>
              <p>{s.plainMeaning}</p>
              <p>{s.caveat}</p>
              <a className="link-external" href={s.source.url} target="_blank" rel="noreferrer">{s.source.institution}</a>
            </li>
          ))}
        </ul>
      </Sezione>

      <Sezione id="comuni" titolo="I Comuni che spendono molto più o molto meno del previsto">
        <p>Per ogni Comune delle Regioni a statuto ordinario il Ministero dell&apos;economia calcola una spesa standard, cioè quanto dovrebbe costare offrire i servizi. Nel {openCivitasSnapshot.referenceYear}, su {numero(comuni.evaluatedMunicipalities)} Comuni, {numero(comuni.pagination.total)} se ne allontanano molto più degli altri della stessa Regione. Questi sono i 15 casi più lontani.</p>
        <ScrollRegion className="table-scroll" role="region" aria-label="Comuni più lontani dalla spesa standard" tabIndex={0}>
          <table className="table">
            <thead><tr><th scope="col">Comune</th><th scope="col" className="num">Per abitante, rispetto al previsto</th><th scope="col" className="num">Abitanti, circa</th></tr></thead>
            <tbody>
              {comuni.outliers.map((c) => (
                <tr key={c.istatCode}>
                  <th scope="row">{municipalityName(c.name)}<small>{municipalityName(c.province)}, {municipalityName(c.region)}</small></th>
                  <td className="num">{conSegno(c.differencePerCapitaCents)}</td>
                  <td className="num">{c.impliedPopulation === null ? "non disponibile" : numero(c.impliedPopulation)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
        <p>Nei Comuni molto piccoli basta una spesa straordinaria per spostare il valore per abitante di migliaia di euro. I conti di ogni Comune sono nel <Link href="/territori/confronto">confronto tra Comuni</Link>.</p>
        <details className="table-details">
          <summary>Come sono stati scelti</summary>
          <p className={dossier.nota}>La graduatoria è un calcolo di questo sito, non un giudizio del Ministero. Per ogni Regione si guarda la distribuzione delle differenze per abitante e si segnala chi supera di una volta e mezza la distanza tra il primo e il terzo quartile (soglia di Tukey). {numero(comuni.notEvaluatedForSmallCohort)} Comuni sono esclusi perché il gruppo ha meno di quattro casi, {numero(comuni.excludedForDataQuality)} perché la fonte segnala dati non affidabili. Gli abitanti sono ricavati dividendo la spesa totale per quella per abitante.</p>
          <p className={dossier.nota}>Lo stesso calcolo ripetuto tra Comuni di dimensioni simili:</p>
          <ScrollRegion className="table-scroll" role="region" aria-label="Lo stesso calcolo per dimensione del Comune" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Dimensione</th><th scope="col" className="num">Comuni valutati</th><th scope="col" className="num">Oltre la soglia</th></tr></thead>
              <tbody>{comuni.sensitivityByPopulationBand.map((f) => <tr key={f.band}><th scope="row">{FASCE[f.band]}</th><td className="num">{numero(f.evaluatedMunicipalities)}</td><td className="num">{numero(f.outliers)}</td></tr>)}</tbody>
            </table>
          </ScrollRegion>
          <p className={dossier.nota}>Fonte: <a className="link-external" href={openCivitasSnapshot.source.datasetUrl} target="_blank" rel="noreferrer">OpenCivitas</a>, pubblicato il {longDate(openCivitasSnapshot.publishedAt)}.</p>
        </details>
      </Sezione>

      <Sezione id="affidamenti" titolo="Più di metà delle procedure è un affidamento diretto">
        <p>Tra le procedure da 40 mila euro in su, nel {ultimo.year} gli affidamenti diretti sono il {percent(ultimo.byNumber)} per numero e il {percent(ultimo.byValue)} per valore: sono tanti, ma piccoli.</p>
        <ScrollRegion className="table-scroll" role="region" aria-label="Affidamenti diretti per anno" tabIndex={0}>
          <table className="table">
            <thead><tr><th scope="col">Anno</th><th scope="col" className="num">Procedure</th><th scope="col" className="num">Dirette, sul numero</th><th scope="col" className="num">Dirette, sul valore</th><th scope="col">Fonte</th></tr></thead>
            <tbody>{serie.map((r) => <tr key={r.year}><th scope="row">{r.year}</th><td className="num">{numero(r.procedureCount)}</td><td className="num">{percent(r.byNumber)}</td><td className="num">{percent(r.byValue)}</td><td><a className="link-external" href={r.sourceUrl} target="_blank" rel="noreferrer">Relazione ANAC del {r.sourcePublishedAt.slice(0, 4)}</a></td></tr>)}</tbody>
          </table>
        </ScrollRegion>
        <h3>Molti contratti si fermano appena sotto la soglia</h3>
        <div className={dossier.due}>
          <figure><figcaption>Tra 135 e 140 mila euro, 2021</figcaption><p className={dossier.cifra}>{numero(soglia.thresholdBandCount2021)}</p></figure>
          <figure><figcaption>Tra 135 e 140 mila euro, 2025</figcaption><p className={dossier.cifra}>{numero(soglia.thresholdBandCount2025)}</p></figure>
        </div>
        <p>Sotto i 140 mila euro servizi e forniture si possono affidare direttamente. L&apos;ANAC conta i contratti in quella fascia e calcola che, tra servizi e forniture, gli affidamenti diretti sono {soglia.directAwardShareQualifier} il {percent(soglia.directAwardShare)}. <a className="link-external" href={soglia.sourceUrl} target="_blank" rel="noreferrer">Presentazione della relazione ANAC 2026</a></p>
      </Sezione>

      <Sezione id="registri" titolo="Registri da consultare">
        <Collegamenti voci={[
          { href: "/controlli/radar-anomalie", nome: "Radar anomalie", testo: "Gare, incarichi e spese con caratteristiche insolite" },
          { href: "/controlli/segnalazioni", nome: "Segnalazioni da spiegare", testo: "Domande aperte, con l'ente, il motivo e la fonte" },
          { href: "/appalti", nome: "Appalti pubblici", testo: "Come sono stati assegnati i contratti del 2025" },
          { href: "/incarichi", nome: "Incarichi e consulenze", testo: "A chi li affida la pubblica amministrazione" },
          { href: "/corte-dei-conti", nome: "Delibere della Corte dei conti", testo: "Cerca un Comune e leggi la decisione sul suo bilancio" },
          { href: "/studi/corte-dei-conti-bilanci-locali", nome: "Studio sui bilanci locali", testo: "Che cosa contestano i giudici contabili, dal 2020 al 2026" },
          { href: "/comuni/dissesto", nome: "Comuni in dissesto", testo: "Chi ha dichiarato il dissesto o segue un piano di riequilibrio" },
          { href: "/controlli/working-set", nome: "Casi da verificare", testo: "Elenco dei casi ancora da esaminare" },
          { href: "/controlli/corte-dei-conti", nome: "Atti con importi citati", testo: "Atti della Corte dei conti che riportano una cifra" },
          { href: "/trasparenza/documenti-mancanti", nome: "Documenti non reperibili", testo: "Che cosa gli enti dovrebbero pubblicare e non si trova" },
        ]} />
      </Sezione>

      <Sezione id="ipotesi" titolo="Quanto si potrebbe risparmiare">
        <p>È un esercizio di questo sito, non una stima ufficiale. Applica piccole percentuali di miglioramento a quattro voci: agevolazioni fiscali, appalti con poca concorrenza, personale sanitario esterno e acquisti senza impegno di spesa. Cambiando le percentuali cambia il risultato.</p>
        <div className="stat-strip">
          {auditScenarios.map((s) => <div key={s.id}><span className="stat-label">Ipotesi {s.label.toLocaleLowerCase("it-IT")}</span><strong className="stat-value">{uno(s.annualBillion)} miliardi</strong><span className="stat-note">all&apos;anno</span></div>)}
        </div>
        <details className="table-details">
          <summary>Come si arriva a queste cifre</summary>
          <ol className={dossier.barre}>{centralScenarioBreakdown.map((v) => <li key={v.label}><span>{v.label}</span><strong>{v.value >= 1 ? `${uno(v.value)} miliardi` : `${uno(v.value * 1000)} milioni`}</strong><i aria-hidden="true"><b style={{ width: `${(100 * v.value) / massimo}%` }} /></i></li>)}</ol>
          <p className={dossier.nota}>Le barre mostrano l&apos;ipotesi centrale. La tabella riporta le percentuali usate.</p>
          <ScrollRegion className="table-scroll" role="region" aria-label="Percentuali delle tre ipotesi" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Ipotesi</th><th scope="col" className="num">Appalti esaminati</th><th scope="col" className="num">Risparmio su quelli</th><th scope="col" className="num">Agevolazioni</th><th scope="col" className="num">Personale esterno</th><th scope="col" className="num">Acquisti senza impegno</th></tr></thead>
              <tbody>{Object.values(auditScenarioAssumptions).map((a) => <tr key={a.label}><th scope="row">{a.label}</th>{[a.procurementAuditedShare, a.procurementEfficiencyRate, a.taxReviewRate, a.healthcareReductionRate, a.debtPreventionRate].map((q, i) => <td className="num" key={i}>{percent(q * 100)}</td>)}</tr>)}</tbody>
            </table>
          </ScrollRegion>
        </details>
      </Sezione>
    </main>
  );
}
