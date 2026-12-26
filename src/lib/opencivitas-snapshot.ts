import { join } from "node:path";
import { readJsonSnapshot } from "@/lib/data/read-json-snapshot";
import {
  assertOpenCivitasSnapshot,
  type OpenCivitasSnapshot,
} from "@/lib/data/opencivitas-contract";

export const openCivitasSnapshot: OpenCivitasSnapshot =
  assertOpenCivitasSnapshot(
    readJsonSnapshot(join(process.cwd(), "src/data/generated/opencivitas-2022.json"), 2 * 1024 * 1024),
  );
