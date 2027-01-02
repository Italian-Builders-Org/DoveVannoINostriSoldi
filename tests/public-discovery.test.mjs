import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { EDITORIAL_TOPICS } from "../src/lib/integrated-editorial.ts";
import {
  LLMS_DISCOVERY_PATHS,
  PUBLISHED_MONTHLY_REPORT_PATHS,
  PUBLIC_INDEXABLE_PATHS,
  PUBLIC_NOINDEX_PATHS,
  PUBLIC_REDIRECT_PATHS,
  publicRobots,
  publicSitemap,
} from "../src/lib/public-discovery.ts";
import { PUBLIC_SITE_URL } from "../src/lib/site.ts";
import { FOOTER_SITEMAP_GROUPS, PRIMARY_NAV } from "../src/lib/site-navigation.ts";

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));
const appRoot = path.join(repositoryRoot, "src", "app");

async function collectStaticPagePaths(directory, segments = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  const paths = [];

  for (const entry of entries) {
    if (entry.isFile() && entry.name === "page.tsx") {
      if (!segments.some((segment) => segment.startsWith("["))) {
        paths.push(segments.length === 0 ? "/" : `/${segments.join("/")}`);
      }
      continue;
    }
    if (entry.isDirectory()) {
      paths.push(...await collectStaticPagePaths(path.join(directory, entry.name), [...segments, entry.name]));
    }
  }

  return paths;
}

test("the public discovery catalog is canonical, unique and complete for static pages", async () => {
  assert.equal(PUBLIC_SITE_URL, "https://www.dovevannoinostrisoldi.com");
  assert.equal(PUBLIC_INDEXABLE_PATHS.includes("/mobilita"), true);
  assert.equal(PUBLIC_INDEXABLE_PATHS.includes("/mappe/mobilita"), true);
  assert.equal(LLMS_DISCOVERY_PATHS.includes("/mobilita"), true);
  assert.equal(new Set(PUBLIC_INDEXABLE_PATHS).size, PUBLIC_INDEXABLE_PATHS.length);
  assert.equal(new Set(PUBLIC_NOINDEX_PATHS).size, PUBLIC_NOINDEX_PATHS.length);
  assert.deepEqual(
    PUBLIC_NOINDEX_PATHS.filter((routePath) => PUBLIC_INDEXABLE_PATHS.includes(routePath)),
    [],
  );

  for (const routePath of PUBLIC_INDEXABLE_PATHS) {
    const url = new URL(routePath, PUBLIC_SITE_URL);
    assert.equal(routePath.startsWith("/"), true);
    assert.equal(routePath.includes("?"), false);
    assert.equal(routePath.includes("#"), false);
    assert.equal(routePath.includes("["), false);
    assert.equal(routePath.includes("]"), false);
    assert.equal(url.origin, PUBLIC_SITE_URL);
    assert.equal(url.pathname, routePath);
  }

  const staticPages = (await collectStaticPagePaths(appRoot)).sort();
  const catalogStaticPages = [
    ...PUBLIC_INDEXABLE_PATHS.filter((routePath) => !EDITORIAL_TOPICS.some(
      (topic) => routePath === `/${topic.section}/${topic.slug}`,
    ) && !PUBLISHED_MONTHLY_REPORT_PATHS.includes(routePath)),
    ...PUBLIC_NOINDEX_PATHS,
    ...PUBLIC_REDIRECT_PATHS,
  ]
    .slice()
    .sort();
  assert.deepEqual(catalogStaticPages, staticPages);
});

test("search results stay crawlable for noindex while remaining outside the sitemap", async () => {
  assert.deepEqual(PUBLIC_NOINDEX_PATHS, [
    "/cerca",
    "/snapshot-pages/comuni/confronta",
    "/snapshot-pages/personale-pa/conto-annuale",
    "/comuni/confronta",
    "/appalti/cerca",
  ]);
  assert.equal(PUBLIC_INDEXABLE_PATHS.includes("/cerca"), false);
  const comparePage = await readFile(path.join(appRoot, "comuni", "confronta", "page.tsx"), "utf8");
  assert.match(comparePage, /robots:\s*\{\s*index:\s*false,\s*follow:\s*true\s*,?\s*\}/);
  assert.equal(PUBLIC_INDEXABLE_PATHS.includes("/dashboard"), false);

  const searchPage = await readFile(path.join(appRoot, "cerca", "page.tsx"), "utf8");
  assert.match(searchPage, /robots:\s*\{\s*index:\s*false,\s*follow:\s*true\s*,?\s*\}/);

  const robots = publicRobots(PUBLIC_SITE_URL);
  assert.ok(robots.rules.every((rule) => !rule.disallow.includes("/cerca")));
});

