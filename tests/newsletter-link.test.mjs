import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("newsletter link points at the DVNS Substack over https", async () => {
  const { NEWSLETTER_URL } = await import("../src/lib/site.ts");
  assert.equal(NEWSLETTER_URL, "https://dovevannoinostrisoldi.substack.com/");
});

test("header, menu and footer all link the newsletter from the shared constant", async () => {
  const navigation = await read("src/components/navigation.tsx");
  const footer = await read("src/components/site-footer.tsx");
  // One address in src/lib/site.ts: a hard-coded copy would drift.
  for (const source of [navigation, footer]) {
    assert.match(source, /NEWSLETTER_URL/);
    // Plain substring check on page source (not URL matching).
    assert.equal(source.includes("substack.com"), false);
  }
  // Header button and drawer entry; the footer has its own call to action.
  assert.equal(navigation.match(/href=\{NEWSLETTER_URL\}/g)?.length, 2);
  assert.equal(footer.match(/href=\{NEWSLETTER_URL\}/g)?.length, 1);
  // External links open in a new tab and say so to screen readers.
  for (const source of [navigation, footer]) {
    for (const anchor of source.match(/<a[^>]*href=\{NEWSLETTER_URL\}[\s\S]*?<\/a>/g)) {
      assert.match(anchor, /target="_blank"/);
      assert.match(anchor, /rel="noopener noreferrer"/);
      assert.match(anchor, /nuova scheda/);
    }
  }
});
