import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  parseSwissBorderMunicipalities,
  swissBorderZoneByIstatCode,
  swissBorderZoneByCadastralCode,
  swissBorderSource,
} = await import("../src/lib/data/swiss-border-municipalities.ts");
const { queryMefMunicipalIrpef } = await import("../src/lib/mef-irpef-snapshot.ts");

const artifactBytes = await readFile(
  new URL("../src/data/generated/mef-swiss-border-municipalities-2024.json", import.meta.url),
);
const artifact = JSON.parse(artifactBytes.toString("utf8"));
const lock = JSON.parse(await readFile(
  new URL("../scripts/etl/specs/mef-swiss-border-municipalities-2024.source.json", import.meta.url),
  "utf8",
));

test("the committed list matches its source lock", () => {
  assert.equal(artifactBytes.length, lock.output.bytes);
  assert.equal(createHash("sha256").update(artifactBytes).digest("hex"), lock.output.sha256);
  assert.equal(artifact.counts.listRows, 518);
  assert.equal(artifact.counts.irpefMunicipalities, 517);
});

test("border municipalities are flagged by ISTAT and cadastral code, the rest are not", () => {
  // Saronno (VA) and Cugliate-Fabiasco (VA): inside the 20 km zone.
  assert.deepEqual(swissBorderZoneByIstatCode("012119")?.listNumbers, [371]);
  assert.ok(swissBorderZoneByIstatCode("012059"));
  assert.ok(swissBorderZoneByCadastralCode("I441"));
  // Milano, Roma, Bergamo city: outside.
  for (const code of ["015146", "058091", "016024"]) assert.equal(swissBorderZoneByIstatCode(code), null);
  assert.equal(swissBorderZoneByCadastralCode("F205"), null);
  // The 2024 merger keeps both list rows on the successor.
  assert.deepEqual(swissBorderZoneByIstatCode("013256")?.listNumbers, [133, 152]);
});

test("the source points at the MEF PDF and keeps the agreement dates", () => {
  const source = swissBorderSource();
  assert.match(source.url, /^https:\/\/www\.finanze\.gov\.it\/.*procedura-amichevole-elenco-comuni-frontiera/);
  assert.equal(source.signedAt, "2023-12-22");
  assert.equal(source.validFrom, "2024-01-01");
  assert.equal(source.annex, "Allegato B");
});

test("the parser rejects a malformed or inconsistent artifact", () => {
  const broken = (mutate) => {
    const copy = structuredClone(artifact);
    mutate(copy);
    return () => parseSwissBorderMunicipalities(copy);
  };
  assert.throws(broken((copy) => { copy.datasetId = "altro"; }));
  assert.throws(broken((copy) => { copy.municipalities.push(copy.municipalities[0]); }));
  assert.throws(broken((copy) => { copy.municipalities[0][0] = "12"; }));
  assert.throws(broken((copy) => { copy.municipalities.pop(); }));
  assert.throws(broken((copy) => { copy.source.url = "https://example.com/elenco.pdf"; }));
  assert.throws(broken((copy) => { copy.municipalities[3][4] = []; }));
});

test("IRPEF municipal records carry the flag and every flagged code exists in IRPEF", () => {
  const saronno = queryMefMunicipalIrpef({ level: "municipality", code: "012119", detail: "summary" });
  assert.equal(saronno.data[0].territory.swissBorderZone, true);
  const milano = queryMefMunicipalIrpef({ level: "municipality", code: "015146", detail: "summary" });
  assert.equal(milano.data[0].territory.swissBorderZone, false);
  let flagged = 0;
  for (let offset = 0, total = 1; offset < total; offset += 100) {
    const page = queryMefMunicipalIrpef({ level: "municipality", region: "03", detail: "summary", limit: 100, offset });
    flagged += page.data.filter((record) => record.territory.swissBorderZone).length;
    total = page.pagination.total;
  }
  // Lombardia: Bergamo 3, Brescia 11, Como 148 (147 codes after the merger), Lecco 25, Monza 9, Sondrio 74, Varese 116.
  assert.equal(flagged, 3 + 11 + 147 + 25 + 9 + 74 + 116);
  assert.ok(saronno.caveats.some((caveat) => /swissBorderZone/.test(caveat)));
});
