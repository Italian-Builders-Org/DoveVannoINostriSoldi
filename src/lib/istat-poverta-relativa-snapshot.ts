import "server-only";

import { join } from "node:path";
import { readJsonSnapshot } from "@/lib/data/read-json-snapshot";
import metadataArtifact from "@/data/generated/istat-poverta-relativa-2014-2024.meta.json";
import {
  validateIstatPovertaRelativaBundle,
  type IstatPovertaData,
  type IstatPovertaMetadata,
} from "@/lib/data/istat-poverta-contract";
import { createPovertaQuery } from "@/lib/istat-poverta-query";

const dataArtifact = readJsonSnapshot(
  join(process.cwd(), "src/data/generated/istat-poverta-relativa-2014-2024.data.json"),
  2 * 1024 * 1024,
);
const validated = validateIstatPovertaRelativaBundle(dataArtifact, metadataArtifact);

export const istatPovertaRelativaData: IstatPovertaData = validated.data;
export const istatPovertaRelativaMetadata: IstatPovertaMetadata = validated.metadata;

export const queryIstatPovertaRelativa = createPovertaQuery(
  istatPovertaRelativaData,
  istatPovertaRelativaMetadata,
);
