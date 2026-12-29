import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";
const { editorialTopicMetadata } = await import("../src/lib/editorial-page-metadata.ts");
const {
  ROOT_SITE_METADATA,
  breadcrumbStructuredData,
  publicPageMetadata,
  siteWideStructuredData,
} = await import("../src/lib/page-metadata.ts");
const { PUBLIC_SITE_URL } = await import("../src/lib/site.ts");

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));

test("root site metadata pins metadataBase and default social preview", () => {
  assert.equal(ROOT_SITE_METADATA.metadataBase?.href, `${PUBLIC_SITE_URL}/`);
  assert.equal(ROOT_SITE_METADATA.openGraph?.siteName, "DoveVannoINostriSoldi");
  assert.ok(Array.isArray(ROOT_SITE_METADATA.openGraph?.images));
  assert.equal(ROOT_SITE_METADATA.twitter?.card, "summary_large_image");
});

test("publicPageMetadata builds HTTPS canonical, Open Graph and Twitter", () => {
  const metadata = publicPageMetadata({
    path: "/spese",
    title: "Soldi",
    description: "Pagamenti comunali SIOPE.",
  });
  assert.equal(metadata.alternates?.canonical, `${PUBLIC_SITE_URL}/spese`);
  assert.equal(metadata.openGraph?.url, `${PUBLIC_SITE_URL}/spese`);
  assert.equal(metadata.openGraph?.locale, "it_IT");
  assert.equal(metadata.twitter?.site, "@DVNSoldi");
});

test("editorial topics inherit section paths in metadata", () => {
  const metadata = editorialTopicMetadata("appalti", "affidamenti-diretti");
  assert.equal(metadata.title, "Affidamenti diretti e CIG");
  assert.equal(metadata.alternates?.canonical, `${PUBLIC_SITE_URL}/appalti/affidamenti-diretti`);
});

test("site-wide JSON-LD declares WebSite search and Organization", () => {
  const graph = siteWideStructuredData();
  assert.equal(graph.length, 2);
  assert.equal(graph[0]["@type"], "WebSite");
  assert.match(String(graph[0].potentialAction?.target?.urlTemplate), /\/cerca\?q=/);
  assert.equal(graph[1]["@type"], "Organization");
});

test("breadcrumb JSON-LD maps public paths to absolute URLs", () => {
  const data = breadcrumbStructuredData([
    { name: "Home", path: "/" },
    { name: "Studi", path: "/studi" },
    { name: "Report" },
  ]);
  assert.equal(data.itemListElement[0].item, PUBLIC_SITE_URL);
  assert.equal(data.itemListElement[1].item, `${PUBLIC_SITE_URL}/studi`);
  assert.equal(data.itemListElement[2].item, undefined);
});

test("root layout mounts global JSON-LD", async () => {
  const layout = await readFile(path.join(repositoryRoot, "src/app/layout.tsx"), "utf8");
  assert.match(layout, /ROOT_SITE_METADATA/);
  assert.match(layout, /SiteGlobalJsonLd/);
});