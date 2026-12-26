import Link from "next/link";

import {
  GRAVITA_LABEL,
  CRITICITA_LABEL,
  DATA_PATH,
  TIPO_SHORT,
  comuneDissestoPath,
  type DeliberaRow,
  type StatsEnteRow,
} from "@/lib/corte-dei-conti";

import { DeliberaCard } from "./delibera-card";
import { integer } from "./format";
import styles from "./corte-dei-conti.module.css";

function dissestoBadge(ente: StatsEnteRow): string | null {
  if (!ente.inDissestoUfficiale) return null;
  const proc = ente.dissestoProcedura === "D" ? "Dissesto" : ente.dissestoProcedura === "R" ? "Riequilibrio" : "Dissesto e riequilibrio";
  const anni = ente.dissestoAnni.length > 0 ? ` (${ente.dissestoAnni.join(", ")})` : "";
  return `${proc} ufficiale${anni}`;
}

export function CorteDeiContiEnteScheda({ ente, delibere }: { ente: StatsEnteRow; delibere: DeliberaRow[] }) {
  const badge = dissestoBadge(ente);
  return (
    <>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Scheda ente · Corte dei conti</p>
        <h1>{ente.enteNormalizzato}</h1>
        <p className={styles.dek}>
          {ente.enteTipo}
          {ente.regione ? ` · ${ente.regione}` : ""}
          {ente.provinciaSigla ? ` (${ente.provinciaSigla})` : ""} · dal {ente.primoAnno} al {ente.ultimoAnno}
        </p>
        <dl className={styles.stats}>
          <div>
            <dt>Delibere primarie</dt>
            <dd>{integer.format(ente.totalePrimarie)}</dd>
            <span>
              {TIPO_SHORT.PRSE} {ente.prse} · {TIPO_SHORT.PRSP} {ente.prsp} · {TIPO_SHORT.PRSS} {ente.prss}
            </span>
          </div>
          <div>
            <dt>Delibere di livello 4 o 5</dt>
            <dd>{integer.format(ente.criticheG4Plus)}</dd>
            <span>Esito più grave: {GRAVITA_LABEL[ente.gravitaMax]}</span>
          </div>
          <div>
            <dt>Anni coperti</dt>
            <dd>{integer.format(ente.anniDistinti)}</dd>
            <span>Controlli tra {ente.primoAnno} e {ente.ultimoAnno}</span>
          </div>
          <div>
            <dt>Temi ricorrenti</dt>
            <dd>{integer.format(ente.criticitaRicorrenti.length)}</dd>
            <span>
              {ente.criticitaRicorrenti
                .slice(0, 3)
                .map((c) => CRITICITA_LABEL[c.tag])
                .join(" · ") || "Nessun filone dominante"}
            </span>
          </div>
        </dl>
      </header>

      {badge ? (
        <aside className={styles.callout}>
          <h3>Dissesto / riequilibrio</h3>
          <p>
            {badge}. Confronta con l&apos;elenco ufficiale e i segnali di cassa in{" "}
            <Link href={comuneDissestoPath()}>Comuni in dissesto o riequilibrio</Link>.
          </p>
        </aside>
      ) : null}

      <p className={styles.links}>
        <Link href={DATA_PATH}>Torna all&apos;archivio</Link>
        <Link href={`${DATA_PATH}?ente=${encodeURIComponent(ente.enteKey)}`}>Apri con filtri nell&apos;archivio</Link>
      </p>

      <section className={styles.section} aria-labelledby="timeline-title">
        <h2 id="timeline-title">Cronologia delle delibere</h2>
        {delibere.length === 0 ? (
          <p>Nessuna delibera caricata per questo ente.</p>
        ) : (
          delibere.map((row) => <DeliberaCard key={row.docKey} row={row} enteKey={ente.enteKey} titoloAtto />)
        )}
      </section>

      {ente.criticitaRicorrenti.length > 0 ? (
        <section className={styles.section} aria-labelledby="criticita-title">
          <h2 id="criticita-title">Temi citati più spesso</h2>
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <caption className={styles.tableCaption}>Delibere dell&apos;ente che citano ciascun tema</caption>
              <thead>
                <tr>
                  <th scope="col">Tema</th>
                  <th scope="col" className={styles.num}>Delibere</th>
                </tr>
              </thead>
              <tbody>
                {ente.criticitaRicorrenti.map((row) => (
                  <tr key={row.tag}>
                    <th scope="row">{CRITICITA_LABEL[row.tag]}</th>
                    <td className={styles.num}>{integer.format(row.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.deliberaMeta}>
            Le percentuali sul totale nazionale sono nello{" "}
            <Link href="/studi/corte-dei-conti-bilanci-locali">studio sui bilanci locali</Link>.
          </p>
        </section>
      ) : null}
    </>
  );
}