import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// One type scale, one weight set and one letter-spacing for uppercase labels across every page:
// pages drifted to 237 font sizes, five weights and six caps trackings, so headings and labels
// looked different from page to page. Values off the scale must come from design-system.css.

const root = fileURLToPath(new URL("../src/", import.meta.url));
const tokens = await readFile(new URL("../src/app/design-system.css", import.meta.url), "utf8");
const globals = await readFile(new URL("../src/app/globals.css", import.meta.url), "utf8");

// The assistant keeps its own reviewed scale (PR #894, covered by its E2E measurements).
// DVNS Forum is a separate site with its own typeface, scale and accent, all declared in one module (docs/DVNS_FORUM.md).
const EXEMPT = new Set(["app/assistente/assistant.module.css", "app/forum/forum.module.css"]);

async function modules(dir = root) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...await modules(full));
    else if (entry.name.endsWith(".module.css")) found.push(full);
  }
  return found;
}

// Relative paths with "/" on every system, as EXEMPT and the failure messages write them.
const relative = (file) => path.relative(root, file).split(path.sep).join("/");
const files = (await modules()).filter((file) => !EXEMPT.has(relative(file)));
const sources = await Promise.all(files.map(async (file) => [relative(file), await readFile(file, "utf8")]));

function rules(css) {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({ selector: match[1].trim(), body: match[2] }));
}

const pixels = (value) => value.endsWith("rem") ? Number.parseFloat(value) * 16 : Number.parseFloat(value);

test("design-system.css declares the shared type scale", () => {
  const expected = { "2xs": "12px", xs: "12px", sm: "13px", md: "14px", lg: "16px", xl: "18px", "2xl": "20px", "3xl": "24px", "4xl": "28px", "5xl": "32px" };
  for (const [step, value] of Object.entries(expected)) {
    assert.match(tokens, new RegExp(`--text-${step}:\\s*${value};`), `--text-${step}`);
  }
  assert.match(tokens, /--text-h1:\s*clamp\(/);
  assert.match(tokens, /--tracking-caps:\s*\.08em;/);
});

test("page modules size text from the scale, not with one-off values", () => {
  const offScale = [];
  for (const [file, css] of sources) {
    for (const match of css.matchAll(/font-size:\s*([\d.]+(?:px|rem))\s*[;}]/g)) {
      const size = pixels(match[1]);
      if (size <= 32) offScale.push(`${file}: ${match[1]}`);
    }
  }
  assert.deepEqual(offScale.slice(0, 20), [], `${offScale.length} literal font sizes up to 32px (nothing is smaller than the 12px scale floor)`);
});

test("page titles share one size", () => {
  const titles = [];
  for (const [file, css] of sources) {
    for (const { selector, body } of rules(css)) {
      if (!selector.split(",").some((part) => /(^|\s|>)h1(\s*$|[:.[])/.test(part.trim()))) continue;
      const size = body.match(/font-size:\s*([^;]+)/)?.[1].trim();
      if (size && size !== "var(--text-h1)" && size !== "inherit") titles.push(`${file} ${selector}: ${size}`);
    }
  }
  assert.deepEqual(titles, []);
});

test("text uses three weights and one sans family", () => {
  const off = [];
  for (const [file, css] of sources) {
    for (const match of css.matchAll(/font-weight:\s*([^;}]+)/g)) {
      if (!/^(400|500|600|normal|inherit|var\(--[a-z-]+\))$/.test(match[1].trim())) off.push(`${file}: ${match[1].trim()}`);
    }
    for (const match of css.matchAll(/font-family:\s*([^;}]+)/g)) {
      if (/serif|Georgia|Times/i.test(match[1]) && !/sans-serif/.test(match[1])) off.push(`${file}: ${match[1].trim()}`);
    }
  }
  assert.deepEqual(off, []);
});

test("uppercase labels share one letter-spacing", () => {
  const off = [];
  for (const [file, css] of sources) {
    for (const { selector, body } of rules(css)) {
      if (!/text-transform:\s*uppercase/.test(body)) continue;
      const tracking = body.match(/letter-spacing:\s*([^;]+)/)?.[1].trim();
      if (tracking && tracking !== "var(--tracking-caps)") off.push(`${file} ${selector}: ${tracking}`);
    }
  }
  assert.deepEqual(off.slice(0, 20), [], `${off.length} uppercase rules with their own tracking`);
});

