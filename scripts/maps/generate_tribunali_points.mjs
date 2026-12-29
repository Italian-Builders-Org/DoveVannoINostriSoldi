#!/usr/bin/env node
/**
 * Seats of the 140 tribunals and 29 courts of appeal on the same drawing as
 * src/data/generated/italy-regions.ts. Court names and seats only: no figures.
 * A court named after its Comune is matched by name; the others are listed by hand.
 *
 * node --experimental-strip-types scripts/maps/generate_tribunali_points.mjs
 */
import { readFile, writeFile } from "node:fs/promises";

import { comuniPoints } from "./generate_manovra_points.mjs";

const ROOT = new URL("../../", import.meta.url);
// The first column is the list of courts, kept by hand; the script fills the others.
const FILE = new URL("scripts/etl/specs/tribunali.punti.csv", ROOT);
/** Court name -> Comune of the seat, where the two differ. */
const SEATS = { "Napoli Nord": "Aversa", "Reggio Emilia": "Reggio nell'Emilia", "Reggio Calabria": "Reggio di Calabria", Bolzano: "Bolzano/Bozen" };
const plain = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[’']/gu, "'").toLowerCase();

const byName = new Map();
for (const [istat, point] of await comuniPoints()) {
  const key = plain(point.nome);
  if (byName.has(key)) byName.set(key, null); // Two Comuni with one name: never guess.
  else byName.set(key, { istat, ...point });
}
const names = (await readFile(FILE, "utf8")).split("\n").slice(1).filter(Boolean).map((line) => line.split(",")[0]);
const rows = names.map((name) => {
  const seat = byName.get(plain(SEATS[name] ?? name));
  if (!seat) throw new Error(`${name}: sede non trovata tra i Comuni ISTAT`);
  return [name, seat.istat, seat.regione, seat.x, seat.y].join(",");
});
await writeFile(FILE, `sede,istat,regione,x,y\n${rows.join("\n")}\n`);
console.log(`${rows.length} sedi`);
