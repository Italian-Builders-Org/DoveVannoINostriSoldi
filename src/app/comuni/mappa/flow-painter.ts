import { ABROAD, type Dot, type Lane, type Line, type Route } from "@/lib/comuni-map/flows";

/** One month of payments lasts this long. */
export const MONTH_MS = 1500;
const YEAR = 12;
/** Months a dot takes to arrive. */
const TRIP = 2;
export type LaneColours = Readonly<Record<Lane, string>>;
/** Ink for the State, which moves the most; the series colours of the site's charts for the others. */
export const LANE_COLOURS: Readonly<Record<"dark" | "light", LaneColours>> = {
  light: { stato: "#182b3a", regione: "#13968a", ue: "#ad8200", contratti: "#cc6020" },
  dark: { stato: "#edf0f2", regione: "#2fb3a5", ue: "#c09620", contratti: "#dd7a40" },
};
type Point = readonly [number, number];
export type Scene = Readonly<{
  dots: readonly Dot[]; lines: readonly Line[]; routes: readonly Route[]; colours: LaneColours; dark: boolean; font: string;
  /** Screen position of a Comune, or of the point that stands for abroad. */
  at: (place: number) => Point | null;
  /** Places written on the map: where the money leaves from, and the main arrivals of a single Comune. */
  marks: readonly Readonly<{ place: number; name: string; lane: Lane | null }>[];
}>;

/** Control point of the arc between two places: it always bends upwards on the screen. */
function control(a: Point, b: Point, bend: number): Point {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - length * 0.2 * bend];
}
const along = (a: Point, c: Point, b: Point, t: number): Point => { const u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; };

/** One disc per colour, stamped for every dot: hundreds of paths at each frame would stall a phone. */
const DISC = 32, discs = new Map<string, HTMLCanvasElement>();
function disc(colour: string): HTMLCanvasElement {
  let canvas = discs.get(colour);
  if (!canvas) {
    canvas = document.createElement("canvas"); canvas.width = DISC; canvas.height = DISC;
    const pen = canvas.getContext("2d")!;
    pen.fillStyle = colour; pen.beginPath(); pen.arc(DISC / 2, DISC / 2, DISC / 2 - 1, 0, Math.PI * 2); pen.fill();
    discs.set(colour, canvas);
  }
  return canvas;
}

/**
 * Draws the payments on a canvas above the map. The clock is counted in months
 * and starts over after twelve; dots still travelling in December arrive in
 * January, so the loop has no gap.
 */
export class FlowPainter {
  /** Position in the year, 0 to 12. */
  clock = 0;
  private scene: Scene | null = null;
  private frame = 0;
  private last = 0;
  private running = false;
  onClock: ((clock: number) => void) | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  show(scene: Scene | null) { this.scene = scene; if (!scene) this.pause(); this.draw(); }
  play() { if (this.running) return; this.running = true; this.last = performance.now(); this.frame = requestAnimationFrame(this.tick); }
  pause() { this.running = false; cancelAnimationFrame(this.frame); }
  private tick = (now: number) => {
    // A tab left in the background resumes where it was.
    this.clock = (this.clock + Math.max(0, Math.min(300, now - this.last)) / MONTH_MS) % YEAR; this.last = now;
    this.draw(); this.onClock?.(this.clock);
    if (this.running) this.frame = requestAnimationFrame(this.tick);
  };

  draw() {
    const { canvas, scene } = this, pen = canvas.getContext("2d")!, wide = canvas.clientWidth, tall = canvas.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(wide * dpr) || canvas.height !== Math.round(tall * dpr)) { canvas.width = Math.round(wide * dpr); canvas.height = Math.round(tall * dpr); }
    pen.setTransform(dpr, 0, 0, dpr, 0, 0); pen.clearRect(0, 0, wide, tall);
    if (!scene) return;
    const known = new Map<number, Point | null>();
    const at = (place: number) => { let point = known.get(place); if (point === undefined) { point = scene.at(place); known.set(place, point); } return point; };
    const inside = (p: Point) => p[0] > -20 && p[1] > -20 && p[0] < wide + 20 && p[1] < tall + 20;
    const single = scene.routes.length > 0;
    pen.lineCap = "round"; pen.lineJoin = "round";

