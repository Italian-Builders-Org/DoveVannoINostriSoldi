// Builds every DVNS brand asset from two sources of truth:
// - src/lib/brand/mark.ts: geometry of the mark ("D a spicchi"), shared with
//   the inline <BrandMark> used by the site;
// - scripts/brand/wordmark-outlines.json: Geist outlines of the wordmark
//   strings (see outline-wordmark.py), so no output depends on local fonts.
// SVG masters are written as text; PNG and ICO are rasterised from those SVGs
// with sharp. `--check` regenerates in memory and fails on any difference:
// SVG byte for byte, rasters pixel by pixel (a ±2 tolerance absorbs encoder
// differences between platforms, not a changed drawing).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { BRAND_COLORS, markGeometry } from "../../src/lib/brand/mark.ts";

const root = process.cwd();
const checkOnly = process.argv.includes("--check");
const words = JSON.parse(await readFile(path.join(root, "scripts/brand/wordmark-outlines.json"), "utf8"));

// Brand colours. The mark is green and red on every ground (BRAND_COLORS
// hold above 3:1 on white and on black); only the wordmark text switches
// between ink and white. Night is the ground of app icons and social cards.
const COLOR = { ...BRAND_COLORS, ink: "#111418", white: "#ffffff", night: "#0e0e10", slate: "#4d5560", mist: "#a3aab4" };
const LIGHT = { fg: COLOR.green, accent: COLOR.red, text: COLOR.ink };
const DARK = { fg: COLOR.green, accent: COLOR.red, text: COLOR.white };
const MONO = { fg: COLOR.ink, accent: COLOR.ink, text: COLOR.ink };
const MONO_WHITE = { fg: COLOR.white, accent: COLOR.white, text: COLOR.white };

const n = (value) => String(Math.round(value * 100) / 100);
const MODULE = 12; // 120-unit mark = 10 modules
const CLEAR = 2 * MODULE; // clear space = stem width

function mark(optic, palette, placement = {}) {
  const geometry = markGeometry(optic, placement);
  return (
    `<path d="${geometry.stem}" fill="${palette.fg}"/>` +
    geometry.segments.map((segment) => `<path d="${segment.d}" fill="${segment.accent ? palette.accent : palette.fg}"/>`).join("")
  );
}

function svg(width, height, body, label) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(width)} ${n(height)}" role="img" aria-label="${label}">${body}</svg>\n`;
}

function word(key, x, baseline, size, fill) {
  return `<path transform="translate(${n(x)} ${n(baseline)}) scale(${n(size / 100)})" d="${words[key].d}" fill="${fill}"/>`;
}
const wordWidth = (key, size) => (words[key].width * size) / 100;
const cap = (size) => (words.name.capHeight * size) / 100;
/** A wordmark line ending with the question mark in the accent colour. */
function question(key, x, baseline, size, palette) {
  const after = x + wordWidth(key, size) + (words.questionOffset * size) / 100;
  return word(key, x, baseline, size, palette.text) + word("question", after, baseline, size, palette.accent);
}
const questionWidth = (key, size) => wordWidth(key, size) + ((words.questionOffset + words.question.width) * size) / 100;

const NAME = "Dove vanno i nostri soldi?";
const MARK_W = 90; // display optic: stem 24 + gap 6 + R 60
const markW = (optic) => markGeometry(optic).width;

