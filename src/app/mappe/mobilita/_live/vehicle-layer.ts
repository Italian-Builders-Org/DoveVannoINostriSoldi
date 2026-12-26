import type { Map as MapLibreMap } from "maplibre-gl";
import type { Freshness } from "@/lib/mobilita/roma-live-model";
import { BUS_PATHS } from "@/components/icon-paths";

export type Emphasis = "followed" | "selected" | "normal" | "muted";

export type DisplayVehicle = {
  id: string;
  text: string;
  lon: number;
  lat: number;
  /** Compass degrees, null when neither bearing nor path direction is known. */
  heading: number | null;
  freshness: Freshness;
  emphasis: Emphasis;
  color: string;
};

export type LayerPalette = {
  vehicle: string;
  vehicleText: string;
  /** Line number on the white pill next to each marker. */
  labelText: string;
  muted: string;
  halo: string;
  stale: string;
  user: string;
};

type Animated = DisplayVehicle & {
  fromLon: number;
  fromLat: number;
  start: number;
};

type Hit = { id: string; x: number; y: number; r: number };

const ANIMATION_MS = 1600;
const LABEL_FONT = "700 11px system-ui, -apple-system, 'Segoe UI', sans-serif";
const LABEL_FONT_FOLLOWED = "700 12px system-ui, -apple-system, 'Segoe UI', sans-serif";
const MAX_LABEL_CACHE = 2048;
const GRID_SHIFT = 6; // 64px spatial hash cells for O(1) marker collision tests
const MARKER_ZOOM: Record<Emphasis, number> = { followed: 0, selected: 11.5, normal: 13.5, muted: 99 };

/** Bus pictogram from the site's icon set, as canvas paths (24×24 viewBox). */
let busPaths: Path2D[] | null = null;
function busGlyph(): Path2D[] {
  if (!busPaths) {
    busPaths = BUS_PATHS.map((d) => new Path2D(d));
  }
  return busPaths;
}
const ORDER: Record<Emphasis, number> = { muted: 0, normal: 1, selected: 2, followed: 3 };

/**
 * Draws live vehicles on a canvas laid over the MapLibre map: one draw per
 * map frame, ~1k vehicles, no DOM node per vehicle. Positions ease from the
 * previously drawn location to the new fix; nothing is extrapolated.
 */
export class VehicleLayer {
  private items = new Map<string, Animated>();
  private hits: Hit[] = [];
  private labelWidths = new Map<string, number>();
  private projScratch: [number, number] = [0, 0];
  private user: [number, number] | null = null;
  private frame = 0;
  private hover: string | null = null;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly reducedMotion: boolean;
  private readonly onRender = () => this.draw();

  constructor(
    private readonly map: MapLibreMap,
    private readonly canvas: HTMLCanvasElement,
    private palette: LayerPalette,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas_2d_unavailable");
    this.ctx = ctx;
    this.reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    map.on("render", this.onRender);
    map.on("resize", this.onRender);
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.map.off("render", this.onRender);
    this.map.off("resize", this.onRender);
  }

  setPalette(palette: LayerPalette) {
    this.palette = palette;
    this.request();
  }

  setHover(id: string | null) {
    if (id === this.hover) return;
    this.hover = id;
    this.request();
  }

  setUser(position: [number, number] | null) {
    this.user = position;
    this.request();
  }

  setVehicles(vehicles: DisplayVehicle[], animate: boolean) {
    const now = performance.now();
    const next = new Map<string, Animated>();
    for (const vehicle of vehicles) {
      const previous = this.items.get(vehicle.id);
      let fromLon = vehicle.lon;
      let fromLat = vehicle.lat;
      if (previous && animate && !this.reducedMotion) {
        [fromLon, fromLat] = this.current(previous, now);
      }
      next.set(vehicle.id, { ...vehicle, fromLon, fromLat, start: now });
    }
    this.items = next;
    this.request();
  }

