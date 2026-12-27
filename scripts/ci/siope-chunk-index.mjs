// Which row chunks hold each public body and year of the SIOPE archives.
// Default: rebuild from the committed rows and compare. --write: save the file.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const ROOT = new URL("../../", import.meta.url);
const OUTPUT = new URL("src/data/generated/siope-chunk-index.json", ROOT);
const ROWS = new URL("src/data/generated/integrated/rows/", ROOT);
const DATASETS = ["siope-uscite-asl", "siope-uscite-citta-metropolitane", "siope-uscite-province", "siope-uscite-regioni"];
/** These change from row to row; every other column is constant for a body and year. */
const ROW_COLUMNS = ["month", "managementCode", "managementLabel", "titleCode", "titleLabel", "amountCents"];

export function buildSiopeChunkIndex() {
  const catalog = JSON.parse(readFileSync(new URL("src/data/generated/integrated/catalog.json", ROOT), "utf8"));
  const files = readdirSync(ROWS);
  const datasets = {};
  for (const id of DATASETS) {
    const dataset = catalog.datasets.find((item) => item.id === id);
    const groupColumns = dataset.headers.filter((header) => !ROW_COLUMNS.includes(header));
    const groups = new Map();
    const words = new Set();
    let rows = 0;
    files.filter((name) => name.startsWith(`${id}.part-`)).sort().forEach((name, ordinal) => {
      for (const line of gunzipSync(readFileSync(new URL(name, ROWS))).toString("utf8").split("\n")) {
        if (!line) continue;
        const { cells } = JSON.parse(line);
        rows += 1;
        const values = groupColumns.map((column) => cells[column] ?? null);
        const key = JSON.stringify(values);
        let group = groups.get(key);
        if (!group) groups.set(key, group = { values, chunks: [] });
        if (group.chunks.at(-1) !== ordinal) group.chunks.push(ordinal);
        for (const column of ["managementCode", "managementLabel", "titleCode", "titleLabel"]) if (cells[column]) words.add(cells[column].toLowerCase());
      }
    });
    if (rows !== dataset.publicRows) throw new Error(`${id}: ${rows} righe lette, ${dataset.publicRows} dichiarate.`);
    datasets[id] = { receiptSha256: dataset.receiptSha256, columns: groupColumns, groups: [...groups.values()].map((group) => [group.values, group.chunks]), words: [...words].sort() };
  }
  return `${JSON.stringify({ schemaVersion: 1, datasets })}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const expected = buildSiopeChunkIndex();
  if (process.argv.includes("--write")) writeFileSync(OUTPUT, expected);
  else if (readFileSync(OUTPUT, "utf8") !== expected) throw new Error("Indice SIOPE non allineato: node scripts/ci/siope-chunk-index.mjs --write");
  console.log(`PASS siope-chunk-index: ${Buffer.byteLength(expected)} byte`);
}
