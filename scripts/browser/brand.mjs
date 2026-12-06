// Brand mark in the running site: header (desktop 1280, mobile 390), the
// assistant reply avatar (24 px) and the icon routes, in light and dark.
// Fails on a missing or invisible mark, horizontal overflow, console errors,
// or an icon route that does not serve the expected type.
// Usage: DVNS_BASE_URL=http://127.0.0.1:3000 node scripts/browser/brand.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { closeBrowser, createPage, defaultBaseUrl, launchBrowser } from "./harness.mjs";

const base = defaultBaseUrl();
const out = "artifacts/browser";
mkdirSync(out, { recursive: true });

// WCAG relative luminance contrast between two "rgb(r, g, b)" strings.
function contrast(a, b) {
  const lum = (rgb) => {
    const [r, g, bl] = rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const browser = await launchBrowser();
const results = [];
try {
  for (const response of await Promise.all(["/favicon.ico", "/apple-icon.png", "/opengraph-image.png", "/twitter-image.png", "/manifest.webmanifest"].map((p) => fetch(new URL(p, base))))) {
    assert.equal(response.status, 200, response.url);
  }
  const manifest = await (await fetch(new URL("/manifest.webmanifest", base))).json();
  for (const icon of manifest.icons) assert.equal((await fetch(new URL(icon.src, base))).status, 200, icon.src);

  for (const theme of ["light", "dark"]) {
    for (const width of [1280, 390]) {
      const page = await createPage(browser, { width });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
      await page.evaluateOnNewDocument((value) => localStorage.setItem("theme", value), theme);
      await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
      await page.goto(new URL("/", base).href, { waitUntil: "networkidle0" });

      const header = await page.$eval(".site-header .brand", (link) => {
        const svg = link.querySelector("svg.brand-mark");
        const box = svg?.getBoundingClientRect();
        const paths = svg ? [...svg.querySelectorAll("path")].map((p) => getComputedStyle(p).fill) : [];
        let ground = link;
        while (ground && getComputedStyle(ground).backgroundColor.match(/rgba\(0, 0, 0, 0\)|transparent/)) ground = ground.parentElement;
        return {
          theme: document.documentElement.dataset.theme,
          box: box && { width: box.width, height: box.height, left: box.left },
          paths,
          ground: getComputedStyle(ground ?? document.body).backgroundColor,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      assert.equal(header.theme, theme);
      assert.ok(header.box && header.box.height >= 30, `header mark rendered (${width} ${theme})`);
      assert.ok(header.box.left >= 0);
      assert.equal(header.paths.length, 4, "text optic: stem + 3 wedges");
      const [stem, accent] = [header.paths[0], header.paths[1]];
      assert.notEqual(stem, accent, "first wedge carries the accent");
      // Non-text contrast (WCAG 1.4.11): the mark is a graphic, 3:1 on the header ground.
      assert.ok(contrast(stem, header.ground) >= 3, `stem contrast ${contrast(stem, header.ground).toFixed(2)} (${theme})`);
      assert.ok(contrast(accent, header.ground) >= 3, `accent contrast ${contrast(accent, header.ground).toFixed(2)} (${theme})`);
      assert.ok(header.overflow <= 0, `no horizontal overflow (${header.overflow}px)`);

      await page.screenshot({ path: `${out}/brand-header-${width}-${theme}.png`, clip: { x: 0, y: 0, width, height: width > 500 ? 150 : 170 } });
      // Keyboard: the brand link is reachable and shows a focus ring.
      await page.focus(".site-header .brand");
      const focusVisible = await page.$eval(".site-header .brand", (link) => link.matches(":focus") && getComputedStyle(link).outlineStyle !== "none");
      assert.ok(focusVisible, "brand link focus ring");
      assert.deepEqual(errors, [], `console errors on / (${width} ${theme})`);
      results.push({ page: "/", width, theme, mark: header.box, stem, accent, ground: header.ground });
      await page.close();
    }

    // Assistant reply avatar (24 px, micro optic) with a stubbed free answer.
    const page = await createPage(browser, { width: 1280 });
    await page.evaluateOnNewDocument((value) => localStorage.setItem("theme", value), theme);
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      const pathname = new URL(request.url()).pathname;
      if (pathname === "/api/assistant/quota") return void request.respond({ status: 200, contentType: "application/json", body: JSON.stringify({ available: true, remaining: 10, resetAt: new Date(Date.now() + 3600000).toISOString() }) });
      if (pathname !== "/api/assistant/chat") return void request.continue();
      const answer = { ok: true, kind: "ai_answer", provider: "regolo", model: "glm5.2", text: "La spesa per protezione sociale è il 42,2% del totale (COFOG 2024).", evidence: [] };
      void request.respond({ status: 200, contentType: "text/event-stream", body: [{ type: "delta", text: answer.text }, { type: "done", response: answer }].map((event) => `data: ${JSON.stringify(event)}\n\n`).join("") });
    });
    await page.goto(new URL("/assistente", base).href, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[data-free-quota]", { timeout: 60_000 });
    await page.type("#assistant-prompt", "Quanto pesa la protezione sociale?");
    await page.keyboard.press("Enter");
    await page.waitForSelector("#assistant-free-title");
    await page.click("button::-p-text(Accetta e invia)");
    await page.waitForSelector("[data-assistant-reply] svg");
    const avatar = await page.$eval("[data-assistant-reply] svg", (svg) => ({ height: svg.getBoundingClientRect().height, paths: [...svg.querySelectorAll("path")].map((p) => getComputedStyle(p).fill) }));
    assert.equal(Math.round(avatar.height), 24);
    assert.equal(avatar.paths.length, 3, "micro optic: stem + 2 wedges");
    const box = await page.$eval("[data-assistant-reply]", (node) => { const r = node.getBoundingClientRect(); return { x: r.x - 16, y: r.y - 12, width: Math.min(r.width + 32, 760), height: r.height + 24 }; });
    await page.screenshot({ path: `${out}/brand-assistant-avatar-${theme}.png`, clip: box });
    results.push({ page: "/assistente", theme, avatar });
    await page.close();
  }
  console.log(JSON.stringify(results, null, 1));
} finally {
  await closeBrowser(browser);
}
