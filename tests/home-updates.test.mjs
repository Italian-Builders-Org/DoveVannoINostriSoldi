import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { HOME_UPDATES, HOME_UPDATES_MAX } = await import("../src/lib/home-updates.ts");
const discovery = await readFile(new URL("../src/lib/public-discovery.ts", import.meta.url), "utf8");

test("the home shows at most three updates, newest first, all to public pages", () => {
  // A fourth entry, an old one left on top or a wrong address would reach the home unnoticed.
  assert.ok(HOME_UPDATES.length >= 1 && HOME_UPDATES.length <= HOME_UPDATES_MAX);
  assert.equal(HOME_UPDATES_MAX, 3);
  assert.equal(new Set(HOME_UPDATES.map((u) => u.href)).size, HOME_UPDATES.length, "pagina ripetuta");
  HOME_UPDATES.forEach((update, i) => {
    assert.match(update.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(`${update.date}T00:00:00Z`).toISOString().slice(0, 10), update.date);
    if (i > 0) assert.ok(HOME_UPDATES[i - 1].date >= update.date, `${update.href}: ordine errato`);
    assert.ok(discovery.includes(`"${update.href}",`), `${update.href} non è una pagina pubblica`);
  });
});