// Lockups on the 12-unit module: mark 120 tall, text 3 modules from the mark.
// The optic follows the same rule as everywhere else, on the height the mark
// is shown at: the default files are for screens (mark 28–63 px, text optic);
// the -display files are for print, covers and anything with the mark ≥64 px.
function horizontal(palette, optic = "text") {
  const size = 80;
  const x = CLEAR + markW(optic) + 3 * MODULE;
  const width = x + questionWidth("name", size) + CLEAR;
  const baseline = CLEAR + (120 + cap(size)) / 2;
  return svg(width, 120 + 2 * CLEAR, mark(optic, palette, { x: CLEAR, y: CLEAR }) + question("name", x, baseline, size, palette), NAME);
}
function vertical(palette, optic = "text") {
  const size = 40;
  const lead = 46;
  const width = Math.max(wordWidth("line1", size), questionWidth("line2", size), markW(optic)) + 2 * CLEAR;
  const first = CLEAR + 120 + 2 * MODULE + cap(size);
  const body =
    // Optical centre: the D's mass sits on its stem, so the mark moves right
    // by 4% of its width (the same correction as the app icons).
    mark(optic, palette, { x: (width - markW(optic)) / 2 + markW(optic) * 0.04, y: CLEAR }) +
    word("line1", (width - wordWidth("line1", size)) / 2, first, size, palette.text) +
    question("line2", (width - questionWidth("line2", size)) / 2, first + lead, size, palette);
  return svg(width, first + lead + CLEAR, body, NAME);
}
function short(palette) {
  const size = 92;
  const x = CLEAR + markW("text") + 3 * MODULE;
  const width = x + wordWidth("short", size) + CLEAR;
  return svg(width, 120 + 2 * CLEAR, mark("text", palette, { x: CLEAR, y: CLEAR }) + word("short", x, CLEAR + (120 + cap(size)) / 2, size, palette.text), "DVNS");
}
function shortVertical(palette) {
  const size = 46;
  const width = Math.max(wordWidth("short", size), markW("text")) + 2 * CLEAR;
  const baseline = CLEAR + 120 + 2 * MODULE + cap(size);
  const body = mark("text", palette, { x: (width - markW("text")) / 2 + markW("text") * 0.04, y: CLEAR }) + word("short", (width - wordWidth("short", size)) / 2, baseline, size, palette.text);
  return svg(width, baseline + CLEAR, body, "DVNS");
}
function markOnly(optic, palette, label = "DVNS") {
  const geometry = markGeometry(optic);
  return svg(geometry.width, geometry.height, mark(optic, palette), label);
}

