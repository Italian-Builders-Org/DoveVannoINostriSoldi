import artifactJson from "@/data/generated/mef-swiss-border-municipalities-2024.json";

/**
 * Municipalities within 20 km of the Swiss border (#869), from Annex B of the
 * Italy-Switzerland mutual agreement of 22 December 2023, mapped by the ETL onto
 * the MEF IRPEF 2024 municipal codes. A flag only: in these municipalities part
 * of the residents' income is taxed in Switzerland and stays out of the IRPEF
 * release, so taxpayers and declared income are low against residents. Nothing
 * is estimated. Server-side only: keep the 23 KB list out of client bundles.
 */

export const SWISS_BORDER_DATASET_ID = "mef-swiss-border-municipalities-2024" as const;
const EXPECTED_MUNICIPALITIES = 517;
const EXPECTED_LIST_ROWS = 518;

export type SwissBorderZone = Readonly<{
  istatCode: string;
  cadastralCode: string;
  name: string;
  provinceAbbreviation: string;
  /** Row numbers in Annex B: two for a municipality born from a merger of two listed ones. */
  listNumbers: readonly number[];
}>;

export type SwissBorderSource = Readonly<{
  publisher: string;
  annex: string;
  pageUrl: string;
  url: string;
  sha256: string;
  signedAt: string;
  validFrom: string;
  observedAt: string;
}>;

type Parsed = Readonly<{
  source: SwissBorderSource;
  byIstat: ReadonlyMap<string, SwissBorderZone>;
  byCadastral: ReadonlyMap<string, SwissBorderZone>;
}>;

function fail(message: string): never {
  throw new Error(`Elenco dei Comuni di confine con la Svizzera non valido: ${message}.`);
}

function text(value: unknown, where: string, pattern?: RegExp): string {
  if (typeof value !== "string" || !value || (pattern && !pattern.test(value))) fail(where);
  return value;
}

export function parseSwissBorderMunicipalities(raw: unknown): Parsed {
  if (!raw || typeof raw !== "object") fail("artefatto assente");
  const value = raw as Record<string, unknown>;
  if (value.schemaVersion !== 1 || value.datasetId !== SWISS_BORDER_DATASET_ID) fail("identità");
  const source = (value.source ?? {}) as Record<string, unknown>;
  const parsedSource: SwissBorderSource = {
    publisher: text(source.publisher, "editore"),
    annex: text(source.annex, "allegato", /^Allegato B$/),
    pageUrl: text(source.pageUrl, "pagina", /^https:\/\/www\.finanze\.gov\.it\//),
    url: text(source.url, "URL del PDF", /^https:\/\/www\.finanze\.gov\.it\/.+\.pdf$/),
    sha256: text(source.sha256, "sha256", /^[0-9a-f]{64}$/),
    signedAt: text(source.signedAt, "data di firma", /^\d{4}-\d{2}-\d{2}$/),
    validFrom: text(source.validFrom, "decorrenza", /^\d{4}-\d{2}-\d{2}$/),
    observedAt: text(source.observedAt, "osservazione", /^\d{4}-\d{2}-\d{2}$/),
  };
  const counts = (value.counts ?? {}) as Record<string, unknown>;
  if (counts.listRows !== EXPECTED_LIST_ROWS || counts.irpefMunicipalities !== EXPECTED_MUNICIPALITIES) fail("conteggi");
  if (!Array.isArray(value.municipalities) || value.municipalities.length !== EXPECTED_MUNICIPALITIES) fail("numero di Comuni");

  const byIstat = new Map<string, SwissBorderZone>();
  const byCadastral = new Map<string, SwissBorderZone>();
  const numbers = new Set<number>();
  for (const row of value.municipalities as unknown[]) {
    if (!Array.isArray(row) || row.length !== 5) fail("riga malformata");
    const [istatCode, cadastralCode, name, provinceAbbreviation, listNumbers] = row as unknown[];
    if (!Array.isArray(listNumbers) || !listNumbers.length) fail("numeri di riga");
    for (const number of listNumbers) {
      if (!Number.isInteger(number) || number < 1 || number > EXPECTED_LIST_ROWS || numbers.has(number)) fail("numero di riga");
      numbers.add(number);
    }
    const zone: SwissBorderZone = Object.freeze({
      istatCode: text(istatCode, "codice ISTAT", /^\d{6}$/),
      cadastralCode: text(cadastralCode, "codice catastale", /^[A-Z]\d{3}$/),
      name: text(name, "nome"),
      provinceAbbreviation: text(provinceAbbreviation, "sigla", /^[A-Z]{2}$/),
      listNumbers: Object.freeze([...(listNumbers as number[])]),
    });
    if (byIstat.has(zone.istatCode) || byCadastral.has(zone.cadastralCode)) fail("codice duplicato");
    byIstat.set(zone.istatCode, zone);
    byCadastral.set(zone.cadastralCode, zone);
  }
  if (numbers.size !== EXPECTED_LIST_ROWS) fail("righe dell'allegato mancanti");
  return { source: Object.freeze(parsedSource), byIstat, byCadastral };
}

let parsed: Parsed | null = null;

function load(): Parsed {
  parsed ??= parseSwissBorderMunicipalities(artifactJson);
  return parsed;
}

export function swissBorderZoneByIstatCode(code: string): SwissBorderZone | null {
  return load().byIstat.get(code) ?? null;
}

export function swissBorderZoneByCadastralCode(code: string): SwissBorderZone | null {
  return load().byCadastral.get(code) ?? null;
}

export function swissBorderSource(): SwissBorderSource {
  return load().source;
}
