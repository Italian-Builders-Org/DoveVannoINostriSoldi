#!/usr/bin/env node
/**
 * Paths of the European States for /unione-europea, from Natural Earth (public domain) as
 * packaged by world-atlas. The three packages are not dependencies of the site: install them
 * in a scratch folder and pass it.
 *
 *   npm install --prefix /tmp/geo --ignore-scripts world-atlas@2.0.2 d3-geo@3 topojson-client@3 topojson-simplify@3
 *   node scripts/maps/generate_europe_countries.mjs /tmp/geo
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const folder = process.argv[2];
if (!folder) throw new Error("Uso: node scripts/maps/generate_europe_countries.mjs <cartella con i pacchetti>");
const from = createRequire(path.join(path.resolve(folder), "package.json"));
const load = (name) => import(pathToFileURL(from.resolve(name)).href);
const [{ geoAzimuthalEqualArea, geoPath }, { feature }, { presimplify, simplify }] = await Promise.all(["d3-geo", "topojson-client", "topojson-simplify"].map(load));

const WIDTH = 620, HEIGHT = 640;
// ISO numeric code of each State that is, or was, in the Union after 2000.
const STATES = {
  "056": "BE", 100: "BG", 203: "CZ", 208: "DK", 276: "DE", 233: "EE", 372: "IE", 300: "EL", 724: "ES", 250: "FR", 191: "HR", 380: "IT", 196: "CY", 428: "LV",
  440: "LT", 442: "LU", 348: "HU", 470: "MT", 528: "NL", "040": "AT", 616: "PL", 620: "PT", 642: "RO", 705: "SI", 703: "SK", 246: "FI", 752: "SE", 826: "UK",
};
const AROUND = new Set(["008", "020", "070", "112", "438", "492", "498", "499", "504", "012", "788", "578", "674", "688", "756", "792", "804", "807", "643", "434", "818", "760", "422", "376", "268"]);

const raw = await readFile(from.resolve("world-atlas/countries-50m.json"));
const world = JSON.parse(raw);
// Overseas territories and far islands are outside the drawing.
const inside = ([[west, south], [east, north]]) => east > -11.5 && west < 45 && north > 33.5 && south < 72;
const projection = geoAzimuthalEqualArea().rotate([-12, -53]).precision(0.2).clipExtent([[0, 0], [WIDTH, HEIGHT]]);
projection.fitExtent([[6, 6], [WIDTH - 6, HEIGHT - 6]], { type: "MultiPoint", coordinates: [[-10.4, 51.5], [-9.6, 37], [34.7, 35], [31.6, 62.9], [25.8, 71.1], [23.5, 34.8]] });
const draw = geoPath(projection).digits(1);

const topology = simplify(presimplify(world), 0.009);
const { geoBounds } = await load("d3-geo");
const shape = (geometry) => {
  const { geometry: own } = feature(topology, geometry);
  const parts = (own.type === "Polygon" ? [own.coordinates] : own.coordinates).filter((part) => part[0].length > 3 && inside(geoBounds({ type: "Polygon", coordinates: part })));
  return parts.length ? { type: "MultiPolygon", coordinates: parts.map((part) => [part[0]]) } : null;
};
const states = [], around = [];
for (const geometry of world.objects.countries.geometries) {
  const id = STATES[geometry.id];
  if (!id && !AROUND.has(geometry.id) && geometry.properties.name !== "Kosovo") continue;
  const own = shape(topology.objects.countries.geometries.find((g) => g === geometry || (g.id === geometry.id && g.properties.name === geometry.properties.name)));
  if (!own) { if (id) throw new Error(`${id}: nessun poligono`); continue; }
  const drawn = draw(own);
  if (!drawn) continue;
  if (id) {
    // The label and the marker of the small States sit on the largest part.
    const main = own.coordinates.map((part) => ({ type: "Polygon", coordinates: part })).sort((a, b) => draw.area(b) - draw.area(a))[0];
    const [x, y] = draw.centroid(main);
    states.push({ id, x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), path: drawn });
  } else around.push(drawn);
}
const wanted = Object.values(STATES);
if (states.length !== wanted.length) throw new Error(`Paesi mancanti: ${wanted.filter((id) => !states.some((s) => s.id === id))}`);
states.sort((a, b) => a.id.localeCompare(b.id));

await writeFile("src/data/generated/europe-countries.ts", `/**
 * Generated from Natural Earth 1:50m (public domain), world-atlas 2.0.2. Do not edit by hand.
 * Source SHA-256: ${createHash("sha256").update(raw).digest("hex")}
 * Generator: scripts/maps/generate_europe_countries.mjs
 */

export const EUROPE_VIEWBOX = "0 0 ${WIDTH} ${HEIGHT}";

export const europeCountries = [
${states.map((s) => `  { id: "${s.id}", x: ${s.x}, y: ${s.y}, path: "${s.path}" },`).join("\n")}
] as const;

export const europeAround = "${around.join("")}";
`);
console.log(`${states.length} Paesi, ${states.reduce((t, s) => t + s.path.length, 0)} caratteri; intorno ${around.join("").length}`);
