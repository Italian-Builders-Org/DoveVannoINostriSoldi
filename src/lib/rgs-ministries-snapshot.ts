import "server-only";
import { join } from "node:path";
import { readJsonSnapshot } from "@/lib/data/read-json-snapshot";
import metadataJson from "@/data/generated/rgs-ministries-2025.meta.json";
import {
  validateRgsMinistriesSnapshot,
  type RgsMinistriesData,
  type RgsMinistriesMetadata,
} from "@/lib/data/rgs-ministries-contract";

const validated = validateRgsMinistriesSnapshot(
  readJsonSnapshot(join(process.cwd(), "src/data/generated/rgs-ministries-2025.data.json"), 2 * 1024 * 1024) as RgsMinistriesData,
  metadataJson as RgsMinistriesMetadata,
);

export const rgsMinistriesSnapshot = validated.data;
export const rgsMinistriesMetadata = validated.metadata;
