import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Finishing pass on the politics atlas bar, legend and metrics: each case below was a visible
// defect at 390 and 1280px (checkbox-like legend dot, metrics unlike the site's stat strip,
// a 28px theme button, a text arrow instead of the site icon, off-scale spacing).

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const [css, page, graph] = await Promise.all([
  read("src/app/politici/politici.module.css"),
  read("src/app/politici/page.tsx"),
  read("src/app/politici/repubblica-graph.tsx"),
]);

const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "");
const clean = stripComments(css);
// The body of every top-level rule (outside media queries) whose selector list names `selector`.
function base(selector) {
  const outside = clean.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  return [...outside.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((match) => match[1].split(",").some((part) => part.trim() === selector))
    .map((match) => match[2]).join(";");
}
function media(query) {
  const start = clean.indexOf(`@media ${query}`);
  assert.notEqual(start, -1, `@media ${query}`);
  let depth = 0;
  for (let index = clean.indexOf("{", start); index < clean.length; index += 1) {
    if (clean[index] === "{") depth += 1;
    if (clean[index] === "}" && --depth === 0) return clean.slice(start, index + 1);
  }
  return "";
}

test("the «Ogni seggio è una persona» key is a filled seat dot, shown on every width", () => {
  const dot = base(".previewDot");
  assert.match(dot, /border-radius:\s*50%/, "a round seat, not a square checkbox");
  assert.doesNotMatch(dot, /border:\s*1px/, "no checkbox outline");
  assert.match(dot, /background:\s*var\(--(atlas-ink|atlas-muted|party-[a-z-]+|family)\)/, "filled like a seat");
  assert.doesNotMatch(media("(max-width: 520px)"), /\.previewDot\s*\{[^}]*display:\s*none/, "visible on phones");
});

test("metrics read like the site's .stat-strip: raised surface, border, divider and label gap", () => {
  const strip = base(".metrics");
  assert.match(strip, /background:\s*var\(--(color-raised|atlas-raised)\)/);
  assert.match(strip, /border:\s*1px solid var\(--(color-neutral-300|atlas-line)\)/);
  const cell = base(".metrics > div");
  assert.match(cell, /border-right:\s*1px solid var\(--color-divider\)/);
  assert.match(base(".metrics dd"), /margin:\s*6px 0 0/, "same 6px label/value gap as .stat-strip dd");
  assert.doesNotMatch(media("(max-width: 899px)"), /\.metrics dt\s*\{[^}]*--text-2xs/, "label keeps the caption size on mobile");
});

test("the bar uses tokens for the brand, the site chevron and 44px icon targets", () => {
  // The brand now lives in the maps' shared bar (globals .immersive-bar-home / -word).
  const globals = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  const brand = globals.match(/\n\.immersive-bar-home \{([^}]*)\}/)?.[1] ?? "";
  assert.match(brand, /min-height:\s*44px/, "the brand link is a 44px touch target");
  assert.match(globals, /\n\.immersive-bar-word \{[^}]*font-size:\s*var\(--text-[a-z0-9]+\)/);
  assert.doesNotMatch(page, /aria-hidden="true">←</, "no text arrow");
  // The chevron lives in the shared ImmersiveBackLink (tests/site-glyphs.test.mjs), rendered by the bar.
  assert.match(page, /<ImmersiveBar\b/);
  assert.doesNotMatch(clean, /theme-toggle\)\s*\{[^}]*(width|height):\s*1\.75rem/, "theme toggle keeps the 44px site target");
  assert.doesNotMatch(media("(max-width: 520px)"), /header-action\)\s*\{[^}]*width:\s*40px/);
});

test("legend, seat preview, presence legend and zoom labels are readable text, not 11px data captions", () => {
  for (const selector of [".legendHeading h3", ".legendHeading > span", ".groupLegend button, .groupList button", ".groupLegend button strong, .groupList button strong", ".diagramNote", ".seatPreview strong", ".seatPreview small", ".zoomReset", ".connectionLegend"]) {
    const body = [...clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((match) => match[1].trim() === selector).map((match) => match[2]).join(";");
    assert.ok(body, selector);
    assert.doesNotMatch(body, /--text-2xs/, selector);
  }
  assert.doesNotMatch(clean, /\.(seatPreview (strong|small)|diagramNote|legendHeading > span|groupLegend button)\s*\{[^}]*--text-2xs/);
});

test("panel title and spacing stay on the shared scales", () => {
  assert.doesNotMatch(clean, /\.panelTitle\s*\{[^}]*font-size:\s*(clamp\(\d+px|\d+px)/);
  const off = [];
  for (const rule of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    // The metric value mirrors .stat-strip dd (6px) so the two read as one component.
    if (rule[1].trim() === ".metrics dd") continue;
    for (const match of rule[2].matchAll(/(?:padding|margin|gap)(?:-[a-z]+)?:\s*([^;}]+)/g)) {
      for (const value of match[1].matchAll(/-?(\d+(?:\.\d+)?)px/g)) {
        const px = Number(value[1]);
        if (px <= 3 || [4, 8, 12, 16, 20, 24, 32].includes(px)) continue;
        off.push(`${rule[1].trim()} ${match[0].trim()}`);
      }
    }
  }
  assert.deepEqual(off.slice(0, 15), [], `${off.length} spacing values off the --space-* scale`);
});

test("the scope tabs fade only where more tabs are hidden and keep the active one in view", () => {
  assert.doesNotMatch(media("(max-width: 899px)"), /\.scopeSwitch\s*\{[^}]*mask-image:\s*linear-gradient\(90deg, #000 72%, transparent\)/, "no static fade");
  assert.match(clean, /\.scopeSwitch\[data-fade~="end"\]/);
  assert.match(clean, /\.scopeSwitch\[data-fade~="start"\]/);
  const hook = graph.slice(graph.indexOf("function useScopeTabs"));
  assert.match(hook, /aria-current="page"[\s\S]*nav\.scrollLeft =/, "active tab scrolled into view");
  assert.match(hook, /nav\.dataset\.fade =/, "fade follows the scroll position");
  assert.match(graph, /addEventListener\("scroll", sync/);
});
