import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { rnaAiutiStatoData, rnaAiutiStatoMetadata, queryRnaAiutiStato } = await import("../src/lib/rna-aiuti-stato-snapshot.ts");
const { validateRnaAiutiStatoBundle } = await import("../src/lib/data/rna-aiuti-stato-contract.ts");

const TABLES = ["region", "body", "measure", "sector", "size", "procedure"];

/** Validate a copy of the published bundle after one change. */
function validateChanged(change) {
  const data = structuredClone(rnaAiutiStatoData);
  const metadata = structuredClone(rnaAiutiStatoMetadata);
  change(data, metadata);
  return validateRnaAiutiStatoBundle(data, metadata);
}

test("il contratto accetta lo snapshot pubblicato", () => {
  assert.doesNotThrow(() => validateChanged(() => {}));
});

test("il contratto rifiuta un solo centesimo o un solo aiuto fuori posto", () => {
  assert.throws(() => validateChanged((data) => { data.totals[0].elementCents += 1; }), /non somma al totale nazionale/);
  assert.throws(() => validateChanged((data) => { data.totals[0].nominalCents += 1; }), /non somma al totale nazionale/);
  for (const table of TABLES) {
    assert.throws(
      () => validateChanged((data) => { data.tables[table][0].elementCents += 1; }),
      new RegExp(`${table} non somma al totale nazionale`),
    );
  }
  assert.throws(() => validateChanged((data) => { data.aids.region[0].aids += 1; }), /gli aiuti per region non sommano/);
  assert.throws(() => validateChanged((data) => { data.coverage.aidsByMonth[0].aids += 1; }), /numero di aiuti divergente/);
});

test("il contratto rifiuta righe ripetute, voci sconosciute e chiavi in più", () => {
  assert.throws(() => validateChanged((data) => { data.tables.size.push({ ...data.tables.size[0] }); }), /sconosciuta o ripetuta/);
  assert.throws(() => validateChanged((data) => { data.tables.region[0].key = "atlantide"; }), /sconosciuta o ripetuta/);
  // An extra field could carry a beneficiary into the public artifact.
  assert.throws(() => validateChanged((data) => { data.tables.body[0].beneficiario = "nome finto"; }), /beneficiario/);
  assert.throws(() => validateChanged((data) => { data.extra = true; }), /extra/);
});

test("il contratto rifiuta una fonte non ufficiale, un'altra licenza o un altro periodo", () => {
  assert.throws(() => validateChanged((_, metadata) => {
    metadata.source.landingUrl = "https://www.incentivitalia.gov.it.example.org/open-data/aiuti";
  }));
  assert.throws(() => validateChanged((_, metadata) => { metadata.source.licenseId = "CC-BY-SA-4.0"; }));
  assert.throws(() => validateChanged((_, metadata) => { metadata.period.to = "2026-11"; }), /periodo diverso/);
  assert.throws(() => validateChanged((_, metadata) => { metadata.source.files += 1; }), /numero di file diverso/);
});

test("il contratto rifiuta mesi mancanti o ripetuti e un ultimo giorno falso", () => {
  assert.throws(() => validateChanged((data) => { data.coverage.aidsByMonth[5].month = "1999-01"; }), /mesi mancanti/);
  assert.throws(() => validateChanged((data) => { data.coverage.aidsByMonth[5].month = data.coverage.aidsByMonth[4].month; }), /mesi mancanti/);
  assert.throws(() => validateChanged((data) => { data.period.lastGrantDate = "2026-11-30"; }), /ultimo mese divergente|periodo diverso/);
  assert.throws(() => validateChanged((data) => { data.aids.size.push({ ...data.aids.size[0] }); }), /righe ripetute negli aiuti per size/);
});

test("il contratto rifiuta una persona fisica o un elenco di società alterato", () => {
  assert.throws(() => validateChanged((data) => { data.companies[0].taxCode = "XXXXXX00X00X000X"; }), /taxCode/);
  assert.throws(() => validateChanged((data) => { data.companies.reverse(); }), /società fuori ordine/);
  assert.throws(() => validateChanged((data) => { data.companies[1].taxCode = data.companies[0].taxCode; }), /società ripetute/);
  assert.throws(() => validateChanged((data) => { data.companies[0].elementCents = 1e15; }), /oltre il totale nazionale/);
});

