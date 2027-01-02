import path from "node:path";

import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import { parseBeneficiari, type Beneficiari } from "@/lib/editoria-beneficiari";

export const loadBeneficiari = (): Beneficiari =>
  readCachedJsonSnapshot("editoria-beneficiari", path.join(process.cwd(), "src/data/generated/editoria-beneficiari.json"), 600_000, parseBeneficiari);