// Pixel-fitted favicon frames, same optic rule as everywhere (mark height
// 12 and 24 px: micro; 36 px: text). Stems, gaps and cuts on whole pixels.
// Favicon frames, same optic rule as everywhere (mark 12 px: micro; 24 px:
// micro; 36 px: text). Every void is a whole number of pixels.
// 16 px is drawn by hand: at this size any antialiased curve turns into a
// brown or grey halo, so the mark is full pixels of three colours. Four
// wedges like the official mark, split by one-pixel rows near the data
// angles (76°, 104°, 127°): accent rows 2–5, then rows 7–8, row 10, rows
// 12–13. Stem 3, gap 1; the counter stays open.
const PIXELS_16 = [
  "................",
  "................",
  "...SSS.AAA......",
  "...SSS.AAAA.....",
  "...SSS.AAAAA....",
  "...SSS...AAAA...",
  "...SSS..........",
  "...SSS....WWW...",
  "...SSS....WWW...",
  "...SSS..........",
  "...SSS...WWWW...",
  "...SSS..........",
  "...SSS.WWWW.....",
  "...SSS.WWW......",
  "................",
  "................",
];
function pixelArt(rows, palette) {
  const fill = { S: palette.fg, W: palette.fg, A: palette.accent };
  let rects = "";
  rows.forEach((row, y) => {
    // Merge horizontal runs of the same colour into one rect.
    for (let x = 0; x < row.length; ) {
      const c = row[x];
      let end = x;
      while (end < row.length && row[end] === c) end++;
      if (fill[c]) rects += `<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${fill[c]}"/>`;
      x = end;
    }
  });
  return `<g shape-rendering="crispEdges">${rects}</g>`;
}
// 32 px: micro geometry at scale 0.2 lands on whole pixels (stem 6, gap 2,
// ring 6, cuts 2). 48 px: text optic; the oblique
// cuts get +0.5 px over the 2 px gap, because antialiasing makes a diagonal
// channel read thinner than a straight one.
const PIXEL_FRAMES = {
  32: { optic: "micro", x: 6, y: 4, scale: 0.2, radius: 6 },
  48: { optic: "text", x: 10, y: 6, scale: 0.3, radius: 9, tune: { stem: 80 / 3, gap: 20 / 3, slit: 25 / 3, r: 35 } },
};
// Browser tab favicons sit on a white tile: the coloured mark on white is
// the official look, and it reads on both light and dark tab strips.
function pixelTile(size) {
  const ground = (radius) => `<rect width="${size}" height="${size}" rx="${radius}" fill="${COLOR.white}"/>`;
  if (size === 16) return svg(16, 16, ground(3) + pixelArt(PIXELS_16, LIGHT), "DVNS");
  const { optic, radius, ...placement } = PIXEL_FRAMES[size];
  return svg(size, size, ground(radius) + mark(optic, LIGHT, placement), "DVNS");
}
// App icons and avatars follow the size they are shown at, not the file
// size: home screens and feeds display them at 32–90 px, so they use the
// text optic even in the 512 and 1024 px files. Mark 54% of the
// side (62% for the avatar, which is cropped to a circle, not a maskable
// safe zone). The bbox is nudged right by 2% because the D's mass sits on
// its straight stem. `rounded` is for "any" icons; maskable, apple and avatar
// are full-bleed (the platform masks them). `ground: null` leaves the
// square transparent (profile pictures uploaded on any background).
function tile(size, { rounded, markShare = 0.54, ground = COLOR.night }) {
  const height = size * markShare;
  const scale = height / 120;
  const x = (size - markW("text") * scale) / 2 + size * 0.02;
  const y = (size - height) / 2;
  const rect = ground === null ? "" : `<rect width="${size}" height="${size}"${rounded ? ` rx="${n(size * 0.2237)}"` : ""} fill="${ground}"/>`;
  return svg(size, size, rect + mark("text", ground === COLOR.night ? DARK : LIGHT, { x, y, scale }), "DVNS");
}
function transparentMark(size) {
  const height = size * 0.8;
  const scale = height / 120;
  return svg(size, size, mark("display", LIGHT, { x: (size - MARK_W * scale) / 2, y: (size - height) / 2, scale }), "DVNS");
}
// Social cards on a night (or white) ground: mark and title centred as one
// group; the title block (two lines + tagline) is centred on the mark. The
// Open Graph card (1200×630, scale 1) adds the site URL at the bottom; the
// profile covers scale the same group to their height and leave the bottom
// left free, where the platforms overlap the profile picture.
function card(W, H, { scale: k = 1, light = false, url = false } = {}) {
  const palette = light ? LIGHT : DARK;
  const quiet = light ? COLOR.slate : COLOR.mist;
  const markHeight = 288 * k;
  const scale = markHeight / 120;
  const size = 84 * k;
  const lead = 96 * k;
  const gapToText = 80 * k;
  const textWidth = Math.max(questionWidth("line2", size), wordWidth("tagline", 30 * k));
  const left = Math.round((W - (MARK_W * scale + gapToText + textWidth)) / 2);
  const top = (H - markHeight) / 2 - (url ? 16 : 0);
  const textX = left + MARK_W * scale + gapToText;
  // Block from the first cap top to the tagline baseline: cap + lead + 66.
  const block = cap(size) + lead + 66 * k;
  const first = top + (markHeight - block) / 2 + cap(size);
  const body =
    `<rect width="${W}" height="${H}" fill="${light ? COLOR.white : COLOR.night}"/>` +
    mark("display", palette, { x: left, y: top, scale }) +
    word("line1", textX, first, size, palette.text) +
    question("line2", textX, first + lead, size, palette) +
    word("tagline", textX, first + lead + 66 * k, 30 * k, quiet) +
    (url ? word("url", textX, H - 52, 22, quiet) : "");
  return svg(W, H, body, `${NAME} Dati pubblici italiani, con la fonte.`);
}

