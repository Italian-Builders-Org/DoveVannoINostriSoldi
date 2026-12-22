#!/usr/bin/env node
/**
 * Geometry of the national Comuni map, from the ISTAT boundaries at 1 January 2026.
 *
 * The source stores every shared border twice. Here each border becomes one arc
 * used by both neighbours, simplified once: two Comuni can never drift apart or
 * overlap after the simplification. Comuni merged after the release date are
 * joined by dropping the border between them.
 *
 * Output: a compact binary (public) and a small JSON with units and digests.
 * Layout, little endian after the magic "DVNSCOM1":
 *   u32 arcs, u32 comuni, f64 originX, f64 originY, f64 step   (Web Mercator units, 0..1)
 *   per arc: varint points, then zigzag varint deltas x,y from the previous point of the file
 *   per Comune: varint polygons; per polygon: varint rings; per ring: varint arcs, then
 *   varint (arc << 1 | reversed). The first ring of a polygon is the outer one.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const SOURCE = {
  owner: "ISTAT", title: "Confini delle unità amministrative a fini statistici al 1° gennaio 2026, versione generalizzata",
  url: "https://www.istat.it/storage/cartografia/confini_amministrativi/generalizzati/2026/Limiti01012026_g.zip",
  sha256: "b011a590656c3a3ebc297fba80726a376aa843b6f164641cf6a4a990021a81d6", license: "CC BY 4.0",
};
/** Largest distance, in metres, between a published border and its simplified arc. */
const TOLERANCE = 110;
/** Islets below this area (m²) are dropped, unless they are the only land of a Comune. */
const MINIMUM_ISLET = 60_000;
const STEP = 1 / 2 ** 24; // about 2.4 m at the equator, 1.7 m in Italy

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const archive = process.argv[2];
if (!archive) throw new Error("Uso: node scripts/maps/generate_comuni_map.mjs <Limiti01012026_g.zip>");
const zip = readFileSync(archive);
const sha = (data) => createHash("sha256").update(data).digest("hex");
if (sha(zip) !== SOURCE.sha256) throw new Error("Confini ISTAT: SHA-256 divergente");
const member = (name) => execFileSync("unzip", ["-p", archive, `*${name}`], { maxBuffer: 64 * 1024 * 1024 });

function parseDbf(buffer) {
  const count = buffer.readUInt32LE(4), header = buffer.readUInt16LE(8), length = buffer.readUInt16LE(10), fields = [];
  for (let at = 32; buffer[at] !== 0x0d; at += 32) {
    fields.push([buffer.subarray(at, at + 11).toString("latin1").replace(/\0.*$/su, ""), buffer[at + 16]]);
  }
  return Array.from({ length: count }, (_, row) => {
    let at = header + row * length + 1;
    return Object.fromEntries(fields.map(([name, size]) => [name, buffer.subarray(at, (at += size)).toString("utf8").trim()]));
  });
}

function parseShapes(buffer) {
  const shapes = [];
  for (let at = 100; at + 8 <= buffer.length;) {
    const bytes = buffer.readUInt32BE(at + 4) * 2, start = at + 8;
    if (buffer.readUInt32LE(start) !== 5) throw new Error("Shapefile: geometria inattesa");
    const parts = buffer.readUInt32LE(start + 36), points = buffer.readUInt32LE(start + 40), base = start + 44 + parts * 4;
    const starts = Array.from({ length: parts }, (_, i) => buffer.readUInt32LE(start + 44 + i * 4));
    shapes.push(starts.map((from, i) => {
      const ring = [];
      for (let p = from; p < (starts[i + 1] ?? points); p += 1) ring.push([buffer.readDoubleLE(base + p * 16), buffer.readDoubleLE(base + p * 16 + 8)]);
      return ring;
    }));
    at = start + bytes;
  }
  return shapes;
}