    // The weight of a line is the money that takes it.
    const strokes = single ? scene.routes.map((route) => ({ ...route, size: route.euro })) : scene.lines.map((line) => ({ ...line, size: line.count }));
    const largest = Math.max(1, ...strokes.map((item) => item.size)), widest = single ? 9 : wide < 600 ? 5 : 8;
    for (const { lane, from, to, size } of strokes) {
      const a = at(from), b = at(to);
      if (!a || !b || from === to) continue;
      const c = control(a, b, 1);
      const weight = Math.sqrt(size / largest);
      pen.globalAlpha = single ? 0.36 : 0.12 + 0.26 * weight; pen.strokeStyle = scene.colours[lane]; pen.lineWidth = Math.max(0.6, widest * weight);
      pen.beginPath(); pen.moveTo(a[0], a[1]); pen.quadraticCurveTo(c[0], c[1], b[0], b[1]); pen.stroke();
    }

    pen.globalAlpha = 1;
    const radius = single ? 2.6 : wide < 600 ? 1.5 : 2;
    for (const dot of scene.dots) {
      const age = (this.clock - dot.at + YEAR) % YEAR;
      if (age >= TRIP) continue;
      const a = at(dot.from), b = at(dot.to);
      if (!a || !b) continue;
      const t = age / TRIP, turn = t * Math.PI * 2;
      // Paid to somebody in the same Comune: a short loop.
      const spot: Point = dot.from === dot.to ? [a[0] + Math.sin(turn) * 11 * dot.bend, a[1] - (1 - Math.cos(turn)) * 9 * dot.bend] : along(a, control(a, b, dot.bend), b, t);
      if (inside(spot)) pen.drawImage(disc(scene.colours[dot.lane]), spot[0] - radius, spot[1] - radius, radius * 2, radius * 2);
    }

    pen.textAlign = "center"; pen.textBaseline = "alphabetic";
    // First every point, then the names: a point never covers a name.
    const placed = scene.marks.flatMap((mark) => { const point = mark.place === ABROAD ? null : at(mark.place); return point && inside(point) ? [{ mark, point }] : []; });
    const ground = scene.dark ? "#111416" : "#ffffff";
    for (const { mark, point } of placed) {
      const main = !mark.lane || mark.lane === "stato";
      pen.beginPath(); pen.arc(point[0], point[1], main ? 5.5 : mark.name ? 4 : 2.6, 0, Math.PI * 2);
      pen.fillStyle = main ? scene.colours.stato : ground; pen.fill();
      pen.lineWidth = main ? 2 : 1.6; pen.strokeStyle = main ? ground : scene.colours[mark.lane!]; pen.stroke();
    }
    const taken: [number, number, number, number][] = [];
    for (const { mark, point } of placed) {
      if (!mark.name) continue;
      pen.font = `600 ${mark.lane ? 12 : 14}px ${scene.font}`;
      const half = pen.measureText(mark.name).width / 2 + 3, y = point[1] - 11;
      const x = Math.min(wide - half - 4, Math.max(half + 4, point[0]));
      const area: [number, number, number, number] = [x - half, y - 13, x + half, y + 4];
      if (taken.some((other) => area[0] < other[2] && area[2] > other[0] && area[1] < other[3] && area[3] > other[1])) continue;
      taken.push(area);
      pen.lineWidth = 4; pen.strokeStyle = scene.dark ? "rgba(17,20,22,.92)" : "rgba(255,255,255,.94)"; pen.fillStyle = scene.colours.stato;
      pen.strokeText(mark.name, x, y); pen.fillText(mark.name, x, y);
    }
  }
}
