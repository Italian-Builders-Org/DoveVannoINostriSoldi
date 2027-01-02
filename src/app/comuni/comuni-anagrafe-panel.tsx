import Link from "next/link";

import { scaleMax } from "@/lib/comuni-anagrafe-distribution";
import type { AnagrafeSummary } from "@/lib/comuni-anagrafe-store";

import { Axis, Distribution } from "./anagrafe/charts";
import { difference, euro, euroPerResident, integer } from "./anagrafe/format";
import styles from "./comuni.module.css";

const BINS = 40;

export function ComuniAnagrafePanel({ ente, summary }: { ente: string; summary: AnagrafeSummary | null }) {
  if (!summary) return null;
  const { name, year, band, value, salaries, total, median, cause, peers } = summary;
  const max = scaleMax(peers);
  return (
    <section className={styles.panel} id="dossier-anagrafe" aria-labelledby="anagrafe-title">
      <div className={styles.panelHead}>
        <h3 id="anagrafe-title">Anagrafe, stato civile, elezioni</h3>
        <span className={styles.panelTag}>OpenBDAP {year}</span>
      </div>
      <dl className={styles.factGrid}>
        <div>
          <dt>Stipendi per abitante</dt>
          <dd>{euroPerResident(value)}</dd>
          {salaries === null ? null : <small>{euro(salaries)}</small>}
        </div>
        <div>
          <dt>Mediana simili</dt>
          <dd>{euroPerResident(median)}</dd>
        </div>
        {cause ? (
          <div>
            <dt>Non confrontabile</dt>
            <dd>{cause}</dd>
          </div>
        ) : value === null || !median ? null : (
          <div>
            <dt>Differenza</dt>
            <dd>{difference(value, median)}</dd>
          </div>
        )}
        <div>
          <dt>Spesa totale per abitante</dt>
          <dd>{euroPerResident(total)}</dd>
        </div>
      </dl>
      <Distribution
        values={peers}
        max={max}
        bins={BINS}
        median={median}
        own={value === null ? undefined : { value, name, compared: !cause }}
        label={`${peers.length} Comuni simili, mediana ${euroPerResident(median)}; ${name} ${euroPerResident(value)}`}
      />
      <Axis max={max} />
      <p className={styles.sourceInline}>
        {integer(peers.length)} Comuni, {band} · <Link href={`/comuni/anagrafe/${ente}`} prefetch={false}>Dettaglio</Link>
      </p>
    </section>
  );
}
