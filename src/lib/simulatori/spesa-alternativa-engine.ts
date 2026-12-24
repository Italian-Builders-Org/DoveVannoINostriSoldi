/** Pure engine of "Come si potevano spendere": reads an amount and turns it into counts of public works or services. */

import type { SpesaAlternativaVoce } from "@/lib/simulatori/spesa-alternativa-contract";

export type Equivalenza = {
  numero: string;
  unita: string;
  intervallo: string | null;
  /** True when the amount does not pay for a whole unit: `numero` is then a share. */
  parte: boolean;
};

/** Beyond this no public amount makes sense (Italy's yearly public spending is about 1.100 billion). */
const IMPORTO_MASSIMO = 10_000_000_000_000;

const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const decimal = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 });

const MOLTIPLICATORI: Array<[RegExp, number]> = [
  [/^(?:mila)$/u, 1_000],
  [/^(?:mln|milione|milioni)$/u, 1_000_000],
  [/^(?:mld|miliardo|miliardi)$/u, 1_000_000_000],
];

/** "1.234" is a thousand, "1.5" is one and a half: a single dot groups only when three digits follow. */
function numero(value: string): number | null {
  if (/^\d+$/u.test(value)) return Number(value);
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/u.test(value)) return Number(value.replace(/\./gu, "").replace(",", "."));
  if (/^\d{1,3}(?:,\d{3})+\.\d+$/u.test(value)) return Number(value.replace(/,/gu, ""));
  if (/^\d+[.,]\d+$/u.test(value)) return Number(value.replace(",", "."));
  return null;
}

export function parseImportoEuro(value: string): number | null {
  const clean = value.toLowerCase().replace(/€|\beuro\b|\bdi\b/gu, " ").trim();
  const match = /^([\d.,]+)\s*([a-z]*)$/u.exec(clean);
  if (!match) return null;
  const amount = numero(match[1]);
  const factor = match[2] ? MOLTIPLICATORI.find(([pattern]) => pattern.test(match[2]))?.[1] : 1;
  if (amount === null || factor === undefined) return null;
  const euro = Math.round(amount * factor * 100) / 100;
  return euro > 0 && euro <= IMPORTO_MASSIMO ? euro : null;
}

/** Two significant digits from 100 up: the unit costs are averages, more digits would look exact. */
function conteggio(value: number): string {
  if (value < 100) return integer.format(value);
  const power = 10 ** (Math.floor(Math.log10(value)) - 1);
  const rounded = Math.round(value / power) * power;
  return rounded >= 1_000_000 ? inParole(rounded) : integer.format(rounded);
}

function inParole(value: number): string {
  const [size, one, many] = value >= 999_500_000 ? [1e9, "miliardo", "miliardi"] : [1e6, "milione", "milioni"];
  const text = decimal.format(value / size);
  return `${text} ${text === "1" ? one : many}`;
}

export function importoBreve(euro: number): string {
  if (euro < 1_000_000) return `${integer.format(euro)} euro`;
  return euro < 10_000_000 && euro % 1_000_000 !== 0 ? `${integer.format(euro / 1e6)} ${euro < 1_500_000 ? "milione" : "milioni"}` : inParole(euro);
}

export function calcolaEquivalenza(euro: number, voce: SpesaAlternativaVoce): Equivalenza {
  const quante = euro / voce.costo;
  if (quante < 1) {
    const share = Math.min(99, Math.round(quante * 100));
    const female = /^(?:casa|scuola|borsa)\b/iu.test(voce.singolare);
    return { numero: share < 1 ? "meno dell'1%" : `${share}%`, unita: `di ${female ? "una" : "un"} ${voce.singolare}`, intervallo: null, parte: true };
  }
  const testo = conteggio(quante);
  let intervallo: string | null = null;
  if (voce.costoMin !== null && voce.costoMax !== null) {
    const low = conteggio(Math.max(1, euro / voce.costoMax));
    const high = conteggio(euro / voce.costoMin);
    if (low !== high) intervallo = `da ${low} a ${high}, ${voce.natura === "ogni-anno" ? "secondo l'importo" : "secondo il costo"}`;
  }
  return { numero: testo, unita: testo === "1" ? voce.singolare : voce.plurale, intervallo, parte: false };
}
