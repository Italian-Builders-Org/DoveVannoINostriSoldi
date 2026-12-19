import type { ParlamentariRedditiSnapshot } from "@/lib/parlamentari-redditi";

import { integer, kpiForYear } from "./format";
import styles from "./parlamentari-redditi.module.css";

export function ParlamentariMethodologySection({ data }: { data: ParlamentariRedditiSnapshot }) {
  const y2025 = kpiForYear(data.yearKpis, 2025);
  const y2026 = kpiForYear(data.yearKpis, 2026);

  return (
    <section className={styles.section} aria-labelledby="metodo-title" id="metodo">
      <h2 id="metodo-title">Metodo e fonti</h2>
      <div className={styles.callout}>
        <h3>RN1 e RN4: non sono la stessa cifra</h3>
        <p className={styles.prose}>
          Nel modello Redditi PF il <strong>reddito complessivo (rigo RN1)</strong> è la somma dei redditi
          prima delle deduzioni principali. Il <strong>reddito imponibile (rigo RN4)</strong> è la base su cui
          si calcola l&apos;imposta, dopo deduzioni e detrazioni. Nel 730 gli stessi concetti compaiono ai
          righi 11 e 14. Quando entrambi sono leggibili nel PDF li mostriamo separati; per le medie e le
          classifiche usiamo il reddito di riferimento, cioè RN4 se c&apos;è, altrimenti RN1.
        </p>
      </div>
      <ul className={`${styles.prose} ${styles.sources}`}>
        <li>
          <a href="https://www.camera.it/leg19/921" target="_blank" rel="noreferrer">
            Camera dei Deputati · Dichiarazioni patrimoniali (XIX legislatura)
          </a>
        </li>
        <li>
          <a href="https://www.senato.it/istituzione/anagrafe-patrimoniale" target="_blank" rel="noreferrer">
            Senato della Repubblica · Anagrafe patrimoniale
          </a>
        </li>
        <li>
          <a href="https://www.parlamento.it/7061" target="_blank" rel="noreferrer">
            Parlamento italiano · portale sulla trasparenza
          </a>
        </li>
        <li>
          <a href="https://www.governo.it/it/ministeri" target="_blank" rel="noreferrer">
            Presidenza del Consiglio dei Ministri · schede del Governo
          </a>
        </li>
        <li>
          Per le dichiarazioni 2022-2025 abbiamo anche confrontato, dove utile, l&apos;aggregato pubblico su{" "}
          <a href="https://www.finanziamentipartiti.it/redditi" target="_blank" rel="noreferrer">
            finanziamentipartiti.it
          </a>
          . Le cifre mostrate restano sempre quelle del documento istituzionale.
        </li>
      </ul>
      <p className={styles.note}>
        <strong>Copertura 2026.</strong> A fine ottobre 2026 la maggior parte dei deputati e dei ministri ha
        già depositato la nuova dichiarazione; il Senato sta aggiornando l&apos;anagrafe man mano. L&apos;archivio
        qui riflette solo ciò che è già pubblicato: {y2026 ? integer.format(y2026.declarations) : "n.d."}{" "}
        dichiarazioni per il 2026 contro {y2025 ? integer.format(y2025.declarations) : "n.d."} per il 2025 completo.
      </p>
    </section>
  );
}