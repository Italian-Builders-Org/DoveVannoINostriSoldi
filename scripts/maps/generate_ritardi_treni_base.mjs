/**
 * Ground of the train map: the Regions (ISTAT boundaries already published
 * with the map of the Comuni, simplified again) and the railway lines drawn by
 * trainstats-dashboard on OpenStreetMap coordinates.
 *
 *   node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs \
 *     scripts/maps/generate_ritardi_treni_base.mjs <clone of trainstats-dashboard> [--regioni]
 *
 * --regioni also rewrites the Region of every station in the reviewed list.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { decodeComuniGeometry, toLngLat } from "../../src/lib/comuni-map/geometry.ts";

const STATIONS = "scripts/etl/specs/ritardi-treni-stazioni.json", OUT = "public/mappe/treni/", MANIFEST = "src/data/generated/ritardi-treni-base.json";
const TOLERANCE = 0.0045;
/** On the cliff: the simplified coast leaves it in the sea. */
const SEASIDE = { Manarola: "07" };
const [clone, flag] = process.argv.slice(2);
if (!clone) throw new Error("Indica la cartella di trainstats-dashboard");

const comuni = JSON.parse(readFileSync("src/data/generated/comuni-map.json", "utf8"));
const listing = JSON.parse(gunzipSync(readFileSync(`public/mappe/comuni/${comuni.listing.file}`)));
const raw = gunzipSync(readFileSync(`public/mappe/comuni/${comuni.geometry.file}`));
const regionOf = listing.rows.map((row) => row[3]);
const shape = decodeComuniGeometry(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), listing.rows.map((row) => row[2]), regionOf);

// Every border between two Regions or towards the sea, as a graph of shared points.
const key = (x, y) => `${x},${y}`, links = new Map(), edges = [];
for (let i = 0; i < shape.segmentKind.length; i += 1) {
  if (shape.segmentKind[i] < 2) continue;
  const [x0, y0, x1, y1] = shape.segment.subarray(i * 4, i * 4 + 4), a = key(x0, y0), b = key(x1, y1);
  if (a === b) continue;
  const sides = [...shape.segmentOwner.subarray(i * 2, i * 2 + 2)].map((owner) => regionOf[owner] ?? -1).sort((p, q) => p - q).join("|");
  const edge = { a, b, sides, used: false };
  edges.push(edge);
  for (const end of [a, b]) links.set(end, [...(links.get(end) ?? []), edge]);
}
const isNode = (point) => { const near = links.get(point); return near.length !== 2 || near[0].sides !== near[1].sides; };
const chains = [];
const walk = (start, first) => {
  const points = [start]; let at = start, edge = first;
  while (edge && !edge.used) { edge.used = true; at = edge.a === at ? edge.b : edge.a; points.push(at); edge = isNode(at) ? null : links.get(at).find((item) => !item.used); }
  chains.push({ sides: first.sides, points: points.map((point) => { const [x, y] = point.split(",").map(Number); return toLngLat(shape, x, y); }) });
};
for (const point of links.keys()) if (isNode(point)) for (const edge of links.get(point)) if (!edge.used) walk(point, edge);
for (const edge of edges) if (!edge.used) walk(edge.a, edge);