test("frameworks esce solo con il totale e resta dentro il totale dell'anno", () => {
  const all = queryRnaAiutiStato({});
  assert.ok(all.frameworks.some((row) => row.framework === "covid") && all.frameworks.some((row) => row.framework === "ucraina"));
  assert.ok(queryRnaAiutiStato({ year: 2024 }).frameworks.every((row) => row.year === 2024));
  assert.equal(queryRnaAiutiStato({ form: "sovvenzione" }).frameworks, null);
  assert.equal(queryRnaAiutiStato({ table: "region" }).frameworks, null);
  assert.throws(() => validateChanged((data) => { data.frameworks[1].elementCents = 1e15; }), /regole di crisi oltre il totale/);
  assert.throws(() => validateChanged((data) => { data.frameworks.push(data.frameworks[0]); }), /regole di crisi ripetute/);
});

test("la tabella company restituisce le società e non accetta altri filtri", () => {
  const result = queryRnaAiutiStato({ table: "company" });
  assert.equal(result.companies.length, 50);
  assert.deepEqual(result.rows, []);
  assert.equal(queryRnaAiutiStato({ table: "region" }).companies, null);
  for (const filter of [{ year: 2024 }, { form: "sovvenzione" }, { key: "lazio" }]) {
    assert.throws(() => queryRnaAiutiStato({ table: "company", ...filter }), /non accetta altri filtri/);
  }
});

test("le note tengono distinti concesso e pagato, le due misure e le garanzie", () => {
  const caveats = rnaAiutiStatoData.caveats.join(" ");
  assert.match(caveats, /concessi, non pagati/);
  assert.match(caveats, /non si sommano/);
  assert.match(caveats, /garanzie sono prestiti coperti/);
  assert.match(caveats, /numero di aiuti non è il numero di imprese/);
});

test("senza filtri la query restituisce i soli totali nazionali", () => {
  const result = queryRnaAiutiStato();
  assert.equal(result.table, "total");
  assert.deepEqual(result.items, []);
  assert.deepEqual(result.rows, rnaAiutiStatoData.totals);
  assert.equal(result.source.licenseId, "CC-BY-4.0");
  assert.deepEqual(result.nominalOutliers, rnaAiutiStatoData.coverage.nominalOutliers);
});

test("la query filtra per tabella, anno, voce e forma", () => {
  const result = queryRnaAiutiStato({ table: "region", year: 2024, key: "lazio", form: "sovvenzione" });
  assert.deepEqual(result.items, [{ id: "lazio", label: "Lazio" }]);
  assert.equal(result.rows.length, 1);
  assert.deepEqual([result.rows[0].year, result.rows[0].key, result.rows[0].form], [2024, "lazio", "sovvenzione"]);

  // The regional rows of one year and form rebuild the national total.
  const rows = queryRnaAiutiStato({ table: "region", year: 2024, form: "sovvenzione" }).rows;
  const [total] = queryRnaAiutiStato({ year: 2024, form: "sovvenzione" }).rows;
  assert.equal(rows.reduce((sum, row) => sum + row.elementCents, 0), total.elementCents);
});

test("la query rifiuta tabella, anno, voce e forma sconosciuti", () => {
  assert.throws(() => queryRnaAiutiStato({ table: "beneficiari" }), /Tabella non riconosciuta/);
  assert.throws(() => queryRnaAiutiStato({ year: 2015 }), /Anno fuori dal periodo coperto \(2016-2026\)/);
  assert.throws(() => queryRnaAiutiStato({ table: "region", key: "atlantide" }), /Voce non riconosciuta/);
  assert.throws(() => queryRnaAiutiStato({ table: "region", key: "pmi" }), /Voce non riconosciuta/);
  assert.throws(() => queryRnaAiutiStato({ form: "garanzia" }), /Forma non riconosciuta/);
});

test("il numero di aiuti c'è solo dove ogni aiuto sta in una riga sola", () => {
  const sum = (rows) => rows.reduce((total, row) => total + row.aids, 0);
  assert.equal(sum(queryRnaAiutiStato().aids), rnaAiutiStatoData.coverage.aids);
  assert.equal(sum(queryRnaAiutiStato({ table: "region" }).aids), rnaAiutiStatoData.coverage.aids);
  assert.equal(queryRnaAiutiStato({ table: "region", year: 2024, key: "lazio" }).aids.length, 1);
  // An aid can have components in two sectors or forms: a count would be wrong, not zero.
  for (const query of [{ table: "sector" }, { table: "procedure" }, { form: "sovvenzione" }]) {
    assert.equal(queryRnaAiutiStato(query).aids, null);
  }
});
