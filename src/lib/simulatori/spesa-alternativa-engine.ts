/**
 * Motore puro per equivalenze di spesa pubblica come ordini di grandezza.
 * Non giudica la spesa originale: rende concreto un importo con benchmark ufficiali.
 */

import type { SpesaAlternativaVoce } from "@/lib/simulatori/spesa-alternativa-contract";

export type EquivalenzaCalcolata = {
  voceId: string;
  importoEuro: number;
  centrale: number;
  minimo: number | null;
  massimo: number | null;
  haIntervallo: boolean;
  testoCentrale: string;
  testoIntervallo: string | null;
};

const compact = new Intl.NumberFormat("it-IT", { notation: "compact", compactDisplay: "short", maximumFractionDigits: 1 });
const decimal = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1, minimumFractionDigits: 0 });
const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });

/** Arrotonda a uno o due cifre significative per uso editoriale. */
export function arrotondaOrdineGrandezza(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value < 1) return Math.round(value * 10) / 10;
  const power = 10 ** Math.floor(Math.log10(value));
  const normal = value / power;
  let rounded: number;
  if (normal < 2) rounded = Math.round(normal * 10) / 10;
  else if (normal < 10) rounded = Math.round(normal);
  else rounded = Math.round(normal / 5) * 5;
  return rounded * power;
}

function formattaConteggio(value: number): string {
  if (value >= 1_000_000) return compact.format(value);
  if (value >= 10_000) return integer.format(Math.round(value));
  if (value >= 100) return integer.format(Math.round(value));
  if (value >= 10) return decimal.format(arrotondaOrdineGrandezza(value));
  if (value >= 1) return decimal.format(arrotondaOrdineGrandezza(value));
  return decimal.format(value);
}

function unita(value: number, voce: SpesaAlternativaVoce): string {
  const abs = Math.abs(value);
  if (abs > 0 && abs < 0.55) return voce.unitaSingolare;
  const rounded = arrotondaOrdineGrandezza(value);
  return Math.abs(rounded - 1) < 0.05 || rounded === 1 ? voce.unitaSingolare : voce.unitaPlurale;
}

export function formattaEquivalenzaQuantita(count: number, voce: SpesaAlternativaVoce): string {
  if (!Number.isFinite(count) || count <= 0) return `meno di 1 ${voce.unitaSingolare}`;
  if (count > 0 && count < 1) return `meno di 1 ${voce.unitaSingolare}`;
  return `circa ${formattaConteggio(arrotondaOrdineGrandezza(count))} ${unita(count, voce)}`;
}

export function calcolaEquivalenza(importoEuro: number, voce: SpesaAlternativaVoce): EquivalenzaCalcolata {
  if (!Number.isFinite(importoEuro) || importoEuro < 0) {
    throw new Error("Importo non valido.");
  }
  const centrale = importoEuro / voce.costoUnitarioEuro;
  const haIntervallo = voce.intervalloMinEuro !== voce.intervalloMaxEuro;
  const minimo = haIntervallo ? importoEuro / voce.intervalloMaxEuro : null;
  const massimo = haIntervallo ? importoEuro / voce.intervalloMinEuro : null;
  const testoCentrale = formattaEquivalenzaQuantita(centrale, voce);
  const testoIntervallo =
    haIntervallo && minimo !== null && massimo !== null
      ? `tra ${formattaEquivalenzaQuantita(minimo, voce).replace(/^circa /u, "")} e ${formattaEquivalenzaQuantita(massimo, voce).replace(/^circa /u, "")}`
      : null;
  return {
    voceId: voce.id,
    importoEuro,
    centrale,
    minimo,
    massimo,
    haIntervallo,
    testoCentrale,
    testoIntervallo,
  };
}

export function parseImportoEuro(value: string): number | null {
  const trimmed = value.trim().replace(/\s+/gu, "").replace(/\./gu, "").replace(",", ".");
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}