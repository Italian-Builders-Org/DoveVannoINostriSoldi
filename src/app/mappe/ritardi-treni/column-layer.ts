import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from "maplibre-gl";
import type { Rgb } from "@/lib/comuni-map/scale";

/**
 * One round column per station on the MapLibre camera. Flat discs in 2D, the
 * same discs raised in 3D. Position and shape are uploaded once; width, height
 * and colour change with the figure shown and the shader blends the old
 * picture into the new one.
 */
const SIDES = 20;
const MORPH_MS = 650;
const TILT_MS = 700;
/** Height, colour and width: old and new. */
const STRIDE = 10;

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_shape; layout(location=1) in vec2 a_place;
layout(location=2) in vec4 a_from; layout(location=3) in float a_from_r; layout(location=4) in vec4 a_to; layout(location=5) in float a_to_r;
uniform mat4 u_matrix; uniform float u_time, u_unit, u_rise; uniform int u_hover, u_chosen; uniform float u_dark;
out vec3 v_colour; out float v_edge; flat out float v_top; out float v_up;
void main() {
  float radius = mix(a_from_r, a_to_r, u_time);
  if (radius < 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  bool live = gl_InstanceID == u_hover || gl_InstanceID == u_chosen;
  float high = mix(a_from.x, a_to.x, u_time), wide = radius * (live ? 1.18 : 1.0);
  vec3 colour = mix(a_from.yzw, a_to.yzw, u_time);
  v_top = a_shape.z > 1.5 ? 1.0 : 0.0; v_up = min(a_shape.z, 1.0); v_edge = length(a_shape.xy) * (v_top > 0.5 ? 1.0 : 0.0);
  float light = dot(a_shape.xy, normalize(vec2(-0.7, 0.72)));
  v_colour = v_top > 0.5 ? mix(colour, vec3(1.0), u_dark > 0.5 ? 0.10 : 0.0) : colour * (u_dark > 0.5 ? 0.66 + 0.22 * light : 0.82 + 0.14 * light);
  if (live) v_colour = mix(v_colour, vec3(1.0), 0.28);
  gl_Position = u_matrix * vec4(a_place + a_shape.xy * wide * u_unit, v_up * high * u_rise, 1.0);
}`;
const FS = `#version 300 es
precision highp float; in vec3 v_colour; in float v_edge; flat in float v_top; in float v_up; uniform vec3 u_ink; uniform float u_flat; out vec4 o;
void main() { vec3 c = v_top > 0.5 ? v_colour : v_colour * mix(0.5, 1.0, v_up);
  float ring = smoothstep(0.80, 0.90, v_edge) * u_flat; o = vec4(mix(c, u_ink, ring * 0.85), 1.0); }`;

export type Look = Readonly<{ dark: boolean; ink: Rgb }>;
export type Column = Readonly<{ height: number; radius: number; colour: Rgb }>;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const mercator = (lon: number, lat: number): [number, number] => [(lon + 180) / 360, (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360];

export class ColumnLayer implements CustomLayerInterface {
  readonly id = "stazioni";
  readonly type = "custom" as const;
  readonly renderingMode = "3d" as const;
  onFrame: (() => void) | null = null;
  private map!: MapLibreMap;
  private gl!: WebGL2RenderingContext;
  private program!: WebGLProgram;
  private vao!: WebGLVertexArrayObject;
  private buffer!: WebGLBuffer;
  private at = new Map<string, WebGLUniformLocation | null>();
  private readonly data: Float32Array;
  private readonly places: Float32Array;
  private readonly origin: readonly [number, number];
  private vertices = 0;
  private matrix = new Float64Array(16);
  private morphStart = -Infinity;
  private tiltFrom = 0;
  private tiltTo = 0;
  private tiltStart = -Infinity;
  private hover = -1;
  private chosen = -1;
  private stale = true;
  private ready = false;

  constructor(readonly points: readonly (readonly [number, number])[], private look: Look, private readonly still: boolean) {
    this.data = new Float32Array(points.length * STRIDE);
    this.origin = mercator(12.5, 42);
    this.places = new Float32Array(points.flatMap(([lon, lat]) => { const [x, y] = mercator(lon, lat); return [x - this.origin[0], y - this.origin[1]]; }));
  }
  private time(now: number) { return this.still ? 1 : ease(Math.max(0, Math.min(1, (now - this.morphStart) / MORPH_MS))); }
  private tilt(now: number) { return this.tiltFrom + (this.tiltTo - this.tiltFrom) * (this.still ? 1 : ease(Math.max(0, Math.min(1, (now - this.tiltStart) / TILT_MS)))); }
  /** Pixels per unit of width: stations grow slowly with the zoom, so cities open up; flat discs are a little wider. */
  private grow(now: number) { return (1.32 - 0.32 * this.tilt(now)) * 1.36 ** (this.map.getZoom() - 5.3); }
  private world() { return 512 * 2 ** this.map.getZoom(); }

  setColumns(columns: readonly Column[]) {
    const now = performance.now(), t = this.time(now), d = this.data;
    columns.forEach((column, i) => {
      const k = i * STRIDE, next = [column.height, ...column.colour.map((v) => v / 255), column.radius];
      for (let j = 0; j < 5; j += 1) { d[k + j] = d[k + j]! + (d[k + 5 + j]! - d[k + j]!) * t; d[k + 5 + j] = next[j]!; }
    });
    this.morphStart = now; this.stale = true; this.repaint();
  }
  setLook(look: Look) { this.look = look; this.repaint(); }
  setSolid(solid: boolean) { const now = performance.now(); this.tiltFrom = this.tilt(now); this.tiltTo = solid ? 1 : 0; this.tiltStart = now; this.repaint(); }
  setHover(index: number) { if (index !== this.hover) { this.hover = index; this.repaint(); } }
  setChosen(index: number) { this.chosen = index; this.repaint(); }
  private repaint() { if (this.ready) this.map.triggerRepaint(); }

  private point(x: number, y: number, z: number): [number, number] | null {
    const m = this.matrix, w = m[3]! * x + m[7]! * y + m[11]! * z + m[15]!, box = this.map.getContainer();
    if (w <= 0) return null;
    return [((m[0]! * x + m[4]! * y + m[8]! * z + m[12]!) / w * 0.5 + 0.5) * box.clientWidth, (0.5 - (m[1]! * x + m[5]! * y + m[9]! * z + m[13]!) / w * 0.5) * box.clientHeight];
  }
  /** Foot and top of a column on the screen, with its half width, in CSS pixels. */
  where(i: number): { foot: [number, number]; top: [number, number]; radius: number } | null {
    const now = performance.now(), t = this.time(now), k = i * STRIDE, d = this.data;
    const radius = (d[k + 4]! + (d[k + 9]! - d[k + 4]!) * t) * this.grow(now);
    if (radius < 0.05) return null;
    const x = this.places[i * 2]!, y = this.places[i * 2 + 1]!, high = (d[k]! + (d[k + 5]! - d[k]!) * t) * this.rise(now), foot = this.point(x, y, 0), top = this.point(x, y, high);
    return foot && top ? { foot, top, radius } : null;
  }
  private rise(now: number) { return (this.tilt(now) * 54 * 1.24 ** (this.map.getZoom() - 5.3)) / this.world(); }
  /** The column under a point: the nearest to the reader among those touched, or the closest within reach. */
  pick(x: number, y: number, reach: number): number {
    let best = -1, front = -Infinity, near = -1, gap = reach;
    for (let i = 0; i < this.points.length; i += 1) {
      const at = this.where(i);
      if (!at || Math.abs(at.foot[0] - x) > 80 || at.top[1] - 40 > y || at.foot[1] + 40 < y) continue;
      const [ax, ay] = at.foot, dx = at.top[0] - ax, dy = at.top[1] - ay, length = dx * dx + dy * dy, t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
      const off = Math.hypot(x - ax - dx * t, y - ay - dy * t) - at.radius;
      if (off <= 0) { const closer = this.tiltTo ? ay : -at.radius; if (closer > front) { front = closer; best = i; } } else if (off < gap) { gap = off; near = i; }
    }
    return best >= 0 ? best : near;
  }

  onAdd(map: MapLibreMap, gl: WebGL2RenderingContext) {
    this.map = map; this.gl = gl;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
      const shader = gl.createShader(type)!; gl.shaderSource(shader, source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`Shader: ${gl.getShaderInfoLog(shader)}`);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Programma: ${gl.getProgramInfoLog(program)}`);
    this.program = program;
    // Third number: 0 at the foot, 1 at the top edge of the side, 2 on the lid.
    const shape: number[] = [], ring = (i: number) => { const a = (i / SIDES) * Math.PI * 2; return [Math.cos(a), Math.sin(a)] as const; };
    for (let i = 0; i < SIDES; i += 1) { const [ax, ay] = ring(i), [bx, by] = ring(i + 1); shape.push(ax, ay, 0, bx, by, 0, bx, by, 1, ax, ay, 0, bx, by, 1, ax, ay, 1, 0, 0, 2, ax, ay, 2, bx, by, 2); }
    this.vertices = shape.length / 3;
    this.vao = gl.createVertexArray()!; gl.bindVertexArray(this.vao);
    const fill = (data: Float32Array, use: number) => { const buffer = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data as unknown as BufferSource, use); return buffer; };
    fill(new Float32Array(shape), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    fill(this.places, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
    this.buffer = fill(this.data, gl.DYNAMIC_DRAW);
    ([[2, 4, 0], [3, 1, 4], [4, 4, 5], [5, 1, 9]] as const).forEach(([slot, size, offset]) => { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, size, gl.FLOAT, false, STRIDE * 4, offset * 4); gl.vertexAttribDivisor(slot, 1); });
    gl.bindVertexArray(null);
    this.ready = true;
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const now = performance.now(), m = args.defaultProjectionData.mainMatrix as ArrayLike<number>, [ox, oy] = this.origin;
    for (let i = 0; i < 12; i += 1) this.matrix[i] = m[i]!;
    for (let r = 0; r < 4; r += 1) this.matrix[12 + r] = m[r]! * ox + m[4 + r]! * oy + m[12 + r]!;
    if (this.stale) { gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data as unknown as BufferSource); this.stale = false; }
    const u = (name: string) => { if (!this.at.has(name)) this.at.set(name, gl.getUniformLocation(this.program, name)); return this.at.get(name)!; };
    const { dark, ink } = this.look, rise = this.rise(now), solid = this.tilt(now);
    gl.useProgram(this.program); gl.bindVertexArray(this.vao);
    gl.uniformMatrix4fv(u("u_matrix"), false, new Float32Array(this.matrix));
    gl.uniform1f(u("u_time"), this.time(now)); gl.uniform1f(u("u_unit"), this.grow(now) / this.world()); gl.uniform1f(u("u_rise"), rise); gl.uniform1f(u("u_dark"), dark ? 1 : 0); gl.uniform1f(u("u_flat"), 1 - solid * 0.55);
    gl.uniform1i(u("u_hover"), this.hover); gl.uniform1i(u("u_chosen"), this.chosen);
    gl.uniform3f(u("u_ink"), ink[0] / 255, ink[1] / 255, ink[2] / 255);
    gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthRange(0, 1); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.colorMask(true, true, true, true);
    gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.vertices, this.points.length);
    gl.bindVertexArray(null);
    if ((!this.still && now - this.morphStart < MORPH_MS) || (!this.still && now - this.tiltStart < TILT_MS)) this.map.triggerRepaint();
    this.onFrame?.();
  }
}
