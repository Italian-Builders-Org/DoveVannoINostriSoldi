import type { Map as MapLibreMap, MercatorCoordinate } from "maplibre-gl";

import { EX_ILVA_AMBIENTE, lastDocumentedSteel } from "@/lib/ex-ilva-ambiente";

/** The ore yard is covered from 2020, the coal yard from 2022: dust rises only from an open yard. */
const ORE_COVERED = 2020;
const COAL_COVERED = 2022;
/** Share of the two yards' piles that stand in the coal yard, from the LiDAR relief. */
const COAL_SHARE = 0.54;
const STOPPED_FROM = 2026;
const METRE_LAT = 1 / 111_320;
const METRE_LON = METRE_LAT / Math.cos((40.49 * Math.PI) / 180);
const CYCLE_MS = 5_500;
/** Grains at 10 Mt of steel a year. */
const MAX_DUST = 260;

/** Illustrative: last documented steel output over 10 Mt, nothing in between; the plant stops in 2026. */
function activity(year: number): number {
  return year >= STOPPED_FROM ? 0 : lastDocumentedSteel(EX_ILVA_AMBIENTE.steel.values, year) / 10;
}

export function dustCount(year: number): number {
  const open = year < ORE_COVERED ? 1 : year < COAL_COVERED ? COAL_SHARE : 0;
  return Math.round(activity(year) * open * MAX_DUST);
}

/** Puffs of each smoking structure: the covers of the yards do not change them. */
export function smokeCount(year: number): number {
  return Math.round(activity(year) * MAX_PUFFS);
}

/** Structures that smoke: the sinter stack, the coke oven stacks and the blast furnaces. */
export type Yards = { all: [number, number]; coal: [number, number] };
export type Emitter = { at: [number, number]; top: number; since: number; stopped: number };
type Mercator = typeof MercatorCoordinate;
const MAX_PUFFS = 22;
const SMOKE_CYCLE_MS = 6_600;

function puff(): HTMLCanvasElement {
  return sprite(["rgba(228,226,220,.9)", "rgba(214,212,206,.4)", "rgba(214,212,206,0)"]);
}

function grain(): HTMLCanvasElement {
  return sprite(["rgba(150,72,40,1)", "rgba(150,72,40,.45)", "rgba(150,72,40,0)"]);
}

function sprite([centre, middle, edge]: [string, string, string]): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, centre);
  gradient.addColorStop(0.5, middle);
  gradient.addColorStop(1, edge);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return canvas;
}

type Particle = { t: number; dx: number; dy: number };

/** Dust from the yards and smoke from the stacks, carried towards the south-east. Returns the controls and stops on `destroy`. */
export function createDust(map: MapLibreMap, canvas: HTMLCanvasElement, yards: Yards, emitters: Emitter[], mercator: Mercator) {
  const ctx = canvas.getContext("2d")!;
  const grainSprite = grain();
  const puffSprite = puff();
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let particles: Particle[] = [];
  let count = 0;
  let origin = yards.all;
  let smoke = 0;
  let active: { emitter: Emitter; puffs: Particle[] }[] = [];
  // MapLibre projects only ground points: a layer that draws nothing hands over the 3D matrix.
  let matrix: ArrayLike<number> | null = null;
  map.addLayer({ id: "projector", type: "custom", renderingMode: "3d", render: (_gl, args) => { matrix = args.defaultProjectionData.mainMatrix; } });
  const project3d = (lng: number, lat: number, metres: number) => {
    if (!matrix) return null;
    const m = matrix;
    const c = mercator.fromLngLat([lng, lat], metres);
    const w = m[3] * c.x + m[7] * c.y + m[11] * c.z + m[15];
    if (w <= 0) return null;
    return {
      x: (((m[0] * c.x + m[4] * c.y + m[8] * c.z + m[12]) / w + 1) / 2) * canvas.clientWidth,
      y: ((1 - (m[1] * c.x + m[5] * c.y + m[9] * c.z + m[13]) / w) / 2) * canvas.clientHeight,
    };
  };
  const drawSmoke = () => {
    for (const { emitter, puffs } of active) {
      for (const p of puffs) {
        // Rises about 250 m above the top while the wind carries it about 800 m.
        const lng = emitter.at[0] + (p.dx + p.t * 700) * METRE_LON;
        const lat = emitter.at[1] + (p.dy - p.t * 330) * METRE_LAT;
        const metres = emitter.top + 10 + p.t * 250;
        const at = project3d(lng, lat, metres);
        const edge = project3d(lng + (12 + p.t * 90) * METRE_LON, lat, metres);
        if (!at || !edge) continue;
        const r = Math.min(140, Math.max(3, Math.hypot(edge.x - at.x, edge.y - at.y)));
        ctx.globalAlpha = 0.55 * Math.min(1, p.t * 6) * (1 - p.t);
        ctx.drawImage(puffSprite, at.x - r, at.y - r, 2 * r, 2 * r);
      }
    }
  };
  let shown = true;
  let onScreen = true;
  let frame = 0;
  let last = 0;

  const draw = () => {
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!shown) return;
    const scale = 2 ** (map.getZoom() - 14);
    for (const p of particles) {
      const at = map.project([origin[0] + (p.dx + p.t * 1300) * METRE_LON, origin[1] + (p.dy - p.t * 600) * METRE_LAT]);
      const r = Math.min(70, Math.max(6, (5 + p.t * 14) * scale));
      ctx.globalAlpha = 0.7 * Math.min(1, p.t * 8) * (1 - p.t);
      ctx.drawImage(grainSprite, at.x - r, at.y - r, 2 * r, 2 * r);
    }
    drawSmoke();
    ctx.globalAlpha = 1;
  };
  const running = () => shown && onScreen && count + smoke > 0 && !motion.matches;
  const step = (now: number) => {
    // A long gap (hidden tab) must not make every grain jump.
    const elapsed = Math.min(100, now - last);
    last = now;
    for (const p of particles) p.t = (p.t + elapsed / CYCLE_MS) % 1;
    for (const { puffs } of active) for (const p of puffs) p.t = (p.t + elapsed / SMOKE_CYCLE_MS) % 1;
    draw();
    frame = running() ? requestAnimationFrame(step) : 0;
  };
  const update = () => {
    if (running()) {
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(step);
      }
    } else {
      cancelAnimationFrame(frame);
      frame = 0;
      draw();
    }
  };
  const onMove = () => { if (!frame) draw(); };
  const observer = new IntersectionObserver((entries) => {
    onScreen = entries.at(-1)!.isIntersecting;
    update();
  });
  observer.observe(canvas);
  map.on("move", onMove);
  map.on("resize", onMove);
  motion.addEventListener("change", update);

  return {
    setYear(year: number) {
      count = dustCount(year);
      smoke = smokeCount(year);
      origin = year < ORE_COVERED ? yards.all : yards.coal;
      active = emitters.filter((e) => e.since <= year && year < e.stopped).map((emitter) => ({
        emitter,
        puffs: Array.from({ length: smoke }, () => ({ t: Math.random(), dx: Math.random() * 40 - 20, dy: Math.random() * 40 - 20 })),
      }));
      while (particles.length < count) particles.push({ t: Math.random(), dx: Math.random() * 400 - 200, dy: Math.random() * 300 - 150 });
      particles = particles.slice(0, count);
      update();
    },
    setShown(next: boolean) {
      shown = next;
      update();
    },
    destroy() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      map.off("move", onMove);
      map.off("resize", onMove);
      motion.removeEventListener("change", update);
    },
  };
}
