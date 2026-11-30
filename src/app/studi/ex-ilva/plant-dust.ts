import type { Map as MapLibreMap, MercatorCoordinate } from "maplibre-gl";

/**
 * Crude steel at Taranto, Mt, from the sources listed by ilva-timeline; years
 * without a documented value are interpolated. It only sets how much dust is
 * drawn: the animation is illustrative and measures nothing.
 */
const STEEL: [number, number][] = [
  [1964, 0], [1965, 1.5], [1966, 2.2], [1969, 2.7], [1970, 3.4], [1971, 3.9], [1972, 4.4], [1973, 5.4], [1974, 6.9], [1975, 7], [1976, 7.8],
  [1977, 7.4], [1978, 7.7], [1979, 7.5], [1980, 8.5], [1981, 8.2], [1982, 7.4], [1983, 8.2], [1984, 8.8], [1985, 8.5], [1987, 7.8], [1990, 8.8],
  [1992, 7.8], [1993, 7.8], [1994, 8.4], [2001, 6.8], [2005, 9.2], [2007, 9.4], [2008, 9.1], [2009, 4.6], [2010, 7], [2013, 5.7], [2014, 6.2], [2015, 4.7], [2016, 5.8], [2020, 3.4], [2021, 4.1], [2022, 3.5], [2023, 3], [2024, 2], [2025, 2],
];
/** Visual choice, as in ilva-timeline: less dust once the main yard is covered. */
const COVERED_FROM = 2020;
const COVERED_FACTOR = 0.35;
const METRE_LAT = 1 / 111_320;
const METRE_LON = METRE_LAT / Math.cos((40.49 * Math.PI) / 180);
const CYCLE_MS = 5_500;
/** Grains at 10 Mt of steel a year. */
const MAX_DUST = 260;

export function dustCount(year: number): number {
  const next = STEEL.findIndex(([y]) => y >= year);
  if (next < 0) return 0;
  const [y1, v1] = STEEL[next];
  const [y0, v0] = STEEL[Math.max(0, next - 1)];
  const steel = y1 === y0 ? v1 : v0 + ((v1 - v0) * (year - y0)) / (y1 - y0);
  return Math.round((steel / 10) * (year >= COVERED_FROM ? COVERED_FACTOR : 1) * MAX_DUST);
}

/** Structures that smoke: the sinter stack, the coke oven stacks and the blast furnaces. */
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
export function createDust(map: MapLibreMap, canvas: HTMLCanvasElement, origin: [number, number], emitters: Emitter[], mercator: Mercator) {
  const ctx = canvas.getContext("2d")!;
  const grainSprite = grain();
  const puffSprite = puff();
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let particles: Particle[] = [];
  let count = 0;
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
  const running = () => shown && onScreen && count > 0 && !motion.matches;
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
      const puffCount = Math.round((count / MAX_DUST) * MAX_PUFFS);
      active = emitters.filter((e) => e.since <= year && year < e.stopped).map((emitter) => ({
        emitter,
        puffs: Array.from({ length: puffCount }, () => ({ t: Math.random(), dx: Math.random() * 40 - 20, dy: Math.random() * 40 - 20 })),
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
