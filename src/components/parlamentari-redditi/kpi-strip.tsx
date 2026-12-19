import type { ParlamentariRedditiSnapshot } from "@/lib/parlamentari-redditi";

import { euro, integer, kpiForYear } from "./format";
import styles from "./parlamentari-redditi.module.css";

export function ParlamentariKpiStrip({ data }: { data: ParlamentariRedditiSnapshot }) {
  const y2025 = kpiForYear(data.yearKpis, 2025);
  const y2026 = kpiForYear(data.yearKpis, 2026);

  return (
    <dl className={styles.stats}>
      <div>
        <dt>Parlamentari e membri del Governo</dt>
        <dd>{integer.format(data.totals.parlamentari)}</dd>
        <span>{integer.format(data.totals.governo)} in carica al Governo</span>
      </div>
      <div>
        <dt>Dichiarazioni in archivio</dt>
        <dd>{integer.format(data.totals.dichiarazioni)}</dd>
        <span>anni di deposito 2022-2026</span>
      </div>
      <div>
        <dt>Mediana reddito 2025</dt>
        <dd>{euro(y2025?.median ?? null)}</dd>
        <span>{y2025 ? `${integer.format(y2025.declarations)} dichiarazioni, entrambe le Camere` : ""}</span>
      </div>
      <div>
        <dt>Mediana reddito 2026</dt>
        <dd>{euro(y2026?.median ?? null)}</dd>
        <span>
          {y2026
            ? `${integer.format(y2026.declarations)} depositate finora (Camera e Governo in gran parte, Senato ancora in corso)`
            : ""}
        </span>
      </div>
    </dl>
  );
}