import path from "node:path";

import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import { parseEditoria, type Editoria } from "@/lib/manovra-editoria";

export const loadEditoria = (): Editoria =>
  readCachedJsonSnapshot("manovra-2027-editoria", path.join(process.cwd(), "src/data/generated/manovra-2027-editoria.json"), 200_000, parseEditoria);
