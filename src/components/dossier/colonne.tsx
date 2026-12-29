import { importo } from "./formato";
import styles from "./dossier.module.css";

/** Small yearly columns: the first and last year are written, the others are read with the pointer or in the label. */
export function Colonne({ anni, valori, nome, formato = importo, scelto }: Readonly<{ anni: readonly number[]; valori: readonly (number | null)[]; nome: string; formato?: (n: number) => string; scelto?: number }>) {
  const max = Math.max(...valori.map((v) => v ?? 0), 1);
  return (
    <div className={styles.colonne} role="img" aria-label={`${nome}: ${anni.map((y, i) => `${y} ${valori[i] === null ? "assente" : formato(valori[i]!)}`).join(", ")}`}>
      <div aria-hidden="true">
        {anni.map((y, i) => (
          <span key={y} title={`${y}: ${valori[i] === null ? "voce assente" : formato(valori[i]!)}`} data-scelto={y === scelto || undefined}>
            {valori[i] !== null && <b style={{ height: `${Math.max(valori[i]! > 0 ? 2 : 0, (100 * valori[i]!) / max)}%` }} />}
          </span>
        ))}
      </div>
      <p aria-hidden="true"><em>{anni[0]}</em><em>{anni.at(-1)}</em></p>
    </div>
  );
}
