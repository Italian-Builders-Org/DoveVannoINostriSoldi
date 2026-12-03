import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";
import "./helpers/register-ts-alias.mjs";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative) => readFileSync(path.join(root, relative));
const { default: manifest } = await import("../src/app/manifest.ts");
const brand = await import("../src/lib/brand/mark.ts");

async function rgba(relative) {
  const { data, info } = await sharp(read(relative)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, ...info };
}

/** Pixels that differ from the background colour sampled in the top-left corner. */
function inkExtent({ data, width, height }) {
  const bg = data.subarray(0, 4);
  let maxDistance = 0;
  let inked = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const diff = Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]);
      if (diff < 24) continue;
      inked++;
      maxDistance = Math.max(maxDistance, Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2));
    }
  }
  return { inked, maxRadius: maxDistance / width };
}

function minAlpha({ data }) {
  let min = 255;
  for (let i = 3; i < data.length; i += 4) min = Math.min(min, data[i]);
  return min;
}

test("the mark's wedges are the 2024 Italian COFOG shares from the repository snapshot", () => {
  const snapshot = JSON.parse(read("src/data/generated/eurostat-cofog-2014-2024.data.json"));
  const rows = snapshot.observations.filter((row) => row.geo === brand.MARK_SOURCE.geo && row.year === brand.MARK_SOURCE.year);
  const total = rows.find((row) => row.function === "TOTAL").amountCents;
  const share = (code) => (100 * rows.find((row) => row.function === code).amountCents) / total;

  const display = brand.markSegments("display");
  const named = display.filter((segment) => segment.code !== "altro");
  for (const segment of named) assert.equal(segment.share, Math.round(share(segment.code) * 10) / 10, segment.code);
  // The named wedges are the largest functions, in descending order; everything else is "altro".
  const ranked = rows.filter((row) => row.function !== "TOTAL").sort((a, b) => b.amountCents - a.amountCents);
  assert.deepEqual(named.map((segment) => segment.code), ranked.slice(0, named.length).map((row) => row.function));
  assert.equal(display.at(-1).code, "altro");
  for (const optic of ["display", "text", "micro"]) {
    const segments = brand.markSegments(optic);
    assert.ok(Math.abs(segments.reduce((sum, segment) => sum + segment.share, 0) - 100) < 0.05, optic);
    // Smaller optical sizes merge the smallest named wedges into "altro"; the accent wedge never changes.
    assert.deepEqual(segments[0], display[0], optic);
  }
  assert.deepEqual(brand.markSegments("display").length, 4);
  assert.deepEqual(brand.markSegments("text").length, 3);
  assert.deepEqual(brand.markSegments("micro").length, 2);
});

test("wedge angles are proportional to the shares they claim", () => {
  for (const optic of ["display", "text", "micro"]) {
    const geometry = brand.markGeometry(optic);
    const segments = brand.markSegments(optic);
    assert.equal(geometry.segments.length, segments.length);
    assert.equal(geometry.segments[0].from, 0);
    assert.equal(geometry.segments.at(-1).to, 180);
    geometry.segments.forEach((segment, index) => {
      assert.ok(Math.abs((segment.to - segment.from) / 180 - segments[index].share / 100) < 1e-9, `${optic} ${index}`);
    });
  }
});

test("optical size follows the rendered pixel size", () => {
  assert.equal(brand.opticForSize(16), "micro");
  assert.equal(brand.opticForSize(27), "micro");
  assert.equal(brand.opticForSize(28), "text");
  assert.equal(brand.opticForSize(63), "text");
  assert.equal(brand.opticForSize(64), "display");
});

