import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { parseLuminarie, luminarie, rankingOf, cigUrl, LuminarieContractError } = await import("../src/lib/luminarie-natale.ts");

const raw = JSON.parse(readFileSync(new URL("../src/content/studies/luminarie-natale-2025.json", import.meta.url), "utf8"));
const clone = () => structuredClone(raw);

test("the committed snapshot passes the contract", () => {
  const data = parseLuminarie(clone());
  assert.equal(data.season, "2025/2026");
  assert.ok(data.comuni.length > 1000);
  assert.equal(luminarie.comuni.length, data.comuni.length);
});

test("rankings are ordered by spending per inhabitant and split at the population threshold", () => {
  const big = rankingOf(luminarie, "grandi");
  const small = rankingOf(luminarie, "piccoli");
  assert.ok(big.every((c) => c.population >= luminarie.minPopulation));
  assert.ok(small.every((c) => c.population < luminarie.minPopulation));
  for (const list of [big, small]) {
    list.forEach((c, i) => {
      assert.equal(c.rank, i + 1);
      if (i > 0) assert.ok(list[i - 1].perCapitaCents >= c.perCapitaCents);
    });
  }
});

test("suspended Comuni never appear in the ranking", () => {
  const ranked = new Set(luminarie.comuni.map((c) => c.istat));
  assert.ok(luminarie.suspended.length > 0);
  for (const c of luminarie.suspended) {
    assert.ok(!ranked.has(c.istat), c.name);
    assert.ok(c.contracts.some((k) => k.status === "sospeso" && k.note));
  }
});

test("a per capita figure that does not match total and population is rejected", () => {
  const data = clone();
  data.comuni[0].perCapita = "99.99";
  assert.throws(() => parseLuminarie(data), LuminarieContractError);
});

test("a total that does not add up to its contracts is rejected", () => {
  const data = clone();
  data.comuni[0].total = "1.00";
  assert.throws(() => parseLuminarie(data), LuminarieContractError);
});

test("the same CIG counted twice is rejected", () => {
  const data = clone();
  data.comuni[1].contracts.push(structuredClone(data.comuni[0].contracts[0]));
  assert.throws(() => parseLuminarie(data), LuminarieContractError);
});

test("an excluded or suspended contract inside the ranking is rejected", () => {
  const data = clone();
  data.comuni[0].contracts[0].status = "sospeso";
  assert.throws(() => parseLuminarie(data), LuminarieContractError);
});

test("totals must reconcile with the ranked contracts", () => {
  const data = clone();
  data.totals.includedAmount = "1.00";
  assert.throws(() => parseLuminarie(data), LuminarieContractError);
  const other = clone();
  other.totals.includedContracts += 1;
  assert.throws(() => parseLuminarie(other), LuminarieContractError);
});

test("malformed amounts and CIG codes are rejected", () => {
  const data = clone();
  data.comuni[0].contracts[0].amount = "12,50";
  assert.throws(() => parseLuminarie(data), LuminarieContractError);
  const other = clone();
  other.comuni[0].contracts[0].cig = "abc";
  assert.throws(() => parseLuminarie(other), LuminarieContractError);
});

test("every contract links to its ANAC record", () => {
  assert.equal(cigUrl(luminarie, "B688873D7D"), "https://dati.anticorruzione.it/superset/dashboard/dettaglio_cig/?cig=B688873D7D");
});

// Un importo preso dalla determina al posto di quello ANAC deve portare con sé il link all'atto,
// l'importo ANAC originale (più alto: comprende l'opzione di rinnovo) e il motivo.
test("an amount taken from the act keeps the act link, the ANAC amount and the reason", () => {
  const fromAct = luminarie.comuni.flatMap((c) => c.contracts).filter((k) => k.amountKind === "determina");
  assert.ok(fromAct.length > 0);
  for (const k of fromAct) {
    assert.match(k.act, /^https:\/\//);
    assert.ok(k.anacAmountCents > k.amountCents, k.cig);
    assert.ok(k.note);
  }
  for (const [field, value] of [["act", undefined], ["act", "determina 757"], ["anacAmount", undefined], ["note", undefined]]) {
    const data = clone();
    const k = data.comuni.flatMap((c) => c.contracts).find((c) => c.amountKind === "determina");
    if (value === undefined) delete k[field]; else k[field] = value;
    assert.throws(() => parseLuminarie(data), LuminarieContractError, field);
  }
});
