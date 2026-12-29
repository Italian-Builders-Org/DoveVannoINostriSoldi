import { ITALY_REGIONS_VIEWBOX, italyRegionGeometry } from "@/data/generated/italy-regions";
import styles from "./pnrr.module.css";

/** Funding per resident, in five steps of equal width of rank. The exact figures are in the list beside it. */
export function MappaRegioni({ valori }: Readonly<{ valori: ReadonlyMap<string, number> }>) {
  const ordinati = [...valori.values()].sort((a, b) => a - b);
  const soglie = [0.2, 0.4, 0.6, 0.8].map((quota) => ordinati[Math.floor(ordinati.length * quota)]!);
  const passo = (valore: number) => soglie.filter((s) => valore >= s).length;
  const euro = (n: number) => Math.round(n).toLocaleString("it-IT", { useGrouping: true });
  const gruppi = [0, 1, 2, 3, 4].map((n) => ordinati.filter((v) => passo(v) === n));
  return (
    <figure className={styles.mappa}>
      <figcaption>Euro assegnati per ogni abitante</figcaption>
      <svg viewBox={ITALY_REGIONS_VIEWBOX} role="img" aria-label="Mappa delle Regioni: euro assegnati per abitante. I valori sono nell’elenco delle Regioni.">
        {italyRegionGeometry.map((r) => {
          const valore = valori.get(r.code);
          return <path key={r.code} d={r.path} data-passo={valore === undefined ? undefined : passo(valore)}><title>{`${r.name}: ${valore === undefined ? "non disponibile" : `${euro(valore)} euro per abitante`}`}</title></path>;
        })}
      </svg>
      <ul>{gruppi.map((g, n) => <li key={n}><i data-passo={n} />{euro(g[0]!)}-{euro(g.at(-1)!)}</li>)}</ul>
    </figure>
  );
}
