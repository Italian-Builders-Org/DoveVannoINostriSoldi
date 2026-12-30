// Updates the version of the English dictionaries after an edit to public/i18n/en/*.json.
// Browsers keep the files for a year: without a new version they would go on reading the old ones.
//   node scripts/i18n/version.mjs
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const hash = createHash("sha256");
for (const file of readdirSync("public/i18n/en").sort()) hash.update(file).update(readFileSync(`public/i18n/en/${file}`, "utf8"));
writeFileSync("src/lib/i18n/manifest.ts", `// Written by scripts/i18n/version.mjs: do not edit by hand.
export const DICTIONARY_VERSION = "${hash.digest("hex").slice(0, 12)}";
`);