test("a chosen option looks the same everywhere: ink, never the action red", () => {
  assert.match(tokens, /--color-selected-bg:\s*var\(--color-text\);/);
  assert.match(tokens, /--color-selected-text:\s*var\(--color-on-strong\);/);
  const global = [["app/design-system.css", tokens], ["app/globals.css", globals]];
  const red = [];
  for (const [file, css] of [...sources, ...global]) {
    for (const { selector, body } of rules(css)) {
      if (!/aria-pressed="true"|aria-selected="true"|aria-current|:checked/.test(selector)) continue;
      const fill = body.match(/background(?:-color)?:\s*([^;]+)/)?.[1] ?? "";
      if (/--color-(accent|neutral-900)/.test(fill) && !/accent-100/.test(fill)) red.push(`${file} ${selector.replace(/\s+/g, " ")}: ${fill}`);
    }
  }
  assert.deepEqual(red, []);
});

test("actions use the shared radius and page modules avoid custom corners", () => {
  assert.match(tokens, /\.btn\s*\{[^}]*border-radius:\s*var\(--radius-action\)/);
  const rounded = [];
  for (const [file, css] of sources) {
    for (const match of css.matchAll(/border-radius:\s*([^;}]+)/g)) {
      const value = match[1].trim();
      if (value === "var(--radius-action)") continue;
      if (file === "components/share-fact/share-fact.module.css" && value === "var(--menu-radius)") continue;
      if (/^(0|0px|50%|inherit|var\(--radius-(sm|md|lg)\))$/.test(value) || value.includes("50%")) continue;
      rounded.push(`${file}: ${value}`);
    }
  }
  assert.deepEqual(rounded.slice(0, 20), [], `${rounded.length} rounded corners`);
});

test("filled action buttons use the one action red of .btn-primary", () => {
  const off = [];
  for (const [file, css] of sources) {
    for (const { selector, body } of rules(css)) {
      const clean = selector.replace(/\s+/g, " ");
      if (/aria-|:checked|:hover|:active|:focus|data-|skipLink/.test(clean)) continue;
      if (!/(button|btn|cta|action|primary|trigger|go\b)/i.test(clean)) continue;
      const fill = body.match(/background(?:-color)?:\s*var\(--color-(text|accent|accent-800|neutral-900)\)/)?.[1];
      if (fill) off.push(`${file} ${clean}: ${fill}`);
    }
  }
  assert.deepEqual(off, []);
});

