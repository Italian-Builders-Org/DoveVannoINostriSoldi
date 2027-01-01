#!/usr/bin/env node
/**
 * Points of the Comuni named in the 2027 budget orders, on the same drawing as
 * src/data/generated/italy-regions.ts (scripts/maps/generate_italy_regions.mjs).
 * Input: the ISTAT boundary file already served by /comuni/mappa.
 *
 * node --experimental-strip-types scripts/maps/generate_manovra_points.mjs
 */
import { readFile, readdir, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";

import { italyRegionGeometry } from "../../src/data/generated/italy-regions.ts";
import { decodeComuniGeometry } from "../../src/lib/comuni-map/geometry.ts";

const ROOT = new URL("../../", import.meta.url);
const TRANSCRIPTION = new URL("scripts/etl/specs/manovra-2027-odg.transcription.csv", ROOT);
const OUTPUT = new URL("scripts/etl/specs/manovra-2027-odg.punti.csv", ROOT);

/** Web Mercator (0..1, the boundary file) to WGS84 / UTM 32N (the Regions drawing), Krüger series. */
function utm32(mx, my) {
  const lon = (mx * 360 - 180 - 9) * (Math.PI / 180), lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * my)));
  const f = 1 / 298.257223563, n = f / (2 - f), A = (6_378_137 / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
  const alpha = [n / 2 - (2 / 3) * n ** 2 + (5 / 16) * n ** 3, (13 / 48) * n ** 2 - (3 / 5) * n ** 3, (61 / 240) * n ** 3];
  const e = (2 * Math.sqrt(n)) / (1 + n);
  const t = Math.sinh(Math.atanh(Math.sin(lat)) - e * Math.atanh(e * Math.sin(lat)));
  const xi = Math.atan2(t, Math.cos(lon)), eta = Math.atanh(Math.sin(lon) / Math.hypot(1, t));
  const east = eta + alpha.reduce((a, c, j) => a + c * Math.cos(2 * (j + 1) * xi) * Math.sinh(2 * (j + 1) * eta), 0);
  const north = xi + alpha.reduce((a, c, j) => a + c * Math.sin(2 * (j + 1) * xi) * Math.cosh(2 * (j + 1) * eta), 0);
  return [500_000 + 0.9996 * A * east, 0.9996 * A * north];
}

export async function comuniPoints() {
  const folder = new URL("public/mappe/comuni/", ROOT);
  const names = await readdir(folder);
  const read = async (start) => gunzipSync(await readFile(new URL(names.find((n) => n.startsWith(start)), folder)));
  const listing = JSON.parse((await read("elenco-")).toString("utf8"));
  const raw = await read("confini-");
  const geometry = decodeComuniGeometry(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), listing.rows.map((r) => r[2]), listing.rows.map((r) => r[3]));
  const at = (x, y) => utm32(geometry.origin[0] + x * geometry.step, geometry.origin[1] + y * geometry.step);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < geometry.segment.length; i += 2) {
    const [x, y] = at(geometry.segment[i], geometry.segment[i + 1]);
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  // The Regions drawing leaves out Lampedusa: west, east and north are the same in both files, the south is not.
  const drawn = italyRegionGeometry.flatMap((r) => [...r.path.matchAll(/([\d.]+) ([\d.]+)/gu)].map((m) => [Number(m[1]), Number(m[2])]));
  const left = Math.min(...drawn.map((p) => p[0])), top = Math.min(...drawn.map((p) => p[1]));
  const scale = (Math.max(...drawn.map((p) => p[0])) - left) / (x1 - x0);
  const round = (v) => Number(v.toFixed(1));
  return new Map(listing.rows.map((r, i) => {
    const [east, north] = at(geometry.centre[i * 2], geometry.centre[i * 2 + 1]);
    return [r[0], {
      nome: r[1], provincia: listing.provinces[r[2]].sign, regione: listing.regions[r[3]].code,
      x: round(left + (east - x0) * scale), y: round(top + (y1 - north) * scale),
    }];
  }));
}

/** The ISTAT code is the only six-digit field between two commas after the region code. */
export async function usedCodes() {
  const text = await readFile(TRANSCRIPTION, "utf8");
  return [...new Set([...text.matchAll(/,\d{2},(\d{6}),/gu)].map((m) => m[1]))].sort();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const points = await comuniPoints();
  const rows = (await usedCodes()).map((code) => {
    const p = points.get(code);
    if (!p) throw new Error(`Comune ${code} assente dai confini ISTAT`);
    return [code, `"${p.nome.replaceAll('"', '""')}"`, p.provincia, p.regione, p.x, p.y].join(",");
  });
  await writeFile(OUTPUT, `istat,nome,provincia,regione,x,y\n${rows.join("\n")}\n`);
  console.log(`${rows.length} Comuni`);
}
