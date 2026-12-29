import type { ParlamentariRedditiSnapshot } from "@/lib/parlamentari-redditi";

import { euro, integer, kpiForYear } from "./format";
import styles from "./parlamentari-redditi.module.css";

export function ParlamentariKpiStrip({ data }: { data: ParlamentariRedditiSnapshot }) {
  const y2025 = kpiForYear(data.yearKpis, 2025);
  const y2026 = kpiForYear(data.yearKpis, 2026);

  return (
    <dl className={styles.stats}>
      <div>
        <dt>Profili in archivio</dt>
        <dd>{integer.format(data.totals.parlamentari)}</dd>
        <span>{integer.format(data.totals.governo)} con incarico di Governo</span>
      </div>
      <div>
        <dt>Mediana dell&apos;imponibile, dichiarazioni 2025</dt>
        <dd>{euro(y2025?.median ?? null)}</dd>
        <span>{y2025 ? `${integer.format(y2025.people)} persone, redditi 2024` : ""}</span>
      </div>
      <div>
        <dt>Mediana 2026 delle stesse persone</dt>
        <dd>{euro(data.paired.median2026)}</dd>
        <span>
          {euro(data.paired.median2025)} nel 2025, per le {integer.format(data.paired.people)} persone con entrambe le
          dichiarazioni
        </span>
      </div>
      <div>
        <dt>Dichiarazioni 2026 pubblicate</dt>
        <dd>{y2026 ? integer.format(y2026.declarations) : "n.d."}</dd>
        {y2026 ? (
          <span>
            Camera {integer.format(y2026.byChamber.camera.declarations)} su{" "}
            {integer.format(y2026.byChamber.camera.profiles)} profili · Senato{" "}
            {integer.format(y2026.byChamber.senato.declarations)} su {integer.format(y2026.byChamber.senato.profiles)}
          </span>
        ) : null}
      </div>
    </dl>
  );
}
