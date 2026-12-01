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

test("the scheduled-speed explorer wears the DVNS layer: site tokens, square corners, ink choices, site theme", () => {
  // The explorer is a generated static page in an iframe; critics saw rounded fields, pills, a
  // grey segmented control, its own «DVNS / MOBILITÀ» trail and a light page under a dark bar.
  // The publish script injects one inline layer (the page CSP allows inline styles and scripts only).
  const page = readFileSync(new URL("../public/mappe/mobilita/explorer/index.html", import.meta.url), "utf8");
  const layer = readFileSync(new URL("../scripts/research/mobility-viewer-dvns.css", import.meta.url), "utf8");
  const theme = readFileSync(new URL("../scripts/research/mobility-viewer-theme.js", import.meta.url), "utf8");
  const publish = readFileSync(new URL("../scripts/research/publish-mobility-viewer.py", import.meta.url), "utf8");
  assert.match(publish, /mobility-viewer-dvns\.css/);
  assert.match(publish, /mobility-viewer-theme\.js/);
  assert.ok(page.includes(layer.trim()), "the published page carries the current layer");
  assert.ok(page.includes(theme.trim()), "the published page follows the site theme");
  assert.match(layer, /\.mast \{ display: none; \}/);
  assert.match(layer, /border-radius: 0 !important/);
  assert.match(layer, /\[aria-pressed="true"\] \{[^}]*background: var\(--ink\)/);
  assert.match(layer, /html\[data-theme="dark"\]/);
  assert.match(theme, /parent\.document\.documentElement/);
});

// The explorer kept its own type: the system face (its CSP blocked fonts), weights 450 to
// 800 and 79 declarations between 8 and 11px. The layer loads the site's Geist from the
// explorer folder and restates every off-scale rule of the page on the site scale.
test("the scheduled-speed explorer speaks the site type: Geist, weights 400-600, nothing under 12px", () => {
  const html = readFileSync(new URL("../public/mappe/mobilita/explorer/index.html", import.meta.url), "utf8");
  assert.match(html, /http-equiv="Content-Security-Policy"[\s\S]*?content="[^"]*font-src 'self'/);
  assert.ok(readFileSync(new URL("../public/mappe/mobilita/explorer/fonts/geist-latin.woff2", import.meta.url)).length > 10_000);
  assert.match(html, /@font-face \{[^}]*font-family: "Geist"[^}]*url\("fonts\/geist-latin\.woff2"\)/);
  assert.match(html, /body \{[^}]*font-family: "Geist"/);

  // Last declaration wins for the same selector in the same media context (equal specificity).
  const final = new Map();
  for (const [, css] of html.matchAll(/<style>([\s\S]*?)<\/style>/g)) {
    const walk = (text, media) => {
      for (const match of text.matchAll(/([^{}]+)\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
        const prelude = match[1].replace(/\/\*[\s\S]*?\*\//g, "").trim();
        if (prelude.startsWith("@media")) { walk(match[2], prelude); continue; }
        if (prelude.startsWith("@")) continue;
        for (const selector of prelude.split(",").map((part) => part.trim())) {
          const key = `${media}|${selector}`;
          const current = final.get(key) ?? {};
          for (const [, prop, value] of match[2].matchAll(/(font-weight|font-size):\s*([^;]+);/g)) current[prop] = value.trim();
          final.set(key, current);
        }
      }
    };
    walk(css, "");
  }
  const offScale = [...final].filter(([, decl]) =>
    (decl["font-weight"] && !["400", "500", "600"].includes(decl["font-weight"])) ||
    (/^\d+px$/.test(decl["font-size"] ?? "") && parseInt(decl["font-size"], 10) < 12));
  assert.deepEqual(offScale.map(([key, decl]) => `${key} ${JSON.stringify(decl)}`), []);
});

// Critics: the speed view showed a «Tempo reale» menu, the live view a «‹ Velocità
// programmate» button beside «‹ Torna al sito» (two back chevrons to different places).
// Both views now show one view switch, the site's segmented control, made of real links
// so a tap before hydration still changes view.
test("speeds and real time are one segmented view switch, the same in both views", () => {
  assert.match(views, /className="segmented"[^>]*aria-label="Vista della mappa"/);
  assert.doesNotMatch(views, /<details|<summary|name="chevron-left"/);
  assert.match(views, /href=\{SPEED_HREF\}/);
  assert.match(views, /href=\{LIVE_HREF\}/);
  assert.match(views, /aria-current=\{live \? undefined : "page"\}/);
  assert.match(views, /aria-current=\{live \? "page" : undefined\}/);
});

// Critics: the live panel floated as a shadowed card while the speed view and the atlas dock theirs.
test("on wide screens the live panel is docked full height with one rule, like the speed view", () => {
  const wide = liveCss.match(/@media \(min-width: 900px\) \{\s*\.panel \{([^}]*)\}/)?.[1] ?? "";
  for (const rule of [/top: 0;/, /left: 0;/, /bottom: 0;/, /box-shadow: none;/, /border-right: 1px solid var\(--color-neutral-300\);/]) assert.match(wide, rule);
});