/** WGS84 / UTM 32N to longitude and latitude (Krüger series, sub-millimetre). */
function unproject([easting, northing]) {
  const a = 6378137, f = 1 / 298.257223563, n = f / (2 - f), k = 0.9996;
  const A = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
  const beta = [n / 2 - (2 / 3) * n ** 2 + (37 / 96) * n ** 3, n ** 2 / 48 + n ** 3 / 15, (17 / 480) * n ** 3];
  const delta = [2 * n - (2 / 3) * n ** 2 - 2 * n ** 3, (7 / 3) * n ** 2 - (8 / 5) * n ** 3, (56 / 15) * n ** 3];
  const xi = northing / (k * A), eta = (easting - 500_000) / (k * A);
  let xi1 = xi, eta1 = eta;
  beta.forEach((b, i) => { const j = 2 * (i + 1); xi1 -= b * Math.sin(j * xi) * Math.cosh(j * eta); eta1 -= b * Math.cos(j * xi) * Math.sinh(j * eta); });
  const chi = Math.asin(Math.sin(xi1) / Math.cosh(eta1));
  const lat = chi + delta.reduce((sum, d, i) => sum + d * Math.sin(2 * (i + 1) * chi), 0);
  return [9 + (Math.atan2(Math.sinh(eta1), Math.cos(xi1)) * 180) / Math.PI, (lat * 180) / Math.PI];
}
const mercator = ([lon, lat]) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return [lon / 360 + 0.5, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
};

function area(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) { const p = ring[i], q = ring[(i + 1) % ring.length]; sum += p[0] * q[1] - q[0] * p[1]; }
  return sum / 2;
}

function simplify(points, tolerance) {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length); keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop(), [ax, ay] = points[from], dx = points[to][0] - ax, dy = points[to][1] - ay, long = dx * dx + dy * dy;
    let worst = -1, at = -1;
    for (let i = from + 1; i < to; i += 1) {
      const px = points[i][0] - ax, py = points[i][1] - ay, t = long ? Math.max(0, Math.min(1, (px * dx + py * dy) / long)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > worst) { worst = d; at = i; }
    }
    if (worst > tolerance) { keep[at] = 1; stack.push([from, at], [at, to]); }
  }
  return points.filter((_, i) => keep[i]);
}

// ── the Comuni in force today ─────────────────────────────────────────────
const geography = JSON.parse(readFileSync(path.join(root, "src/data/generated/istat-municipality-geography.json"), "utf8"));
const column = (name) => geography.columns.indexOf(name);
const release = (year) => new Map(geography.years.find((item) => item.year === year).rows.map((row) => [row[column("istatCode")], row]));
const today = release(2026), before = release(2025);
const codes = [...today.keys()].sort();
const shapeRows = parseDbf(member("Com01012026_g_WGS84.dbf")), shapes = parseShapes(member("Com01012026_g_WGS84.shp"));
if (shapeRows.length !== shapes.length) throw new Error("Shapefile e attributi divergenti");
const drawn = new Set(shapeRows.map((row) => row.PRO_COM_T));
const gone = shapeRows.filter((row) => !today.has(row.PRO_COM_T)), created = codes.filter((code) => !drawn.has(code));
/** Former Comune -> the one that contains it now, found by exact surface: the parts must add up. */
const successor = new Map();
const surface = (map, code) => map.get(code)?.[column("surfaceSquareMetres")];
for (const province of new Set(gone.map((row) => row.PRO_COM_T.slice(0, 3)))) {
  const lost = gone.filter((row) => row.PRO_COM_T.startsWith(province)).map((row) => row.PRO_COM_T);
  const lostArea = lost.reduce((sum, code) => sum + surface(before, code), 0);
  const target = codes.filter((code) => code.startsWith(province)
    && Math.abs(surface(today, code) - (created.includes(code) ? 0 : surface(before, code)) - lostArea) <= 20_000);
  if (target.length !== 1) throw new Error(`Fusione non riconosciuta: ${lost.join(", ")} -> ${target.join(", ") || "nessuno"}`);
  lost.forEach((code) => successor.set(code, target[0]));
}
const position = new Map(codes.map((code, i) => [code, i]));

