/**
 * Per-capita view of the 2027 budget pages: an amount divided by the residents of the same
 * area (Comune, Region or Italy, scripts/etl/manovra_popolazione.py). It is an average for
 * comparing places of different size, never what a person receives. An area without residents
 * in the snapshot gives null, not zero.
 */

export type Popolazione = Readonly<{
  anno: number;
  fonte: Readonly<{ label: string; url: string; sha256: string }>;
  italia: number;
  regioni: Readonly<Record<string, number>>;
  comuni: Readonly<Record<string, number>>;
}>;

/** Below this many residents a single contribution is enough for a high average. */
export const COMUNE_PICCOLO = 1000;

/** Classes of the map filter: from `min` residents, up to but not including `max`. */
export const CLASSI = [
  { id: "1", label: "Meno di 1.000", min: 0, max: 1000 },
  { id: "2", label: "Da 1.000 a 5.000", min: 1000, max: 5000 },
  { id: "3", label: "Da 5.000 a 20.000", min: 5000, max: 20_000 },
  { id: "4", label: "Da 20.000 a 100.000", min: 20_000, max: 100_000 },
  { id: "5", label: "Da 100.000 in su", min: 100_000, max: Infinity },
] as const;

function fail(reason: string): never {
  throw new Error(`popolazione della manovra 2027: ${reason}`);
}

export function parsePopolazione(value: unknown): Popolazione {
  const data = value as Popolazione & { schemaVersion: number; datasetId: string };
  if (!data || data.schemaVersion !== 1 || data.datasetId !== "manovra-2027-popolazione") fail("schema non riconosciuto");
  if (!Number.isInteger(data.anno) || data.anno < 2020 || data.anno > 2100) fail("anno non valido");
  if (!/^https:\/\/[^/]+\.istat\.it\//u.test(data.fonte?.url ?? "")) fail("fonte non riconosciuta");
  const regions = Object.values(data.regioni ?? {}), comuni = Object.entries(data.comuni ?? {});
  if (regions.length !== 20 || !comuni.length) fail("aree mancanti");
  if (comuni.some(([code]) => !/^\d{6}$/u.test(code))) fail("codice ISTAT non valido");
  if ([data.italia, ...regions, ...comuni.map(([, n]) => n)].some((n) => !Number.isSafeInteger(n) || n <= 0)) fail("residenti non validi");
  if (regions.reduce((a, n) => a + n, 0) !== data.italia) fail("Regioni e Italia diverse");
  return data;
}

export const perAbitante = (euro: number, abitanti: number | undefined): number | null => (abitanti ? euro / abitanti : null);

const N2 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
/** «27,91 €». Under one cent it says so: «0,00 €» would read as nothing. */
export const euroAbitante = (value: number): string => (value === 0 ? "0 €" : value < 0.01 ? "meno di 1 cent" : `${N2.format(value)} €`);

/** One amount of a cost: `da` and `a` are its years, null where the act leaves them open. */
export type Voce = Readonly<{ euro: number; da: number | null; a: number | null; quando: string }>;
export type Spesa = Readonly<{ tetto: boolean; voci: readonly Voce[] }>;

const AMOUNT = /^(\d{1,3}(?:\.\d{3})*|\d+)(,\d+)?( mln| €)? (nel (\d{4})|l’anno(?:, (\d{4})-(\d{4})| dal (\d{4}))?)/u;

/**
 * Reads the cost of a bonus as the page prints it («45,1 mln nel 2027, 90,1 nel 2028»). The
 * whole text must be understood: one unknown word and there is no figure, rather than a
 * figure on part of the cost. An amount without its unit takes the one before it.
 */
export function spesaVoci(text: string | null): Spesa | null {
  if (!text) return null;
  const tetto = text.startsWith("tetto di ");
  let rest = tetto ? text.slice(9) : text;
  let unit: string | undefined;
  const voci: Voce[] = [];
  while (rest) {
    const m = AMOUNT.exec(rest);
    unit = m?.[3] ?? unit;
    if (!m || !unit) return null;
    const value = Number(`${m[1].replaceAll(".", "")}${(m[2] ?? "").replace(",", ".")}`);
    voci.push({
      euro: unit === " mln" ? Math.round(value * 1e6) : value,
      da: m[5] || m[6] || m[8] ? Number(m[5] ?? m[6] ?? m[8]) : null,
      a: m[5] || m[7] ? Number(m[5] ?? m[7]) : null,
      quando: m[4],
    });
    rest = rest.slice(m[0].length);
    if (!rest) break;
    const separator = /^(?:, | e )(?=\d)/u.exec(rest);
    if (!separator) return null;
    rest = rest.slice(separator[0].length);
  }
  return { tetto, voci };
}

/** The cost of one year in euro, or null when the act gives none for it. */
export function spesaNel(spesa: Spesa | null, anno: number): number | null {
  const rows = spesa?.voci.filter((v) => (v.da === null || v.da <= anno) && (v.a === null || v.a >= anno)) ?? [];
  return rows.length ? rows.reduce((a, v) => a + v.euro, 0) : null;
}

export function spesaPerAbitante(text: string | null, abitanti: number): string | null {
  const spesa = spesaVoci(text);
  return spesa && `${spesa.tetto ? "tetto di " : ""}${spesa.voci.map((v) => `${euroAbitante(v.euro / abitanti)} ${v.quando}`).join(", ")}`;
}
