#!/usr/bin/env node
// Annual State payments by administration and mission, served by /stato while OpenBDAP is down.
//
// Works offline on data already verified and stored: the chapters of the 2025
// account (integrated corpus) summed by administration and mission. The result
// must match, to the cent, the cash payments of each ministry in
// rgs-ministries-2025 and the total read from the live payments series
// (docs/pr-evidence/issue-423), so «pagato» means the same thing in both.
//
//   node scripts/etl/rgs_state_payments_annual.mjs --write | --check

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { gunzipSync } from "node:zlib";

const YEAR = 2025;
const OUTPUT = "src/data/generated/rgs-state-payments-2025.json";
const ROWS_DIR = "src/data/generated/integrated/rows";
const DATASET = "openbdap-capitoli-2024-2026";

const json = (path) => JSON.parse(readFileSync(path, "utf8"));

function cents(value) {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/u.exec(value);
  if (!match) throw new Error(`Pagato non valido: ${value}`);
  return Number(`${match[1]}${match[2]}${(match[3] ?? "").padEnd(2, "0")}`);
}

// The live series writes the codes without leading zeros.
const liveCode = (code) => String(Number(code));

function build() {
  const ministries = json("src/data/generated/rgs-ministries-2025.data.json");
  const { source } = json("src/data/generated/rgs-ministries-2025.meta.json");
  const seriesTotal = json("docs/pr-evidence/issue-423/manifest.json").api.totalsEuro[YEAR];
  const missionCodes = new Map(ministries.ministries.flatMap((item) => item.missions.map((mission) => [mission.label, mission.code])));

  const paid = new Map();
  let rows = 0;
  for (const file of readdirSync(ROWS_DIR).filter((name) => name.startsWith(`${DATASET}.part-`)).sort()) {
    for (const line of gunzipSync(readFileSync(join(ROWS_DIR, file))).toString("utf8").split("\n")) {
      if (!line) continue;
      const { cells } = JSON.parse(line);
      if (cells.fonte !== "rendiconto" || cells.esercizio !== String(YEAR)) continue;
      if (cells.codice_dataset !== source.sourceRecordId) throw new Error(`Rilascio inatteso: ${cells.codice_dataset}`);
      const mission = missionCodes.get(cells.missione);
      if (!mission) throw new Error(`Missione senza codice: ${cells.missione}`);
      const byMission = paid.get(cells.codice_stp) ?? new Map();
      byMission.set(mission, (byMission.get(mission) ?? 0) + cents(cells.pagato));
      paid.set(cells.codice_stp, byMission);
      rows += 1;
    }
  }
  if (rows !== ministries.coverage.sourceRows) throw new Error(`Capitoli letti: ${rows}`);

  const labels = new Map([...missionCodes].map(([label, code]) => [code, label]));
  const administrations = ministries.ministries.map((ministry) => {
    const missions = [...(paid.get(ministry.code) ?? [])]
      .map(([code, paidCents]) => ({ code: liveCode(code), label: labels.get(code), paidCents }))
      .sort((left, right) => right.paidCents - left.paidCents || Number(left.code) - Number(right.code));
    const paidCents = missions.reduce((sum, item) => sum + item.paidCents, 0);
    if (paidCents !== ministry.paymentsCashCsCents) throw new Error(`Pagamenti di cassa diversi: ${ministry.label}`);
    return { code: liveCode(ministry.code), label: ministry.label, paidCents, missions };
  });
  const totalPaidCents = administrations.reduce((sum, item) => sum + item.paidCents, 0);
  if (totalPaidCents !== Math.round(seriesTotal * 100)) throw new Error("Totale diverso dalla serie dei pagamenti OpenBDAP");

  return `${JSON.stringify({
    schemaVersion: 1,
    year: YEAR,
    releaseKind: "consuntivo",
    measure: "Pagato CS: pagamenti in conto competenza più pagamenti in conto residui",
    valueEncoding: "integer_cents",
    source: {
      owner: source.owner,
      productCode: source.sourceRecordId,
      landingUrl: source.landingUrl,
      csvUrl: source.resourceUrl,
      updatedAt: source.updatedAt,
      acquiredAt: new Date(source.acquiredAt).toISOString(),
    },
    chapters: rows,
    totalPaidCents,
    administrations,
  }, null, 1)}\n`;
}

const output = build();
if (process.argv.includes("--write")) writeFileSync(OUTPUT, output);
else if (!process.argv.includes("--check")) throw new Error("Uso: --write oppure --check");
else if (readFileSync(OUTPUT, "utf8") !== output) throw new Error(`${OUTPUT} diverso dai capitoli del rendiconto`);
console.log(`${OUTPUT}: ${Buffer.byteLength(output)} byte`);