// ── shared borders ────────────────────────────────────────────────────────
const ids = new Map(), vertices = [];
const vertex = (point) => {
  const key = `${Math.round(point[0] * 10)},${Math.round(point[1] * 10)}`;
  let id = ids.get(key);
  if (id === undefined) { id = vertices.length; ids.set(key, id); vertices.push(point); }
  return id;
};
const SPAN = 2 ** 26;
/** Directed edge -> Comune on its inner side. */
const edges = new Map();
const units = Array.from({ length: codes.length }, () => null);
shapes.forEach((rings, s) => {
  const code = successor.get(shapeRows[s].PRO_COM_T) ?? shapeRows[s].PRO_COM_T, owner = position.get(code);
  if (owner === undefined) throw new Error(`Comune fuori anagrafica: ${code}`);
  units[owner] ??= { province: shapeRows[s].COD_UTS, region: shapeRows[s].COD_REG };
  for (const ring of rings) {
    const line = ring.map(vertex).filter((id, i, all) => id !== all[i - 1]);
    if (line[0] === line.at(-1)) line.pop();
    if (line.length < 3) continue;
    line.forEach((id, i) => edges.set(id * SPAN + line[(i + 1) % line.length], owner));
  }
});
for (const [key, owner] of [...edges]) {
  const from = Math.floor(key / SPAN), to = key % SPAN;
  if (edges.get(to * SPAN + from) === owner) { edges.delete(key); edges.delete(to * SPAN + from); }
}
const next = new Map(), degree = new Map();
for (const [key, owner] of edges) {
  const from = Math.floor(key / SPAN), to = key % SPAN, across = edges.get(to * SPAN + from) ?? -1;
  const out = next.get(from) ?? []; out.push([to, owner, across]); next.set(from, out);
  const pair = owner < across ? `${owner}/${across}` : `${across}/${owner}`;
  const seen = degree.get(from) ?? new Map(); seen.set(pair, (seen.get(pair) ?? 0) + 1); degree.set(from, seen);
}
/** A vertex where the pair of neighbours changes, or where more than one border passes. */
const isNode = (id) => { const seen = degree.get(id); if (seen.size !== 1) return true; const [pair, n] = [...seen][0]; return pair.startsWith("-1/") ? n !== 1 : n !== 2; };

const arcs = [], arcIndex = new Map(), polygonsOf = Array.from({ length: codes.length }, () => []);
const used = new Set();
let shared = 0;
for (const [key, owner] of edges) {
  if (used.has(key)) continue;
  // Walk one ring of this Comune, turning at each vertex along its own edges.
  const ring = [];
  let from = Math.floor(key / SPAN), to = key % SPAN;
  for (;;) {
    used.add(from * SPAN + to); ring.push(from);
    const options = next.get(to).filter(([target, who]) => who === owner && !used.has(to * SPAN + target));
    if (!options.length) break;
    if (options.length > 1) {
      // A Comune touching itself in one point: take the sharpest turn to the right (rings run clockwise).
      const [px, py] = vertices[from], [qx, qy] = vertices[to], heading = Math.atan2(qy - py, qx - px);
      const turn = ([target]) => { let a = Math.atan2(vertices[target][1] - qy, vertices[target][0] - qx) - heading; while (a <= -Math.PI) a += 2 * Math.PI; while (a > Math.PI) a -= 2 * Math.PI; return a; };
      options.sort((a, b) => turn(a) - turn(b));
    }
    [from, to] = [to, options[0][0]];
  }
  const nodes = ring.flatMap((id, i) => (isNode(id) ? [i] : []));
  // A closed border with no node starts from its smallest vertex on both sides, so the arc is still shared.
  const cuts = nodes.length ? nodes : [ring.indexOf(Math.min(...ring.length < 50_000 ? ring : [ring.reduce((a, b) => Math.min(a, b))]))];
  const refs = cuts.map((start, c) => {
    const end = c + 1 < cuts.length ? cuts[c + 1] : cuts[0] + ring.length, line = [];
    for (let i = start; i <= end; i += 1) line.push(ring[i % ring.length]);
    const reversed = line[0] > line.at(-1) || (line[0] === line.at(-1) && line[1] > line.at(-2));
    if (reversed) line.reverse();
    const id = `${line[0]}/${line[1]}/${line.at(-1)}/${line.at(-2)}`;
    let arc = arcIndex.get(id);
    if (arc === undefined) { arc = arcs.length; arcs.push(line); arcIndex.set(id, arc); } else shared += 1;
    return [arc, reversed];
  });
  polygonsOf[owner].push({ refs, area: -area(ring.map((id) => vertices[id])), sample: vertices[ring[0]], points: ring.length });
}

