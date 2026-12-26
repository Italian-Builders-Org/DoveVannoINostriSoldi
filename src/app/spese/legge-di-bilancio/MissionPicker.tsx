"use client";

import { useId, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { budgetCells, MAIN_MISSIONS } from "./budget-cells";
import {
  type Plan,
  effectiveAmount,
  type MissionSummary,
  netToneColor,
  scenarioPctOf,
  shortLabel,
  toneColor,
} from "./reallocation";
import { BuilderHud } from "./BuilderHud";
import styles from "./simulatore.module.css";

const mosaicLabels: Record<string, string> = {
  "Finanza delle autonomie": "Autonomie",
  "Politiche economiche e bilancio": "Bilancio",
  "Sviluppo delle imprese": "Imprese",
  "Diritti sociali e famiglia": "Famiglia",
  "Istruzione scolastica": "Scuola",
  "Italia in Europa e nel mondo": "Esteri",
  "Fondi da ripartire": "Fondi",
};

const billions = new Intl.NumberFormat("it-IT", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Passo del ritocco rapido con i bottoni −/+ (punti percentuali). */
const STEP_PCT = 5;

const compactEuro = new Intl.NumberFormat("it-IT", {
  style: "currency",
  currency: "EUR",
  notation: "compact",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const exactEuro = new Intl.NumberFormat("it-IT", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

const percentage = new Intl.NumberFormat("it-IT", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const integerFmt = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0 });

function signedPercent(value: number | null): string {
  if (value === null) return "Non disponibile";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

function signedCompactEuro(value: number): string {
  return `${value >= 0 ? "+" : "−"}${compactEuro.format(Math.abs(value))}`;
}

/** Miliardi con separatore di migliaia: leggibile per i grandi totali. */
function billionsEuro(value: number): string {
  return `${integerFmt.format(value / 1_000_000_000)} Mld €`;
}

export type { MissionSummary };

export function MissionPicker({
  summaries,
  plan,
  selectedMission,
  onSelect,
  onAdjust,
  onClearMission,
  onClearAll,
  onShare,
  latestYear,
  scenarioByMission,
}: {
  summaries: MissionSummary[];
  plan: Plan;
  selectedMission: string;
  onSelect: (mission: string) => void;
  /** Ritocco rapido: aggiunge `deltaPct` punti alla missione (e la seleziona). */
  onAdjust: (mission: string, deltaPct: number) => void;
  onClearMission: (mission: string) => void;
  onClearAll: () => void;
  onShare: () => void;
  latestYear: number;
  /** Variazione ipotetica (punti percentuali) per missione toccata. */
  scenarioByMission: Record<string, number>;
}) {
  const hasScenario = plan.entries.length > 0;

  // Le aree restano ancorate al bilancio pubblicato anche durante i ritocchi.
  const { primary, others, cells } = useMemo(() => {
    const ranked = [...summaries].sort((a, b) => b.latestAmountEur - a.latestAmountEur);
    const primary = ranked.slice(0, MAIN_MISSIONS);
    const others = ranked.slice(MAIN_MISSIONS);
    const amounts = primary.map((item) => item.latestAmountEur);
    if (others.length) amounts.push(others.reduce((sum, item) => sum + item.latestAmountEur, 0));
    const cells = budgetCells(amounts);
    if (!cells.length) return { primary: [], others: ranked, cells };
    return { primary, others, cells };
  }, [summaries]);

  const othersId = useId();
  const [expanded, setExpanded] = useState(() => others.some((item) => item.mission === selectedMission));
  const selected = summaries.find((item) => item.mission === selectedMission);
  const amount = selected ? effectiveAmount(selected, scenarioByMission) : 0;
  const share = plan.effectiveTotal > 0 ? percentage.format(amount / plan.effectiveTotal) : null;
  const tiles = cells.map((cell, index) => {
    const item = primary[index];
    const mission = item?.mission;
    const label = mission ? shortLabel(mission) : `Altre ${others.length}`;
    const observed = item
      ? item.latestAmountEur
      : others.reduce((sum, other) => sum + other.latestAmountEur, 0);
    const effective = item
      ? effectiveAmount(item, scenarioByMission)
      : others.reduce((sum, other) => sum + effectiveAmount(other, scenarioByMission), 0);
    const title = [
      mission ?? `${label} missioni`,
      `${latestYear} · ${exactEuro.format(observed)}`,
      effective !== observed && `Ipotesi · ${exactEuro.format(effective)}`,
      percentage.format(observed / plan.observedTotal),
    ].filter(Boolean).join(" · ");
    return { cell, mission, label: mosaicLabels[label] ?? label, title, effective, adjusted: effective !== observed };
  });

  function renderMission(item: MissionSummary) {
    const { mission, latestAmountEur } = item;
    const label = shortLabel(mission);
    const pct = scenarioPctOf(scenarioByMission, mission);
    const effective = effectiveAmount(item, scenarioByMission);
    const adjusted = pct !== 0;
    const share = plan.effectiveTotal > 0 ? percentage.format(effective / plan.effectiveTotal) : null;
    const detail = [
      mission,
      `${latestYear} · ${exactEuro.format(latestAmountEur)}`,
      adjusted && `Ipotesi · ${exactEuro.format(effective)}`,
      share && `${share} del totale${hasScenario ? " ipotetico" : ""}`,
    ].filter(Boolean).join(" · ");

    return (
      <div key={mission} className={styles.missionRow}>
        <button
          type="button"
          className={styles.missionSelect}
          title={detail}
          aria-pressed={mission === selectedMission}
          onClick={() => onSelect(mission)}
        >
          <span className={styles.missionName}>{label}</span>
          <span className={styles.missionValues}>
            <strong>{compactEuro.format(effective)}</strong>
            {adjusted ? (
              <span style={{ color: toneColor(pct) }}>Ipotesi {signedPercent(pct)}</span>
            ) : (
              <span>{signedPercent(item.realDeltaPct)}</span>
            )}
          </span>
        </button>
        <button
          type="button"
          className={styles.missionStep}
          aria-label={`Riduci ${label} di ${STEP_PCT} punti`}
          onClick={() => onAdjust(mission, -STEP_PCT)}
        >
          −
        </button>
        <button
          type="button"
          className={styles.missionStep}
          aria-label={`Aumenta ${label} di ${STEP_PCT} punti`}
          onClick={() => onAdjust(mission, STEP_PCT)}
        >
          +
        </button>
      </div>
    );
  }

  return (
    <div className={styles.picker}>
      {tiles.length > 0 && (
        <div role="group" aria-label="Scegli una missione">
          <p className={styles.pickerHeader}>
            <strong>Stanziamenti {latestYear}</strong>
            <span>{hasScenario && "* Ipotesi · "}Miliardi di euro</span>
          </p>
          <div className={styles.mosaic}>
            {tiles.map(({ cell, mission, label, title, effective, adjusted }) => (
              <button
                key={mission ?? othersId}
                type="button"
                className={styles.tile}
                style={{ clipPath: `polygon(${cell.points.map(([x, y]) => `${x}% ${y}%`).join(",")})` }}
                title={title}
                aria-label={mission && mission !== label ? `${label} · ${title}` : title}
                aria-pressed={mission ? mission === selectedMission : undefined}
                aria-expanded={mission ? undefined : expanded}
                aria-controls={mission ? undefined : othersId}
                onClick={() => mission ? onSelect(mission) : setExpanded(!expanded)}
              >
                <span className={styles.tileLabel} style={{ left: `${cell.x}%`, top: `${cell.y}%` }}>
                  <span>{label}</span>
                  <strong>{billions.format(effective / 1e9)}{adjusted && "*"}</strong>
                </span>
              </button>
            ))}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {tiles.map(({ mission, cell }) => (
                <polygon key={mission ?? othersId} points={cell.points.join(" ")} vectorEffect="non-scaling-stroke" />
              ))}
            </svg>
          </div>
        </div>
      )}

      {others.length > 0 && (
        <div id={othersId} hidden={tiles.length > 0 && !expanded} role="group" aria-label="Altre missioni">
          <div className={styles.missionList}>{others.map(renderMission)}</div>
        </div>
      )}

      <BuilderHud
        selectedMission={selectedMission}
        selectedPct={scenarioPctOf(scenarioByMission, selectedMission)}
        detail={share ? `${compactEuro.format(amount)} · ${share}` : compactEuro.format(amount)}
        onStep={(delta) => onAdjust(selectedMission, delta)}
      />

      {hasScenario ? (
        <div className={styles.plan}>
          <div className={styles.planHead}>
            <div className={styles.hudStatus}>
              <span className={styles.hudStatusLabel}>
                Saldo · {plan.entries.length} {plan.entries.length === 1 ? "voce" : "voci"}
              </span>
              <b style={{ color: netToneColor(plan.net) }}>{signedCompactEuro(plan.net)}</b>
            </div>
            <button
              type="button"
              className={`btn ${styles.hudShare}`}
              onClick={onShare}
              aria-label="Condividi la tua finanziaria"
              aria-haspopup="dialog"
            >
              <Icon name="share" />
              Condividi
            </button>
          </div>
          <ul className={styles.planList}>
            {plan.entries.map((entry) => (
              <li key={entry.mission}>
                <button
                  type="button"
                  className={styles.planJump}
                  onClick={() => onSelect(entry.mission)}
                >
                  {shortLabel(entry.mission)}
                </button>
                <span className={styles.planNums}>
                  <b style={{ color: toneColor(entry.pct) }}>{signedPercent(entry.pct)}</b> ipotesi
                  {entry.realDeltaPct !== null ? ` · ${signedPercent(entry.realDeltaPct)} reale` : ""}
                  {" · "}
                  {compactEuro.format(entry.observed)} → {compactEuro.format(entry.effective)}
                </span>
                <button
                  type="button"
                  className={styles.planRemove}
                  aria-label={`Rimuovi l'ipotesi su ${entry.mission}`}
                  onClick={() => onClearMission(entry.mission)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          {(() => {
            const scale = Math.max(plan.increasesTotal, Math.abs(plan.cutsTotal), 1);
            const netAbsShare =
              plan.observedTotal > 0 ? Math.abs(plan.net) / plan.observedTotal : 0;
            let verdict: string;
            if (plan.increasesCount > 0 && plan.cutsCount > 0 && netAbsShare < 0.0025) {
              verdict = "aumenti e tagli quasi si compensano";
            } else if (plan.net > 0) {
              verdict = "in più, da trovare come copertura";
            } else if (plan.net < 0) {
              verdict = "in meno: risorse liberate";
            } else {
              verdict = "nessuno scostamento";
            }
            return (
              <div className={styles.saldoWrap}>
                <p className={styles.saldoTitle}>Come cambia la Legge di Bilancio {latestYear}</p>
                <div className={styles.saldo}>
                  <div className={styles.saldoBars}>
                    <div className={styles.saldoRow}>
                      <span className={styles.saldoName}>Aumenti</span>
                      <span
                        className={styles.saldoValue}
                        style={
                          plan.increasesCount > 0 ? { color: "var(--color-positive)" } : undefined
                        }
                      >
                        {plan.increasesCount > 0 ? signedCompactEuro(plan.increasesTotal) : "0"}
                      </span>
                      <span className={styles.saldoTrack}>
                        {plan.increasesCount > 0 ? (
                          <i
                            className={styles.saldoBarUp}
                            style={{ inlineSize: `${(plan.increasesTotal / scale) * 100}%` }}
                          />
                        ) : null}
                      </span>
                      <span className={styles.saldoCount}>
                        {plan.increasesCount} {plan.increasesCount === 1 ? "voce" : "voci"}
                      </span>
                    </div>
                    <div className={styles.saldoRow}>
                      <span className={styles.saldoName}>Tagli</span>
                      <span
                        className={styles.saldoValue}
                        style={plan.cutsCount > 0 ? { color: "var(--color-critical)" } : undefined}
                      >
                        {plan.cutsCount > 0 ? signedCompactEuro(plan.cutsTotal) : "0"}
                      </span>
                      <span className={styles.saldoTrack}>
                        {plan.cutsCount > 0 ? (
                          <i
                            className={styles.saldoBarDown}
                            style={{ inlineSize: `${(Math.abs(plan.cutsTotal) / scale) * 100}%` }}
                          />
                        ) : null}
                      </span>
                      <span className={styles.saldoCount}>
                        {plan.cutsCount} {plan.cutsCount === 1 ? "voce" : "voci"}
                      </span>
                    </div>
                  </div>
                  <div className={styles.saldoNet}>
                    <span className={styles.saldoNetLabel}>Saldo netto</span>
                    <span className={styles.saldoNetValue} style={{ color: netToneColor(plan.net) }}>
                      {signedCompactEuro(plan.net)}
                    </span>
                    <span className={styles.saldoNetSub}>
                      {verdict} · {signedPercent(plan.netPct)} sul totale
                    </span>
                    <span className={styles.saldoNetSub}>
                      Bilancio <b>{billionsEuro(plan.observedTotal)}</b> →{" "}
                      <b>{billionsEuro(plan.effectiveTotal)}</b>
                    </span>
                  </div>
                </div>
                <p className={styles.planNet}>
                  Somma delle {summaries.length} missioni confrontabili (campo RGS «Legge di Bilancio
                  CP A1»), non l&apos;intera manovra; numeri tuoi, non un dato pubblicato.
                </p>
              </div>
            );
          })()}
          <button type="button" className={`btn btn-secondary ${styles.resetPlan}`} onClick={onClearAll}>
            Ricomincia
          </button>
        </div>
      ) : null}
    </div>
  );
}
