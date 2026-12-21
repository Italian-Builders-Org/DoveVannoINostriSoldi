import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("newsletter link points at the DVNS Substack over https", async () => {
  const { NEWSLETTER_URL } = await import("../src/lib/site.ts");
  const url = new URL(NEWSLETTER_URL);
  assert.equal(url.protocol, "https:");
  assert.equal(url.hostname, "dovevannoinostrisoldi.substack.com");
  assert.equal(url.pathname, "/");
});

test("header, menu and footer all link the newsletter from the shared constant", async () => {
  const navigation = await read("src/components/navigation.tsx");
  const footer = await read("src/components/site-footer.tsx");
  const homeCard = await read("src/components/home-newsletter-card.tsx");
  // One address in src/lib/site.ts: every newsletter link reads the constant.
  for (const source of [navigation, footer, homeCard]) assert.match(source, /NEWSLETTER_URL/);
  // Header button and drawer entry; footer CTA and home card.
  assert.equal(navigation.match(/href=\{NEWSLETTER_URL\}/g)?.length, 2);
  assert.equal(footer.match(/href=\{NEWSLETTER_URL\}/g)?.length, 2);
  assert.equal(homeCard.match(/href=\{NEWSLETTER_URL\}/g)?.length, 1);
  // External links open in a new tab and say so to screen readers.
  for (const source of [navigation, footer, homeCard]) {
    for (const anchor of source.match(/<a[^>]*href=\{NEWSLETTER_URL\}[\s\S]*?<\/a>/g)) {
      assert.match(anchor, /target="_blank"/);
      assert.match(anchor, /rel="noopener noreferrer"/);
      assert.match(anchor, /nuova scheda/i);
    }
  }
});

test("footer subscribe form posts to the Substack host allowed by the CSP", async () => {
  const footer = await read("src/components/site-footer.tsx");
  const config = await read("next.config.ts");
  const site = await read("src/lib/site.ts");
  const form = footer.match(/<form className="footer-subscribe"[^>]*>/)?.[0];
  assert.ok(form, "footer subscribe form missing");
  assert.match(form, /action=\{`\$\{NEWSLETTER_URL\}api\/v1\/free\?nojs=true`\}/);
  assert.match(form, /method="post"/);
  assert.match(form, /target="_blank"/);
  assert.match(footer, /name="email" type="email" required/);
  const host = new URL(site.match(/NEWSLETTER_URL = "([^"]+)"/)[1]).origin;
  const formAction = config.match(/"form-action ([^"]+)"/)[1].split(" ");
  assert.ok(formAction.includes(host), `form-action must allow ${host}`);
});