// ── polygons: outer rings with their holes, minor islets dropped ──────────
const lineOf = (refs) => refs.flatMap(([arc, reversed]) => { const line = reversed ? [...arcs[arc]].reverse() : arcs[arc]; return line.slice(0, -1).map((id) => vertices[id]); });
const inside = ([x, y], ring) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) { const [ax, ay] = ring[i], [bx, by] = ring[j]; if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit; } return hit; };
let dropped = 0;
const comuni = polygonsOf.map((rings, owner) => {
  const outers = rings.filter((ring) => ring.area > 0).sort((a, b) => b.area - a.area), holes = rings.filter((ring) => ring.area < 0);
  if (!outers.length) throw new Error(`Comune senza territorio: ${codes[owner]}`);
  const kept = outers.filter((ring, i) => i === 0 || ring.area >= MINIMUM_ISLET);
  dropped += outers.length - kept.length;
  const polygons = kept.map((ring) => [ring]);
  for (const hole of holes) {
    const middle = lineOf(hole.refs), point = [(middle[0][0] + middle[1][0]) / 2, (middle[0][1] + middle[1][1]) / 2];
    const host = polygons.filter(([outer]) => inside(point, lineOf(outer.refs))).sort((a, b) => a[0].area - b[0].area)[0];
    if (host) host.push(hole);
  }
  return polygons;
});

const usedArcs = [...new Set(comuni.flat(2).flatMap((ring) => ring.refs.map(([arc]) => arc)))].sort((a, b) => a - b);
const renumber = new Map(usedArcs.map((arc, i) => [arc, i]));
const projected = usedArcs.map((arc) => {
  const line = arcs[arc].map((id) => vertices[id]);
  let slim = simplify(line, TOLERANCE);
  // A closed border needs a real area: relax the tolerance until at least a triangle is left.
  for (let t = TOLERANCE; line[0] === line.at(-1) && slim.length < 4 && t > 0.5; t /= 2) slim = simplify(line, t / 2);
  return slim.map((point) => mercator(unproject(point)));
});
// Two-arc rings whose arcs both collapse to the same segment would vanish: restore their detail.
for (const ring of comuni.flat(2)) {
  if (ring.refs.reduce((sum, [arc]) => sum + projected[renumber.get(arc)].length - 1, 0) < 3) {
    for (const [arc] of ring.refs) projected[renumber.get(arc)] = arcs[arc].map((id) => mercator(unproject(vertices[id])));
  }
}
const xs = projected.flat().map((p) => p[0]), ys = projected.flat().map((p) => p[1]);
const min = (list) => list.reduce((a, b) => Math.min(a, b)), max = (list) => list.reduce((a, b) => Math.max(a, b));
const origin = [min(xs), min(ys)];

