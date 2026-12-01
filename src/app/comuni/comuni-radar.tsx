import type { FootprintIndicator } from "@/lib/comuni-footprint";
import styles from "./comuni.module.css";

type RadarProps = Readonly<{
  indicators: readonly FootprintIndicator[];
  municipalityLabel: string;
  hasPeerMedian: boolean;
}>;

const INDEX_CAP = 200;

function polar(cx: number, cy: number, radius: number, angle: number): { x: number; y: number } {
  return {
    x: cx + radius * Math.cos(angle),
    y: cy + radius * Math.sin(angle),
  };
}

function polygonPoints(
  values: readonly number[],
  cx: number,
  cy: number,
  maxRadius: number,
): string {
  if (values.length === 0) return "";
  return values
    .map((value, index) => {
      const angle = -Math.PI / 2 + (index * 2 * Math.PI) / values.length;
      const point = polar(cx, cy, maxRadius * Math.min(1, Math.max(0, value)), angle);
      return `${point.x.toFixed(2)},${point.y.toFixed(2)}`;
    })
    .join(" ");
}

export function ComuniRadar({ indicators, municipalityLabel, hasPeerMedian }: RadarProps) {
  const axes = indicators;
  if (axes.length < 3) {
    return (
      <p className={styles.radarEmpty}>
        Servono almeno tre indicatori confrontabili per disegnare il grafico.
      </p>
    );
  }

  const size = 640;
  const cx = size / 2;
  const cy = size / 2;
  const maxRadius = 205;
  const labelRadius = maxRadius + 68;
  const scaled = axes.map((item) => {
    if (item.index === null) return 100 / INDEX_CAP;
    return Math.min(INDEX_CAP, Math.max(0, item.index)) / INDEX_CAP;
  });
  const medianRing = axes.map(() => 100 / INDEX_CAP);
  const rings = [0.25, 0.5, 0.75, 1];

  return (
    <figure className={styles.radarFigure} aria-label={`Confronto indicatori di ${municipalityLabel}`}>
      <svg
        className={styles.radarSvg}
        // Side margins keep the axis labels inside the box on narrow screens.
        viewBox={`-140 0 ${size + 280} ${size}`}
        role="img"
        aria-labelledby="comuni-radar-title comuni-radar-desc"
      >
        <title id="comuni-radar-title">Indicatori indicizzati alla mediana</title>
        <desc id="comuni-radar-desc">
          Ogni asse è un indicatore ufficiale. La mediana dei comuni simili vale 100.
        </desc>
        {rings.map((ring) => (
          <polygon
            key={ring}
            className={styles.radarRing}
            points={polygonPoints(axes.map(() => ring), cx, cy, maxRadius)}
          />
        ))}
        {axes.map((_, index) => {
          const angle = -Math.PI / 2 + (index * 2 * Math.PI) / axes.length;
          const tip = polar(cx, cy, maxRadius, angle);
          return (
            <line key={index} className={styles.radarSpoke} x1={cx} y1={cy} x2={tip.x} y2={tip.y} />
          );
        })}
        {hasPeerMedian ? (
          <polygon className={styles.radarPeer} points={polygonPoints(medianRing, cx, cy, maxRadius)} />
        ) : null}
        <polygon className={styles.radarMunicipality} points={polygonPoints(scaled, cx, cy, maxRadius)} />
        {axes.map((axis, index) => {
          const angle = -Math.PI / 2 + (index * 2 * Math.PI) / axes.length;
          const tip = polar(cx, cy, maxRadius * scaled[index]!, angle);
          const label = polar(cx, cy, labelRadius, angle);
          // Side labels grow outward from their point (narrower, wrapping) so a long name
          // never reaches back over the polygon; top and bottom labels stay centred.
          const side = Math.cos(angle) > 0.3 ? "right" : Math.cos(angle) < -0.3 ? "left" : "center";
          const box = side === "right" ? { x: label.x - 30, width: 200 } : side === "left" ? { x: label.x - 170, width: 200 } : { x: label.x - 120, width: 240 };
          return (
            <g key={axis.id}>
              <circle className={styles.radarPoint} cx={tip.x} cy={tip.y} r={4.5} />
              <foreignObject x={box.x} y={label.y - 65} width={box.width} height={130}>
                <div className={styles.radarAxisLabel} data-side={side}>
                  <strong>
                    <span className={styles.radarAxisIndex} aria-hidden="true">{index + 1}. </span>
                    <span className={styles.radarAxisName}>{axis.shortLabel}</span>
                  </strong>
                  <span className={styles.radarAxisValue}>
                    <span>{axis.valueLabel}</span>
                    {axis.medianLabel ? <> · <span>{axis.medianLabel}</span></> : null}
                  </span>
                </div>
              </foreignObject>
            </g>
          );
        })}
      </svg>
      {/* Shown only when the drawing is too narrow for names (see the CSS). */}
      <ol className={styles.radarKey} aria-hidden="true">
        {axes.map((axis, index) => (
          <li key={axis.id}><b>{index + 1}.</b> {axis.shortLabel}</li>
        ))}
      </ol>
      <figcaption className={styles.radarLegend}>
        <span><i className={styles.legendSelf} aria-hidden="true" />{municipalityLabel}</span>
        {hasPeerMedian ? (
          <span><i className={styles.legendPeer} aria-hidden="true" />mediana dei comuni simili (100)</span>
        ) : (
          <span>mediana dei comuni simili non disponibile</span>
        )}
      </figcaption>
    </figure>
  );
}
