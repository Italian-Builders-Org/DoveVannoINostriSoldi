import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

// The browser harness emulates phones (isMobile) up to 390px. With mobile
// emulation Chrome grows window.innerWidth to the content width when a page
// overflows, so `scrollWidth <= innerWidth + 1` can never fail at 320-390px:
// /spese/difesa overflowed by 70px at 390px while its check stayed green.
// documentElement.clientWidth keeps the emulated viewport width.
test("browser overflow checks compare against clientWidth, not innerWidth", async () => {
  const dir = new URL("../scripts/browser/", import.meta.url);
  const offenders = [];
  for (const name of (await readdir(dir)).filter((file) => file.endsWith(".mjs"))) {
    const lines = (await readFile(new URL(name, dir), "utf8")).split("\n");
    lines.forEach((line, index) => {
      if (/scrollWidth\s*(?:<=|<|>=|>|-)\s*(?:window\.)?innerWidth\b/u.test(line)) {
        offenders.push(`scripts/browser/${name}:${index + 1}`);
      }
    });
  }
  assert.deepEqual(offenders, []);
});
