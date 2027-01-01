import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { comuniPoints, usedCodes } = await import("../scripts/maps/generate_manovra_points.mjs");
const { italyRegionGeometry } = await import("../src/data/generated/italy-regions.ts");
const csv = await readFile(new URL("../scripts/etl/specs/manovra-2027-odg.punti.csv", import.meta.url), "utf8");
const rows = csv.trim().split("\n").slice(1).map((line) => line.match(/^(\d{6}),"((?:[^"]|"")*)",([A-Z]{2}),(\d{2}),([\d.]+),([\d.]+)$/u).slice(1));

const rings = new Map(italyRegionGeometry.map((r) => [r.code, r.path.split("Z").filter(Boolean).map((ring) => ring.slice(1).split("L").map((p) => p.split(" ").map(Number)))]));
function inside([x, y], ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}
const distance = (point, ring) => Math.min(...ring.map(([x, y]) => Math.hypot(x - point[0], y - point[1])));

test("every Comune of the orders has the point computed from the ISTAT boundaries", async () => {
  const points = await comuniPoints();
  assert.deepEqual(rows.map((r) => r[0]), await usedCodes());
  for (const [istat, nome, provincia, regione, x, y] of rows) {
    assert.deepEqual(points.get(istat), { nome: nome.replaceAll('""', '"'), provincia, regione, x: Number(x), y: Number(y) }, nome);
  }
});

test("points fall on their own Region of the drawn map", () => {
  // Regression: with the vertical axis reversed, Torino was drawn in the sea south of Liguria.
  const out = rows.filter(([, , , regione, x, y]) => {
    const point = [Number(x), Number(y)], area = rings.get(regione);
    return !area.some((ring) => inside(point, ring)) && Math.min(...area.map((ring) => distance(point, ring))) > 6;
  });
  // The simplified Lazio does not draw its small islands: the point is right, the land is missing.
  assert.deepEqual(out.map((r) => r[1]), ["Ponza", "Ventotene"]);
});
