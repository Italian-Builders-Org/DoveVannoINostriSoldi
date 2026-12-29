import Link from "next/link";

import { procedureLabel, type MunicipalityView } from "@/lib/comuni-dissesto";
import { compactEuroFromCents, decimal, integer, percent } from "@/lib/format";
import styles from "./comuni.module.css";

const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

function isoDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

const share = (value: number | null) => (value === null ? "n.d." : percent(value * 100));
const perCapita = (value: number | null) => (value === null ? "n.d." : `${integer(Math.round(value))} €`);
const delay = (value: number | null) => (value === null ? "n.d." : `${value > 0 ? "+" : ""}${decimal(value)} giorni`);

/**
 * Cash signals of one Comune next to the median of similar Comuni, and the legal procedure only when the
 * Corte dei conti lists it. A Comune outside the list gets facts, never a verdict.
 */
export function ComuniDissestoPanel({ view }: { view: MunicipalityView | null | undefined }) {
  return (
    <section className={styles.panel} id="dossier-cassa" aria-labelledby="cassa-title">
      <div className={styles.panelHead}>
        <h3 id="cassa-title">Tensioni di cassa e procedure di crisi</h3>
        {view ? <span className={styles.panelTag}>SIOPE 2025 · Corte dei conti al {isoDate(view.reference.procedureDate)}</span> : null}
      </div>
      {view ? <PanelBody view={view} /> : (
        <p className={styles.emptyNote}>
          Dati non disponibili per questo Comune: lo snapshot verificato non è caricato o il Comune non ha un abbinamento SIOPE.
        </p>
      )}
    </section>
  );
}

function PanelBody({ view }: { view: MunicipalityView }) {
  const { signals, peer, procedure, reference } = view;
  const used2025 = signals.advances2025Cents !== null && signals.advances2025Cents > 0;
  const months2026 = view.latestMonth2026 === null ? null : MONTHS[view.latestMonth2026 - 1];
  return (
    <>
      {procedure ? (
        <p className={styles.panelLead} data-dissesto-status={procedure.procedure}>
          <strong>{procedureLabel(procedure)}</strong>
          {procedure.years.length ? ` (${procedure.years.length === 1 ? "anno di avvio" : "anni di avvio"} ${procedure.years.join(" e ")})` : ""}, secondo l&apos;elenco della Corte dei conti
          (deliberazione {reference.deliberation}, {procedure.sourceRef}) con i dati al {isoDate(reference.procedureDate)}.
        </p>
      ) : (
        <p className={styles.panelLead} data-dissesto-status="none">
          Il Comune non è nell&apos;elenco della Corte dei conti dei Comuni in dissesto o in riequilibrio al{" "}
          {isoDate(reference.procedureDate)}. I valori che seguono sono fatti di cassa da leggere accanto ai Comuni simili, non un giudizio.
        </p>
      )}
      <dl className={styles.factGrid}>
        <div>
          <dt>Anticipazioni di tesoreria 2025</dt>
          <dd>{signals.advances2025Cents === null ? "n.d." : used2025 ? compactEuroFromCents(signals.advances2025Cents) : "nessuna"}</dd>
          <small>
            {used2025 ? `${share(signals.advanceShare2025)} delle entrate correnti · ` : ""}
            {peer ? `nei Comuni simili le usa il ${peer.withAdvances2025Share === null ? "n.d." : percent(peer.withAdvances2025Share)}` : "incassi lordi"}
            {used2025 && peer?.medianAdvanceShareUsers != null ? `, mediana ${share(peer.medianAdvanceShareUsers)}` : ""}
          </small>
        </div>
        <div>
          <dt>Anni con anticipazioni</dt>
          <dd>{integer(signals.yearsWithAdvances)} su {integer(signals.yearsObserved)}</dd>
          <small>2024, 2025 e 2026{months2026 ? ` fino a ${months2026}` : ""}</small>
        </div>
        <div>
          <dt>Rimborso prestiti / entrate correnti</dt>
          <dd>{share(signals.repaymentShare2025)}</dd>
          <small>2025{peer ? ` · mediana dei simili ${share(peer.medianRepaymentShare)}` : ""}</small>
        </div>
        <div>
          <dt>Ritardo medio dei pagamenti</dt>
          <dd>{delay(signals.delay2025)}</dd>
          <small>2025, rispetto alla scadenza{peer ? ` · mediana dei simili ${delay(peer.medianDelay2025)}` : ""}</small>
        </div>
        <div>
          <dt>Investimenti per abitante</dt>
          <dd>{perCapita(signals.capitalPerCapita2025)}</dd>
          <small>spesa in conto capitale 2025{peer ? ` · mediana dei simili ${perCapita(peer.medianCapitalPerCapita)}` : ""}</small>
        </div>
      </dl>
      <p className={styles.sourceInline}>
        {peer ? `Comuni simili: ${peer.label}, ${integer(peer.municipalities)} Comuni. ` : ""}
        Flussi di cassa SIOPE lordi; «n.d.» vuol dire dato mancante, non zero. Fonti: SIOPE, Piattaforma dei crediti commerciali, Corte
        dei conti. <Link href="/comuni/dissesto" prefetch={false}>Lo studio sui Comuni in dissesto</Link>{" "}
        e la <Link href="/comuni/riscossione" prefetch={false}>riscossione di IMU, TARI e multe</Link>.
      </p>
    </>
  );
}