test("SIOPE pages explain the period inline, including the last partial month", async () => {
  const { siopePeriod } = await import("../src/lib/format.ts");
  assert.equal(siopePeriod(2026, 1, true), "a gennaio 2026. I dati di gennaio sono parziali.");
  assert.equal(siopePeriod(2026, 12, true), "da gennaio a dicembre 2026. I dati di dicembre sono parziali.");
  assert.equal(siopePeriod(2025, 12, false), "da gennaio a dicembre 2025.");
  for (const page of ["app/territori/page.tsx", "app/entrate/page.tsx", "app/spese/page.tsx", "components/home-pathways.tsx"]) {
    const source = await readFile(new URL(`../src/${page}`, import.meta.url), "utf8");
    assert.match(source, /siopePeriod\(/, page);
    assert.doesNotMatch(source, /className="data-status"/, page);
  }
});

test("disclosures share one summary style: no module recolours or uppercases it", () => {
  const off = [];
  for (const [file, css] of sources) {
    for (const { selector, body } of rules(css)) {
      const parts = selector.split(",").map((part) => part.trim()).filter(Boolean);
      if (!parts.length || !parts.every((part) => /(^|[\s>])summary(:hover|:focus-visible)?$/.test(part))) continue;
      if (/(?:^|;)\s*(color|text-transform|letter-spacing|font-family)\s*:/.test(body)) off.push(`${file} ${selector.replace(/\s+/g, " ")}`);
    }
  }
  assert.deepEqual(off, []);
});

test("section and card headings stay below the page title: h2 and h3 use the scale, never a clamp of their own", () => {
  const off = [];
  for (const [file, css] of sources) {
    for (const { selector, body } of rules(css)) {
      if (!selector.split(",").some((part) => /(^|[\s>])h[23](\s*$|[:.[])/.test(part.trim()))) continue;
      const size = body.match(/font-size:\s*([^;]+)/)?.[1].trim();
      if (size && /clamp|px|rem/.test(size)) off.push(`${file} ${selector.replace(/\s+/g, " ")}: ${size}`);
    }
  }
  assert.deepEqual(off.slice(0, 20), [], `${off.length} headings with their own size`);
});

test("h2 tops out at 24px and h3 at 20px, at every breakpoint", () => {
  const order = ["2xs", "xs", "sm", "md", "lg", "xl", "2xl", "3xl", "4xl", "5xl"];
  const off = [];
  for (const [file, css] of sources) {
    for (const { selector, body } of rules(css)) {
      const parts = selector.split(",").map((part) => part.trim());
      const level = parts.some((part) => /(^|[\s>])h2(\s*$|[:.[])/.test(part)) ? "3xl" : parts.some((part) => /(^|[\s>])h3(\s*$|[:.[])/.test(part)) ? "2xl" : null;
      const step = body.match(/font-size:\s*var\(--text-([a-z0-9]+)\)/)?.[1];
      if (level && step && order.indexOf(step) > order.indexOf(level)) off.push(`${file} ${selector.replace(/\s+/g, " ")}: ${step}`);
    }
  }
  assert.deepEqual(off, []);
});

test("long pages share one «In questa pagina» index", async () => {
  assert.match(globals, /\.page-index a \{[^}]*min-height: 44px;/);
  for (const page of ["app/controlli/page.tsx", "app/dati/page.tsx", "app/busta-paga/page.tsx", "app/governi/_components/government-scorecard-page.tsx"]) {
    const source = await readFile(new URL(`../src/${page}`, import.meta.url), "utf8");
    assert.match(source, /className=\{?[`"]page-index/, page);
    assert.match(source, /In questa pagina/, page);
  }
});

test("every exclusive choice (year, metric, view) is the one global segmented control", async () => {
  // Territori had two selector styles side by side (padded pill group and bordered tabs), and the
  // Controlli year filter had a third copy that overflowed a 320px screen.
  assert.match(globals, /\n\.segmented \{[^}]*overflow-x: auto;[^}]*\}/);
  assert.match(globals, /\.segmented > :is\(\[aria-current="page"\], \[aria-selected="true"\], \[aria-pressed="true"\]\) \{[^}]*--color-selected-bg/);
  for (const [file, marker] of [
    ["app/territori/page.tsx", /<nav className=\{`segmented/],
    ["app/territori/territory-view-switcher.tsx", /className=\{`segmented/],
    ["app/controlli/page.tsx", /className="segmented"/],
  ]) {
    const source = await readFile(new URL(`../src/${file}`, import.meta.url), "utf8");
    assert.match(source, marker, file);
  }
  for (const file of ["app/territori/territori.module.css", "app/controlli/controlli.module.css"]) {
    const css = await readFile(new URL(`../src/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(css, /(metricSelector|viewSelector|yearFilter)[^{]*\{[^}]*(background|padding|min-height)/, `${file} restyles its own selector`);
  }
});

test("figures read the same everywhere: caps label, value aligned across the row even when a label wraps", async () => {
  // Critics: KPI values sat at different heights when one label wrapped to two lines, and
  // Busta paga and Governi labelled their figures in sentence case unlike every other strip.
  assert.match(globals, /\.stat-strip > div \{[^}]*grid-template-rows: subgrid;/);
  const paycheck = await readFile(new URL("../src/app/busta-paga/paycheck-counter.tsx", import.meta.url), "utf8");
  assert.match(paycheck, /<dl className=\{`stat-strip \$\{styles\.metrics\}`\}>/);
  const governi = await readFile(new URL("../src/app/governi/government-scorecard.module.css", import.meta.url), "utf8");
  const label = governi.match(/\n\.heroPillars span \{([^}]*)\}/)?.[1] ?? "";
  assert.match(label, /text-transform: uppercase;/);
  assert.match(label, /letter-spacing: var\(--tracking-caps\);/);
  assert.match(label, /font-size: var\(--font-size-caption\);/);
});

test("the scorecard index sits outside the score card, like on every other long page", async () => {
  const page = await readFile(new URL("../src/app/governi/_components/government-scorecard-page.tsx", import.meta.url), "utf8");
  const hero = page.slice(page.indexOf("<section className={styles.hero}"), page.indexOf("</section>", page.indexOf("<section className={styles.hero}")));
  assert.doesNotMatch(hero, /page-index/);
  assert.match(page, /<\/section>[\s\S]*className="page-index" aria-label="Approfondimenti della pagella"/);
});

test("country comparisons use the data palette, so France is no longer the action red", () => {
  for (const [country, slot] of [["italy", 1], ["france", 2], ["germany", 7], ["spain", 4]]) {
    assert.match(tokens, new RegExp(`--chart-country-${country}: var\\(--series-${slot}\\);`), country);
  }
});

test("Controlli signal cards share rows, so a short card has no hole above its caveat", async () => {
  const css = await readFile(new URL("../src/app/controlli/controlli.module.css", import.meta.url), "utf8");
  assert.match(css, /\.signals article \{[^}]*grid-row: span 6;[^}]*grid-template-rows: subgrid;/);
  assert.doesNotMatch(css, /\.signals footer \{[^}]*margin-top: auto;/);
});

test("Manovra has the site trail only, not a second «Home / Manovra» trail", async () => {
  const page = await readFile(new URL("../src/app/manovra/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(page, /aria-label="Percorso"/);
});

test("on a phone the Comune radar keeps numbered axes and lists the names underneath", async () => {
  // Critics: «1. Pagamenti / ab.» broke mid-label around a radar shrunk to half the width, and
  // «Vs standard» was an English shorthand for «Spesa storica rispetto allo standard».
  const css = await readFile(new URL("../src/app/comuni/comuni.module.css", import.meta.url), "utf8");
  const phone = css.match(/@container \(max-width: 552px\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.match(phone, /\.radarAxisName \{ display: none; \}/);
  assert.match(phone, /\.radarKey \{/);
  const footprint = await readFile(new URL("../src/lib/comuni-footprint.ts", import.meta.url), "utf8");
  assert.doesNotMatch(footprint, /shortLabel: "Vs /);
});

test("the Comune page writes the same amount the same way: millions and billions, not cents", async () => {
  // Critics: «Per km² 9,4 mln €» in the summary but «9.397.409,49 €» on the radar and in the
  // distance list, and «106.521.215,12 €» under the tender count.
  const footprint = await readFile(new URL("../src/lib/comuni-footprint.ts", import.meta.url), "utf8");
  assert.doesNotMatch(footprint, /exactEuro\((latest|peer)\.perSquareKmCents/);
  assert.match(footprint, /function decimalEuroLabel\(value: string\): string \{[^}]*compactEuro\(/);
});

test("Territori's view switch is a compact segmented control like the metric one, at every width", async () => {
  const css = await readFile(new URL("../src/app/territori/territori.module.css", import.meta.url), "utf8");
  assert.match(css, /\n\.viewSelector \{ justify-self: start; \}/);
  assert.doesNotMatch(css, /\.viewSelector \{ align-self: stretch; \}|\.viewSelector > button \{ flex: 1; \}/);
});

test("anchors and keyboard focus never land under the sticky header", () => {
  // «Scarica i dati» in the scorecard index scrolled under the sticky announcement band, so the
  // click landed on the band's link (core «Pagella governi 390px»); the same hides focused controls.
  // Only pages with the site header: full-screen tools size their own sticky bars and the Comune
  // dossier tracks its sections from the top of the scroll (scripts/browser/comuni.mjs).
  assert.match(globals, /html:has\(\.site-header\) \{ scroll-padding-top: 84px; \}/);
  // A 320px tool bar keeps two rows by naming the map in one word on phones, not by dropping
  // «Sito» (tests/immersive-bar.test.mjs; the height is measured in scripts/browser/comuni.mjs).
  assert.match(globals, /\.immersive-bar-title-short \{ display: inline; \}/, "a 320px tool bar keeps two rows");
});

test("the Conto annuale hub table scrolls inside its own region on a phone", async () => {
  // styles.tableScroll had no rule in conto-annuale.module.css, so a 366px table widened /personale-pa/conto-annuale to 400px at 390.
  const page = await readFile(new URL("../src/app/personale-pa/conto-annuale/page.tsx", import.meta.url), "utf8");
  assert.match(page, /<div className="table-scroll" role="region" aria-label=\{`Personale per tipo/);
});
