import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { parseCapodanno, capodanno, rankingOf, cigUrl, largestContracts, CapodannoContractError } = await import("../src/lib/capodanno-piazza.ts");
const { luminarie } = await import("../src/lib/luminarie-natale.ts");

const raw = JSON.parse(readFileSync(new URL("../src/content/studies/capodanno-piazza-2025.json", import.meta.url), "utf8"));
const clone = () => structuredClone(raw);
const rejects = (mutate, message) => {
  const data = clone();
  mutate(data);
  assert.throws(() => parseCapodanno(data), CapodannoContractError, message);
};

test("the committed snapshot passes the contract", () => {
  const data = parseCapodanno(clone());
  assert.equal(data.season, "2025/2026");
  assert.deepEqual(data.missingMonths, ["2026-01"]);
  assert.ok(data.comuni.length > 150);
  assert.equal(capodanno.totals.includedContracts, data.totals.includedContracts);
});

test("no CIG is counted both here and in the Christmas lights study", () => {
  const lights = new Set([...luminarie.comuni, ...luminarie.suspended].flatMap((c) => c.contracts.map((k) => k.cig)));
  const here = [...capodanno.comuni, ...capodanno.suspended].flatMap((c) => c.contracts.map((k) => k.cig));
  assert.deepEqual(here.filter((cig) => lights.has(cig)), []);
  assert.equal(capodanno.luminarieContracts, lights.size);
});

test("rankings are ordered per inhabitant and split at the population threshold", () => {
  for (const group of ["grandi", "piccoli"]) {
    const list = rankingOf(capodanno, group);
    assert.ok(list.length > 0);
    list.forEach((c, i) => {
      assert.equal(c.rank, i + 1);
      assert.equal(c.population >= capodanno.minPopulation, group === "grandi");
      if (i > 0) assert.ok(list[i - 1].perCapitaCents >= c.perCapitaCents);
    });
  }
});

test("Comuni with a suspended contract stay out of the ranking, the regions and the totals", () => {
  const ranked = new Set(capodanno.comuni.map((c) => c.istat));
  assert.ok(capodanno.suspended.length > 0);
  for (const c of capodanno.suspended) {
    assert.ok(!ranked.has(c.istat), c.name);
    assert.ok(c.contracts.some((k) => k.status === "sospeso" && k.note));
  }
  const regionTotal = capodanno.regions.reduce((s, r) => s + r.totalCents, 0);
  assert.equal(regionTotal, capodanno.totals.includedAmountCents);
});

test("possible duplicates are resolved with a reason and a link", () => {
  const torino = capodanno.comuni.find((c) => c.name === "Torino");
  assert.equal(torino.contracts.length, 1, "Torino: two identical RdO counted once");
  assert.ok(torino.contracts[0].note && torino.contracts[0].links.length > 0);
});

test("the region table reports how many Comuni stand behind each figure", () => {
  assert.equal(capodanno.regions.length, 20);
  for (const r of capodanno.regions) assert.ok(r.comuniWithContracts <= r.comuni);
  const sardegna = capodanno.comparison;
  assert.equal(sardegna.regionCode, "20");
  assert.ok(sardegna.region.perCapitaMilli > sardegna.rest.perCapitaMilli);
});

test("a per capita figure that does not match total and population is rejected", () => {
  rejects((d) => { d.comuni[0].perCapita = "99.99"; }, "comune per capita");
  rejects((d) => { d.regions[0].perCapita = "9.999"; }, "region per capita");
});

test("totals, regions and breakdowns must reconcile with the ranked contracts", () => {
  rejects((d) => { d.totals.includedAmount = "1.00"; }, "included amount");
  rejects((d) => { d.totals.includedContracts += 1; }, "included count");
  rejects((d) => { d.regions[0].total = "1.00"; }, "region total");
  rejects((d) => { d.regions[0].comuniWithContracts += 1; }, "region Comuni count");
  rejects((d) => { d.totals.mix.solo.contracts += 1; }, "mix");
  rejects((d) => { d.totals.components.artista.amount = "1.00"; }, "components");
  rejects((d) => { d.totals.procedures.diretto.contracts += 1; }, "procedures");
  rejects((d) => { d.comparison.region.comuniWithContracts += 1; }, "comparison");
});

test("the same CIG counted twice or a suspended contract inside the ranking is rejected", () => {
  rejects((d) => { d.comuni[1].contracts.push(structuredClone(d.comuni[0].contracts[0])); }, "duplicate CIG");
  rejects((d) => { d.comuni[0].contracts[0].status = "sospeso"; }, "suspended in ranking");
  rejects((d) => { d.suspended[0].contracts.forEach((k) => { k.status = "incluso"; }); }, "suspension without reason");
});

test("malformed amounts, CIG codes, links and checks are rejected", () => {
  rejects((d) => { d.comuni[0].contracts[0].amount = "12,50"; }, "amount");
  rejects((d) => { d.comuni[0].contracts[0].cig = "abc"; }, "cig");
  rejects((d) => {
    const k = d.comuni.flatMap((c) => c.contracts).find((c) => c.links);
    k.links = ["albo pretorio"];
  }, "link");
  rejects((d) => {
    const k = d.comuni.flatMap((c) => c.contracts).find((c) => c.check);
    k.check.outcome = "forse";
  }, "check");
});

test("natural persons among the awardees are never named", () => {
  rejects((d) => {
    const k = d.comuni.flatMap((c) => c.contracts).find((c) => c.awardees.length);
    k.awardees = [{ name: "ROSSI MARIO", naturalPerson: true }];
  }, "named natural person");
});

test("largest contracts come from the ranking and link to ANAC", () => {
  const top = largestContracts(capodanno, 10);
  assert.equal(top.length, 10);
  top.forEach((k, i) => { if (i > 0) assert.ok(top[i - 1].amountCents >= k.amountCents); });
  assert.equal(cigUrl(capodanno, top[0].cig), `https://dati.anticorruzione.it/superset/dashboard/dettaglio_cig/?cig=${top[0].cig}`);
});
