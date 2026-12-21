import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

// Perf audit (2026-12-01): every visit to /territori rendered 9 extra RSC payloads on the server,
// one per prefetched year and metric, and /spese/panoramica 4. Year, metric and secondary links
// are fetched on intent only (docs/RUNTIME_COSTS.md: no prefetch of grids of dynamic URLs).
const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("year selectors do not prefetch every year", () => {
  const selector = read("src/components/period-selector.tsx");
  const links = selector.match(/<Link\b[^>]*>/gs) ?? [];
  assert.ok(links.length >= 2);
  for (const link of links) assert.match(link, /prefetch=\{false\}/, link);
});

test("territorial metrics and the scorecard questions are fetched on intent", () => {
  const territori = read("src/app/territori/page.tsx");
  const metric = territori.slice(territori.indexOf('aria-label="Misura territoriale"'), territori.indexOf("</nav>", territori.indexOf('aria-label="Misura territoriale"')));
  assert.match(metric, /<Link\s+prefetch=\{false\}/);
  assert.match(read("src/app/governi/_components/government-scorecard-page.tsx"), /<Link prefetch=\{false\} href="\/governi\/domande">/);
});

test("regional crests load lazily unless a page asks for them first", () => {
  assert.match(read("src/components/region-crest.tsx"), /loading = "lazy",/);
});

test("territori region directory and comuni pickers do not prefetch destinations", () => {
  for (const path of [
    "src/app/territori/page.tsx",
    "src/app/territori/[regione]/page.tsx",
    "src/app/comuni/page.tsx",
    "src/app/comuni/comuni-search.tsx",
    "src/components/site-directory.tsx",
    "src/components/site-footer.tsx",
  ]) {
    const source = read(path);
    const links = source.match(/<Link\b[\s\S]*?>/g) ?? [];
    assert.ok(links.length > 0, `${path}: nessun Link trovato`);
    for (const link of links) {
      assert.match(link, /prefetch=\{false\}/, `${path}: ${link.slice(0, 80)}…`);
    }
  }
});
