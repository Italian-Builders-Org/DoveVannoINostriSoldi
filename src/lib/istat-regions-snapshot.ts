import "server-only";
import { join } from "node:path";
import { readJsonSnapshot } from "@/lib/data/read-json-snapshot";
import metadataJson from "@/data/generated/istat-regions-2024.meta.json";
import {
  validateIstatRegionsSnapshot,
  type IstatRegionsData,
  type IstatRegionsMetadata,
} from "@/lib/data/istat-regions-contract";

const validated = validateIstatRegionsSnapshot(
  readJsonSnapshot(join(process.cwd(), "src/data/generated/istat-regions-2024.data.json"), 2 * 1024 * 1024) as IstatRegionsData,
  metadataJson as IstatRegionsMetadata,
);

export const istatRegionsSnapshot = validated.data;
export const istatRegionsMetadata = validated.metadata;
