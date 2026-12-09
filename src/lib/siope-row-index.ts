import "server-only";

import { z } from "zod";
import artifact from "../data/generated/siope-nonmunicipal-row-index.json" with { type: "json" };
import {
  integratedRowChunkCount,
  integratedRowChunkName,
  type IntegratedDatasetCatalogEntry,
  type IntegratedDatasetProof,
} from "@/lib/integrated-source-contract";

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);
const rowNumberSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const rangeSchema = z.object({
  year: z.string().regex(/^\d{4}$/),
  first: rowNumberSchema,
  last: rowNumberSchema,
}).strict();
const entitySchema = z.object({
  codiceIpa: z.string(),
  taxCode: z.string(),
  entityName: z.string(),
  region: z.string(),
  ranges: z.array(rangeSchema).min(1),
}).strict();
const datasetIndexSchema = z.object({
  publicRows: rowNumberSchema,
  receiptSha256: sha256Schema,
  chunkSha256: z.array(sha256Schema).min(1),
  entities: z.array(entitySchema),
}).strict();
const artifactSchema = z.object({
  schemaVersion: z.literal(1),
  datasets: z.record(datasetIdSchema(), datasetIndexSchema),
}).strict();

function datasetIdSchema() {
  return z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
}

export type SiopeRowRange = z.infer<typeof rangeSchema>;
export type SiopeRowIndexDataset = z.infer<typeof datasetIndexSchema>;

const parsedArtifact = artifactSchema.parse(artifact);

/** Proof-bound derived positions; the artifact only narrows which verified chunks are read. */
export function getSiopeRowIndex(
  dataset: IntegratedDatasetCatalogEntry,
  proof: IntegratedDatasetProof,
): SiopeRowIndexDataset | null {
  const index = parsedArtifact.datasets[dataset.id];
  if (!index) return null;
  if (index.receiptSha256 !== dataset.receiptSha256 || index.publicRows !== dataset.publicRows) {
    throw new Error(`Indice righe SIOPE non allineato al catalogo per ${dataset.id}.`);
  }
  const chunkCount = integratedRowChunkCount(dataset.publicRows);
  if (index.chunkSha256.length !== chunkCount) {
    throw new Error(`Indice righe SIOPE con chunk errati per ${dataset.id}.`);
  }
  for (let ordinal = 0; ordinal < chunkCount; ordinal += 1) {
    const key = `src/data/generated/integrated/rows/${integratedRowChunkName(dataset.id, ordinal)}`;
    if (proof.artifactSha256[key] !== index.chunkSha256[ordinal]) {
      throw new Error(`Indice righe SIOPE divergente dalla prova per ${dataset.id}.`);
    }
  }
  const allRanges = index.entities.flatMap((entity) => entity.ranges)
    .sort((left, right) => left.first - right.first);
  let coveredRows = 0;
  let expectedFirst = 1;
  for (const range of allRanges) {
    if (
      range.first > range.last ||
      range.first !== expectedFirst ||
      range.last > dataset.publicRows
    ) {
      throw new Error(`Intervalli indice SIOPE non canonici per ${dataset.id}.`);
    }
    coveredRows += range.last - range.first + 1;
    expectedFirst = range.last + 1;
  }
  if (coveredRows !== dataset.publicRows || expectedFirst !== dataset.publicRows + 1) {
    throw new Error(`Copertura indice righe SIOPE incompleta per ${dataset.id}.`);
  }
  return index;
}
