import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

// The site read as red, grey and petrol only: every quantity was petrol, every
// second series a grey, every map a petrol ramp. Data now has its own eight-hue
// categorical palette (validated for colour-vision deficiency and contrast in
// both themes with the dataviz validator), single quantities and maps are blue,
// and red stays for actions and genuinely critical states.

const css = fs.readFileSync(new URL("../src/app/design-system.css", import.meta.url), "utf8");
const categories = fs.readFileSync(new URL("../src/lib/chart-category-colors.ts", import.meta.url), "utf8");
const declarations = (block) => Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()]));
const light = declarations(css.match(/:root\s*\{([\s\S]*?)\n\}/)[1]);
const dark = { ...light, ...declarations(css.match(/\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/)[1]) };
function value(tokens, name) {
  const raw = tokens[name];
  assert.ok(raw, `${name}: missing token`);
  const alias = raw.match(/^var\((--[\w-]+)\)$/);
  return alias ? value(tokens, alias[1]) : raw;
}
function rgb(hex) {
  assert.match(hex, /^#[\da-f]{6}$/i, hex);
  return [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
}
function hue(hex) {
  const [r, g, b] = rgb(hex).map((channel) => channel / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  if (delta === 0) return null;
  const h = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return (h * 60 + 360) % 360;
}
function saturation(hex) {
  const [r, g, b] = rgb(hex).map((channel) => channel / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), lightness = (max + min) / 2;
  return max === min ? 0 : (max - min) / (1 - Math.abs(2 * lightness - 1));
}

// Order matters: it is the order that passed the adjacent-pair CVD checks.
const SERIES_HUES = [[200, 225], [15, 30], [165, 185], [38, 50], [315, 335], [105, 130], [245, 260], [0, 10]];

for (const [theme, tokens] of Object.entries({ light, dark })) {
  test(`${theme}: eight categorical series in a fixed, validated hue order`, () => {
    SERIES_HUES.forEach(([from, to], index) => {
      const h = hue(value(tokens, `--series-${index + 1}`));
      assert.ok(h !== null && h >= from && h <= to, `--series-${index + 1} hue ${h?.toFixed(0)} outside ${from}-${to}`);
      assert.ok(saturation(value(tokens, `--series-${index + 1}`)) >= 0.35, `--series-${index + 1} reads as grey`);
    });
  });

  test(`${theme}: a single quantity and the map ramp are blue, not petrol`, () => {
    assert.equal(value(tokens, "--chart-data-primary"), value(tokens, "--series-1"));
    for (const step of [3, 4, 5]) {
      const h = hue(value(tokens, `--chart-map-${step}`));
      assert.ok(h >= 200 && h <= 225, `--chart-map-${step} hue ${h?.toFixed(0)}`);
    }
  });

  test(`${theme}: composition fills are coloured families, not muted greys`, () => {
    for (const name of ["blue", "teal", "purple", "amber", "green", "orange", "magenta"]) {
      assert.ok(saturation(value(tokens, `--chart-category-${name}`)) >= 0.35, `--chart-category-${name} is too grey`);
    }
  });
}

test("compositions cycle through eight coloured families before repeating, never through red", () => {
  const families = [...categories.matchAll(/var\(--chart-category-([a-z]+)\)/g)].map((match) => match[1]);
  assert.ok(new Set(families).size >= 8, `only ${families.length} families`);
  assert.ok(families.includes("orange") && families.includes("magenta"));
  assert.doesNotMatch(categories, /accent|red\)/);
});

test("second to fifth series are coloured; grey is kept for context and remainders", () => {
  for (const [role, slot] of [["secondary", 2], ["tertiary", 3], ["quaternary", 4], ["quinary", 5]]) {
    assert.equal(light[`--chart-${role}`], `var(--series-${slot})`, role);
  }
  assert.match(light["--chart-context"], /neutral/);
  const patrimoniale = fs.readFileSync(new URL("../src/app/studi/patrimoniale/patrimoniale.module.css", import.meta.url), "utf8");
  assert.match(patrimoniale, /\.seg_altre \{ background: var\(--chart-context\); \}/);
});

test("a ranked list of entities keeps one hue: colour follows identity, not rank", () => {
  for (const file of ["../src/app/appalti/appalti.module.css", "../src/app/appalti/operatori/operatori.module.css"]) {
    const source = fs.readFileSync(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(source, /\.barList li:nth-child\(\d\) \.barTrack i \{ background/, file);
  }
});

test("a signed quantity uses the diverging pair, not the action red", () => {
  const fisco = fs.readFileSync(new URL("../src/app/territori/fisco/fisco.module.css", import.meta.url), "utf8");
  assert.match(fisco, /\.positiveSwatch, \.positiveBar \{ background: var\(--series-diverging-pos\); \}/);
  assert.match(fisco, /\.negativeSwatch, \.negativeBar \{ background: var\(--series-diverging-neg\); \}/);
});

test("charts take their colours from the tokens, not from per-theme hex tables", () => {
  // The Manovra charts kept a light and a dark hex table synced by a MutationObserver: petrol,
  // green and the action red, out of step with every other chart.
  const manovra = fs.readFileSync(new URL("../src/app/manovra/manovra-charts.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(manovra, /#[0-9a-f]{6}/i);
  assert.doesNotMatch(manovra, /MutationObserver/);
  assert.match(manovra, /spese: "var\(--series-1\)"/);
  assert.match(manovra, /down: "var\(--series-diverging-neg\)"/);
});

test("the home shows each block's data in its section colour and keeps red for the one main action", () => {
  const pathways = fs.readFileSync(new URL("../src/components/home-pathways.tsx", import.meta.url), "utf8");
  for (const icon of ["money", "map", "institutions"]) assert.match(pathways, new RegExp(`sectionHue\\("${icon}"\\)`), icon);
  const previews = fs.readFileSync(new URL("../src/components/home-data-previews.tsx", import.meta.url), "utf8");
  for (const icon of ["business", "education"]) assert.match(previews, new RegExp(`sectionHue\\("${icon}"\\)`), icon);
  const css = fs.readFileSync(new URL("../src/components/home-pathways.module.css", import.meta.url), "utf8");
  const cta = css.match(/\n\.primaryLink \{([^}]*)\}/)[1];
  assert.doesNotMatch(cta, /accent/, "section links are not a second, third and fourth red call to action");
});

test("the annual public-spending trend is a single quantity, so it is the data blue like the bars beside it", () => {
  const css = fs.readFileSync(new URL("../src/components/home-italy-charts.module.css", import.meta.url), "utf8");
  for (const rule of ["trendArea", "trendLine", "trendPoint,\n.trendPointSelected", "trendPointSelected"]) {
    const body = css.match(new RegExp(`\\n\\.${rule.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";
    assert.doesNotMatch(body, /chart-category-teal/, rule);
  }
});
