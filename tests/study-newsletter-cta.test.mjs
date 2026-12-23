import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const exists = (path) => access(new URL(path, root)).then(() => true, () => false);

/**
 * The study pages are not all under /studi: the archive at /studi is the one list of
 * them. Every internal page it links to (cards, papers with a web page, the state
 * budget report, the monthly editions) must end with the newsletter call to action,
 * so a new study added to the archive without it fails here.
 */
async function studyPageFiles() {
  const archive = await read("src/app/studi/page.tsx");
  const routes = new Set([...archive.matchAll(/href: "(\/[a-z0-9/-]+)"/g)].map((match) => match[1]));
  for (const [, slug] of archive.matchAll(/paper\("([a-z0-9-]+)"/g)) routes.add(`/studi/${slug}`);
  assert.match(archive, /href: `\/studi\/\$\{stateBudgetReport\.slug\}`/);
  routes.add(JSON.parse(await read("src/content/reports/state-budget-reader.json")).route);
  const files = [];
  for (const route of routes) {
    const file = `src/app${route}/page.tsx`;
    if (await exists(file)) files.push(file);
  }
  // The monthly editions are rendered by one shared article component.
  assert.match(archive, /href: report\.href/);
  files.push("src/components/monthly-report.tsx");
  return files.sort();
}

test("every study in the archive ends with the newsletter call to action", async () => {
  const files = await studyPageFiles();
  // A parser that matched nothing would pass vacuously.
  assert.ok(files.length >= 18, `only ${files.length} study pages found`);
  for (const file of files) {
    const source = await read(file);
    assert.match(source, /import \{ StudyNewsletterCta \} from "@\/components\/study-newsletter-cta";/, file);
    const uses = source.match(/<StudyNewsletterCta\b/g) ?? [];
    assert.equal(uses.length, 1, `${file} renders the call to action ${uses.length} times`);
    if (file.endsWith("dvns-law/studio-v1/page.tsx") || file.endsWith("dvns-law/page.tsx")) {
      assert.match(source, /id="newsletter"/);
    } else {
      assert.match(source, /<StudyNewsletterCta \/>\s*<\/main>/, `${file}: not at the end of <main>`);
    }
  }
});

test("the call to action links the DVNS newsletter in a new tab and names it", async () => {
  const [component, site] = await Promise.all([
    read("src/components/study-newsletter-cta.tsx"),
    read("src/lib/site.ts"),
  ]);
  assert.match(site, /NEWSLETTER_URL = "https:\/\/dovevannoinostrisoldi\.substack\.com\/"/);
  assert.match(component, /href=\{NEWSLETTER_URL\}/);
  assert.match(component, /target="_blank" rel="noopener noreferrer"/);
  assert.match(component, /\(nuova scheda\)/);
  assert.match(component, /aria-labelledby="study-newsletter-title"/);
  assert.match(component, /solo nella newsletter/);
  assert.doesNotMatch(component, /—/);
});