test("all and only the statically generated editorial topics are in the sitemap catalog", () => {
  const expected = EDITORIAL_TOPICS
    .map((topic) => `/${topic.section}/${topic.slug}`)
    .sort();
  const actual = PUBLIC_INDEXABLE_PATHS
    .filter((routePath) => expected.includes(routePath))
    .slice()
    .sort();
  assert.deepEqual(actual, expected);
});

test("published monthly report editions are explicit and use the static dynamic route", async () => {
  assert.equal(new Set(PUBLISHED_MONTHLY_REPORT_PATHS).size, PUBLISHED_MONTHLY_REPORT_PATHS.length);
  for (const reportPath of PUBLISHED_MONTHLY_REPORT_PATHS) {
    assert.equal(PUBLIC_INDEXABLE_PATHS.includes(reportPath), true);
    assert.match(reportPath, /^\/studi\/\d{4}-(0[1-9]|1[0-2])$/);
  }
  await access(path.join(appRoot, "studi", "[issueMonth]", "page.tsx"), constants.R_OK);
});

test("sitemap exposes only canonical HTTPS public pages", async () => {
  const chronology = JSON.parse(
    await readFile(path.join(repositoryRoot, "scripts", "etl", "specs", "government-scorecard-chronology.json"), "utf8"),
  );
  const governmentPaths = chronology.governments.map((government) => `/governi/${government.id}`);
  const sitemap = publicSitemap(PUBLIC_SITE_URL, governmentPaths);
  assert.deepEqual(
    sitemap.map((entry) => entry.url),
    [...PUBLIC_INDEXABLE_PATHS, ...governmentPaths].map((routePath) => new URL(routePath, PUBLIC_SITE_URL).href),
  );
  assert.ok(governmentPaths.includes("/governi/meloni-i"));
  assert.equal(new Set(sitemap.map((entry) => entry.url)).size, sitemap.length);
  for (const entry of sitemap) {
    const url = new URL(entry.url);
    assert.equal(url.protocol, "https:");
    assert.equal(url.origin, PUBLIC_SITE_URL);
    assert.equal(url.search, "");
    assert.equal(url.hash, "");
    assert.equal(url.pathname.startsWith("/api/"), false);
  }
});

test("robots permits public pages without blocking Next assets", () => {
  const robots = publicRobots(PUBLIC_SITE_URL);
  assert.deepEqual(robots.rules, [
    { userAgent: "*", allow: "/", disallow: ["/api/", "/enti/", "/snapshot-pages/", "/appalti/contratti/", "/appalti/anni/"] },
  ]);
  assert.equal(robots.sitemap, `${PUBLIC_SITE_URL}/sitemap.xml`);
  assert.ok(robots.rules.every((rule) => !rule.disallow.includes("/_next/")));
  assert.ok(robots.rules.every((rule) => rule.disallow.includes("/enti/")));
});

test("llms discovery paths are indexable and resolve to public pages", async () => {
  for (const routePath of LLMS_DISCOVERY_PATHS) {
    assert.equal(PUBLIC_INDEXABLE_PATHS.includes(routePath), true);
    const pagePath = PUBLISHED_MONTHLY_REPORT_PATHS.includes(routePath)
      ? path.join(appRoot, "studi", "[issueMonth]", "page.tsx")
      : routePath === "/"
      ? path.join(appRoot, "page.tsx")
      : path.join(appRoot, routePath.slice(1), "page.tsx");
    await access(pagePath, constants.R_OK);
  }
});


test("legacy paper entry redirects permanently and stays outside discovery", async () => {
  assert.deepEqual(PUBLIC_REDIRECT_PATHS, [
    "/assistente/anteprima",
    "/paper",
    "/report",
    "/report/bilancio-stato-2025",
    "/report/2026-08",
    "/report/spesa-pubblica-italiana-2026",
  ]);
  for (const routePath of PUBLIC_REDIRECT_PATHS) {
    assert.equal(PUBLIC_INDEXABLE_PATHS.includes(routePath), false);
    assert.equal(PUBLIC_NOINDEX_PATHS.includes(routePath), false);
    assert.equal(LLMS_DISCOVERY_PATHS.includes(routePath), false);
  }
  const page = await readFile(path.join(appRoot, "paper", "page.tsx"), "utf8");
  assert.match(page, /permanentRedirect\("\/studi"\)/);
  const legacyReport = await readFile(
    path.join(appRoot, "report", "spesa-pubblica-italiana-2026", "page.tsx"),
    "utf8",
  );
  assert.match(legacyReport, /permanentRedirect\("\/studi\/bilancio-stato-2025"\)/);
  const legacyArchive = await readFile(path.join(appRoot, "report", "page.tsx"), "utf8");
  assert.match(legacyArchive, /permanentRedirect\("\/studi"\)/);
});

test("assistant design preview redirects to the canonical chat", async () => {
  assert.equal(PUBLIC_REDIRECT_PATHS.includes("/assistente/anteprima"), true);
  const preview = await readFile(path.join(appRoot, "assistente", "anteprima", "page.tsx"), "utf8");
  assert.match(preview, /permanentRedirect\("\/assistente"\)/);
});