const bytes = [];
const varint = (value) => { let v = value; while (v > 127) { bytes.push((v & 127) | 128); v = Math.floor(v / 128); } bytes.push(v); };
const zigzag = (value) => varint(value < 0 ? -value * 2 - 1 : value * 2);
let lastX = 0, lastY = 0, points = 0;
for (const line of projected) {
  const grid = line.map(([x, y]) => [Math.round((x - origin[0]) / STEP), Math.round((y - origin[1]) / STEP)]);
  const clean = grid.filter((p, i) => i === 0 || i === grid.length - 1 || p[0] !== grid[i - 1][0] || p[1] !== grid[i - 1][1]);
  varint(clean.length); points += clean.length;
  for (const [x, y] of clean) { zigzag(x - lastX); zigzag(y - lastY); lastX = x; lastY = y; }
}
for (const polygons of comuni) {
  varint(polygons.length);
  for (const polygon of polygons) {
    varint(polygon.length);
    for (const ring of polygon) { varint(ring.refs.length); for (const [arc, reversed] of ring.refs) varint(renumber.get(arc) * 2 + (reversed ? 1 : 0)); }
  }
}
const header = Buffer.alloc(40);
header.write("DVNSCOM1", 0, "latin1"); header.writeUInt32LE(projected.length, 8); header.writeUInt32LE(comuni.length, 12);
header.writeDoubleLE(origin[0], 16); header.writeDoubleLE(origin[1], 24); header.writeDoubleLE(STEP, 32);
const raw = Buffer.concat([header, Buffer.from(bytes)]), packed = gzipSync(raw, { level: 9 }), digest = sha(raw);
const out = path.join(root, "public/mappe/comuni");
mkdirSync(out, { recursive: true });
for (const name of readdirSync(out)) if (/^confini-.*\.gz$/u.test(name)) rmSync(path.join(out, name));
const file = `confini-${digest.slice(0, 12)}.bin.gz`;
writeFileSync(path.join(out, file), packed);

// ── provinces and Regions of each Comune ──────────────────────────────────
const provinceRows = parseDbf(member("ProvCM01012026_g_WGS84.dbf")), regionRows = parseDbf(member("Reg01012026_g_WGS84.dbf"));
const regions = regionRows.map((row) => ({ code: row.COD_REG.padStart(2, "0"), name: row.DEN_REG.split("/")[0] })).sort((a, b) => a.code.localeCompare(b.code));
const regionAt = new Map(regions.map((item, i) => [Number(item.code), i]));
const provinces = provinceRows.map((row) => ({ code: row.COD_UTS.padStart(3, "0"), name: (row.DEN_UTS || row.DEN_PROV).split("/")[0], sign: row.SIGLA, region: regionAt.get(Number(row.COD_REG)) }))
  .sort((a, b) => a.code.localeCompare(b.code));
const provinceAt = new Map(provinces.map((item, i) => [Number(item.code), i]));
const manifest = {
  schemaVersion: 1, datasetId: "comuni-map-geometry", source: SOURCE, toleranceMetres: TOLERANCE,
  codesSha256: sha(codes.join(",")), merged: [...successor].map(([from, to]) => ({ from, to })),
  file: { file, sha256: digest, bytes: packed.length, rawBytes: raw.length },
  counts: { comuni: codes.length, arcs: projected.length, points, isletsDropped: dropped },
  units: { provinces, regions, provinceOf: units.map((u) => provinceAt.get(Number(u.province))), regionOf: units.map((u) => regionAt.get(Number(u.region))) },
};
if (manifest.units.provinceOf.includes(undefined) || manifest.units.regionOf.includes(undefined)) throw new Error("Provincia o Regione non riconosciuta");
writeFileSync(path.join(root, "src/data/generated/comuni-map-geometry.json"), `${JSON.stringify(manifest)}\n`);
console.log(JSON.stringify({ ...manifest.file, ...manifest.counts, merged: manifest.merged, shared, vertices: vertices.length, provinces: provinces.length, span: [max(xs) - origin[0], max(ys) - origin[1]] }));