test("manifest declares any and maskable icons that exist at their declared size", async () => {
  const icons = manifest().icons;
  const purposes = new Set(icons.map((icon) => `${icon.sizes}:${icon.purpose ?? "any"}`));
  for (const expected of ["192x192:any", "512x512:any", "192x192:maskable", "512x512:maskable"]) assert.ok(purposes.has(expected), expected);
  for (const icon of icons) {
    const file = path.join("public", icon.src);
    assert.ok(existsSync(path.join(root, file)), file);
    const { width, height } = await sharp(read(file)).metadata();
    assert.equal(`${width}x${height}`, icon.sizes, file);
    if (icon.purpose === "maskable") {
      const image = await rgba(file);
      assert.equal(minAlpha(image), 255, `${file} must be full-bleed`);
      const { inked, maxRadius } = inkExtent(image);
      assert.ok(inked > 0, `${file} has no mark`);
      assert.ok(maxRadius <= 0.4, `${file} mark leaves the maskable safe zone (${maxRadius.toFixed(3)})`);
    }
  }
});

test("social avatar keeps the whole mark inside a circular crop", async () => {
  const image = await rgba("public/brand/dvns-avatar.png");
  assert.equal(image.width, image.height);
  assert.equal(minAlpha(image), 255);
  const { inked, maxRadius } = inkExtent(image);
  assert.ok(inked > 0);
  assert.ok(maxRadius <= 0.42, `mark reaches ${maxRadius.toFixed(3)} of the width`);
});

test("favicon.ico carries hinted 16, 32 and 48 px PNG frames", async () => {
  const ico = read("src/app/favicon.ico");
  assert.equal(ico.readUInt16LE(2), 1);
  const count = ico.readUInt16LE(4);
  const sizes = [];
  for (let index = 0; index < count; index++) {
    const entry = 6 + index * 16;
    const size = ico.readUInt8(entry) || 256;
    const bytes = ico.readUInt32LE(entry + 8);
    const offset = ico.readUInt32LE(entry + 12);
    const frame = await sharp(ico.subarray(offset, offset + bytes)).metadata();
    assert.equal(frame.width, size);
    assert.equal(frame.height, size);
    sizes.push(size);
  }
  assert.deepEqual(sizes, [16, 32, 48]);
});

test("apple-icon is an opaque 180 px square and nothing overrides the hinted favicon frames", async () => {
  const apple = await rgba("src/app/apple-icon.png");
  assert.equal(apple.width, 180);
  assert.equal(apple.height, 180);
  assert.equal(minAlpha(apple), 255, "iOS fills transparency with black");
  // Browsers prefer an icon.png or a sizes="any" icon.svg to favicon.ico and
  // would scale it into the tab, losing the hand-drawn 16 px frame.
  for (const file of ["src/app/icon.png", "src/app/icon.svg"]) assert.equal(existsSync(path.join(root, file)), false, file);
});

test("the 16 px favicon frame is full pixels of the three brand colours", async () => {
  const frame = await rgba("public/brand/icon-16.png");
  const colours = new Set();
  // Inside the tile (the rounded corners are the only antialiased pixels).
  for (let y = 2; y < 14; y++) {
    for (let x = 2; x < 14; x++) {
      const i = (y * 16 + x) * 4;
      colours.add(`${frame.data[i]},${frame.data[i + 1]},${frame.data[i + 2]},${frame.data[i + 3]}`);
    }
  }
  // Green stem and wedges, red first wedge, night ground.
  assert.deepEqual([...colours].sort(), ["11,138,87,255", "14,14,16,255", "230,48,39,255"]);
});

test("Open Graph and Twitter images are 1200x630 with alt text", async () => {
  for (const name of ["opengraph-image", "twitter-image"]) {
    const { width, height } = await sharp(read(`src/app/${name}.png`)).metadata();
    assert.equal(`${width}x${height}`, "1200x630", name);
    assert.ok(read(`src/app/${name}.alt.txt`).toString().trim().length > 20, `${name}.alt.txt`);
  }
});

