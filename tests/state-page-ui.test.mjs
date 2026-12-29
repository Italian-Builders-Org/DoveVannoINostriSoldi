import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../src/app/stato/page.tsx", import.meta.url), "utf8");

test("state page reads the Next 16 searchParams promise and fails closed", () => {
  assert.match(page, /searchParams: Promise<\{ anno\?: string \| string\[\] \}>/);
  assert.match(page, /const params = await searchParams;/);
  assert.match(page, /parseStateOverviewSelection\(params\.anno\)/);
  assert.match(page, /if \(selection\.kind === "invalid"\) notFound\(\);/);
});

// Periods, amounts and keyboard targets are checked on the rendered page by scripts/browser/bilancio-stato.mjs.
test("monthly history never sits next to the annual accounts", () => {
  assert.equal(page.match(/<StateSpendingHistorySection \/>/g)?.length, 1);
  assert.match(page, /\{!annuale && <Suspense[^\n]*<StateSpendingHistorySection \/>/);
});
