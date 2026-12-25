import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { HOME_STUDIES } = await import("../src/lib/home-studies.ts");
const archive = await readFile(new URL("../src/app/studi/page.tsx", import.meta.url), "utf8");

test("every study in the home strip is in the /studi archive and has its preview image", async () => {
  // A card pointing to a page the archive does not list, or to a missing preview,
  // would show a broken study on the home page.
  assert.ok(HOME_STUDIES.length >= 8, "la striscia deve avere abbastanza studi per scorrere");
  assert.equal(new Set(HOME_STUDIES.map((study) => study.id)).size, HOME_STUDIES.length, "id duplicato");
  assert.equal(new Set(HOME_STUDIES.map((study) => study.href)).size, HOME_STUDIES.length, "studio duplicato");
  for (const study of HOME_STUDIES) {
    assert.doesNotMatch(study.href, /^\/report\//, `${study.id}: link legacy /report sulla home`);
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

test("the home strip replaces the announcement band and stays accessible", async () => {
  const [layout, navigation, home, rail, css] = await Promise.all([
    readFile(new URL("../src/app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/navigation.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/home-studies-rail.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/home-studies-rail.module.css", import.meta.url), "utf8"),
  ]);
  assert.doesNotMatch(layout + navigation, /announcement/i, "la banda degli annunci è stata sostituita dalla striscia in home");
  assert.match(home, /<HomeStudiesRail studies=\{HOME_STUDIES\} \/>/);
  // Moving content needs a pause control (WCAG 2.2.2) and stops on keyboard focus.
  assert.match(rail, /aria-pressed=\{paused\}/);
  // The strip is a real scroll, not a transform animated on one huge layer:
  // Safari left blank, half painted bands as that layer moved.
  assert.doesNotMatch(css, /@keyframes|animation:|will-change/);
  assert.match(css, /\.viewport \{\n  overflow-x: auto;/);
  // No mask anywhere in the strip: on iOS Safari a mask on the scrolling box
  // kept only the cards of the first position painted. The edges fade with
  // overlays on a wrapper that does not scroll.
  assert.doesNotMatch(css, /mask-image|mask:/);
  assert.match(css, /\.frame::before,\n\.frame::after \{/);
  assert.match(rail, /<div className=\{styles\.frame\}>\s*<div className=\{styles\.viewport\} ref=\{viewportRef\}>/);
  // Pauses: the button, keyboard focus on a card, a real mouse (not a stuck
  // :hover after a touch), a finger only while it is down and shortly after.
  assert.match(rail, /focused = viewport\.querySelector\(":focus-visible"\) !== null/);
  assert.match(rail, /event\.pointerType === "mouse" && finePointer\.matches/);
  assert.match(rail, /touchUntil = performance\.now\(\) \+ 2500/);
  // The loop copy is out of the accessibility tree and the tab order.
  assert.match(rail, /aria-hidden="true" inert/);
  assert.match(rail, /tabIndex=\{hidden \? -1 : undefined\}/);
  // Reduced motion: no animation, a list scrolled by hand, no duplicate.
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n  \.track \{ width: auto; \}/);
  assert.match(rail, /if \(reduced\.matches\) return "static";/);
  assert.match(css, /\.loop,\n  \.pause \{ display: none; \}/);
});
