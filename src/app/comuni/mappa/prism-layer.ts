import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibreMap } from "maplibre-gl";
import { NO_OWNER, type ComuniGeometry } from "@/lib/comuni-map/geometry";
import type { Rgb } from "@/lib/comuni-map/scale";

/**
 * Draws the Comuni as prisms on the MapLibre camera. The meshes are uploaded
 * once; heights and colours live in small textures, one texel per Comune, so a
 * new metric, year or level only rewrites 7,894 values and the shader blends
 * the old picture into the new one. A wall is drawn between two neighbours
 * only as tall as the difference between them: when a whole province shares a
 * value its inner walls disappear on their own.
 */
const WIDTH = 128;
const MORPH_MS = 900;
const TILT_MS = 700;
/** Part of the transition used by the wave that crosses the country from south to north. */
const WAVE = 0.45;
/** The occlusion picture has one pixel every SEEN_STEP CSS pixels. */
const SEEN_STEP = 3;
const SEEN_MS = 180;

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
uniform mat4 u_matrix; uniform float u_height; uniform float u_time;
uniform highp sampler2D u_values; uniform sampler2D u_from; uniform sampler2D u_to;
ivec2 cell(uint id) { return ivec2(int(id) % ${WIDTH}, int(id) / ${WIDTH}); }
float phase(vec4 v) { float t = clamp((u_time - v.b * ${WAVE}) / ${1 - WAVE}, 0.0, 1.0); return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0; }
float tall(uint id) { if (id == ${NO_OWNER}u) return 0.0; vec4 v = texelFetch(u_values, cell(id), 0); return mix(v.r, v.g, phase(v)); }
vec4 tint(uint id) { if (id == ${NO_OWNER}u) return vec4(0.0); vec4 v = texelFetch(u_values, cell(id), 0); return mix(texelFetch(u_from, cell(id), 0), texelFetch(u_to, cell(id), 0), phase(v)); }
float focus(uint id) { return id == ${NO_OWNER}u ? 0.0 : texelFetch(u_values, cell(id), 0).a; }
`;
const ROOF_VS = `${HEAD}
in vec2 a_pos; in uint a_id; out vec3 v_colour; flat out uint v_id;
void main() { vec4 c = tint(a_id); v_colour = c.rgb; v_id = a_id; float f = focus(a_id);
  v_colour = mix(v_colour, vec3(1.0), f * 0.22);
  gl_Position = u_matrix * vec4(a_pos, tall(a_id) * u_height, 1.0); }`;
const WALL_VS = `${HEAD}
in vec4 a_seg; in uvec2 a_ids; uniform float u_dark; out vec3 v_colour; out float v_rise; flat out uint v_id;
void main() { float a = tall(a_ids.x), b = tall(a_ids.y); bool first = a >= b; uint id = first ? a_ids.x : a_ids.y;
  float high = max(a, b), low = min(a, b); vec2 p = (gl_VertexID & 1) == 0 ? a_seg.xy : a_seg.zw; bool up = gl_VertexID > 1;
  vec2 d = normalize(a_seg.zw - a_seg.xy + vec2(1e-6, 0.0)); vec2 n = vec2(-d.y, d.x) * (first ? -1.0 : 1.0);
  float lit = dot(n, normalize(vec2(-0.75, -0.66)));
  vec4 c = tint(id); v_id = id; v_rise = up ? 1.0 : 0.0;
  v_colour = mix(c.rgb, vec3(1.0), focus(id) * 0.18) * (u_dark > 0.5 ? 0.70 + 0.24 * lit : 0.80 + 0.16 * lit);
  float grey = dot(v_colour, vec3(0.299, 0.587, 0.114)); v_colour = max(vec3(0.0), mix(vec3(grey), v_colour, 1.35));
  float z = (up ? high : low) * u_height; gl_Position = high - low < 1e-6 ? vec4(2.0, 2.0, 2.0, 1.0) : u_matrix * vec4(p, z, 1.0); }`;
const ROOF_FS = `#version 300 es
precision highp float; precision highp int; in vec3 v_colour; flat in uint v_id; out vec4 o;
void main() { o = vec4(v_colour, 1.0); }`;
const WALL_FS = `#version 300 es
precision highp float; precision highp int; in vec3 v_colour; in float v_rise; flat in uint v_id; out vec4 o;
void main() { o = vec4(v_colour * mix(0.42, 1.0, v_rise), 1.0); }`;
const PICK_FS = `#version 300 es
precision highp float; precision highp int; flat in uint v_id; out vec4 o;
void main() { uint n = v_id + 1u; o = vec4(float(n & 255u) / 255.0, float((n >> 8u) & 255u) / 255.0, 0.0, 1.0); }`;
const LINE_VS = `${HEAD}
in vec4 a_seg; in uvec2 a_ids; in float a_kind;
uniform vec2 u_screen; uniform vec4 u_width; uniform vec4 u_alpha; uniform vec3 u_ink; uniform float u_only; uniform float u_ground; uniform uint u_member; uniform sampler2D u_group; uniform float u_lift;
uniform float u_soft; out vec4 v_colour; out float v_side; out float v_along; flat out float v_len;
float member(uint id) { return id == ${NO_OWNER}u ? 0.0 : texelFetch(u_group, cell(id), 0).r; }
void main() { int kind = int(a_kind + 0.5); float width = u_width[kind], alpha = u_alpha[kind];
  if (u_only > 0.5) { bool edge = member(a_ids.x) != member(a_ids.y); width = edge ? u_width.x : 0.0; alpha = edge ? u_alpha.x : 0.0; }
  if (width <= 0.0 || alpha <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); v_colour = vec4(0.0); v_side = v_along = v_len = 0.0; return; }
  float z = u_ground > 0.5 ? 0.0 : max(tall(a_ids.x), tall(a_ids.y)) * u_height;
  if (u_only > 0.5) z = (member(a_ids.x) > 0.5 ? tall(a_ids.x) : tall(a_ids.y)) * u_height;
  vec4 a = u_matrix * vec4(a_seg.xy, z, 1.0), b = u_matrix * vec4(a_seg.zw, z, 1.0);
  vec2 sa = a.xy / a.w * u_screen, sb = b.xy / b.w * u_screen, dir = sb - sa; float len = length(dir); dir = len > 1e-4 ? dir / len : vec2(1.0, 0.0);
  float half_ = width * 0.5 + 0.7, reach = u_soft > 0.5 ? half_ : min(half_, 1.0); vec2 n = vec2(-dir.y, dir.x); float end = (gl_VertexID & 1) == 0 ? -1.0 : 1.0, side = gl_VertexID > 1 ? 1.0 : -1.0;
  vec4 p = end < 0.0 ? a : b; p.xy += (n * side * half_ + dir * end * reach) / u_screen * p.w; p.z -= u_lift * p.w;
  gl_Position = p; v_colour = vec4(u_ink, alpha); v_side = side * half_; v_len = len; v_along = end < 0.0 ? -reach : len + reach; }`;
const LINE_FS = `#version 300 es
precision highp float; in vec4 v_colour; in float v_side; in float v_along; flat in float v_len; uniform float u_half; uniform float u_soft; out vec4 o;
void main() { float w = u_soft > 0.5 ? pow(max(0.0, 1.0 - length(vec2(v_side, max(0.0, max(-v_along, v_along - v_len)))) / u_half), 2.0) : 1.0 - smoothstep(u_half - 0.7, u_half + 0.7, abs(v_side));
  float a = v_colour.a * w; o = vec4(v_colour.rgb * a, a); }`;

type Program = { program: WebGLProgram; at: Map<string, WebGLUniformLocation | null> };
export type Picture = Readonly<{ heights: Float32Array; colours: Uint8Array }>;
export type Look = Readonly<{ dark: boolean; ink: Rgb; bold: Rgb; glow: Rgb | null }>;
export type LineLevel = 0 | 1 | 2;

function multiply(a: ArrayLike<number>, b: ArrayLike<number>): Float64Array {
  const out = new Float64Array(16);
  for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) out[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!;
  return out;
}
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export class PrismLayer implements CustomLayerInterface {
  readonly id = "comuni-prismi";
  readonly type = "custom" as const;
  readonly renderingMode = "3d" as const;
  /** Called after each frame, with the camera matrix: the labels follow the roofs. */
  onFrame: (() => void) | null = null;

  private map!: MapLibreMap;
  private gl!: WebGL2RenderingContext;
  private programs = {} as Record<"roof" | "wall" | "line" | "roofPick" | "wallPick", Program>;
  private vao = {} as Record<"roof" | "wall" | "line", WebGLVertexArrayObject>;
  private textures = {} as Record<"values" | "from" | "to" | "group", WebGLTexture>;
  private pickTarget!: WebGLFramebuffer;
  private seenTarget!: { frame: WebGLFramebuffer; colour: WebGLTexture; depth: WebGLRenderbuffer; width: number; height: number };
  private readonly rows: number;
  private readonly values: Float32Array;
  private colourFrom: Uint8Array;
  private colourTo: Uint8Array;
  private morphStart = -Infinity;
  private tiltFrom = 0;
  private tiltTo = 0;
  private tiltStart = -Infinity;
  private pending = new Map<string, { x: number; y: number; done: (owner: number | null) => void }>();
  private hovered: number[] = [];
  private grouped = false;
  private level: LineLevel = 0;
  private matrix: Float64Array = new Float64Array(16);
  private ready = false;

  constructor(private readonly geometry: ComuniGeometry, private look: Look, private readonly still: boolean) {
    this.rows = Math.ceil(geometry.count / WIDTH);
    this.values = new Float32Array(WIDTH * this.rows * 4);
    this.colourFrom = new Uint8Array(WIDTH * this.rows * 4);
    this.colourTo = new Uint8Array(WIDTH * this.rows * 4);
    for (let i = 0; i < geometry.count; i += 1) this.values[i * 4 + 2] = 1 - geometry.centre[i * 2 + 1]! / geometry.extent[1];
  }

  private phase(i: number, now: number): number {
    const time = this.still ? 1 : Math.min(1, (now - this.morphStart) / MORPH_MS);
    return ease(Math.max(0, Math.min(1, (time - this.values[i * 4 + 2]! * WAVE) / (1 - WAVE))));
  }
  private tilt(now: number): number {
    const t = this.still ? 1 : Math.min(1, Math.max(0, (now - this.tiltStart) / TILT_MS));
    return this.tiltFrom + (this.tiltTo - this.tiltFrom) * ease(t);
  }

  setPicture(picture: Picture) {
    const now = performance.now();
    for (let i = 0; i < this.geometry.count; i += 1) {
      const t = this.phase(i, now), at = i * 4;
      this.values[at] = this.values[at]! + (this.values[at + 1]! - this.values[at]!) * t;
      this.values[at + 1] = picture.heights[i]!;
      for (let k = 0; k < 4; k += 1) this.colourFrom[at + k] = Math.round(this.colourFrom[at + k]! + (this.colourTo[at + k]! - this.colourFrom[at + k]!) * t);
    }
    this.colourTo.set(picture.colours);
    this.morphStart = now;
    this.upload();
  }
  setLook(look: Look) { this.look = look; this.repaint(); }
  setLevel(level: LineLevel) { this.level = level; this.repaint(); }
  setSolid(solid: boolean) {
    const now = performance.now();
    this.tiltFrom = this.tilt(now); this.tiltTo = solid ? 1 : 0; this.tiltStart = now; this.repaint();
  }
  /** Comuni drawn lighter: the one under the pointer, or its whole province or Region. */
  setHover(owners: number[]) {
    for (const i of this.hovered) this.values[i * 4 + 3] = 0;
    for (const i of owners) this.values[i * 4 + 3] = 1;
    this.hovered = owners;
    this.uploadValues();
  }
  /** Comuni inside the selection outline. */
  setSelection(owners: number[]) {
    const group = new Uint8Array(WIDTH * this.rows * 4);
    for (const i of owners) group[i * 4] = 255;
    this.grouped = owners.length > 0;
    if (this.ready) this.write("group", group);
    this.pendingGroup = group;
    this.repaint();
  }
  private pendingGroup: Uint8Array | null = null;
  /** Point in CSS pixels; the answer arrives with the next frame. A newer request with the same key replaces the older one. */
  pick(key: string, x: number, y: number, done: (owner: number | null) => void) { this.pending.set(key, { x, y, done }); this.repaint(); }

  /**
   * Whether the roof under a screen point really belongs to that Comune, or a
   * taller neighbour stands in front. The answer comes from a small picture of
   * the map drawn with one colour per Comune, redone a few times per second.
   */
  uncovered(owner: number, x: number, y: number): boolean {
    const seen = this.seen;
    if (!seen) return true;
    const px = Math.floor(x / SEEN_STEP), py = seen.height - 1 - Math.floor(y / SEEN_STEP);
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const cx = px + dx, cy = py + dy;
      if (cx < 0 || cy < 0 || cx >= seen.width || cy >= seen.height) continue;
      const at = (cy * seen.width + cx) * 4;
      if (seen.data[at]! + seen.data[at + 1]! * 256 === owner + 1) return true;
    }
    return false;
  }
  private seen: { data: Uint8Array; width: number; height: number } | null = null;
  private seenAt = -Infinity;
  private seenKey = "";

  /** Screen position of a point on a roof, in CSS pixels, or null behind the camera. */
  project(owner: number, x: number, y: number): [number, number] | null {
    const now = performance.now(), at = owner * 4;
    return this.place(x, y, (this.values[at]! + (this.values[at + 1]! - this.values[at]!) * this.phase(owner, now)) * this.heightNow(now));
  }
  /** The same for a point on the ground, inside or outside the country. */
  place(x: number, y: number, z = 0): [number, number] | null {
    const m = this.matrix, w = m[3]! * x + m[7]! * y + m[11]! * z + m[15]!;
    if (w <= 0) return null;
    const box = this.map.getContainer();
    return [((m[0]! * x + m[4]! * y + m[8]! * z + m[12]!) / w * 0.5 + 0.5) * box.clientWidth, (0.5 - (m[1]! * x + m[5]! * y + m[9]! * z + m[13]!) / w * 0.5) * box.clientHeight];
  }

  /** Heights shrink as the camera gets closer, and stay low even at national scale: the map must read as a relief, not as a skyline. */
  private heightNow(now: number): number { return this.tilt(now) * 0.0021 * 2 ** (-Math.max(-1, this.map.getZoom() - 5) * 0.8); }
  private repaint() { if (this.ready) this.map.triggerRepaint(); }

  onAdd(map: MapLibreMap, gl: WebGL2RenderingContext) {
    this.map = map; this.gl = gl;
    this.programs = {
      roof: this.compile(ROOF_VS, ROOF_FS), wall: this.compile(WALL_VS, WALL_FS), line: this.compile(LINE_VS, LINE_FS),
      roofPick: this.compile(ROOF_VS, PICK_FS), wallPick: this.compile(WALL_VS, PICK_FS),
    };
    const g = this.geometry, buffer = (target: number, data: ArrayBufferView) => { const b = gl.createBuffer()!; gl.bindBuffer(target, b); gl.bufferData(target, data as unknown as BufferSource, gl.STATIC_DRAW); return b; };
    this.vao.roof = gl.createVertexArray()!; gl.bindVertexArray(this.vao.roof);
    buffer(gl.ARRAY_BUFFER, g.roofPosition); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    buffer(gl.ARRAY_BUFFER, g.roofOwner); gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_SHORT, 0, 0);
    buffer(gl.ELEMENT_ARRAY_BUFFER, g.roofIndex);
    const segment = buffer(gl.ARRAY_BUFFER, g.segment), owner = buffer(gl.ARRAY_BUFFER, g.segmentOwner), kind = buffer(gl.ARRAY_BUFFER, g.segmentKind);
    for (const name of ["wall", "line"] as const) {
      this.vao[name] = gl.createVertexArray()!; gl.bindVertexArray(this.vao[name]);
      gl.bindBuffer(gl.ARRAY_BUFFER, segment); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(0, 1);
      gl.bindBuffer(gl.ARRAY_BUFFER, owner); gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 2, gl.UNSIGNED_SHORT, 0, 0); gl.vertexAttribDivisor(1, 1);
      if (name === "line") { gl.bindBuffer(gl.ARRAY_BUFFER, kind); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, false, 0, 0); gl.vertexAttribDivisor(2, 1); }
    }
    gl.bindVertexArray(null);
    for (const name of ["values", "from", "to", "group"] as const) {
      const texture = gl.createTexture()!; this.textures[name] = texture; gl.bindTexture(gl.TEXTURE_2D, texture);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    }
    const target = (width: number, height: number) => {
      const colour = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, colour); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      const depth = gl.createRenderbuffer()!; gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
      const frame = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colour, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      return { frame, colour, depth, width, height };
    };
    const before = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    this.pickTarget = target(1, 1).frame; this.seenTarget = target(4, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, before);
    this.ready = true;
    this.write("group", this.pendingGroup ?? new Uint8Array(WIDTH * this.rows * 4));
    this.upload();
  }

  private compile(vertex: string, fragment: string): Program {
    const { gl } = this, program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!; gl.shaderSource(shader, source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`Shader: ${gl.getShaderInfoLog(shader)}`);
      gl.attachShader(program, shader);
    }
    ["a_pos", "a_seg"].forEach((name) => gl.bindAttribLocation(program, 0, name));
    ["a_id", "a_ids"].forEach((name) => gl.bindAttribLocation(program, 1, name));
    gl.bindAttribLocation(program, 2, "a_kind");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Programma: ${gl.getProgramInfoLog(program)}`);
    return { program, at: new Map() };
  }
  private at({ program, at }: Program, name: string) {
    if (!at.has(name)) at.set(name, this.gl.getUniformLocation(program, name));
    return at.get(name)!;
  }
  private write(name: "values" | "from" | "to" | "group", data: Float32Array | Uint8Array) {
    const { gl } = this, floats = data instanceof Float32Array;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.textures[name]);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, floats ? gl.RGBA32F : gl.RGBA8, WIDTH, this.rows, 0, gl.RGBA, floats ? gl.FLOAT : gl.UNSIGNED_BYTE, data);
  }
  /** Textures are written inside a frame, where MapLibre expects the GL state to move. */
  private stale = { values: false, colours: false };
  private uploadValues() { this.stale.values = true; this.repaint(); }
  private upload() { this.stale = { values: true, colours: true }; this.repaint(); }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const now = performance.now(), g = this.geometry;
    if (this.stale.values) this.write("values", this.values);
    if (this.stale.colours) { this.write("from", this.colourFrom); this.write("to", this.colourTo); }
    this.stale = { values: false, colours: false };
    const place = new Float64Array(16); place[0] = place[5] = g.step; place[10] = place[15] = 1; place[12] = g.origin[0]; place[13] = g.origin[1];
    this.matrix = multiply(args.defaultProjectionData.mainMatrix as ArrayLike<number>, place);
    const time = this.still ? 1 : Math.min(1, (now - this.morphStart) / MORPH_MS), height = this.heightNow(now);
    const activate = (program: Program, matrix: Float64Array = this.matrix) => {
      gl.useProgram(program.program);
      gl.uniformMatrix4fv(this.at(program, "u_matrix"), false, new Float32Array(matrix));
      gl.uniform1f(this.at(program, "u_height"), height); gl.uniform1f(this.at(program, "u_time"), time);
      (["values", "from", "to", "group"] as const).forEach((name, unit) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, this.textures[name]); gl.uniform1i(this.at(program, `u_${name}`), unit); });
    };
    const solid = height > 1e-9;
    const roofs = (program: Program, matrix?: Float64Array) => { activate(program, matrix); gl.bindVertexArray(this.vao.roof); gl.drawElements(gl.TRIANGLES, g.roofIndex.length, gl.UNSIGNED_INT, 0); };
    const walls = (program: Program, matrix?: Float64Array) => {
      if (!solid) return;
      activate(program, matrix); gl.uniform1f(this.at(program, "u_dark"), this.look.dark ? 1 : 0);
      gl.bindVertexArray(this.vao.wall); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, g.segmentKind.length);
    };
    const canvas = this.map.getCanvas(), box = this.map.getContainer(), dpr = canvas.width / Math.max(1, box.clientWidth);
    const lines = (width: number[], alpha: number[], ink: Rgb, options: { only?: boolean; ground?: boolean; soft?: boolean; lift?: number }) => {
      const program = this.programs.line; activate(program);
      gl.uniform2f(this.at(program, "u_screen"), canvas.width / 2, canvas.height / 2);
      gl.uniform4f(this.at(program, "u_width"), ...(width.map((w) => w * dpr) as [number, number, number, number]));
      gl.uniform4f(this.at(program, "u_alpha"), ...(alpha as [number, number, number, number]));
      gl.uniform3f(this.at(program, "u_ink"), ink[0] / 255, ink[1] / 255, ink[2] / 255);
      gl.uniform1f(this.at(program, "u_only"), options.only ? 1 : 0); gl.uniform1f(this.at(program, "u_ground"), options.ground ? 1 : 0);
      gl.uniform1f(this.at(program, "u_soft"), options.soft ? 1 : 0); gl.uniform1f(this.at(program, "u_lift"), options.lift ?? 0);
      gl.uniform1f(this.at(program, "u_half"), Math.max(...width) * dpr * 0.5);
      gl.bindVertexArray(this.vao.line); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, g.segmentKind.length);
    };

    gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.enable(gl.DEPTH_TEST); gl.depthRange(0, 1); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.colorMask(true, true, true, true);
    /** Draws one colour per Comune in an off-screen target and reads it back. */
    const identify = (frame: WebGLFramebuffer, width: number, height_: number, matrix: Float64Array) => {
      const before = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null, port = gl.getParameter(gl.VIEWPORT) as Int32Array;
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.viewport(0, 0, width, height_); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      roofs(this.programs.roofPick, matrix); walls(this.programs.wallPick, matrix);
      const data = new Uint8Array(width * height_ * 4); gl.readPixels(0, 0, width, height_, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.bindFramebuffer(gl.FRAMEBUFFER, before); gl.viewport(port[0]!, port[1]!, port[2]!, port[3]!);
      return data;
    };
    for (const [key, { x, y, done }] of [...this.pending]) {
      this.pending.delete(key);
      // The picked pixel is stretched over a 1x1 target, so only one pixel is ever shaded and read.
      const zoom = new Float64Array(16), w = box.clientWidth, h = box.clientHeight, nx = (x / w) * 2 - 1, ny = 1 - (y / h) * 2;
      zoom[0] = w; zoom[5] = h; zoom[10] = zoom[15] = 1; zoom[12] = -nx * w; zoom[13] = -ny * h;
      const pixel = identify(this.pickTarget, 1, 1, multiply(zoom, this.matrix)), id = pixel[0]! + pixel[1]! * 256, answer = pixel[3]! && id ? id - 1 : null;
      queueMicrotask(() => done(answer));
    }
    const moving = time < 1 || now - this.tiltStart < TILT_MS, key = `${this.matrix.join()}|${height}|${this.morphStart}|${moving}`;
    if (!solid) this.seen = null;
    else if (key !== this.seenKey) {
      if (now - this.seenAt >= SEEN_MS) {
        const wide = Math.max(1, Math.ceil(box.clientWidth / SEEN_STEP)), high = Math.max(1, Math.ceil(box.clientHeight / SEEN_STEP)), to = this.seenTarget;
        if (to.width !== wide || to.height !== high) {
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, to.colour); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, wide, high, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          gl.bindRenderbuffer(gl.RENDERBUFFER, to.depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, wide, high);
          to.width = wide; to.height = high;
        }
        this.seen = { data: identify(to.frame, wide, high, this.matrix), width: wide, height: high };
        this.seenAt = now; this.seenKey = key;
      } else this.map.triggerRepaint();
    }

    const zoomLevel = this.map.getZoom(), near = Math.max(0, Math.min(1, (zoomLevel - 6) / 3));
    gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // A soft light along the coast lifts the country off the background.
    // Taking the brightest of the overlapping strips keeps it even along the bends.
    gl.depthMask(false); gl.blendEquation(gl.MAX);
    if (this.look.glow) lines([0, 0, 0, 34], [0, 0, 0, this.look.dark ? 0.42 : 0.3], this.look.glow, { ground: true, soft: true });
    gl.depthMask(true); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
    roofs(this.programs.roof); walls(this.programs.wall);
    gl.enable(gl.BLEND); gl.depthMask(false);
    const comune = this.level === 0 ? (0.06 + 0.3 * near) : 0, province = this.level <= 1 ? 0.3 + 0.2 * near : 0;
    const base = 0.6 + 0.5 * near;
    lines([comune ? base : 0, province ? base + 0.25 : 0, base + 0.5, base + 0.3], [comune, province, this.look.dark ? 0.62 : 0.8, 0.5], this.look.ink, { lift: 0.00004 });
    if (this.grouped) lines([2.6, 0, 0, 0], [1, 0, 0, 0], this.look.bold, { only: true, lift: 0.0002 });
    gl.depthMask(true); gl.bindVertexArray(null);
    if (moving) this.map.triggerRepaint();
    this.onFrame?.();
  }
}