test("i simulatori sono indicizzabili, nella sitemap e in tutti i menu", async () => {
  const simulatori = ["/simulatori", "/simulatori/superbollo", "/simulatori/come-si-potevano-spendere"];
  const sitemapUrls = new Set(publicSitemap(PUBLIC_SITE_URL, []).map((entry) => entry.url));
  for (const href of simulatori) {
    assert.ok(PUBLIC_INDEXABLE_PATHS.includes(href), `${href} non indicizzabile`);
    assert.equal(PUBLIC_NOINDEX_PATHS.includes(href), false, `${href} ancora noindex`);
    assert.ok(sitemapUrls.has(new URL(href, PUBLIC_SITE_URL).href), `${href} fuori dalla sitemap`);
    const segments = href.split("/").filter(Boolean);
    const page = await readFile(path.join(appRoot, ...segments, "page.tsx"), "utf8");
    assert.doesNotMatch(page, /index:\s*false/, `${href} dichiara ancora noindex`);
  }
  // Menu principale (desktop e mobile usano la stessa lista).
  const sezione = PRIMARY_NAV.find((item) => item.href === "/simulatori");
  assert.ok(sezione, "manca la voce Simulatori nel menu principale");
  assert.equal(sezione.label, "Simulatori");
  assert.ok(sezione.children?.some((c) => c.href === "/simulatori/superbollo"), "il menu non porta al simulatore superbollo");
  // Mappa del sito nel footer e ricerca globale (stessa fonte).
  const footer = FOOTER_SITEMAP_GROUPS.find((g) => g.title === "Simulatori");
  assert.ok(footer?.links.some((l) => l.href === "/simulatori/superbollo"), "il footer non porta al simulatore");
});

const DVNS_APPALTI_PAGES = [
  "/appalti/affidamenti-ripetuti",
  "/appalti/concentrazione",
  "/appalti/offerta-unica",
  "/appalti/importi-anomali",
  "/appalti/metodo",
  "/appalti/procedure",
];

test("DVNS Appalti: le pagine di analisi sono indicizzabili, ricerca, contratti e altri anni no", () => {
  const [{ disallow }] = publicRobots(PUBLIC_SITE_URL).rules;
  const blocked = (routePath) => disallow.some((prefix) => routePath.startsWith(prefix));
  for (const routePath of ["/appalti", ...DVNS_APPALTI_PAGES]) {
    assert.ok(PUBLIC_INDEXABLE_PATHS.includes(routePath), `${routePath} non indicizzabile`);
    assert.equal(blocked(routePath), false, `${routePath} bloccata da robots`);
  }
  // The search stays crawlable so that its noindex is read, like /cerca.
  assert.ok(PUBLIC_NOINDEX_PATHS.includes("/appalti/cerca"));
  assert.equal(PUBLIC_INDEXABLE_PATHS.includes("/appalti/cerca"), false);
  assert.equal(blocked("/appalti/cerca"), false);
  for (const routePath of ["/appalti/contratti/B000000000", "/appalti/anni/2024", "/appalti/anni/2024/metodo"]) {
    assert.ok(blocked(routePath), `${routePath} aperta ai crawler`);
  }
  assert.deepEqual(PUBLIC_INDEXABLE_PATHS.filter((routePath) => /^\/appalti\/(?:contratti|anni)(?:\/|$)/.test(routePath)), []);
  assert.ok(LLMS_DISCOVERY_PATHS.includes("/appalti"));
});

test("DVNS Appalti: i metadati delle pagine seguono il catalogo", async () => {
  const search = await readFile(path.join(appRoot, "appalti", "cerca", "page.tsx"), "utf8");
  assert.match(search, /robots:\s*\{\s*index:\s*false/);
  // The analysis pages share one metadata builder: only years other than the default are noindex.
  const views = await readFile(path.join(repositoryRoot, "src", "components", "dvns-appalti", "viste.tsx"), "utf8");
  assert.match(views, /anno === ANNO_PREDEFINITO \? \{\} : \{ robots: \{ index: false/);
  assert.equal(views.match(/index:\s*false/g).length, 1);
  for (const routePath of DVNS_APPALTI_PAGES) {
    const slug = routePath.split("/").at(-1);
    const page = await readFile(path.join(appRoot, "appalti", slug, "page.tsx"), "utf8");
    assert.ok(page.includes(`metadati("${slug}")`) || page.includes(`path: "${routePath}"`), `${routePath}: metadati assenti`);
    // Only filtered views of the repeated awards are noindex; the bare URL stays indexable.
    const bare = page.replace("Object.keys(leggiRipetuti(await searchParams)).length ? { ...base, robots: { index: false, follow: false } } : base", "");
    assert.doesNotMatch(bare, /index:\s*false/, `${routePath} dichiara noindex`);
  }
});
