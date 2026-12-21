import type { SsnCceValues } from "@/lib/data/ssn-cce-contract";
import type { querySsnCce } from "@/lib/ssn-cce-snapshot";
import type { SsnNationalHistory } from "@/lib/ssn-national-history";
import type { IstatCofogQueryResult } from "@/lib/istat-cofog-snapshot";
import type { EurostatCofogQueryResult } from "@/lib/eurostat-cofog-snapshot";

/** Convert only validated integer cents, without floating-point rounding. */
export function centsToEuroEvidence(value: unknown): string {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new Error("Invalid monetary evidence");
  const cents = BigInt(value);
  const absolute = cents < BigInt(0) ? -cents : cents;
  return `${cents < BigInt(0) ? "-" : ""}${absolute / BigInt(100)}.${String(absolute % BigInt(100)).padStart(2, "0")}`;
}

export const EURO_EVIDENCE_NOTE = "Gli importi nei campi *Euros sono già in euro: stringhe decimali esatte, con due cifre dopo il punto. Non convertirli nuovamente da centesimi o milioni. Le note sulla scala originale descrivono soltanto la fonte. Cita gli importi arrotondati e leggibili, tutte le cifre solo se richieste; per esprimerli in miliardi dividi gli euro per 1.000.000.000. Misure, copertura e provenienza restano quelle della fonte.";

// Explicit field names: counts, dates, percentages and identifiers are never scaled.
const EURO_FIELDS: Readonly<Record<string, string>> = {
  amountCents: "amountEuros",
  knownAmountCents: "knownAmountEuros",
  toleranceCents: "toleranceEuros",
  maxGapCents: "maxGapEuros",
};

/** Used only on dataset sections whose monetary fields follow this contract. */
export function projectCentFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(projectCentFields);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => {
    const euroField = Object.hasOwn(EURO_FIELDS, key) ? EURO_FIELDS[key] : undefined;
    return euroField ? [euroField, centsToEuroEvidence(entry)] : [key, projectCentFields(entry)];
  }));
}

/** Integer scales declared in a field name, with the name and unit people read. */
const SCALED_FIELDS = [
  { name: /Cents(?=$|[A-Z])/u, as: "Euros", divisor: 100, unit: "euro" },
  { name: /BasisPoints(?=$|[A-Z])/u, as: "Percent", divisor: 100, unit: "percento" },
  { name: /Hundredths(?=$|[A-Z])/u, as: "", divisor: 100 },
  { name: /Tenths(?=$|[A-Z])/u, as: "", divisor: 10 },
  { name: /Milli(?=$|[A-Z])/u, as: "", divisor: 1_000 },
  { name: /Millionths(?=$|[A-Z])/u, as: "", divisor: 1_000_000 },
] as const;
type Scale = (typeof SCALED_FIELDS)[number];

function scaledValue(value: unknown, scale: Scale): unknown {
  if (typeof value === "number") return value / scale.divisor;
  // A unit description beside the numbers: it must describe the converted value.
  if (typeof value === "string") return "unit" in scale ? scale.unit : "valore già convertito";
  if (Array.isArray(value)) return value.map((entry) => scaledValue(entry, scale));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key.replace(scale.name, scale.as), scaledValue(entry, scale)]));
  return value;
}

const FIELD_IN_TEXT = /\b[a-z][A-Za-z]*(?:Cents|BasisPoints|Hundredths|Tenths|Milli|Millionths)(?:[A-Z][A-Za-z]*)?\b/gu;
const readableField = (name: string) => SCALED_FIELDS.reduce((text, scale) => text.replace(scale.name, scale.as), name);

/**
 * Datasets declare their integer scale in the field name (cents, basis points, hundredths…): the name is
 * the unit, so one rule holds for all of them. Left to the model, 1,887 basis points became «1.9%».
 * Counts and codes have no such name and stay untouched; null stays null and zero stays zero.
 */