async function png(svgText, size, height = size) {
  const sized = svgText.replace("<svg ", `<svg width="${size}" height="${height}" `);
  return sharp(Buffer.from(sized)).png({ compressionLevel: 9, palette: false }).toBuffer();
}

function ico(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);
  let offset = 6 + frames.length * 16;
  const entries = frames.map(({ size, data }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size, 0);
    entry.writeUInt8(size, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...frames.map((frame) => frame.data)]);
}

async function pixels(buffer) {
  return sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
}
async function sameRaster(a, b) {
  const [left, right] = await Promise.all([pixels(a), pixels(b)]);
  if (left.info.width !== right.info.width || left.info.height !== right.info.height) return false;
  for (let index = 0; index < left.data.length; index++) if (Math.abs(left.data[index] - right.data[index]) > 2) return false;
  return true;
}
function icoFrames(buffer) {
  const count = buffer.readUInt16LE(4);
  return Array.from({ length: count }, (_, index) => {
    const entry = 6 + index * 16;
    const start = buffer.readUInt32LE(entry + 12);
    return buffer.subarray(start, start + buffer.readUInt32LE(entry + 8));
  });
}

const stale = [];
async function emit(relativePath, content) {
  const outputPath = path.join(root, relativePath);
  if (checkOnly) {
    let existing;
    try {
      existing = await readFile(outputPath);
    } catch {
      stale.push(`${relativePath} (missing)`);
      return;
    }
    let same;
    if (relativePath.endsWith(".png")) same = await sameRaster(existing, content);
    else if (relativePath.endsWith(".ico")) {
      const [a, b] = [icoFrames(existing), icoFrames(content)];
      same = a.length === b.length && (await Promise.all(a.map((frame, index) => sameRaster(frame, b[index])))).every(Boolean);
    } else same = existing.equals(Buffer.from(content));
    if (!same) stale.push(relativePath);
    return;
  }
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, content);
}

// SVG masters.
const masters = {
  "public/brand/dvns-mark.svg": markOnly("display", LIGHT),
  "public/brand/dvns-mark-mono.svg": markOnly("display", MONO),
  "public/brand/dvns-mark-mono-white.svg": markOnly("display", MONO_WHITE),
  "public/brand/dvns-mark-text.svg": markOnly("text", LIGHT),
  "public/brand/dvns-mark-micro.svg": markOnly("micro", LIGHT),
  "public/brand/dvns-logo-horizontal.svg": horizontal(LIGHT),
  "public/brand/dvns-logo-horizontal-dark.svg": horizontal(DARK),
  "public/brand/dvns-logo-vertical.svg": vertical(LIGHT),
  "public/brand/dvns-logo-vertical-dark.svg": vertical(DARK),
  "public/brand/dvns-logo-horizontal-display.svg": horizontal(LIGHT, "display"),
  "public/brand/dvns-logo-horizontal-display-dark.svg": horizontal(DARK, "display"),
  "public/brand/dvns-logo-vertical-display.svg": vertical(LIGHT, "display"),
  "public/brand/dvns-logo-vertical-display-dark.svg": vertical(DARK, "display"),
  "public/brand/dvns-logo-short.svg": short(LIGHT),
  "public/brand/dvns-logo-short-dark.svg": short(DARK),
  "public/brand/dvns-logo-short-vertical.svg": shortVertical(LIGHT),
  "public/brand/dvns-logo-short-vertical-dark.svg": shortVertical(DARK),
};
for (const [file, text] of Object.entries(masters)) await emit(file, text);

