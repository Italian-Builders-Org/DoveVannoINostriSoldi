import { createHash } from "node:crypto";
import { join } from "node:path";
import { z } from "zod";
import { readJsonSnapshot } from "@/lib/data/read-json-snapshot";
import type { IstatBesSourceLock } from "@/lib/data/istat-source-lock-types";

const sourceLock = readJsonSnapshot(
  join(process.cwd(), "scripts/etl/specs/istat-bes-innovazione-2004-2023.source.json"),
  1024 * 1024,
) as IstatBesSourceLock & {
  source: IstatBesSourceLock["source"] & { dataflowLastUpdate: string; reuseTermsEvidence: string[] };
};

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${canonical(object[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

const digest = (value: unknown) => createHash("sha256").update(canonical(value)).digest("hex");
const locked = <T>(expected: T) => z.custom<T>((value) => canonical(value) === canonical(expected), "Campo diverso dal lock BesT Innovazione");
const SIGNED_INDICATORS = new Set(["11RIC025"]);
const SCALE_FACTOR = 10;

const indicatorUnitLabels = sourceLock.indicators.map((item) => (item.unitLabel as string).toLowerCase());
const besSexes = new Set<string>();
for (const item of sourceLock.indicators) {
  for (const sex of item.sexes as string[]) besSexes.add(sex);
}
if (besSexes.size !== 1) {
  throw new Error("Snapshot BesT Innovazione: public metadata supports a single published sex.");
}
const [besSex] = besSexes;
const nullNote = sourceLock.nullCells.length > 0 ? `${sourceLock.nullCells.length} cella/e n/g` : "nessuna cella n/g";
const signedIndicators = [...SIGNED_INDICATORS].sort().join(", ");

const expectedPublicMetadata = {
  period: [
    `Edizione ${sourceLock.semantics.provenance.publicationEdition} del BES dei territori`,
    `Periodo di riferimento ${sourceLock.semantics.periodo.referencePeriod}`,
    `Dataflow aggiornato ${sourceLock.source.dataflowLastUpdate.slice(0, 10)}; acquisizione ${sourceLock.source.acquisitionDate}`,
  ],
  units: [
    `Unità propria di ciascun indicatore: ${indicatorUnitLabels.join(", ")}`,
    `Valori esposti in decimi (scale factor ${SCALE_FACTOR}); ${signedIndicators} pubblica saldi anche negativi`,
  ],
  coverage:
    `Dati provinciali ISTAT nel dominio ${sourceLock.domain.code} ${sourceLock.domain.label}; solo SEX=${besSex}; ${nullNote}. ${sourceLock.periodNote}`,
  references: sourceLock.source.reuseTermsEvidence.map((url) => ({
    label: url.includes("open-data") ? "ISTAT · Open Data" : "ISTAT · Note legali",
    url,
  })),
};
const observationSchema = z.object({
  indicator: z.string(),
  territory: z.string(),
  sex: z.literal("T"),
  year: z.number().int().min(2004).max(2023),
  valueTenths: z.number().int().nullable(),
  status: z.union([z.literal("n"), z.literal("g")]).nullable(),
}).strict();

const dataSchema = z.object({
  schemaVersion: z.literal(1),
  datasetId: z.literal("istat-bes-innovazione"),
  domain: locked(sourceLock.domain),
  period: locked(sourceLock.period),
  periodNote: locked(sourceLock.periodNote),
  indicators: locked(sourceLock.indicators),
  territories: locked(sourceLock.territories),
  flags: locked(sourceLock.flags),
  caveats: locked(sourceLock.caveats),
  reconciliation: locked(sourceLock.reconciliation),
  scale: z.object({ factor: z.literal(SCALE_FACTOR), note: z.string().min(1) }).strict(),
  observations: z.array(observationSchema).length(sourceLock.observations),
}).strict();

export type IstatBesInnovazioneData = z.infer<typeof dataSchema>;

export function validateIstatBesInnovazioneBundle(data: unknown, metadata: unknown) {
  const { integrity } = sourceLock;
  const normalizedLock = { ...sourceLock, integrity: { ...integrity, sourceLockSha256: "" } };
  if (digest(normalizedLock) !== integrity.sourceLockSha256) {
    throw new Error("Snapshot BesT Innovazione: hash del source lock diverso.");
  }
  const parsed = dataSchema.parse(data);
  const serialized = canonical(parsed);
  if (digest(parsed) !== integrity.dataArtifact.sha256 || Buffer.byteLength(serialized) !== integrity.dataArtifact.bytes) {
    throw new Error("Snapshot BesT Innovazione: hash o dimensione dell'artefatto diversi dal lock.");
  }
  const expectedMetadata = {
    schemaVersion: 1,
    datasetId: "istat-bes-innovazione",
    period: sourceLock.period,
    acquiredAt: sourceLock.source.acquisitionDate,
    source: sourceLock.source,
    semantics: sourceLock.semantics,
    publicMetadata: expectedPublicMetadata,
    integrity,
  };
  if (canonical(metadata) !== canonical(expectedMetadata)) {
    throw new Error("Snapshot BesT Innovazione: metadati diversi da fonte, semantica o integrità dichiarate.");
  }
  const indicators = new Map(parsed.indicators.map((item) => [item.code, item]));
  const territories = new Set(parsed.territories.map((item) => item.code));
  const seen = new Set<string>();
  const nulls: (string | number)[][] = [];
  const coverage = new Map<string, number>();
  for (const row of parsed.observations) {
    const indicator = indicators.get(row.indicator);
    const key = `${row.indicator}/${row.territory}/${row.sex}/${row.year}`;
    if (!indicator || !territories.has(row.territory) || seen.has(key)
      || row.year < indicator.period.from || row.year > indicator.period.to) {
      throw new Error("Snapshot BesT Innovazione: chiave duplicata o dimensione fuori contratto.");
    }
    seen.add(key);
    if ((row.valueTenths === null) !== (row.status === "n" || row.status === "g")) {
      throw new Error("Snapshot BesT Innovazione: null e flag di dato non disponibile incoerenti.");
    }
    if (row.valueTenths !== null && row.valueTenths < 0 && !SIGNED_INDICATORS.has(row.indicator)) {
      throw new Error("Snapshot BesT Innovazione: valore negativo fuori dagli indicatori firmati.");
    }
    if (row.valueTenths === null) nulls.push([row.indicator, row.territory, row.sex, row.year]);
    const slice = `${row.indicator}/${row.sex}/${row.year}`;
    coverage.set(slice, (coverage.get(slice) ?? 0) + 1);
  }
  if (canonical(nulls) !== canonical(sourceLock.nullCells)) {
    throw new Error("Snapshot BesT Innovazione: identità della cella non disponibile diversa.");
  }
  for (const indicator of parsed.indicators) {
    for (const [slice, count] of Object.entries(indicator.coverage)) {
      if (coverage.get(`${indicator.code}/${slice}`) !== count) {
        throw new Error("Snapshot BesT Innovazione: copertura per indicatore, sesso e anno diversa.");
      }
    }
  }
  return { data: parsed, metadata: expectedMetadata };
}