export function scaledFieldsAsRead(value: unknown, key = ""): unknown {
  if (typeof value === "string") {
    const text = value.replace(FIELD_IN_TEXT, readableField);
    return /unit/iu.test(key) ? text.replace(/centesimi(?: interi)?(?: di euro)?/giu, "euro") : text;
  }
  if (Array.isArray(value)) return value.map((entry) => scaledFieldsAsRead(entry, key));
  if (!value || typeof value !== "object") return value;
  const source = value as Record<string, unknown>;
  return Object.fromEntries(Object.entries(source).map(([name, entry]) => {
    const scale = SCALED_FIELDS.find((field) => field.name.test(name));
    if (!scale) return [name, scaledFieldsAsRead(entry, name)];
    const readable = name.replace(scale.name, scale.as);
    // Never overwrite a field the dataset already offers under the readable name.
    return Object.hasOwn(source, readable) ? [name, entry] : [readable, scaledValue(entry, scale)];
  }));
}

/** Declared totals (never rows of a list) divided by a population, in whole euros above 100 and cents below. */
export function eurosPerPerson(data: unknown, population: number): Record<string, number> {
  const result: Record<string, number> = {};
  if (!(population > 0)) return result;
  const visit = (value: unknown, path: string) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    for (const [key, entry] of Object.entries(value)) {
      const at = path ? `${path}.${key}` : key;
      const amount = /Euros$/u.test(key) && (typeof entry === "number" || (typeof entry === "string" && /^-?\d+(?:\.\d+)?$/u.test(entry))) ? Number(entry) : null;
      if (amount === null) visit(entry, at);
      else if (Number.isFinite(amount)) { const each = amount / population; result[at] = Math.abs(each) >= 100 ? Math.round(each) : Math.round(each * 100) / 100; }
    }
  };
  visit(data, "");
  return result;
}

function ssnValues(values: SsnCceValues, missing?: Partial<Record<keyof SsnCceValues, number>>) {
  return Object.fromEntries(Object.entries(values).map(([metric, cents]) => [
    metric,
    missing?.[metric as keyof SsnCceValues] === 1 ? null : centsToEuroEvidence(cents),
  ]));
}

export function projectSsnEvidence(data: ReturnType<typeof querySsnCce>) {
  const { values, ...aggregate } = data.selectedAggregate;
  const { values: nationalValues, ...national } = data.national;
  return {
    ...data,
    selectedAggregate: { ...aggregate, valuesEuros: values === null ? null : ssnValues(values) },
    national: { ...national, valuesEuros: ssnValues(nationalValues) },
    regions: data.regions.map(({ values, ...region }) => ({ ...region, valuesEuros: ssnValues(values) })),
    entities: data.entities.map(({ values, ...entity }) => ({ ...entity, valuesEuros: ssnValues(values, entity.missing) })),
    methodology: { ...data.methodology, amountUnit: "EUR; valori decimali esatti in valuesEuros" },
    chatProjection: {
      monetaryUnit: "EUR",
      caveat: `${EURO_EVIDENCE_NOTE} valuesEuros null indica un dato mancante, anche quando l’artefatto originale usa zero con missing=1. selectedAggregate identifica il livello richiesto; national resta nazionale anche con filtri. Non sommare totale nazionale, regioni ed enti.`,
    },
  };
}

export function projectSsnHistoryEvidence(data: SsnNationalHistory) {
  return {
    ...data,
    years: data.years.map(({ values, ...year }) => ({ ...year, valuesEuros: ssnValues(values) })),
    chatProjection: { monetaryUnit: "EUR", caveat: EURO_EVIDENCE_NOTE },
  };
}

export function projectIstatCofogEvidence(data: IstatCofogQueryResult) {
  return {
    ...data,
    measure: { ...data.measure, unit: "EUR" },
    observations: projectCentFields(data.observations),
    reconciliation: projectCentFields(data.reconciliation),
    chatProjection: { monetaryUnit: "EUR", caveat: EURO_EVIDENCE_NOTE },
  };
}

export function projectEurostatCofogEvidence(data: EurostatCofogQueryResult) {
  return {
    ...data,
    units: { amountEuros: "EUR", shareOfGdpPercent: "percentuale di PIL" },
    observations: data.observations.map(({ amountCents, shareOfGdpHundredths, ...observation }) => ({
      ...observation,
      amountEuros: centsToEuroEvidence(amountCents),
      shareOfGdpPercent: centsToEuroEvidence(shareOfGdpHundredths),
    })),
    reconciliation: projectCentFields(data.reconciliation),
    chatProjection: { monetaryUnit: "EUR", caveat: `${EURO_EVIDENCE_NOTE} shareOfGdpPercent è già una percentuale (6.60 significa 6,60%).` },
  };
}
