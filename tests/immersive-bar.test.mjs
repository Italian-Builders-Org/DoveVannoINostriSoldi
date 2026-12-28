import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

// The three full-screen maps each grew their own bar (brand, title, «Fonti e
// limiti», panel) in their own CSS module: three heights, three type sizes,
// three panel styles, and only one of them named the tool. They now share one
// bar, named like the site names them, with one way to move between maps.

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const PAGES = {
  "src/app/mappe/mobilita/page.tsx": "mobilita",
  "src/app/mappe/ex-ilva/ex-ilva-immersive-shell.tsx": "ex-ilva",
  "src/app/mappe/ritardi-treni/page.tsx": "ritardi-treni",
  "src/app/politici/page.tsx": "politica",
  "src/app/comuni/page.tsx": "comuni",
  "src/app/comuni/confronta/page.tsx": "comuni",
  "src/app/comuni/mappa/page.tsx": "comuni",
  "src/app/comuni/pagamenti/page.tsx": "comuni",
};
const MODULES = [
  "src/app/mappe/mobilita/mobilita.module.css",
  "src/app/politici/politici.module.css",
  "src/app/comuni/comuni.module.css",
];

test("every map renders the one shared bar, marked with its map", () => {
  for (const [file, map] of Object.entries(PAGES)) {
    const source = read(file);
    assert.match(source, /from "@\/components\/immersive-bar"/, file);
    assert.match(source, new RegExp(`<ImmersiveBar[\\s\\S]*?map="${map}"`), file);
    assert.doesNotMatch(source, /styles\.immersiveChrome|chrome\.immersiveChrome|<BrandMark|<ThemeToggle|<ImmersiveBackLink/, `${file} builds its own bar`);
  }
});

test("no map styles its own bar, brand or sources panel", () => {
  for (const file of MODULES) {
    const css = read(file);
    for (const name of ["immersiveChrome", "brandLockup", "immersiveBrand", "brandSeparator", "brandTitle", "sourcesDisclosure", "sourcesPanel", "immersiveActions"]) {
      assert.doesNotMatch(css, new RegExp(`\\.${name}\\b`), `${file}: .${name}`);
    }
  }
});

test("the bar names each tool as the home page does and lists every full-screen map", () => {
  const registry = read("src/lib/immersive-maps.ts");
  const entries = [...registry.matchAll(/id: "([a-z-]+)",[\s\S]*?title: "([^"]+)"/g)].map((match) => [match[1], match[2]]);
  assert.deepEqual(entries, [
    ["mobilita", "Mappa della mobilità"],
    ["politica", "Mappa della politica"],
    ["comuni", "Mappa dei Comuni"],
    ["ex-ilva", "L'ex Ilva nel tempo"],
    ["ritardi-treni", "Mappa dei ritardi"],
  ]);
  const home = read("src/app/page.tsx");
  assert.match(home, /IMMERSIVE_MAPS/, "the home map tiles read the same names");
  const bar = read("src/components/immersive-bar.tsx");
  assert.match(bar, /IMMERSIVE_MAPS\.map/);
  assert.match(bar, /aria-current=\{[^}]*"page"/);
  assert.match(bar, /Fonti e limiti/);
  assert.match(bar, /<ImmersiveBackLink \/>[\s\S]*<ThemeToggle \/>/, "back to the site, then the theme, last");
});

test("the bar is the site header's sibling: same ground, rule, type and actions", () => {
  const css = read("src/app/globals.css");
  const bar = css.match(/\n\.immersive-bar \{([^}]*)\}/)?.[1] ?? "";
  assert.match(bar, /min-height:\s*64px/);
  assert.match(bar, /background:\s*var\(--color-bg\)/);
  assert.match(bar, /border-bottom:\s*1px solid var\(--color-neutral-300\)/);
  const panel = css.match(/\n\.immersive-panel \{([^}]*)\}/)?.[1] ?? "";
  assert.match(panel, /border:\s*1px solid var\(--color-neutral-300\)/);
  assert.doesNotMatch(panel, /border-radius:\s*[1-9]/);
  const source = read("src/components/immersive-bar.tsx");
  assert.match(source, /className="header-action immersive-bar-summary"/, "disclosures are the site header action");
});

// Inside the maps, the same kind of control looked different from map to map and from
// the site: atlas tabs at 400 with their own underline, Comune sections at 600 with
// another, an inset 12px «Mappa / Elenco» switch, 12px «Filtri» and «Nel tempo».
test("the maps' own controls are the site's components", () => {
  const graph = read("src/app/politici/repubblica-graph.tsx");
  assert.match(graph, /className=\{`tab-bar \$\{styles\.scopeSwitch\}`\}/, "atlas views are the shared tab bar");
  assert.match(read("src/app/comuni/comuni-section-nav.tsx"), /className=\{`tab-bar \$\{styles\.domainNav\}`\}/, "Comune sections are the shared tab bar");
  assert.match(graph, /className=\{`segmented \$\{styles\.modeSwitch\}`\}/, "«Mappa / Elenco» is the segmented control");
  assert.match(graph, /className=\{`btn btn-secondary \$\{styles\.filterButton\}`\}/);
  for (const file of ["src/app/politici/atlas-hemicycle.tsx", "src/app/politici/atlas-institutional-graph.tsx"]) {
    assert.match(read(file), /className=\{`btn btn-secondary \$\{timelineStyles\.toggle\}`\}/, file);
  }
  const politici = read("src/app/politici/politici.module.css");
  const comuni = read("src/app/comuni/comuni.module.css");
  for (const [name, css] of [["politici", politici], ["comuni", comuni]]) {
    // A one-class reset (`.immersivePage :where(button)`) ties with `.btn` and, loaded later, undid its type.
    assert.doesNotMatch(css, /^\.immersivePage :where\([^)]*button[^{]*\{[^}]*font:/m, `${name}: the reset outranks the shared buttons`);
  }
  for (const rule of [/\.scopeSwitch button[^{]*\{[^}]*(font-size|color|font-weight)/, /\.modeSwitch button \{[^}]*font-size/, /\.filterButton \{[^}]*font-size/]) {
    assert.doesNotMatch(politici, rule);
  }
  assert.doesNotMatch(comuni, /\.domainNav a \{/);
  const css = read("src/app/globals.css");
  const tab = css.match(/\n\.tab-bar > :is\(a, button\) \{([^}]*)\}/)?.[1] ?? "";
  assert.match(tab, /min-height:\s*44px/);
  assert.match(tab, /font-size:\s*var\(--text-sm\)/);
  assert.match(css, /\.tab-bar > \[aria-current\]:not\(\[aria-current="false"\]\) \{[^}]*border-bottom-color:\s*var\(--color-text\)/);
});

// Critics: at 320px «Mappa della mobilità» wrapped onto two lines and «Sito» became a bare «‹».
test("on phones the bar names the map in one word and keeps the «Sito» label", () => {
  const registry = read("src/lib/immersive-maps.ts");
  assert.deepEqual([...registry.matchAll(/short: "([^"]+)"/g)].map((match) => match[1]), [
    "Mobilità",
    "Politica",
    "Comuni",
    "Ex Ilva",
    "Ritardi treni",
  ]);
  assert.match(read("src/components/immersive-bar.tsx"), /immersive-bar-title-short">\{current\.short\}/);
  const css = read("src/app/globals.css");
  assert.match(css, /@media \(max-width: 720px\) \{[\s\S]*?\.immersive-bar-title-long \{ display: none; \}/);
  assert.doesNotMatch(css, /\.immersive-back-short \{ display: none; \} \}/, "no width hides «Sito»");
});
