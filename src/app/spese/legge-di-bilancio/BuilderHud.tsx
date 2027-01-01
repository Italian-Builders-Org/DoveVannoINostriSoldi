"use client";

import { shortLabel, toneColor } from "./reallocation";
import styles from "./simulatore.module.css";

function signedPercent(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toLocaleString("it-IT", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}

/**
 * Barra fissa in basso: mentre costruisci la manovra hai sempre sotto mano la
 * voce selezionata e il ritocco rapido, senza scrollare.
 */
export function BuilderHud({
  selectedMission,
  selectedPct,
  detail,
  onStep,
}: {
  selectedMission: string;
  selectedPct: number;
  detail: string;
  onStep: (deltaPct: number) => void;
}) {
  return (
    <div className={styles.hud} role="region" aria-label="Stato della tua manovra">
      <div className={styles.hudMission} data-adjusted={selectedPct !== 0} aria-live="polite">
        {shortLabel(selectedMission)}
        <span>{detail}</span>
        {selectedPct !== 0 && (
          <span style={{ color: toneColor(selectedPct) }}>Ipotesi {signedPercent(selectedPct)}</span>
        )}
      </div>
      <div className={styles.hudStepper}>
        {[-5, -1, 1, 5].map((step) => (
          <button
            key={step}
            type="button"
            className={styles.hudStep}
            onClick={() => onStep(step)}
            aria-label={`${step < 0 ? "Riduci" : "Aumenta"} ${shortLabel(selectedMission)} di ${Math.abs(step) === 1 ? "1 punto" : "5 punti"}`}
          >
            {step < 0 ? "−" : "+"}{Math.abs(step)}
          </button>
        ))}
      </div>
    </div>
  );
}