test("absolute brand URLs used by MCP and boards resolve to public files of the declared size", async () => {
  const sources = ["src/lib/mcp/server.ts", "src/lib/boards/local-board.ts"].map((file) => read(file).toString()).join("\n");
  // Split on the literal prefix rather than matching a URL regex.
  const urls = sources.split("https://www.dovevannoinostrisoldi.com/brand/").slice(1).map((rest) => `/brand/${rest.match(/^[\w.-]+/)[0]}`);
  assert.ok(urls.length >= 4);
  for (const url of urls) {
    const file = path.join("public", url);
    assert.ok(existsSync(path.join(root, file)), file);
    const sized = url.match(/icon-(\d+)\.png$/);
    if (sized) {
      const { width, height } = await sharp(read(file)).metadata();
      assert.equal(width, Number(sized[1]));
      assert.equal(height, Number(sized[1]));
    }
  }
});

test("SVG masters are outlined: no live text, fonts or external references", () => {
  const masters = readdirSync(path.join(root, "public/brand")).filter((file) => file.endsWith(".svg"));
  for (const name of ["dvns-mark.svg", "dvns-logo-horizontal.svg", "dvns-logo-horizontal-display.svg", "dvns-logo-vertical.svg", "dvns-logo-vertical-display.svg", "dvns-logo-short.svg", "dvns-logo-short-vertical.svg"]) {
    assert.ok(masters.includes(name), name);
  }
  for (const file of masters) {
    const svg = read(`public/brand/${file}`).toString();
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, file);
    assert.doesNotMatch(svg, /<text|font-family|<image|xlink:href|href=/, file);
  }
});

test("the brand colours hold at least 3:1 on both white and black", () => {
  // One pair of colours for every ground is the point of the palette: if a
  // tweak drops either below 3:1 on one side, a dark variant would be needed.
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const [name, hex] of Object.entries(brand.BRAND_COLORS)) {
    const l = luminance(hex);
    assert.ok(1.05 / (l + 0.05) >= 3, `${name} ${hex} on white`);
    assert.ok((l + 0.05) / 0.05 >= 3, `${name} ${hex} on black`);
  }
});

test("the brand kit folder has every file its README lists, at the declared size, in the current colours", async () => {
  const readme = read("brand/README.md").toString();
  for (const hex of Object.values(brand.BRAND_COLORS)) assert.match(readme, new RegExp(hex, "i"), `README documents ${hex}`);
  const listed = [...readme.matchAll(/`((?:logo|marchio|social)\/[\w.-]+)`/g)].map((match) => match[1]);
  assert.ok(listed.length >= 18, `README lists ${listed.length} files`);
  for (const file of listed) {
    assert.ok(existsSync(path.join(root, "brand", file)), file);
    const sized = file.match(/-(\d+)x(\d+)\.png$/);
    if (sized) {
      const { width, height } = await sharp(read(`brand/${file}`)).metadata();
      assert.equal(`${width}x${height}`, `${sized[1]}x${sized[2]}`, file);
    }
  }
  // Every file in the kit is documented, so nothing stale is left behind.
  for (const folder of ["logo", "marchio", "social"]) {
    for (const file of readdirSync(path.join(root, "brand", folder))) assert.ok(listed.includes(`${folder}/${file}`) || listed.includes(`${folder}/${file.replace(/\.png$/, ".svg")}`), `${folder}/${file} not in README`);
  }
});

test("the site header draws the vector mark in the brand colours, not a raster with a dark-mode halo", () => {
  const navigation = read("src/components/navigation.tsx").toString();
  assert.match(navigation, /<BrandMark className="brand-mark" size=\{38\}/);
  assert.doesNotMatch(navigation, /dvns-mark-transparent\.png/);
  const css = read("src/app/globals.css").toString();
  assert.doesNotMatch(css, /\[data-theme="dark"\] \.brand-mark/);
  const component = read("src/components/brand-mark.tsx").toString();
  assert.match(component, /BRAND_COLORS\.green/);
  assert.match(component, /BRAND_COLORS\.red/);
});
