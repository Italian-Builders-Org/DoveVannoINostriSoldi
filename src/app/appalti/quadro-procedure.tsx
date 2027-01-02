import Link from "next/link";

import { Rimando } from "@/components/dvns-appalti/rimando";
import dossier from "@/components/dossier/dossier.module.css";
import { euro, importo, miliardi, numero, pct, uno } from "@/components/dossier/formato";
import { Collegamenti, Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { anacCigSnapshot as dati } from "@/lib/anac-cig-snapshot";
import { getProcurementComparisonForYear } from "@/lib/audit-data";
import { CONTRATTI, PROCEDURE, procedurePrincipali, VALORE_CENTS } from "@/lib/procedure-appalti";
import styles from "./quadro.module.css";
import { ScrollRegion } from "./scroll-region";

const diretto = dati.procedureChoice.directAward;
const aperta = dati.procedureChoice.openProcedure;
const sotto = dati.servicesAndSuppliesBelow140000;
const fascia = dati.thresholdBand135000To140000;
const relazione = getProcurementComparisonForYear(dati.referenceYear);
const ricorrenti = Object.entries(dati.exactContractAmounts).map(([valore, contratti]) => ({ valore: Number(valore), contratti })).sort((a, b) => b.contratti - a.contratti);
const senzaNome = PROCEDURE.filter((p) => p.originale.startsWith("ND")).reduce((s, p) => ({ contratti: s.contratti + p.contratti, cents: s.cents + p.cents }), { contratti: 0, cents: 0 });

const SEZIONI = [["procedure", "Come si assegnano"], ["soglie", "Appena sotto la soglia"], ["relazione", "La relazione ANAC"], ["approfondisci", "Approfondisci"], ["fonti", "Fonti"]] as const;

/** Il quadro dei codici CIG 2025: pagina /appalti/procedure e ripiego di /appalti senza database. */
export function QuadroProcedure({ conRimando = false }: { conRimando?: boolean }) {
  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Appalti pubblici nel 2025</h1>
        <p>Ogni volta che un ente pubblico compra qualcosa chiede un codice all&apos;Autorità anticorruzione, il CIG. Nel 2025 ne sono stati registrati {numero(CONTRATTI)}: qui si vede come sono stati assegnati.</p>
      </header>
      <div className="stat-strip" data-contratti={CONTRATTI}>
        <div><span className="stat-label">Contratti registrati</span><strong className="stat-value">{numero(CONTRATTI)}</strong><span className="stat-note">codici CIG del 2025, contati una volta</span></div>
        <div><span className="stat-label">Valore dichiarato</span><strong className="stat-value">{miliardi(VALORE_CENTS)}</strong><span className="stat-note">importo messo a base, non spesa effettiva</span></div>
        <div><span className="stat-label">Affidamenti diretti</span><strong className="stat-value">{pct(diretto.records, CONTRATTI)}</strong><span className="stat-note">dei contratti, {pct(diretto.amountEuroCents, VALORE_CENTS)} del valore</span></div>
        <div><span className="stat-label">Gare aperte a tutti</span><strong className="stat-value">{pct(aperta.records, CONTRATTI)}</strong><span className="stat-note">dei contratti, {pct(aperta.amountEuroCents, VALORE_CENTS)} del valore</span></div>
      </div>
      {conRimando ? <Rimando href="/appalti" titolo="DVNS Appalti">Cerca i contratti uno per uno: chi compra, chi vince e per quanto.</Rimando> : null}
      <Indice voci={SEZIONI} />

      <Sezione id="procedure" titolo="Come si assegna un contratto">
        <p>Nell&apos;affidamento diretto l&apos;ente sceglie l&apos;impresa senza una gara: la legge lo permette per gli importi più bassi e in alcuni casi particolari. È il modo più usato, ma i contratti più grandi passano spesso da una gara.</p>
        <ul className={dossier.legenda} aria-hidden="true"><li><i className={styles.numero} />Quota dei contratti</li><li><i className={styles.valore} />Quota del valore</li></ul>
        <ol className={styles.coppie} data-procedure>
          {procedurePrincipali().map((p) => (
            <li key={p.id}>
              <span>{p.nome}</span>
              <div>
                <i aria-hidden="true"><b className={styles.numero} style={{ width: `${(100 * p.contratti) / CONTRATTI}%` }} /></i><strong>{pct(p.contratti, CONTRATTI)}</strong><small>{numero(p.contratti)}<span className="sr-only"> contratti</span></small>
                <i aria-hidden="true"><b className={styles.valore} style={{ width: `${(100 * p.cents) / VALORE_CENTS}%` }} /></i><strong>{pct(p.cents, VALORE_CENTS)}</strong><small>{importo(p.cents)}</small>
              </div>
            </li>
          ))}
        </ol>
        <p>In {numero(senzaNome.contratti)} contratti la procedura non è descritta: al suo posto c&apos;è un codice. Sono pochi, ma dichiarano un valore di {miliardi(senzaNome.cents)}.</p>
        <details className="table-details">
          <summary>Tutte le {PROCEDURE.length} procedure</summary>
          <ScrollRegion className="table-scroll" role="region" aria-label="Tutte le procedure" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Procedura</th><th scope="col" className="num">Contratti</th><th scope="col" className="num">Quota</th><th scope="col" className="num">Valore dichiarato</th><th scope="col" className="num">Quota</th></tr></thead>
              <tbody>{PROCEDURE.map((p) => <tr key={p.id}><th scope="row">{p.nome}</th><td className="num">{numero(p.contratti)}</td><td className="num">{pct(p.contratti, CONTRATTI)}</td><td className="num">{euro(p.cents)}</td><td className="num">{pct(p.cents, VALORE_CENTS)}</td></tr>)}</tbody>
            </table>
          </ScrollRegion>
        </details>
      </Sezione>

      <Sezione id="soglie" titolo="Appena sotto la soglia dei 140 mila euro">
        <p>Per servizi e forniture la legge consente l&apos;affidamento diretto sotto i 140 mila euro. Il {pct(sotto.records, dati.population.servicesAndSupplies)} dei contratti di questo tipo è sotto la soglia, e {pct(sotto.directAwardRecords, sotto.records)} di questi è stato affidato direttamente.</p>
        <div className="stat-strip">
          <div><span className="stat-label">Tra 135 e 140 mila euro</span><strong className="stat-value">{numero(fascia.servicesAndSuppliesRecords)}</strong><span className="stat-note">contratti, {pct(fascia.directAwardRecords, fascia.servicesAndSuppliesRecords)} affidati direttamente</span></div>
          {ricorrenti.map((r) => <div key={r.valore}><span className="stat-label">Valgono esattamente {numero(r.valore)} €</span><strong className="stat-value">{numero(r.contratti)}</strong><span className="stat-note">contratti con lo stesso importo</span></div>)}
        </div>
        <p>Un importo di 39.900 euro sta appena sotto i 40 mila, un&apos;altra soglia che cambia gli obblighi dell&apos;ente. Un importo vicino al limite può avere una spiegazione normale: per capirlo bisogna leggere gli atti del singolo contratto.</p>
      </Sezione>

      {relazione && (
        <Sezione id="relazione" titolo="Perché la relazione ANAC dà numeri diversi">
          <p>La relazione annuale dell&apos;Autorità considera solo le procedure da 40 mila euro in su. Restano fuori i piccoli acquisti, che sono i più numerosi e in gran parte affidati direttamente: per questo la quota scende dal {pct(diretto.records, CONTRATTI)} al {uno(relazione.byNumber)}% dei contratti, e al {uno(relazione.byValue)}% del valore, cioè {uno((relazione.totalValueBillion * relazione.byValue) / 100)} miliardi su {uno(relazione.totalValueBillion)}.</p>
          <p><a className="link-external" href={relazione.sourceUrl} target="_blank" rel="noreferrer">{relazione.sourceTitle}</a></p>
        </Sezione>
      )}

      <Sezione id="approfondisci" titolo="Approfondisci">
        <Collegamenti voci={[
          { href: "/appalti/senza-gara", nome: "Appalti senza gara", testo: "Dove si usa di più l'affidamento diretto, per Regione, provincia ed ente" },
          { href: "/appalti/concorrenza", nome: "Concorrenza nelle gare", testo: "Quante imprese partecipano e quante gare hanno una sola offerta" },
          { href: "/appalti/operatori", nome: "Imprese aggiudicatarie", testo: "Cerca un'impresa e i contratti che ha vinto" },
          { href: "/appalti/bandi-aperti", nome: "Bandi aperti", testo: "Gare con la scadenza ancora da venire" },
          { href: "/appalti/affidamenti-diretti", nome: "Affidamenti diretti, atto per atto", testo: "Importi, contraenti e documenti dei singoli affidamenti" },
          { href: "/appalti/fornitori", nome: "Fornitori", testo: "Chi riceve i contratti e in quali settori" },
          { href: "/appalti/rinnovi-proroghe", nome: "Rinnovi e proroghe", testo: "Contratti prolungati più volte allo stesso fornitore" },
          { href: "/appalti/consip-da-confrontare", nome: "Acquisti da rendere confrontabili", testo: "Contratti Consip senza un modello indicato" },
          { href: "/appalti/mepa", nome: "Mercato elettronico e Consip", testo: "Gli acquisti fatti con gli strumenti nazionali" },
          { href: "/appalti/ted", nome: "Avvisi europei", testo: "Le gare italiane pubblicate sulla Gazzetta europea" },
          { href: "/appalti/licenze-software", nome: "Licenze software", testo: "Quali programmi compra la pubblica amministrazione" },
        ]} />
      </Sezione>

      <Sezione id="fonti" titolo="Fonti">
        <p>Il conteggio parte dai dodici file mensili del 2025: {numero(dati.population.rawRows)} righe, ridotte a {numero(CONTRATTI)} codici togliendo le ripetizioni. {numero(dati.population.nonPositiveAmountRecords)} codici non hanno un importo e restano fuori dal valore. Un codice può corrispondere a un singolo lotto di una gara, e il valore di un accordo quadro è un tetto massimo.</p>
        <Fonti aggiornato={dati.observedAt} fonti={[{ id: "cig", nome: "Codici CIG 2025", ente: "ANAC, Banca dati nazionale dei contratti pubblici", url: dati.provenance.datasetUrl, periodo: `gennaio-dicembre 2025, licenza ${dati.provenance.license}` }]} />
        <p className={dossier.nota}>Altri numeri che meritano una verifica sono in <Link href="/controlli">Cosa controllare</Link>.</p>
      </Sezione>
    </main>
  );
}
