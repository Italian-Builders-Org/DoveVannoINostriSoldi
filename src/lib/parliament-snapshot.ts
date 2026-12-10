import { join } from "node:path";
import { readJsonSnapshot } from "@/lib/data/read-json-snapshot";
import {
  assertParliamentSnapshot,
  type ParliamentSnapshot,
} from "@/lib/data/parliament-contract";

export const parliamentSnapshot: ParliamentSnapshot = assertParliamentSnapshot(
  readJsonSnapshot(join(process.cwd(), "src/data/generated/parliament-overview.json"), 2 * 1024 * 1024),
);