// Rasters.
const frames = [];
for (const size of [16, 32, 48]) {
  const data = await png(pixelTile(size), size);
  frames.push({ size, data });
  await emit(`public/brand/icon-${size}.png`, data);
}
await emit("src/app/favicon.ico", ico(frames));
for (const size of [192, 512, 1024]) await emit(`public/brand/icon-${size}.png`, await png(tile(size, { rounded: true }), size));
for (const size of [192, 512]) await emit(`public/brand/icon-maskable-${size}.png`, await png(tile(size, { rounded: false }), size));
await emit("src/app/apple-icon.png", await png(tile(180, { rounded: false }), 180));
await emit("public/brand/dvns-avatar.png", await png(tile(1024, { rounded: false, markShare: 0.62 }), 1024));
await emit("public/brand/dvns-mark-transparent.png", await png(transparentMark(1024), 1024));
const ogCard = await png(card(1200, 630, { url: true }), 1200, 630);
await emit("src/app/opengraph-image.png", ogCard);
await emit("src/app/twitter-image.png", ogCard);

// Brand kit: the files to hand to whoever runs the social profiles, prints
// or writes about the project, named for what they are for. Logos use the
// display optic (they are meant to be shown with the mark at 64 px or more).
const KIT = "brand";
const kitSvg = {
  "logo/dvns-logo-orizzontale-fondo-chiaro": horizontal(LIGHT, "display"),
  "logo/dvns-logo-orizzontale-fondo-scuro": horizontal(DARK, "display"),
  "logo/dvns-logo-verticale-fondo-chiaro": vertical(LIGHT, "display"),
  "logo/dvns-logo-verticale-fondo-scuro": vertical(DARK, "display"),
  "marchio/dvns-marchio-colori": markOnly("display", LIGHT),
  "marchio/dvns-marchio-nero": markOnly("display", MONO),
  "marchio/dvns-marchio-bianco": markOnly("display", MONO_WHITE),
};
for (const [name, text] of Object.entries(kitSvg)) {
  await emit(`${KIT}/${name}.svg`, text);
  // PNG on a transparent ground, mark 480 px tall.
  const [, w, h] = text.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).map(Number);
  const k = 480 / 120;
  await emit(`${KIT}/${name}.png`, await png(text, Math.round(w * k), Math.round(h * k)));
}
await emit(`${KIT}/social/avatar-scuro-1024.png`, await png(tile(1024, { rounded: false, markShare: 0.62 }), 1024));
await emit(`${KIT}/social/avatar-chiaro-1024.png`, await png(tile(1024, { rounded: false, markShare: 0.62, ground: COLOR.white }), 1024));
await emit(`${KIT}/social/anteprima-link-scura-1200x630.png`, ogCard);
// Profile pictures, one per platform at the size it asks for, on white, on
// night and transparent. Mark 62% of the side, like the avatar, because every
// platform crops the picture to a circle.
for (const [platform, size] of [["x", 400], ["instagram", 1080], ["linkedin", 400]]) {
  for (const [name, ground] of [["fondo-bianco", COLOR.white], ["fondo-nero", COLOR.night], ["trasparente", null]]) {
    await emit(`${KIT}/social/profilo-${platform}-${name}-${size}.png`, await png(tile(size, { rounded: false, markShare: 0.62, ground }), size));
  }
}
// Header logo of the state budget PDF (drawn 17 pt square, so the file is square).
await emit("docs/research/state-budget-2025/pdf-logo-48.png", await png(tile(48, { rounded: false, markShare: 0.8, ground: null }), 48));

await emit(`${KIT}/social/anteprima-link-chiara-1200x630.png`, await png(card(1200, 630, { url: true, light: true }), 1200, 630));
for (const [name, W, H] of [["copertina-x", 1500, 500], ["copertina-linkedin", 1584, 396], ["copertina-facebook", 1640, 624]]) {
  // The group is 288 px tall at scale 1; covers give it ~58% of their height.
  await emit(`${KIT}/social/${name}-${W}x${H}.png`, await png(card(W, H, { scale: (H * 0.58) / 288 }), W, H));
}

if (stale.length) {
  console.error(`Stale brand assets; run npm run brand:generate:\n- ${stale.join("\n- ")}`);
  process.exit(1);
}
console.log(checkOnly ? "Brand assets match the SVG masters." : "Generated brand SVG masters, PNG icons, favicon.ico and Open Graph images.");
