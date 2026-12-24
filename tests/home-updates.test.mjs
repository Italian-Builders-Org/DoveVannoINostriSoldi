import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { HOME_UPDATES, HOME_UPDATES_MAX } = await import("../src/lib/home-updates.ts");
const { HOME_STUDIES } = await import("../src/lib/home-studies.ts");
const { NAV_INNER_PAGES } = await import("../src/lib/site-navigation.ts");
const discovery = await readFile(new URL("../src/lib/public-discovery.ts", import.meta.url), "utf8");

test("the home shows exactly three updates, newest first, all to public pages", () => {
  // A missing or fourth entry, an old one left on top or a wrong address would reach the home unnoticed.
  assert.ok(HOME_UPDATES.length === HOME_UPDATES_MAX);
  assert.equal(HOME_UPDATES_MAX, 3);
  assert.equal(new Set(HOME_UPDATES.map((u) => u.href)).size, HOME_UPDATES.length, "pagina ripetuta");
  HOME_UPDATES.forEach((update, i) => {
    assert.match(update.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(`${update.date}T00:00:00Z`).toISOString().slice(0, 10), update.date);
    if (i > 0) assert.ok(HOME_UPDATES[i - 1].date >= update.date, `${update.href}: ordine errato`);
    assert.ok(discovery.includes(`"${update.href}",`), `${update.href} non è una pagina pubblica`);
  });
});

test("simulators never enter the updates, and no page is shown twice in the home", () => {
  for (const { href, kind } of HOME_UPDATES) {
    assert.ok(!href.startsWith("/simulatori") && !/simulator/i.test(kind), `${href}: i simulatori non vanno tra le novità`);
    assert.ok(!HOME_STUDIES.some((study) => study.href === href), `${href}: è già nella striscia degli studi`);
  }
});

test("pages opened only from another page never enter the updates", () => {
  // The payments map is reached from the map of the Comuni: the home must not link to it.
  for (const { path, from } of NAV_INNER_PAGES) {
    assert.ok(!HOME_UPDATES.some((update) => update.href === path), `${path}: si apre solo da ${from}`);
  }
});

test("every update has its preview image", async () => {
  for (const { id } of HOME_UPDATES) {
    const image = await stat(new URL(`../public/home/novita/${id}.webp`, import.meta.url));
    assert.ok(image.size > 4_000 && image.size < 120_000, `${id}: immagine mancante o troppo pesante (${image.size} byte)`);
  }
});