function simplify(points, tolerance) {
  const closed = points.length > 3 && points[0][0] === points.at(-1)[0] && points[0][1] === points.at(-1)[1];
  if (closed) { const half = points.length >> 1; return [...simplify(points.slice(0, half + 1), tolerance).slice(0, -1), ...simplify(points.slice(half), tolerance)]; }
  const [ax, ay] = points[0], [bx, by] = points.at(-1), scale = 0.74, dx = (bx - ax) * scale, dy = by - ay, length = Math.hypot(dx, dy) || 1e-12;
  let worst = 0, at = 0;
  for (let i = 1; i < points.length - 1; i += 1) { const off = Math.abs((points[i][0] - ax) * scale * dy - (points[i][1] - ay) * dx) / length; if (off > worst) { worst = off; at = i; } }
  return worst <= tolerance ? [points[0], points.at(-1)] : [...simplify(points.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(points.slice(at), tolerance)];
}
const round = ([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4], same = (p, q) => p[0] === q[0] && p[1] === q[1];
for (const chain of chains) chain.line = simplify(chain.points, TOLERANCE).map(round);

const area = (ring) => ring.reduce((sum, [x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; return sum + x * v - u * y; }, 0) / 2;
const regions = listing.regions.map((region, index) => {
  const open = chains.filter((chain) => chain.sides.split("|").includes(String(index))).map((chain) => chain.line), rings = [];
  while (open.length) {
    const ring = open.pop().slice();
    while (!same(ring[0], ring.at(-1))) {
      const at = open.findIndex((line) => same(line[0], ring.at(-1)) || same(line.at(-1), ring.at(-1)));
      if (at < 0) throw new Error(`${region.name}: confine aperto`);
      const [line] = open.splice(at, 1);
      ring.push(...(same(line[0], ring.at(-1)) ? line : [...line].reverse()).slice(1));
    }
    if (ring.length > 3 && Math.abs(area(ring)) > 0.00012) rings.push(ring);
  }
  const inside = ([x, y], ring) => ring.reduce((odd, [x0, y0], i) => { const [x1, y1] = ring[(i + 1) % ring.length]; return (y0 > y) !== (y1 > y) && x < ((x1 - x0) * (y - y0)) / (y1 - y0) + x0 ? !odd : odd; }, false);
  const holes = rings.filter((ring) => rings.some((other) => other !== ring && inside(ring[0], other)));
  const polygons = rings.filter((ring) => !holes.includes(ring)).map((ring) => [ring, ...holes.filter((hole) => inside(hole[0], ring))]);
  return { code: region.code, name: region.name, polygons };
});

const network = JSON.parse(readFileSync(`${clone}/data/stations/velocita_rete.geojson`, "utf8"));
const lines = network.features.map((feature) => simplify(feature.geometry.coordinates.map(([x, y]) => [x, y]), 0.0008).map(round)).filter((line) => line.length > 1);
const borders = chains.filter((chain) => !chain.sides.startsWith("-1")).map((chain) => chain.line);
const body = gzipSync(JSON.stringify({ regions, borders, lines }), { level: 9 }), sha256 = createHash("sha256").update(body).digest("hex"), file = `fondo-${sha256.slice(0, 12)}.json.gz`;
for (const old of readdirSync(OUT)) if (old.startsWith("fondo-")) rmSync(OUT + old);
writeFileSync(OUT + file, body);
writeFileSync(MANIFEST, `${JSON.stringify({
  schemaVersion: 1, datasetId: "ritardi-treni-base", file, sha256, bytes: body.length, regions: regions.length, lines: lines.length,
  sources: [
    { owner: "ISTAT", title: "Confini delle unità amministrative a fini statistici al 1° gennaio 2026, versione generalizzata", license: "CC BY 4.0", inputSha256: comuni.geometry.sha256 },
    { owner: "DrElegantia, trainstats-dashboard, da OpenStreetMap", title: "Tracciato della rete ferroviaria percorsa dai treni osservati", url: "https://github.com/DrElegantia/trainstats-dashboard", license: "GNU GPL v3 il progetto, ODbL OpenStreetMap", inputSha256: createHash("sha256").update(readFileSync(`${clone}/data/stations/velocita_rete.geojson`)).digest("hex") },
  ],
}, null, 2)}\n`);
console.log({ file, bytes: body.length, regions: regions.length, lines: lines.length });

if (flag === "--regioni") {
  const spec = JSON.parse(readFileSync(STATIONS, "utf8")), p = shape.roofPosition, outside = [];
  const mercator = ([lng, lat]) => { const [ox, oy] = shape.origin; return [((lng + 180) / 360 - ox) / shape.step, ((180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360 - oy) / shape.step]; };
  for (const station of spec.stazioni) {
    if (station.lat === null) { station.regione = null; continue; }
    const [x, y] = mercator([station.lon, station.lat]); let owner = -1;
    for (let i = 0; i < shape.count && owner < 0; i += 1) {
      if (x < shape.box[i * 4] || y < shape.box[i * 4 + 1] || x > shape.box[i * 4 + 2] || y > shape.box[i * 4 + 3]) continue;
      for (const t of triangles(i)) { const [a, b, c] = t.map((k) => [p[k * 2], p[k * 2 + 1]]), s = (u, v) => (x - v[0]) * (u[1] - v[1]) - (u[0] - v[0]) * (y - v[1]), d = [s(a, b), s(b, c), s(c, a)]; if (!(d.some((v) => v < 0) && d.some((v) => v > 0))) { owner = i; break; } }
    }
    station.regione = owner < 0 ? SEASIDE[station.nome] ?? null : listing.regions[regionOf[owner]].code;
    if (!station.regione) outside.push(`${station.nome} ${station.lat} ${station.lon}`);
  }
  writeFileSync(STATIONS, serialise(spec));
  console.log("fuori dai confini:", outside);
}
function triangles(owner) {
  triangles.byOwner ??= (() => { const all = Array.from({ length: shape.count }, () => []); for (let i = 0; i < shape.roofIndex.length; i += 3) all[shape.roofOwner[shape.roofIndex[i]]].push([...shape.roofIndex.subarray(i, i + 3)]); return all; })();
  return triangles.byOwner[owner];
}
/** One station per line: the list is reviewed by hand. */
function serialise({ stazioni, ...rest }) {
  return `${JSON.stringify(rest, null, 2).slice(0, -2)},\n  "stazioni": [\n${stazioni.map((item) => `    ${JSON.stringify(item)}`).join(",\n")}\n  ]\n}\n`;
}
