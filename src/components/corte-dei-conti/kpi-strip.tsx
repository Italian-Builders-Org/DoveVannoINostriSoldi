import type { ArchiveSummary } from "@/lib/corte-dei-conti";

import { integer, one, pct } from "./format";
import styles from "./corte-dei-conti.module.css";

export function CorteDeiContiKpiStrip({ summary }: { summary: ArchiveSummary }) {
  const t = summary.totals;
  return (
    <dl className={styles.stats}>
      <div>
        <dt>Delibere primarie</dt>
        <dd>{integer.format(t.primarie)}</dd>
        <span>
          {integer.format(t.record)} atti in archivio, di cui {integer.format(t.allegati)} allegati e{" "}
          {integer.format(t.duplicati)} duplicato di fonte
        </span>
      </div>
      <div>
        <dt>Comuni con almeno un controllo</dt>
        <dd>{integer.format(t.comuniCoperti)}</dd>
        <span>
          {pct((100 * t.comuniCoperti) / t.comuniIstatItalia)} dei {integer.format(t.comuniIstatItalia)} Comuni ISTAT
        </span>
      </div>
      <div>
        <dt>Atti con criticità elevata (g≥4)</dt>
        <dd>{integer.format(t.criticheG4Plus)}</dd>
        <span>
          {pct((100 * t.criticheG4Plus) / t.primarie)} delle delibere primarie nel periodo 2020-2026
        </span>
      </div>
      <div>
        <dt>Pareri sanitari PRSS</dt>
        <dd>{integer.format(t.prssPrimarie)}</dd>
        <span>P.Q.M. estratto nel {one.format(t.pqmPct)}% delle primarie</span>
      </div>
    </dl>
  );
}