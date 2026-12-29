import { tickLabel, STATE_LABELS, type MapMetric } from "@/lib/comuni-map/metrics";
import { legendStops, type Scale, type Theme } from "@/lib/comuni-map/scale";
import styles from "./mappa.module.css";

const BINS = 48;

/** The colour ramp with how the places are spread over its values. The marker follows the pointer. */
export function Legend({ metric, scale, theme, per, mark }: Readonly<{ metric: MapMetric; scale: Scale; theme: Theme; per: boolean; mark: number | null }>) {
  const stops = legendStops(metric, theme);
  if (metric.unit === "state") return (
    <ul className={styles.states}>{STATE_LABELS.map((label, index) => <li key={label}><i style={{ background: stops[index] }} />{label}</li>)}</ul>
  );
  const [low, high] = metric.diverging ? [scale.ticks[0]!, scale.ticks[4]!] : [0, 1];
  // A rank scale is flat by construction, so its bars show how fast the value grows; a diverging one shows how many places fall in each step.
  const bars = metric.diverging
    ? (() => { const bins = new Array<number>(BINS).fill(0); for (const v of scale.sorted) bins[Math.max(0, Math.min(BINS - 1, Math.floor(((v - low) / (high - low)) * BINS)))]! += 1; const top = Math.max(...bins); return bins.map((n) => n / top); })()
    : (() => { const at = (i: number) => scale.sorted[Math.round((i / (BINS - 1)) * (scale.sorted.length - 1))]!; const values = Array.from({ length: BINS }, (_, i) => scale.height(at(i))); const top = Math.max(...values, 1e-9); return values.map((v) => v / top); })();
  return (
    <div className={styles.legend}>
      <svg viewBox={`0 0 ${BINS} 20`} preserveAspectRatio="none" aria-hidden="true">
        {bars.map((share, i) => <rect key={i} x={i + 0.08} width={0.84} y={20 - Math.max(0.6, share * 20)} height={Math.max(0.6, share * 20)} />)}
      </svg>
      <div className={styles.ramp} style={{ background: `linear-gradient(90deg, ${stops.join(", ")})` }}>
        {mark !== null ? <i style={{ left: `${mark * 100}%` }} /> : null}
      </div>
      <ol className={styles.ticks}>{scale.ticks.map((value, index) => <li key={index}>{tickLabel(metric, value, per)}</li>)}</ol>
    </div>
  );
}
