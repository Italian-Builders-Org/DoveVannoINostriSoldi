import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const fiscalPage = await readFile(
  new URL("../src/app/territori/fisco/page.tsx", import.meta.url),
  "utf8",
);
const spendingPage = await readFile(new URL("../src/app/spese/page.tsx", import.meta.url), "utf8");
const spendingCss = await readFile(
  new URL("../src/app/spese/spese.module.css", import.meta.url),
  "utf8",
);
const participationsPage = await readFile(
  new URL("../src/app/partecipazioni/page.tsx", import.meta.url),
  "utf8",
);
const participationsCss = await readFile(
  new URL("../src/app/partecipazioni/partecipazioni.module.css", import.meta.url),
  "utf8",
);

test("the fiscal page says in words how the difference is worked out", () => {
  assert.equal(fiscalPage.split("La differenza è uguale alle entrate raccolte in una regione meno le spese fatte nella stessa regione.").length - 1, 1);
  assert.match(fiscalPage, /per il cosiddetto residuo fiscale servono altri calcoli/);
});

test("scope guidance is consolidated without losing its source boundaries", () => {
  assert.equal(
    spendingPage.match(/className="notice scope-notice"/g)?.length,
    1,
  );
  assert.match(spendingPage, /href=\{`\/territori\?anno=\$\{year\}`\}/);
  assert.match(spendingPage, /href="\/spese\/invalidita"/);
  assert.match(spendingPage, /href="\/stato"/);
  assert.match(spendingPage, /href="\/parlamento"/);
  assert.match(spendingPage, /href="\/spese\/sanita"/);
});

test("the spending analysis explains the share without turning it into a merit ranking", () => {
  assert.equal(spendingPage.match(/className=\{styles\.analysis\}/g)?.length, 1);
  assert.match(spendingPage, /spese correnti/);
  assert.match(spendingPage, /Titolo 1 nella fonte\s*\n?\s*SIOPE/);
  assert.match(spendingPage, /Misura di cassa e\s*\n?\s*classificazione contabile/);
  assert.match(spendingPage, /Confronto tra snapshot/);
  assert.match(spendingPage, /partialComparisonYears/);
  assert.doesNotMatch(spendingPage, /il 2026 è ancora parziale/);
  assert.match(spendingPage, /<th scope="col" className="num">Quota<\/th>/);
  assert.match(spendingPage, /<th scope="col">Stato<\/th>/);
  assert.match(spendingPage, /distribuzione completa/);
  assert.match(spendingPage, /data\.distribution\.perCapita\.residentWeighted/);
  assert.doesNotMatch(spendingPage, /primi 100/);
  assert.doesNotMatch(spendingPage, /warning-notice/);
  assert.match(spendingCss, /\.analysis \{/);
  assert.match(spendingCss, /@media \(max-width: 620px\)[\s\S]*?\.quantiles \{/);
  assert.match(spendingCss, /@media \(max-width: 420px\)[\s\S]*?table-layout: fixed/);
});

test("wide oversight tables disclose horizontal scrolling on mobile", () => {
  assert.match(participationsPage, /aria-describedby="participations-table-hint"/);
  assert.match(participationsPage, /Freccia sinistra e Freccia destra/);
  assert.match(participationsCss, /@media \(max-width: 620px\)[\s\S]*?\.tableHint \{[\s\S]*?display: block;/);
});
