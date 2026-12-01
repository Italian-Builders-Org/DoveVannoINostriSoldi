import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// The mobility map is a full-screen tool with its own chrome: these checks
// keep it on the site design system instead of drifting into private colours,
// type sizes and controls.
const read = (path) => readFileSync(new URL(`../src/app/mappe/mobilita/${path}`, import.meta.url), "utf8");
const pageCss = read("mobilita.module.css");
const liveCss = read("_live/roma.module.css");
const liveMap = read("_live/roma-live-map.tsx");
const views = read("mobilita-views.tsx");
const page = read("page.tsx");

const HEX = /#[0-9a-f]{3,8}\b/gi;

test("le pagine della mobilità usano i token di colore, non esadecimali propri", () => {
  assert.deepEqual(pageCss.match(HEX) ?? [], [], "mobilita.module.css");
  assert.deepEqual(liveCss.match(HEX) ?? [], [], "roma.module.css");
  // Markers, routes and delay bands are drawn on canvas/MapLibre: their colours
  // are resolved from the same CSS tokens, so the map follows the palette.
  assert.deepEqual(liveMap.match(HEX) ?? [], [], "roma-live-map.tsx");
  for (const token of ["--chart-data-primary", "--series-1", "--series-4", "--series-8", "--chart-context"]) {
    assert.ok(liveMap.includes(token), `colore della mappa non legato al token ${token}`);
  }
});

test("scelte esclusive e frecce usano i componenti del sito", () => {
  // 2D/3D and colour mode are the global segmented control, not a private toggle.
  assert.doesNotMatch(liveCss, /\.colorToggle\b/);
  assert.equal((liveMap.match(/className="segmented"/g) ?? []).length, 2);
  // Arrows are icons, not glyphs typed in the text.
  for (const [name, source] of [["mobilita-views.tsx", views], ["page.tsx", page]]) {
    assert.doesNotMatch(source, />\s*[←→]\s*</, name);
  }
});

test("the live map draws no icons of its own: locate, follow, favourite and stop come from the site set", () => {
  const map = readFileSync(new URL("../src/app/mappe/mobilita/_live/roma-live-map.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(map, /<svg\b/);
  for (const name of ["locate", "navigation", "star", "bus-stop"]) assert.match(map, new RegExp(`name="${name}"|name=\\{[^}]*"${name}"`), name);
});
