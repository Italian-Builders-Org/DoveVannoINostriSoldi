import earcut from "earcut";

/**
 * Decoder of the boundary file (scripts/maps/generate_comuni_map.mjs) and
 * builder of the three meshes the map draws: roofs, walls and borders.
 * Coordinates stay integers on the file's grid, exact in 32-bit floats.
 */
export const NO_OWNER = 65535;
export type Border = 0 | 1 | 2 | 3;
export type ComuniGeometry = Readonly<{
  count: number;
  origin: readonly [number, number];
  step: number;
  /** Largest coordinates, in grid units. */
  extent: readonly [number, number];
  roofPosition: Float32Array;
  roofOwner: Uint16Array;
  roofIndex: Uint32Array;
  /** Two points per segment. */
  segment: Float32Array;
  /** The Comuni on the two sides (NO_OWNER for the sea or the border of the State). */
  segmentOwner: Uint16Array;
  /** 0 between Comuni, 1 between provinces, 2 between Regions, 3 coast and State border. */
  segmentKind: Uint8Array;
  /** Point well inside the largest polygon of each Comune, where its label goes. */
  centre: Float32Array;
  /** minX, minY, maxX, maxY of each Comune. */
  box: Float32Array;
}>;

const MAGIC = "DVNSCOM1";

export function decodeComuniGeometry(data: ArrayBuffer, provinceOf: readonly number[], regionOf: readonly number[]): ComuniGeometry {
  const view = new DataView(data), bytes = new Uint8Array(data);
  if (bytes.length < 40 || String.fromCharCode(...bytes.subarray(0, 8)) !== MAGIC) throw new Error("Confini dei Comuni: formato inatteso");
  const arcCount = view.getUint32(8, true), count = view.getUint32(12, true);
  const origin = [view.getFloat64(16, true), view.getFloat64(24, true)] as const, step = view.getFloat64(32, true);
  if (count !== provinceOf.length || count !== regionOf.length || count >= NO_OWNER) throw new Error("Confini dei Comuni: numero di Comuni divergente");
  let at = 40;
  const varint = () => {
    let value = 0, factor = 1, byte = 0;
    do { if (at >= bytes.length) throw new Error("Confini dei Comuni: file troncato"); byte = bytes[at++]!; value += (byte & 127) * factor; factor *= 128; } while (byte & 128);
    return value;
  };
  const zigzag = () => { const v = varint(); return v % 2 ? -(v + 1) / 2 : v / 2; };

  const arcs: Float32Array[] = [];
  let x = 0, y = 0, maxX = 0, maxY = 0, segments = 0;
  for (let a = 0; a < arcCount; a += 1) {
    const n = varint(), line = new Float32Array(n * 2);
    for (let i = 0; i < n; i += 1) {
      x += zigzag(); y += zigzag();
      line[i * 2] = x; line[i * 2 + 1] = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    segments += n - 1;
    arcs.push(line);
  }

  // Side of each arc: the Comune that walks it forward, and the one that walks it backward.
  const forward = new Uint16Array(arcCount).fill(NO_OWNER), backward = new Uint16Array(arcCount).fill(NO_OWNER);
  const positions: number[] = [], owners: number[] = [], indices: number[] = [];
  const centre = new Float32Array(count * 2), box = new Float32Array(count * 4);
  for (let owner = 0; owner < count; owner += 1) {
    let best = -1, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const polygons = varint();
    for (let p = 0; p < polygons; p += 1) {
      const rings = varint(), flat: number[] = [], holes: number[] = [];
      for (let r = 0; r < rings; r += 1) {
        if (r > 0) holes.push(flat.length / 2);
        const refs = varint();
        for (let k = 0; k < refs; k += 1) {
          const ref = varint(), arc = Math.floor(ref / 2), reversed = ref % 2 === 1, line = arcs[arc];
          if (!line) throw new Error("Confini dei Comuni: arco inesistente");
          (reversed ? backward : forward)[arc] = owner;
          const n = line.length / 2;
          for (let i = 0; i < n - 1; i += 1) { const j = reversed ? n - 1 - i : i; flat.push(line[j * 2]!, line[j * 2 + 1]!); }
        }
      }
      const base = positions.length / 2, triangles = earcut(flat, holes);
      for (const t of triangles) indices.push(base + t);
      for (let i = 0; i < flat.length; i += 1) positions.push(flat[i]!);
      for (let i = 0; i < flat.length; i += 2) {
        owners.push(owner);
        x0 = Math.min(x0, flat[i]!); x1 = Math.max(x1, flat[i]!); y0 = Math.min(y0, flat[i + 1]!); y1 = Math.max(y1, flat[i + 1]!);
      }
      const outer = (holes[0] ?? flat.length / 2) * 2;
      let twice = 0, cx = 0, cy = 0;
      const ox = flat[0]!, oy = flat[1]!;
      for (let i = 0; i < outer; i += 2) {
        const ax = flat[i]! - ox, ay = flat[i + 1]! - oy, j = (i + 2) % outer, bx = flat[j]! - ox, by = flat[j + 1]! - oy, cross = ax * by - bx * ay;
        twice += cross; cx += (ax + bx) * cross; cy += (ay + by) * cross;
      }
      if (Math.abs(twice) > best && twice !== 0) { best = Math.abs(twice); centre[owner * 2] = ox + cx / (3 * twice); centre[owner * 2 + 1] = oy + cy / (3 * twice); }
    }
    box.set([x0, y0, x1, y1], owner * 4);
  }
  if (at !== bytes.length) throw new Error("Confini dei Comuni: byte in eccesso");

  const segment = new Float32Array(segments * 4), segmentOwner = new Uint16Array(segments * 2), segmentKind = new Uint8Array(segments);
  let s = 0;
  arcs.forEach((line, arc) => {
    const a = forward[arc]!, b = backward[arc]!;
    const kind: Border = a === NO_OWNER || b === NO_OWNER ? 3 : regionOf[a] !== regionOf[b] ? 2 : provinceOf[a] !== provinceOf[b] ? 1 : 0;
    for (let i = 0; i + 3 < line.length; i += 2) {
      segment.set(line.subarray(i, i + 4), s * 4);
      segmentOwner[s * 2] = a; segmentOwner[s * 2 + 1] = b; segmentKind[s] = kind;
      s += 1;
    }
  });
  return {
    count, origin, step, extent: [maxX, maxY], roofPosition: new Float32Array(positions), roofOwner: new Uint16Array(owners),
    roofIndex: new Uint32Array(indices), segment, segmentOwner, segmentKind, centre, box,
  };
}

/** Web Mercator (0..1) to longitude and latitude. */
export function toLngLat(geometry: ComuniGeometry, x: number, y: number): [number, number] {
  const mx = geometry.origin[0] + x * geometry.step, my = geometry.origin[1] + y * geometry.step;
  return [(mx - 0.5) * 360, (Math.atan(Math.sinh(Math.PI * (1 - 2 * my))) * 180) / Math.PI];
}
/** Longitude and latitude to the file's grid; the point may lie outside the country. */
export function fromLngLat(geometry: ComuniGeometry, longitude: number, latitude: number): [number, number] {
  const mx = longitude / 360 + 0.5, my = (1 - Math.asinh(Math.tan((latitude * Math.PI) / 180)) / Math.PI) / 2;
  return [(mx - geometry.origin[0]) / geometry.step, (my - geometry.origin[1]) / geometry.step];
}
