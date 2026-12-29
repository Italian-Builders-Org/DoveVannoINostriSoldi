import styles from "./concorrenza.module.css";

export type Barra = { key: string; label: string; valore: number; testo: string; evidenza?: boolean };

/**
 * Grafico a barre orizzontali di una sola serie: etichetta, valore scritto e barra in scala sul massimo.
 * Il valore è sempre in chiaro, quindi il grafico si legge anche senza colori; le tabelle sotto
 * riportano gli stessi numeri.
 */
export function BarList({ titolo, items, nota, compatto = false }: { titolo: string; items: Barra[]; nota?: string; compatto?: boolean }) {
  if (items.length === 0) return null;
  const max = Math.max(...items.map((it) => it.valore), 1);
  return (
    <figure className={styles.barFigure}>
      <figcaption className={styles.barCaption}>{titolo}</figcaption>
      <ul className={compatto ? `${styles.barList} ${styles.barListCompact}` : styles.barList}>
        {items.map((it) => (
          <li key={it.key}>
            <span className={styles.barLabel}>{it.label}</span>
            <span className={styles.barRow}>
              <span className={styles.binTrack} aria-hidden="true">
                <i
                  className={it.evidenza ? styles.binStrong : undefined}
                  style={{ width: `${(100 * Math.max(it.valore, 0)) / max}%` }}
                />
              </span>
              <strong>{it.testo}</strong>
            </span>
          </li>
        ))}
      </ul>
      {nota ? <p className={styles.barNote}>{nota}</p> : null}
    </figure>
  );
}
