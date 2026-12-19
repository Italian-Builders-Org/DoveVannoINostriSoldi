import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { HOME_STUDIES } = await import("../src/lib/home-studies.ts");
const archive = await readFile(new URL("../src/app/studi/page.tsx", import.meta.url), "utf8");

test("every study in the home selection is in the /studi archive and has its preview image", async () => {
  // A card pointing to a page the archive does not list, or to a missing preview,
  // would show a broken study on the home page.
  assert.ok(HOME_STUDIES.length >= 8, "l’archivio delle anteprime mantiene almeno otto studi");
  assert.equal(new Set(HOME_STUDIES.map((study) => study.id)).size, HOME_STUDIES.length, "id duplicato");
  assert.equal(new Set(HOME_STUDIES.map((study) => study.href)).size, HOME_STUDIES.length, "studio duplicato");
  for (const study of HOME_STUDIES) {
    const listed = archive.includes(`href: "${study.href}"`)
      || (study.href === "/studi/bilancio-stato-2025" && archive.includes("stateBudgetReport.slug"))
      || (/^\/studi\/\d{4}-\d{2}$/.test(study.href) && archive.includes("href: report.href"))
      || (["/studi/presenze-camera", "/studi/dai-fondi-ai-posti"].includes(study.href) && archive.includes(`paper("${study.href.slice(7)}"`));
    assert.ok(listed, `${study.id}: ${study.href} non è nell'archivio /studi`);
    const image = await stat(new URL(`../public/home/studi/${study.id}.webp`, import.meta.url));
    assert.ok(image.size > 4_000 && image.size < 120_000, `${study.id}: anteprima mancante o troppo pesante (${image.size} byte)`);
    assert.ok(study.title.length <= 90, `${study.id}: titolo troppo lungo per la scheda`);
  }
});

test("the studies section replaces the announcement band", async () => {
  const [layout, navigation] = await Promise.all([
    readFile(new URL("../src/app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/navigation.tsx", import.meta.url), "utf8"),
  ]);
  assert.doesNotMatch(layout + navigation, /announcement/i);
});
