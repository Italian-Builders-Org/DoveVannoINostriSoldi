import type { ParlamentariRedditiSnapshot } from "@/lib/parlamentari-redditi";

import { integer, kpiForYear } from "./format";
import styles from "./parlamentari-redditi.module.css";

export function ParlamentariMethodologySection({ data }: { data: ParlamentariRedditiSnapshot }) {
  const y2026 = kpiForYear(data.yearKpis, 2026);

  return (
    <section className={styles.section} aria-labelledby="metodo-title" id="metodo">
      <h2 id="metodo-title">Metodo e fonti</h2>
      <div className={styles.callout}>
        <h3>Complessivo e imponibile non sono la stessa cifra</h3>
        <p className={styles.prose}>
          Nel modello Redditi PF il <strong>reddito complessivo (rigo RN1)</strong> somma tutti i redditi dichiarati.
          Il <strong>reddito imponibile (rigo RN4)</strong> è il complessivo meno gli oneri deducibili e la deduzione
          per l&apos;abitazione principale: è la base su cui si calcola l&apos;IRPEF. Le detrazioni vengono dopo e
          riducono l&apos;imposta, non l&apos;imponibile. Nel 730 le stesse voci sono ai righi 11 e 14 del prospetto
          di liquidazione.
        </p>
        <p className={styles.prose}>
          Classifiche, mediane e variazioni usano solo l&apos;imponibile, così da confrontare la stessa grandezza.
          Quando un documento riporta solo il complessivo, la cifra compare nella scheda della persona ma resta fuori
          dai confronti
          {y2026 && y2026.rn1Only > 0
            ? `: per le dichiarazioni 2026 succede in ${integer.format(y2026.rn1Only)} casi`
            : ""}
          . Vale anche quando l&apos;imponibile letto dal documento è incompatibile con il complessivo.
        </p>
      </div>
      <ul className={`${styles.prose} ${styles.sources}`}>
        <li>
          <a href="https://www.camera.it/leg19/921" target="_blank" rel="noreferrer">
            Camera dei deputati · Dichiarazioni patrimoniali (XIX legislatura)
          </a>
        </li>
        <li>
          <a href="https://www.senato.it/istituzione/anagrafe-patrimoniale" target="_blank" rel="noreferrer">
            Senato della Repubblica · Anagrafe patrimoniale
          </a>
        </li>
        <li>
          <a href="https://www.parlamento.it/7061" target="_blank" rel="noreferrer">
            Parlamento italiano · Trasparenza
          </a>
        </li>
        <li>
          <a href="https://www.governo.it/it/ministeri" target="_blank" rel="noreferrer">
            Presidenza del Consiglio dei ministri · Schede dei membri del Governo
          </a>
        </li>
      </ul>
      {y2026 ? (
        <p className={styles.note}>
          <strong>Dichiarazioni 2026.</strong> Le Camere le pubblicano man mano che vengono depositate. Oggi in
          archivio ce ne sono {integer.format(y2026.byChamber.camera.declarations)} della Camera su{" "}
          {integer.format(y2026.byChamber.camera.profiles)} profili e {integer.format(y2026.byChamber.senato.declarations)}{" "}
          del Senato su {integer.format(y2026.byChamber.senato.profiles)}. Per questo il confronto tra 2025 e 2026 usa
          solo chi ha entrambe le dichiarazioni.
        </p>
      ) : null}
    </section>
  );
}
