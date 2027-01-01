import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { NextRequest } from "next/server.js";
import "./helpers/register-ts-alias.mjs";

const { categoriaAnno, contoAnno, missioneAnno, pagato, pagatoAnno, parseCapitoli, parsePalazzoChigi } = await import("../src/lib/palazzo-chigi.ts");
const { GET } = await import("../src/app/api/palazzo-chigi/route.ts");
const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/generated/${name}.json`, import.meta.url), "utf8"));
const data = read("palazzo-chigi");
const items = read("palazzo-chigi-capitoli");
const call = async (query = "") => { const r = GET(new NextRequest(`http://localhost/api/palazzo-chigi${query}`)); return [r.status, await r.json()]; };

test("the accounts reconcile year by year, from revenue to the single item", () => {
  const d = parsePalazzoChigi(data);
  assert.equal(parseCapitoli(items, d.totali).capitoli.length, d.righe.capitoli);
  // Figures printed in the official reports, outside the files the snapshot is built from.
  assert.equal(pagatoAnno(d.totali.at(-2)), 539_176_988_709);
  assert.equal(d.totali.at(-1).definitivo, 1_483_231_240_656);
});

test("the items opened from a group give the amount of that group in every year", () => {
  const paid = (list, year) => list.reduce((sum, c) => sum + (c.v[year] ? pagato(c.v[year]) : 0), 0);
  data.anni.forEach((year, i) => {
    for (const g of data.strutture) assert.equal(paid(items.capitoli.filter((c) => c.s === g.id), year), g.pagato[i] ?? 0, `${year} ${g.nome}`);
    for (const g of data.missioni) assert.equal(paid(items.capitoli.filter((c) => missioneAnno(c, year) === g.id), year), g.pagato[i] ?? 0, `${year} ${g.nome}`);
    for (const g of data.categorie) assert.equal(paid(items.capitoli.filter((c) => categoriaAnno(c, year) === g.nome), year), g.pagato[i] ?? 0, `${year} ${g.nome}`);
  });
});

test("a broken snapshot is refused", () => {
  const broken = [
    (d) => { d.totali[3].economie += 500; },
    (d) => { d.entrate[5].stato -= 100; },
    (d) => { d.strutture[0].pagato[11] += 1; },
    (d) => { d.missioni[0].impegnato[0] += 1; },
    (d) => { d.avanzo.libero += 1; },
    (d) => { d.incarichi.totale += 1; },
    (d) => { d.anni.pop(); },
  ];
  for (const change of broken) {
    const copy = structuredClone(data);
    change(copy);
    assert.throws(() => parsePalazzoChigi(copy), /Palazzo Chigi/u, String(change));
  }
  const copy = structuredClone(items);
  copy.capitoli[0].v[2020][2] += 1;
  assert.throws(() => parseCapitoli(copy, data.totali), /2020/u);
});

test("the API keeps the 2024 contract, defaults to the latest year and refuses the others", async () => {
  const [status, body] = await call("?anno=2024");
  assert.equal(status, 200);
  assert.equal(body.data.referenceYear, 2024);
  assert.equal(body.data.totals.paymentsTotalCents, 539_176_988_709);
  assert.equal(body.data.missions.find((m) => m.code === "30").label, "Giovani e sport");
  assert.equal((await call())[1].data.referenceYear, 2025);
  for (const query of ["?anno=2013", "?anno=2026", "?anno=abc", "?anno=2024.0"]) {
    const [bad, answer] = await call(query);
    assert.equal(bad, 404, query);
    assert.equal(answer.availableYears.length, 12);
  }
  assert.equal(contoAnno(data, 1999), null);
});

test("no personal data leaves the lists of consultants and rents", () => {
  const text = JSON.stringify([data, items]);
  assert.doesNotMatch(text, /\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b/u);
  assert.doesNotMatch(text, /@|cognome/iu);
});