  /** Current eased position of a vehicle, for camera follow. */
  position(id: string): [number, number] | null {
    const item = this.items.get(id);
    return item ? this.current(item, performance.now()) : null;
  }

  hitTest(x: number, y: number): string | null {
    let best: string | null = null;
    let bestDistSq = Infinity;
    // Topmost first: hits are pushed in draw order.
    for (let i = this.hits.length - 1; i >= 0; i -= 1) {
      const hit = this.hits[i]!;
      const dx = hit.x - x;
      const dy = hit.y - y;
      const dSq = dx * dx + dy * dy;
      const rSq = hit.r * hit.r;
      if (dSq <= rSq && dSq < bestDistSq) {
        bestDistSq = dSq;
        best = hit.id;
        if (dSq < rSq * 0.36) break;
      }
    }
    return best;
  }

  private current(item: Animated, now: number): [number, number] {
    const t = Math.min(1, (now - item.start) / ANIMATION_MS);
    if (t >= 1) return [item.lon, item.lat];
    const e = 1 - (1 - t) ** 3;
    return [item.fromLon + (item.lon - item.fromLon) * e, item.fromLat + (item.lat - item.fromLat) * e];
  }

  private request() {
    // Ask MapLibre to repaint; our draw runs on its "render" event so the
    // vehicles stay locked to the map during pans and zooms.
    this.map.triggerRepaint();
  }

