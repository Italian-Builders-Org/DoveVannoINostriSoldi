import "server-only";

import { join } from "node:path";
import { readJsonSnapshot } from "@/lib/data/read-json-snapshot";
import { assertIndirePnrrAssignmentsSnapshot } from "@/lib/data/indire-pnrr-assignments-contract";

export const indirePnrrAssignmentsSnapshot = assertIndirePnrrAssignmentsSnapshot(
  readJsonSnapshot(join(process.cwd(), "src/data/generated/indire-pnrr-assignments.json"), 2 * 1024 * 1024),
);