  private draw() {
    const { canvas, ctx, map } = this;
    const container = map.getContainer();
    const width = container.clientWidth;
    const height = container.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    this.hits.length = 0;
    const now = performance.now();
    const zoom = map.getZoom();
    const bearing = map.getBearing();
    let animating = false;
    const visible: { item: Animated; x: number; y: number; priority: number }[] = [];
    const proj = this.projScratch;
    const hoverId = this.hover;
    const maxX = width + 40;
    const maxY = height + 40;
    for (const item of this.items.values()) {
      const elapsed = now - item.start;
      let lon = item.lon;
      let lat = item.lat;
      if (elapsed < ANIMATION_MS) {
        if (item.fromLon !== lon || item.fromLat !== lat) {
          const t = elapsed <= 0 ? 0 : elapsed / ANIMATION_MS;
          const inv = 1 - t;
          const e = 1 - inv * inv * inv;
          lon = item.fromLon + (lon - item.fromLon) * e;
          lat = item.fromLat + (lat - item.fromLat) * e;
          animating = true;
        }
      }
      proj[0] = lon;
      proj[1] = lat;
      const p = map.project(proj);
      if (p.x < -40 || p.y < -40 || p.x > maxX || p.y > maxY) continue;
      const priority = (ORDER[item.emphasis] << 1) | (item.id === hoverId ? 1 : 0);
      visible.push({ item, x: p.x, y: p.y, priority });
    }
    visible.sort((a, b) => a.priority - b.priority);

    // Spatial hash grid for O(1) average marker overlap checks instead of O(N^2).
    const occX0: number[] = [];
    const occY0: number[] = [];
    const occX1: number[] = [];
    const occY1: number[] = [];
    const grid = new Map<number, number[]>();
    const isFree = (x0: number, y0: number, x1: number, y1: number): boolean => {
      const gx0 = Math.floor(x0) >> GRID_SHIFT;
      const gx1 = Math.floor(x1) >> GRID_SHIFT;
      const gy0 = Math.floor(y0) >> GRID_SHIFT;
      const gy1 = Math.floor(y1) >> GRID_SHIFT;
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gy = gy0; gy <= gy1; gy++) {
          const bucket = grid.get(((gx + 4096) << 15) | (gy + 4096));
          if (!bucket) continue;
          for (let k = 0; k < bucket.length; k++) {
            const idx = bucket[k]!;
            if (x0 < occX1[idx]! && x1 > occX0[idx]! && y0 < occY1[idx]! && y1 > occY0[idx]!) {
              return false;
            }
          }
        }
      }
      return true;
    };
    const occupy = (x0: number, y0: number, x1: number, y1: number): void => {
      const idx = occX0.length;
      occX0.push(x0);
      occY0.push(y0);
      occX1.push(x1);
      occY1.push(y1);
      const gx0 = Math.floor(x0) >> GRID_SHIFT;
      const gx1 = Math.floor(x1) >> GRID_SHIFT;
      const gy0 = Math.floor(y0) >> GRID_SHIFT;
      const gy1 = Math.floor(y1) >> GRID_SHIFT;
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gy = gy0; gy <= gy1; gy++) {
          const key = ((gx + 4096) << 15) | (gy + 4096);
          let bucket = grid.get(key);
          if (!bucket) {
            bucket = [];
            grid.set(key, bucket);
          }
          bucket.push(idx);
        }
      }
    };

    // Transit-app markers (bus pictogram + line) where they can be read and
    // do not overlap; elsewhere a directional dot. Always screen-aligned, so
    // they stay crisp in 2D and in the tilted 3D view.
    const markerWidths = new Map<string, number>();
    // Draw back-to-front, but reserve space front-to-back.
    for (let i = visible.length - 1; i >= 0; i -= 1) {
      const { item, x, y } = visible[i]!;
      const hovered = item.id === hoverId;
      if (zoom < MARKER_ZOOM[item.emphasis] && !hovered) continue;
      const r = this.markerRadius(item, zoom, hovered);
      const w = this.labelWidth(item.text);
      const x0 = x - r - 5;
      const y0 = y - r - 5;
      const x1 = x + r + w + 2;
      const y1 = y + r + 5;
      if (item.emphasis === "followed" || hovered || isFree(x0, y0, x1, y1)) {
        occupy(x0, y0, x1, y1);
        markerWidths.set(item.id, w);
      }
    }
    if (this.user) this.drawUser(this.user);
    for (let i = 0; i < visible.length; i++) {
      const { item, x, y } = visible[i]!;
      const hovered = item.id === hoverId;
      const w = markerWidths.get(item.id);
      if (w !== undefined) this.drawMarker(item, x, y, bearing, zoom, hovered, w);
      else this.drawDot(item, x, y, bearing, zoom, hovered);
    }
    if (animating) {
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => this.request());
    }
  }

  private markerRadius(item: Animated, zoom: number, hovered: boolean) {
    const base = 10.5 * Math.min(1.25, Math.max(1, 1 + (zoom - 15) * 0.1));
    return item.emphasis === "followed" ? base + 2.5 : hovered ? base + 1.5 : base;
  }

  private labelWidth(text: string): number {
    const cached = this.labelWidths.get(text);
    if (cached !== undefined) return cached;
    this.ctx.font = LABEL_FONT;
    const width = Math.max(14, Math.ceil(this.ctx.measureText(text).width)) + 16;
    if (this.labelWidths.size >= MAX_LABEL_CACHE) {
      this.labelWidths.clear();
    }
    this.labelWidths.set(text, width);
    return width;
  }

  private fillFor(item: Animated): string {
    if (item.emphasis === "muted") return this.palette.muted;
    if (item.freshness === "stale") return this.palette.stale;
    return item.color;
  }

  private alphaFor(item: Animated): number {
    if (item.emphasis === "muted") return 0.75;
    if (item.freshness === "aging" || item.freshness === "unknown") return 0.72;
    if (item.freshness === "stale") return 0.6;
    return 1;
  }

  private pointer(x: number, y: number, heading: number, bearing: number, distance: number, size: number) {
    const angle = ((heading - bearing) * Math.PI) / 180;
    const dx = Math.sin(angle);
    const dy = -Math.cos(angle);
    const tipX = x + dx * (distance + size);
    const tipY = y + dy * (distance + size);
    const baseX = x + dx * distance;
    const baseY = y + dy * distance;
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(baseX - dy * size * 0.9, baseY + dx * size * 0.9);
    ctx.lineTo(baseX + dy * size * 0.9, baseY - dx * size * 0.9);
    ctx.closePath();
  }

  private drawDot(item: Animated, x: number, y: number, bearing: number, zoom: number, hovered: boolean) {
    const { ctx, palette } = this;
    const base = item.emphasis === "muted" ? 2.6 : zoom < 11 ? 2.6 : zoom < 13 ? 3.4 : 4.2;
    const r = hovered ? base + 2 : item.emphasis === "selected" ? base + 1.5 : base;
    ctx.globalAlpha = this.alphaFor(item);
    const fill = this.fillFor(item);
    if (item.heading !== null && item.emphasis !== "muted" && zoom >= 11) {
      this.pointer(x, y, item.heading, bearing, r - 0.5, Math.max(2.5, r * 0.75));
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (item.freshness === "stale" && item.emphasis !== "muted") {
      ctx.fillStyle = palette.halo;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = fill;
      ctx.stroke();
    } else {
      ctx.fillStyle = fill;
      ctx.fill();
      if (item.emphasis !== "muted") {
        ctx.lineWidth = 1;
        ctx.strokeStyle = palette.halo;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    this.hits.push({ id: item.id, x, y, r: Math.max(9, r + 5) });
  }

  /**
   * Round marker in the status colour with the bus pictogram, a heading notch
   * on its rim and the line number in a pill attached to the right.
   */
  private drawMarker(item: Animated, x: number, y: number, bearing: number, zoom: number, hovered: boolean, w: number) {
    const { ctx, palette } = this;
    const followed = item.emphasis === "followed";
    const stale = item.freshness === "stale";
    const r = this.markerRadius(item, zoom, hovered);
    const fill = this.fillFor(item);
    const ink = stale ? fill : palette.vehicleText;
    const alpha = this.alphaFor(item);
    ctx.globalAlpha = alpha;
    if (followed) {
      ctx.beginPath();
      ctx.arc(x, y, r + 11, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.globalAlpha = 0.18;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Line pill first, so the disc overlaps its left end.
    const ph = Math.round(r * 1.45);
    const px = x + r * 0.35;
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.22)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    ctx.beginPath();
    ctx.roundRect(px, y - ph / 2, w + r * 0.65, ph, ph / 2);
    ctx.fillStyle = palette.halo;
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 1;
    ctx.strokeStyle = fill;
    ctx.globalAlpha = Math.min(1, alpha + 0.1);
    ctx.stroke();
    ctx.font = followed ? LABEL_FONT_FOLLOWED : LABEL_FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = palette.labelText;
    ctx.fillText(item.text, px + r * 0.65 + w / 2, y + 0.5);
    ctx.globalAlpha = alpha;
    // Heading notch on the rim.
    if (item.heading !== null) {
      this.pointer(x, y, item.heading, bearing, r + 0.5, Math.max(4, r * 0.42));
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = palette.halo;
      ctx.stroke();
    }
    // Disc with ring and soft shadow.
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.3)";
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = stale ? palette.halo : fill;
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 2;
    if (stale) ctx.setLineDash([3, 2]);
    ctx.strokeStyle = stale ? fill : palette.halo;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Bus pictogram from the site icon set (stroke-only paths, dots are zero-length segments).
    const size = r * 1.25;
    ctx.save();
    ctx.translate(x - size / 2, y - size / 2);
    ctx.scale(size / 24, size / 24);
    ctx.lineWidth = 2.1;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = ink;
    for (const path of busGlyph()) ctx.stroke(path);
    ctx.restore();
    ctx.globalAlpha = 1;
    this.hits.push({ id: item.id, x, y, r: r + 5 });
    this.hits.push({ id: item.id, x: px + (w + r * 0.65) / 2, y, r: ph / 2 + 2 });
  }

  private drawUser([lon, lat]: [number, number]) {
    const p = this.map.project([lon, lat]);
    const { ctx, palette } = this;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 14, 0, Math.PI * 2);
    ctx.fillStyle = palette.user;
    ctx.globalAlpha = 0.15;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = palette.user;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = palette.halo;
    ctx.stroke();
  }
}
