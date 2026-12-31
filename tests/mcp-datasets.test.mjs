import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { ACTIVE_DATASET_IDS, DATASET_IDS, datasetCatalog, registeredDatasetCatalog } = await import("../src/lib/mcp/catalog.ts");
const { queryPublicDataset } = await import("../src/lib/mcp/datasets.ts");
const { datasetQuerySchema } = await import("../src/lib/mcp/query-schema.ts");
const { sourceCatalog } = await import("../src/lib/sources.ts");

test("MCP catalog has one descriptor per stable dataset id and valid source references", () => {
  assert.deepEqual(registeredDatasetCatalog.map((dataset) => dataset.id).sort(), [...DATASET_IDS].sort());
  assert.equal(new Set(DATASET_IDS).size, DATASET_IDS.length);
  const knownSources = new Set(sourceCatalog.map((source) => source.slug));
  for (const dataset of registeredDatasetCatalog) {
    assert.ok(dataset.title.length > 0);
    assert.ok(dataset.summary.length > 0);
    assert.equal(dataset.exampleQuery.dataset, dataset.id);
    for (const key of Object.keys(dataset.exampleQuery)) {
      if (key !== "dataset") assert.ok(dataset.filters.includes(key), `${dataset.id}: ${key}`);
    }
    for (const sourceId of dataset.sourceIds) assert.ok(knownSources.has(sourceId), sourceId);
    if (dataset.id.startsWith("company_") || dataset.id.startsWith("education_") || dataset.id === "salute_posti_letto" || dataset.id === "salute_dispositivi_medici" || dataset.id === "anac_operatori" || dataset.id === "manovra_2027") {
      assert.ok(dataset.sources.length > 0, `${dataset.id}: custom source metadata missing`);
    } else if (dataset.id === "opencivitas_funzioni") {
      // One pinned file per (year, function) release, all from the same source.
      assert.equal(new Set(dataset.sources.map((source) => source.sha256)).size, 24);
    } else {
      assert.equal(dataset.sources.length, dataset.sourceIds.length);
    }
    for (const source of dataset.sources) {
      assert.match(source.url, /^https:\/\//);
      assert.ok(source.owner.length > 0);
    }
  }
  const siope = datasetCatalog.find((dataset) => dataset.id === "siope_comuni");
  assert.match(siope.caveat, /distribution/i);
  assert.match(siope.caveat, /primi 100/i);
  const ssn = datasetCatalog.find((dataset) => dataset.id === "openbdap_ssn_conto_economico");
  assert.match(ssn.summary, /Consuntivo 2024 OpenBDAP/i);
  assert.match(ssn.caveat, /gettonisti.*cooperative/i);
  assert.deepEqual(ssn.filters, ["year", "region", "code", "limit", "offset"]);
  const debt = datasetCatalog.find((dataset) => dataset.id === "debito_pubblico_italiano");
  assert.deepEqual(debt.filters, []);
  assert.deepEqual(debt.sourceIds, ["bancaditalia", "eurostat"]);
  const pensionBenefits = datasetCatalog.find((dataset) => dataset.id === "istat_pensioni_prestazioni");
  assert.deepEqual(pensionBenefits.sourceIds, ["istat-casellario-pensioni"]);
  assert.deepEqual(pensionBenefits.filters, ["year", "territory"]);
  assert.match(pensionBenefits.caveat, /denominatore.*prestazioni/i);
  assert.match(pensionBenefits.caveat, /importi.*lordi/i);
  assert.match(pensionBenefits.caveat, /non.*sommabile/i);
  const pensioners = datasetCatalog.find((dataset) => dataset.id === "istat_pensionati_persone");
  assert.deepEqual(pensioners.sourceIds, ["istat-casellario-pensioni"]);
  assert.deepEqual(pensioners.filters, ["year", "territory"]);
  assert.match(pensioners.caveat, /denominatore.*persone/i);
  assert.match(pensioners.caveat, /importi.*lordi/i);
  assert.match(pensioners.caveat, /non.*sommabile/i);
});

test("il dataset MCP dei dispositivi usa ricerca, aggregati e scheda condivisi", async () => {
  const search = await queryPublicDataset({
    dataset: "salute_dispositivi_medici",
    view: "search",
    query: "1175175",
    deviceType: "1",
    year: 2021,
    limit: 5,
  });
  assert.equal(search.hits[0].number, "1175175");
  assert.equal(search.hits[0].type, "1");
  assert.equal(search.provenance.registrySnapshotDate, "2026-09-14");
  assert.match(search.provenance.sourceSpecSha256, /^[a-f0-9]{64}$/);
  assert.match(search.provenance.moneyNature, /spesa rilevata/);
  assert.match(search.provenance.moneyNature, /non incassi, prezzi unitari o fatturato/);

  const aggregate = await queryPublicDataset({
    dataset: "salute_dispositivi_medici",
    view: "aggregate",
    year: 2020,
    dimension: "territory",
    limit: 5,
  });
  assert.equal(aggregate.scope.year, 2020);
  assert.equal(aggregate.rows.length, 5);
  assert.equal(aggregate.coverage.matchedRows + aggregate.coverage.unresolvedRows, aggregate.coverage.rows);
  assert.match(aggregate.interpretation.denominator, /rettifiche negative e zeri/);
  assert.match(aggregate.interpretation.joinCoverage, /non la completezza nazionale/);
  assert.equal(aggregate.interpretation.manufacturerSnapshot, "2026-09-14");

  const detail = await queryPublicDataset({
    dataset: "salute_dispositivi_medici",
    view: "device",
    deviceType: "1",
    deviceNumber: "1175175",
    year: 2021,
    limit: 5,
  });
  assert.equal(detail.profile.device.number, "1175175");
  assert.equal(detail.facts.filters.year, 2021);
  assert.equal(detail.profile.registrySnapshotDate, "2026-09-14");
  assert.match(detail.profile.sourceSpecSha256, /^[a-f0-9]{64}$/);
});

test("configured OpenCUP is registered internally but not advertised before promotion", async () => {
  assert.ok(registeredDatasetCatalog.some((dataset) => dataset.id === "opencup_progetto" && dataset.integration === "configured"));
  assert.ok(!ACTIVE_DATASET_IDS.includes("opencup_progetto"));
  assert.ok(!datasetCatalog.some((dataset) => dataset.id === "opencup_progetto"));
  await assert.rejects(
    queryPublicDataset({ dataset: "opencup_progetto", cup: "A12B34567890001" }),
    /Dataset non supportato o non disponibile: opencup_progetto/,
  );
});

test("ISTAT pension MCP projections keep benefits and persons separate", async () => {
  const benefits = await queryPublicDataset({
    dataset: "istat_pensioni_prestazioni",
    year: 2022,
  });
  assert.equal(benefits.dataset, "istat_pensioni_prestazioni");
  assert.deepEqual(benefits.period, { from: 2012, to: 2022 });
  assert.equal(benefits.pensionBenefits.length, 8);
  assert.equal(benefits.pensionBenefits.every((row) => row.year === 2022), true);
  assert.equal(Object.hasOwn(benefits, "pensioners"), false);

  const pensioners = await queryPublicDataset({
    dataset: "istat_pensionati_persone",
    year: 2022,
  });
  assert.equal(pensioners.dataset, "istat_pensionati_persone");
  assert.deepEqual(pensioners.period, { from: 2012, to: 2022 });
  assert.equal(pensioners.pensioners.length, 1);
  assert.equal(pensioners.pensioners[0].year, 2022);
  assert.equal(Object.hasOwn(pensioners, "pensionBenefits"), false);
  for (const [dataset, key] of [["istat_pensioni_prestazioni", "pensionBenefits"], ["istat_pensionati_persone", "pensioners"]]) {
    const regional = await queryPublicDataset({ dataset, year: 2022, territory: "ITF3" });
    assert.equal(regional.territory, "ITF3");
    assert.ok(regional[key].length > 0);
    assert.ok(regional[key].every((row) => row.territory === "ITF3" && row.year === 2022));
  }


  await assert.rejects(
    queryPublicDataset({ dataset: "istat_pensioni_prestazioni", region: "Lazio" }),
    /Filtri non supportati/,
  );
  await assert.rejects(
    queryPublicDataset({ dataset: "istat_pensionati_persone", year: 2011 }),
    /anno ISTAT pensioni.*intero tra 2012 e 2022/i,
  );
});

test("public debt MCP reuses the shared view and accepts no filters", async () => {
  const result = await queryPublicDataset({ dataset: "debito_pubblico_italiano" });
  assert.equal(result.ok, true);
  assert.equal(result.stock.totalCents, 325_284_430_000_000);
  assert.equal(result.citizenImpact.annualInterest.euroPerHundredEuro, 7.53);
  await assert.rejects(queryPublicDataset({ dataset: "debito_pubblico_italiano", year: 2025 }), /Filtri non supportati/);
});

test("SIOPE query validates years and can filter a region", async () => {
  await assert.rejects(
    queryPublicDataset({ dataset: "siope_comuni", year: 1999 }),
    /Anno SIOPE non disponibile/,
  );
  const result = await queryPublicDataset({ dataset: "siope_comuni", year: 2025, region: "Lazio" });
  assert.equal(result.year, 2025);
  assert.ok(result.regions.length <= 1);
  assert.ok(result.regions.every((item) => item.region === "Lazio"));
  assert.ok(result.topMunicipalities.every((item) => item.region === "Lazio"));
  assert.ok(result.topMunicipalitiesByValue.every((item) => item.region === "Lazio"));
  assert.ok(result.topMunicipalitiesByPerCapita.every((item) => item.region === "Lazio"));
  assert.ok(result.topMunicipalitiesByPerCapita.every((item) => item.province.length > 0));
  assert.equal(result.queryLimitations.regionAggregateComplete, false);
  assert.match(result.queryLimitations.regionAggregateCompleteDeprecated, /campo legacy/i);
  assert.equal(result.queryLimitations.regionAggregateCompleteWithinIpaJoin, true);
  assert.match(result.queryLimitations.regionAggregateCoverage, /non vengono distribuiti/i);
  assert.match(result.queryLimitations.municipalityLists, /non elenco completo/i);
  assert.equal(Object.hasOwn(result, "distribution"), false);
  assert.match(result.queryLimitations.distribution, /non è pubblicata|risposta nazionale/i);
});

test("SIOPE municipal payments answer for one named Comune, exact name first", async () => {
  const one = await queryPublicDataset({ dataset: "siope_comuni", year: 2025, query: "Macerata Campania" });
  assert.equal(one.dataset, "siope_comuni");
  assert.equal(one.selection.total, 1);
  const [row] = one.municipalities;
  assert.equal(row.name, "COMUNE DI MACERATA CAMPANIA");
  assert.equal(row.region, "Campania");
  assert.equal(row.codiceIpa, "c_e784");
  assert.equal(row.year, 2025);
  assert.equal(row.totalCents, 746_340_364);
  assert.equal(row.perCapitaCents, Math.round(746_340_364 / 10_029));
  assert.equal(row.titles.reduce((sum, title) => sum + title.amountCents, 0), row.totalCents);
  assert.equal(row.page, "/enti/c_e784");
  // A short name matches several Comuni: the exact one comes first and the others stay listed.
  // An exact name answers alone; the other Comuni that contain the word are only named.
  const many = await queryPublicDataset({ dataset: "siope_comuni", year: 2025, query: "macerata" });
  assert.deepEqual(many.municipalities.map((item) => item.name), ["COMUNE DI MACERATA"]);
  assert.ok(many.selection.otherMatches.includes("COMUNE DI MACERATA CAMPANIA"));
  assert.equal(many.selection.total, 1 + many.selection.otherMatches.length);
  // Tax code and IPA code reach the same Comune; region narrows a name.
  assert.equal((await queryPublicDataset({ dataset: "siope_comuni", year: 2025, code: "80011970615" })).municipalities[0].codiceIpa, "c_e784");
  assert.equal((await queryPublicDataset({ dataset: "siope_comuni", year: 2025, code: "c_e784" })).municipalities[0].name, "COMUNE DI MACERATA CAMPANIA");
  assert.deepEqual((await queryPublicDataset({ dataset: "siope_comuni", year: 2025, query: "macerata", region: "Campania" })).municipalities.map((item) => item.name), ["COMUNE DI MACERATA CAMPANIA"]);
  // No match is an empty selection, not a national answer and not a zero.
  const none = await queryPublicDataset({ dataset: "siope_comuni", year: 2025, query: "Atlantide sul Mare" });
  assert.equal(none.selection.total, 0);
  assert.deepEqual(none.municipalities, []);
  assert.equal(Object.hasOwn(none, "regions"), false);
  await assert.rejects(queryPublicDataset({ dataset: "siope_comuni", year: 2025, code: "c_e784; drop" }), /code/);
});

test("a city named in everyday words finds its Comune first: «Roma» is Roma Capitale, before the 42 names that contain the word", async () => {
  const payments = await queryPublicDataset({ dataset: "siope_comuni", year: 2025, query: "Roma" });
  assert.deepEqual(payments.municipalities.map((item) => item.name), ["ROMA CAPITALE"]);
  assert.equal(payments.municipalities[0].codiceIpa, "c_h501");
  assert.ok(payments.selection.otherMatches.length > 10);
  const receipts = await queryPublicDataset({ dataset: "siope_entrate_comuni", year: 2025, query: "Roma", limit: 5 });
  assert.equal(receipts.municipalities[0].name, "ROMA CAPITALE");
  // Without an exact name, names that start with the word come first, larger Comuni before smaller.
  const partial = await queryPublicDataset({ dataset: "siope_comuni", year: 2025, query: "reggio" });
  assert.ok(partial.municipalities.length <= 10);
  assert.ok(partial.municipalities.slice(0, 2).every((item) => /^COMUNE DI REGGIO/u.test(item.name)), JSON.stringify(partial.municipalities.map((item) => item.name)));
  assert.ok(partial.municipalities[0].population >= partial.municipalities[1].population);
});

test("SIOPE ASL answer with the yearly total of the matching entity, not only raw monthly rows", async () => {
  const result = await queryPublicDataset({ dataset: "siope_asl", year: 2025, query: "Caserta", limit: 2 });
  assert.ok(result.rows.length <= 2);
  const [entity] = result.entityTotals.entities;
  assert.match(entity.entityName, /CASERTA/);
  assert.equal(entity.codiceIpa, "as_CE");
  assert.equal(entity.entityType, "ASL");
  assert.equal(entity.year, 2025);
  assert.ok(Number.isSafeInteger(entity.amountCents) && entity.amountCents > 0);
  assert.equal(entity.page, "/enti/as_CE");
  assert.ok(entity.topTitles.length <= 5);
  assert.match(result.entityTotals.caveat, /totale annuo/i);
});

test("SIOPE query resolves common region aliases and rejects unknown regions", async () => {
  const aliased = await queryPublicDataset({
    dataset: "siope_comuni",
    year: 2025,
    region: "Emilia Romagna",
  });
  assert.equal(aliased.regionFilter.resolved, "Emilia-Romagna");
  assert.equal(aliased.regionFilter.matched, true);
  assert.equal(aliased.regions.length, 1);
  assert.equal(aliased.regions[0].region, "Emilia-Romagna");

  await assert.rejects(
    queryPublicDataset({ dataset: "siope_comuni", year: 2025, region: "Atlantide" }),
    /Regione non trovata: Atlantide/,
  );
});

test("OpenCivitas query resolves region aliases and rejects unknown regions", async () => {
  const aliased = await queryPublicDataset({
    dataset: "opencivitas_fabbisogni",
    region: "Emilia Romagna",
    limit: 5,
  });
  assert.ok(aliased.data.length > 0);
  assert.ok(aliased.data.every((item) => item.region === "EMILIA-ROMAGNA"));

  await assert.rejects(
    queryPublicDataset({ dataset: "opencivitas_fabbisogni", region: "Sardegna" }),
    /Regione non trovata: Sardegna/,
  );
});

test("SIOPE national MCP query carries only compact full-population aggregates", async () => {
  const result = await queryPublicDataset({ dataset: "siope_comuni", year: 2026 });
  assert.equal(result.distribution.schemaVersion, 2);
  assert.equal(result.distribution.regions.length, 20);
  assert.equal(result.distribution.populationBands.length, 8);
  assert.equal(Object.hasOwn(result.distribution, "municipalities"), false);
  assert.ok(JSON.stringify(result.distribution).length < 64 * 1024);
});

test("non-municipal SIOPE MCP datasets accept year, region and code filters over the corpus", async () => {
  const inventory = await queryPublicDataset({ dataset: "siope_inventario_enti", limit: 2 });
  assert.equal(inventory.dataset.id, "siope-inventario-enti");
  assert.equal(inventory.rows.length, 2);
  assert.equal(inventory.rows[0].cells.productStatus === "published-payments" || inventory.rows[0].cells.productStatus === "census-only", true);

  const inventoryYear = await queryPublicDataset({ dataset: "siope_inventario_enti", year: 2025, limit: 5 });
  assert.ok(inventoryYear.rows.length > 0);
  assert.ok(inventoryYear.rows.every((row) => row.cells.year === "2025"));

  const province = await queryPublicDataset({ dataset: "siope_province", limit: 2 });
  assert.equal(province.dataset.id, "siope-uscite-province");
  assert.equal(province.rows.length, 2);
  assert.equal(typeof province.pagination.nextCursor, "string");
  const continued = await queryPublicDataset({ dataset: "siope_province", limit: 2, cursor: province.pagination.nextCursor });
  assert.ok(continued.rows[0].sourceRow > province.rows.at(-1).sourceRow);

  const [regions, metros, asl] = await Promise.all([
    queryPublicDataset({ dataset: "siope_regioni", limit: 1 }),
    queryPublicDataset({ dataset: "siope_citta_metropolitane", limit: 1 }),
    queryPublicDataset({ dataset: "siope_asl", limit: 2 }),
  ]);
  assert.equal(regions.dataset.id, "siope-uscite-regioni");
  assert.equal(metros.dataset.id, "siope-uscite-citta-metropolitane");
  assert.equal(asl.dataset.id, "siope-uscite-asl");
  assert.equal(asl.rows.length, 2);
  assert.ok(asl.rows.every((row) => row.cells.entityType === "ASL" && row.cells.compartment === "SAN"));
  assert.ok(asl.rows.every((row) => row.cells.titleCode === row.cells.managementCode && row.cells.titleLabel === row.cells.managementLabel));
  const nextAsl = await queryPublicDataset({ dataset: "siope_asl", limit: 2, cursor: asl.pagination.nextCursor });
  assert.ok(nextAsl.rows[0].sourceRow > asl.rows.at(-1).sourceRow);

  const puglia = await queryPublicDataset({
    dataset: "siope_regioni",
    region: "PUGLIA",
    year: 2024,
    limit: 5,
  });
  assert.ok(puglia.rows.length > 0, "region+year must find Puglia without scanning by free text");
  assert.ok(puglia.rows.every((row) => row.cells.region === "Puglia" && row.cells.year === "2024"));
  assert.ok(puglia.pagination.scannedRows > 8_000 || puglia.pagination.exhausted || puglia.rows.length > 0);

  const byIpa = await queryPublicDataset({
    dataset: "siope_regioni",
    code: puglia.rows[0].cells.codiceIpa,
    year: 2024,
    limit: 3,
  });
  assert.ok(byIpa.rows.length > 0);
  assert.ok(byIpa.rows.every((row) => row.cells.codiceIpa === puglia.rows[0].cells.codiceIpa));

  await assert.rejects(
    queryPublicDataset({ dataset: "siope_regioni", region: "Atlantis" }),
    /regione/i,
  );
  await assert.rejects(
    queryPublicDataset({ dataset: "siope_asl", month: 3 }),
    /Filtri non supportati.*month/,
  );
});

test("OpenCivitas query bounds pagination and rejects unavailable years", async () => {
  await assert.rejects(
    queryPublicDataset({ dataset: "opencivitas_fabbisogni", year: 2020 }),
    /OpenCivitas è disponibile/,
  );
  const result = await queryPublicDataset({
    dataset: "opencivitas_fabbisogni",
    limit: 10_000,
    offset: -10,
  });
  assert.equal(result.pagination.limit, 100);
  assert.equal(result.pagination.offset, 0);
  assert.ok(result.data.length <= 100);
});

test("OpenBDAP SSN MCP query preserves accounting scope and official geography", async () => {
  const result = await queryPublicDataset({
    dataset: "openbdap_ssn_conto_economico",
    year: 2024,
    region: "P. A. Trento",
    limit: 2,
  });
  assert.equal(result.referenceYear, 2024);
  assert.equal(result.observation.type, "CONSUNTIVO");
  assert.match(result.observation.accountingBasis, /competenza economica/);
  assert.deepEqual(result.regions.map((region) => region.code), ["042"]);
  assert.equal(result.entities.length, 1);
  assert.equal(result.selectedAggregate.level, "region");
  assert.equal(result.selectedAggregate.code, "042");
  assert.deepEqual(result.selectedAggregate.values, result.regions[0].values);
  assert.match(result.methodology.externalStaffBoundary, /non usa.*gettonisti.*cooperative/i);
  assert.ok(JSON.stringify(result).length < 750 * 1024);
});

test("datasets requiring a domain identifier fail closed", async () => {
  await assert.rejects(
    queryPublicDataset({ dataset: "ipa_struttura" }),
    /filtro code è obbligatorio/,
  );
  await assert.rejects(
    queryPublicDataset({ dataset: "openbdap_opere_pubbliche" }),
    /filtro cup è obbligatorio/,
  );
  await assert.rejects(
    queryPublicDataset({ dataset: "spesa_pa_dettaglio" }),
    /filtro code è obbligatorio/,
  );
});

test("integrated spending MCP adapter delegates to the same bounded public selector", async () => {
  const result = await queryPublicDataset({
    dataset: "spesa_pa_dettaglio",
    code: "consulenze-legali",
    query: "2024",
    limit: 5,
  });

  assert.equal(result.dataset.id, "consulenze-legali");
  assert.equal(result.limit, 5);
  assert.ok(result.rows.length <= 5);
  assert.equal(result.matchedRows, null);
  assert.equal(typeof result.pagination.nextCursor, "string");
  assert.ok(result.rows.every((row) => row.evidenceLabel === "documented-fact"));

  const continued = await queryPublicDataset({
    dataset: "spesa_pa_dettaglio",
    code: "consulenze-legali",
    query: "2024",
    limit: 5,
    cursor: result.pagination.nextCursor,
  });
  assert.ok(
    continued.rows[0].sourceRow > result.rows.at(-1).sourceRow,
    "la continuazione deve avanzare oltre l'ultima corrispondenza senza duplicarla",
  );
});

test("OpenBDAP month cannot be detached from its reference year", async () => {
  await assert.rejects(
    queryPublicDataset({ dataset: "openbdap_spesa_stato", month: 3 }),
    /indicare anche l’anno/,
  );
});

test("an OpenBDAP outage serves the receipt-pinned verified copy with its acquisition date", async () => {
  const { stateSpendingForMcp } = await import("../src/lib/mcp/datasets.ts");
  const outage = new Error("OpenBDAP non raggiungibile");
  const copy = {
    period: { year: 2025, month: null, releaseKind: "consuntivo" },
    totalPaid: 1_234.56,
  };
  const calls = [];
  const loadFallback = async (selection) => {
    calls.push(selection);
    return { snapshot: copy, acquiredAt: "2026-12-01T09:15:00.000Z" };
  };

  const served = await stateSpendingForMcp({ year: 2025 }, {
    loadLive: async () => { throw outage; },
    loadFallback,
  });
  assert.equal(served.totalPaid, 1_234.56);
  assert.equal(served.verifiedCopyAsOf, "2026-12-01T09:15:00.000Z");
  assert.deepEqual(calls, [{ year: 2025 }]);

  const latest = await stateSpendingForMcp({}, {
    loadLive: async () => { throw outage; },
    loadFallback,
  });
  assert.equal(latest.totalPaid, 1_234.56);
  assert.equal(latest.verifiedCopyAsOf, "2026-12-01T09:15:00.000Z");
  assert.deepEqual(calls.at(-1), {});

  // A live reading stays unmarked.
  const live = await stateSpendingForMcp({ year: 2025 }, { loadLive: async () => ({ ...copy }) });
  assert.equal(live.verifiedCopyAsOf, undefined);

  // Without a verified copy the original failure travels to the caller.
  await assert.rejects(
    stateSpendingForMcp({ year: 2025 }, { loadLive: async () => { throw outage; }, loadFallback: async () => null }),
    /non raggiungibile/u,
  );
});

test("a cancelled OpenBDAP request is not treated as an outage and never loads the verified copy", async () => {
  const { stateSpendingForMcp } = await import("../src/lib/mcp/datasets.ts");
  const controller = new AbortController();
  let fallbackCalls = 0;
  const aborted = new DOMException("stop", "AbortError");
  await assert.rejects(stateSpendingForMcp({ year: 2025 }, {
    signal: controller.signal,
    loadLive: async () => { controller.abort(aborted); throw aborted; },
    loadFallback: async () => { fallbackCalls += 1; return { snapshot: { totalPaid: 1 }, acquiredAt: "2026-12-01T09:15:00.000Z" }; },
  }), { name: "AbortError" });
  assert.equal(fallbackCalls, 0);
});

test("a period OpenBDAP never published is not invented by the verified copy", async () => {
  const { stateSpendingForMcp } = await import("../src/lib/mcp/datasets.ts");
  const { StatePaymentPeriodUnavailableError } = await import("../src/lib/bdap-payments.ts");
  const calls = [];
  const served = stateSpendingForMcp({ year: 2035 }, {
    loadLive: async () => { throw new StatePaymentPeriodUnavailableError(2035, null); },
    loadFallback: async (selection) => { calls.push(selection); return null; },
  });
  // The live source rejected the period, not the transport: no copy is consulted.
  await assert.rejects(served, StatePaymentPeriodUnavailableError);
  assert.deepEqual(calls, []);

  // Monthly releases have no copy view: the outage error stays visible.
  await assert.rejects(
    stateSpendingForMcp({ year: 2026, month: 6 }, {
      loadLive: async () => { throw new Error("OpenBDAP non raggiungibile"); },
      loadFallback: async () => ({ snapshot: { totalPaid: 1 }, acquiredAt: "2026-12-01T09:15:00.000Z" }),
    }),
    /non raggiungibile/u,
  );
});

test("chat evidence tells the model the State spending copy is not a live reading", async () => {
  const { projectChatEvidence } = await import("../src/lib/assistant/evidence-projection.ts");
  const data = { period: { year: 2025 }, totalPaid: 1_234.56, verifiedCopyAsOf: "2026-12-01T09:15:00.000Z" };
  const projected = projectChatEvidence({ dataset: "openbdap_spesa_stato", year: 2025 }, data);
  assert.equal(projected.totalPaid, 1_234.56);
  assert.equal(projected.verifiedCopyAsOf, "2026-12-01T09:15:00.000Z");
  assert.match(projected.chatProjection.caveat, /cop[ia]+ verificata/iu);
  assert.match(projected.chatProjection.caveat, /2026-12-01/u);

  const live = projectChatEvidence({ dataset: "openbdap_spesa_stato", year: 2025 }, { period: { year: 2025 }, totalPaid: 42 });
  assert.equal(live.chatProjection, undefined);
});

test("dataset adapters reject filters they do not implement", async () => {
  await assert.rejects(
    queryPublicDataset({ dataset: "siope_comuni", year: 2025, month: 1 }),
    /Filtri non supportati.*month/,
  );
  await assert.rejects(
    queryPublicDataset({ dataset: "opencoesione_progetti", year: 2025 }),
    /Filtri non supportati.*year/,
  );
});

test("IPA entity lookup does not silently ignore an ambiguous search filter", async () => {
  await assert.rejects(
    queryPublicDataset({ dataset: "ipa_enti", code: "agid", query: "ministero" }),
    /code oppure query, non entrambi/,
  );
});

test("every snapshot-backed MCP adapter returns real structured data", async () => {
  const [cohesion, anac, inps, cpt, irpef, participations, appointments, parliament, controls, sources] = await Promise.all([
    queryPublicDataset({ dataset: "opencoesione_progetti" }),
    queryPublicDataset({ dataset: "anac_cig_snapshot", year: 2025 }),
    queryPublicDataset({ dataset: "inps_invalidita_civile", year: 2023, region: "Calabria" }),
    queryPublicDataset({ dataset: "cpt_finanza_regionale", year: 2023, region: "Calabria" }),
    queryPublicDataset({ dataset: "mef_irpef_comunale", year: 2024 }),
    queryPublicDataset({ dataset: "mef_partecipazioni" }),
    queryPublicDataset({ dataset: "consulenti_incarichi" }),
    queryPublicDataset({ dataset: "parlamento_bilanci" }),
    queryPublicDataset({ dataset: "controlli_segnali" }),
    queryPublicDataset({ dataset: "registro_fonti" }),
  ]);

  assert.ok(cohesion.totals.publicCostCents > 0);
  assert.equal(cohesion.derived.themes.length, cohesion.themes.length);
  assert.match(
    cohesion.derived.definitions.costPaymentDifferenceCents,
    /non è debito né arretrato/i,
  );
  assert.equal(anac.coverage.completeYear, true);
  assert.equal(anac.inputs.length, 12);
  assert.ok(participations.totals.participationRecords > 0);
  assert.deepEqual(inps.regionalNewPensions.regions, [{ region: "Calabria", values: [8789] }]);
  assert.equal(inps.spending.geographicScope.level, "country");
  assert.equal(inps.regionalNewPensions.geographicScopes.rows.level, "region");
  assert.equal(inps.regionalNewPensions.geographicScopes.nationalTotals.level, "covered-regions");
  assert.deepEqual(inps.spending.change, {
    fromYear: 2022,
    toYear: 2023,
    amountCents: 108_400_000_000,
    percent: 5.3,
  });
  assert.equal(inps.benefitsStock, null);
  assert.deepEqual(inps.regionalNewPensions.provisionalYears, []);
  assert.match(inps.methodology.interpretation, /non provano frode/i);
  assert.equal(cpt.rows.length, 1);
  assert.equal(cpt.rows[0].region, "Calabria");
  assert.equal(cpt.rows[0].balanceCents, cpt.rows[0].revenueCents - cpt.rows[0].expenditureCents);
  assert.match(cpt.methodology.notFiscalResidual, /non è il residuo fiscale/i);
  assert.equal(irpef.dataset, "mef_irpef_comunale");
  assert.equal(irpef.pagination.returned, 20);
  assert.ok(irpef.data.every((item) => item.territory.level === "region"));
  assert.equal(
    irpef.national.assigned.taxpayers + irpef.national.unassigned.taxpayers,
    irpef.national.allSource.taxpayers,
  );
  assert.ok(appointments.externalAppointments.length > 0);
  assert.ok(parliament.chambers.length > 0);
  assert.ok(controls.signals.length > 0);
  assert.ok(sources.length > 0);
});

test("MEF IRPEF MCP adapter delegates to the bounded domain query", async () => {
  const result = await queryPublicDataset({
    dataset: "mef_irpef_comunale",
    year: 2024,
    level: "municipality",
    code: "001019",
  });
  assert.equal(result.data.length, 1);
  assert.equal(result.data[0].territory.name, "BALME");
  assert.deepEqual(result.data[0].measures.municipalSurtaxDue, {
    coverage: "partial",
    knownFrequency: 0,
    knownAmountCents: 0,
    suppressedRows: 1,
  });
  assert.match(result.caveats.join(" "), /non è il gettito fiscale totale/i);

  const detailed = await queryPublicDataset({
    dataset: "mef_irpef_comunale",
    year: 2024,
    level: "municipality",
    code: "028001",
    detail: "income-sources",
  });
  assert.ok(detailed.data[0].breakdowns.incomeSources.employmentIncome.amountCents > 0);
  assert.equal(detailed.data[0].breakdowns.incomeBands, undefined);
  assert.deepEqual(
    detailed.national.unassigned.breakdowns.incomeSources.selfEmploymentIncome,
    {
      coverage: "partial",
      knownFrequency: 0,
      knownAmountCents: 0,
      suppressedRows: 1,
      suppressedFrequencyRows: 1,
      suppressedAmountRows: 0,
    },
  );
  await assert.rejects(
    queryPublicDataset({
      dataset: "mef_irpef_comunale",
      level: "municipality",
      query: "Roma",
      limit: 101,
    }),
    /limit/,
  );
  await assert.rejects(
    queryPublicDataset({ dataset: "siope_comuni", detail: "all" }),
    /Filtri non supportati.*detail/,
  );
});

test("every active snapshot catalog example is executable offline", async (t) => {
  // dati_sito asks the site's own route: answer with that route, without a network.
  const route = await import("../src/app/api/dati-sito/documenti/[code]/route.ts");
  t.mock.method(globalThis, "fetch", (input, init) => {
    const url = new URL(input);
    assert.match(url.pathname, /^\/api\/dati-sito\/documenti\/[a-z0-9-]+$/u);
    return route.GET(new Request(url, { headers: init.headers }), { params: Promise.resolve({ code: url.pathname.split("/").at(-1) }) });
  });
  for (const dataset of datasetCatalog.filter((item) => item.freshness === "snapshot" && item.integration === "active")) {
    const result = await queryPublicDataset(dataset.exampleQuery).catch((error) => {
      // Its payload is not in the repository: without it the adapter must say so, never answer empty.
      // tests/manovra-mcp.test.mjs covers the answers.
      if (dataset.id === "manovra_2027" && error?.name === "ManovraTriennioUnavailableError") return error;
      throw error;
    });
    assert.notEqual(result, undefined, dataset.id);
  }
});

test("non-municipal SIOPE aliases declare manual acquisition and publication without changing municipal cadence", () => {
  const aliases = ["siope_asl", "siope_inventario_enti", "siope_province", "siope_regioni", "siope_citta_metropolitane"];
  for (const id of aliases) {
    const dataset = datasetCatalog.find((item) => item.id === id);
    assert.equal(dataset.publicationCadence, "manuale");
    assert.ok(dataset.sources.every((source) => !/controllo giornaliero dei file/i.test(source.cadence)));
  }
  const municipal = datasetCatalog.find((item) => item.id === "siope_comuni");
  assert.equal(municipal.publicationCadence, undefined);
  assert.ok(municipal.sources.some((source) => /controllo giornaliero dei file/i.test(source.cadence)));
});

test("MCP fails closed for an unknown runtime dataset", async () => {
  await assert.rejects(
    queryPublicDataset({ dataset: "dataset_inesistente" }),
    /Dataset non supportato/,
  );
});

test("ANAC snapshot rejects unavailable years instead of returning stale data", async () => {
  await assert.rejects(
    queryPublicDataset({ dataset: "anac_cig_snapshot", year: 2024 }),
    /disponibile solo per il 2025/,
  );
});

test("il dataset MCP consip_ordini dichiara fonte, filtri e caveat sui limiti", () => {
  const consip = datasetCatalog.find((dataset) => dataset.id === "consip_ordini");
  assert.deepEqual(consip.sourceIds, ["consip"]);
  assert.deepEqual(consip.filters, ["year", "channel"]);
  assert.match(consip.caveat, /limiti inferiori/i);
  assert.match(consip.caveat, /ordinato non è pagato/i);
  assert.equal(consip.freshness, "snapshot");
});

test("la proiezione MCP consip_ordini filtra per anno e canale e porta i caveat", async () => {
  const result = await queryPublicDataset({ dataset: "consip_ordini", year: 2025, channel: "mepa" });
  assert.equal(result.dataset, "consip_ordini");
  assert.equal(result.totals.length, 1);
  assert.equal(result.totals[0].year, 2025);
  assert.equal(result.totals[0].channel, "mepa");
  assert.equal(result.byRegion.every((row) => row.channel === "mepa"), true);
  assert.equal(result.caveats.length > 0, true);
  assert.equal(result.source.licenseId, "CC-BY-4.0");
});

test("il dataset MCP eurostat_cofog dichiara fonte, filtri e caveat sul perimetro", () => {
  const cofog = datasetCatalog.find((dataset) => dataset.id === "eurostat_cofog");
  assert.deepEqual(cofog.sourceIds, ["eurostat-cofog"]);
  assert.deepEqual(cofog.filters, ["country", "year", "cofog"]);
  assert.match(cofog.caveat, /non sono pagamenti di cassa/i);
  assert.match(cofog.caveat, /non misura efficienza/i);
  assert.match(cofog.caveat, /interruzione della serie/i);
  assert.equal(cofog.freshness, "snapshot");
});

test("la proiezione MCP eurostat_cofog filtra per paese, anno e funzione", async () => {
  const result = await queryPublicDataset({ dataset: "eurostat_cofog", country: "IT", year: 2024 });
  assert.equal(result.dataset, "eurostat_cofog");
  assert.equal(result.observations.length, 11);
  assert.equal(result.observations.every((row) => row.geo === "IT" && row.year === 2024), true);
  assert.equal(result.caveats.length > 0, true);
  assert.equal(result.source.licenseId, "CC-BY-4.0");

  const health = await queryPublicDataset({ dataset: "eurostat_cofog", country: "IT", cofog: "GF07" });
  assert.equal(health.observations.every((row) => row.function === "GF07"), true);

  const oldAge = await queryPublicDataset({ dataset: "eurostat_cofog", country: "IT", year: 2024, cofog: "GF1002" });
  assert.equal(oldAge.level, "subfunction");
  assert.equal(oldAge.parentFunction, "GF10");
  assert.equal(oldAge.observations.length, 1);
  await assert.rejects(
    () => queryPublicDataset({ dataset: "eurostat_cofog", country: "FR", cofog: "GF1002" }),
    /solo per l’Italia/,
  );
});

test("la proiezione MCP eurostat_cofog rifiuta filtri non dichiarati", async () => {
  await assert.rejects(
    () => queryPublicDataset({ dataset: "eurostat_cofog", region: "Lazio" }),
    /Filtri non supportati/,
  );
});

test("il dataset MCP mef_irpef_dettaglio dichiara fonte, filtri e caveat sulle nature", () => {
  const irpef = datasetCatalog.find((dataset) => dataset.id === "mef_irpef_dettaglio");
  assert.deepEqual(irpef.sourceIds, ["mef-irpef-dettaglio"]);
  assert.deepEqual(irpef.filters, ["family", "breakdown", "year", "limit", "offset"]);
  assert.match(irpef.caveat, /non gettito riscosso/i);
  assert.match(irpef.caveat, /due strumenti diversi/);
  assert.match(irpef.caveat, /non è uno zero/);
  assert.equal(irpef.freshness, "snapshot");
});

test("la proiezione MCP mef_irpef_dettaglio filtra per famiglia, taglio e anno", async () => {
  const result = await queryPublicDataset({
    dataset: "mef_irpef_dettaglio", family: "tipo_reddito", breakdown: "regione", year: 2025,
  });
  assert.equal(result.dataset, "mef_irpef_dettaglio");
  assert.equal(result.tables.length, 1);
  assert.equal(result.tables[0].table.id, "REG_tipo_reddito_2025");
  assert.equal(result.source.licenseId, "CC-BY-3.0-IT");
  assert.equal(result.caveats.length > 0, true);
});

test("la proiezione MCP mef_irpef_dettaglio rifiuta filtri non dichiarati", async () => {
  await assert.rejects(
    () => queryPublicDataset({ dataset: "mef_irpef_dettaglio", region: "Lazio" }),
    /Filtri non supportati/,
  );
});

test("il dataset MCP inps_naspi dichiara fonte, filtri e caveat sulle due misure", () => {
  const naspi = datasetCatalog.find((dataset) => dataset.id === "inps_naspi");
  assert.deepEqual(naspi.sourceIds, ["inps-naspi"]);
  assert.deepEqual(naspi.filters, ["table", "measure", "year", "territory"]);
  assert.match(naspi.caveat, /misure diverse/);
  assert.match(naspi.caveat, /NON euro/);
  assert.match(naspi.caveat, /soppresse/);
  assert.equal(naspi.freshness, "snapshot");
});

test("la proiezione MCP inps_naspi filtra per tabella, anno e territorio", async () => {
  const result = await queryPublicDataset({ dataset: "inps_naspi", table: "beneficiari_02", year: 2022, territory: "ITF3" });
  assert.equal(result.dataset, "inps_naspi");
  assert.equal(result.observations.length, 2);
  assert.equal(result.observations.every((row) => row.territorio === "ITF3"), true);
  assert.equal(result.source.licenseId, "IODL-2.0");
  assert.equal(result.caveats.length > 0, true);
});

test("la proiezione MCP inps_naspi rifiuta filtri non dichiarati", async () => {
  await assert.rejects(
    () => queryPublicDataset({ dataset: "inps_naspi", region: "Lazio" }),
    /Filtri non supportati/,
  );
});

test("il dataset MCP rna_aiuti_stato filtra per voce e forma e tiene separate le garanzie", async () => {
  const aid = datasetCatalog.find((dataset) => dataset.id === "rna_aiuti_stato");
  assert.deepEqual(aid.sourceIds, ["rna-aiuti-stato"]);
  assert.match(aid.caveat, /concessi, non pagati/);
  assert.match(aid.caveat, /garanzie sono prestiti coperti/);
  // The longest form id must pass the shared query schema.
  const query = datasetQuerySchema.parse({
    dataset: "rna_aiuti_stato", table: "region", code: "lazio", year: 2021, family: "garanzia-quadro-temporaneo",
  });
  const result = await queryPublicDataset(query);
  assert.equal(result.rows.length, 1);
  assert.deepEqual([result.rows[0].key, result.rows[0].form], ["lazio", "garanzia-quadro-temporaneo"]);
  await assert.rejects(() => queryPublicDataset({ dataset: "rna_aiuti_stato", region: "Lazio" }), /Filtri non supportati/);
});

test("il dataset MCP istat_cofog dichiara fonte, filtri e caveat sul perimetro", () => {
  const cofog = datasetCatalog.find((dataset) => dataset.id === "istat_cofog");
  assert.deepEqual(cofog.sourceIds, ["istat-cofog"]);
  assert.deepEqual(cofog.filters, ["territory", "year", "cofog"]);
  assert.match(cofog.caveat, /NON la spesa pubblica totale/);
  assert.match(cofog.caveat, /doppio conteggio|non vanno sommate/i);
  assert.match(cofog.caveat, /revisione/);
  assert.equal(cofog.freshness, "snapshot");
});

test("la proiezione MCP istat_cofog filtra per territorio, anno e funzione", async () => {
  const result = await queryPublicDataset({ dataset: "istat_cofog", territory: "IT", year: 2023 });
  assert.equal(result.dataset, "istat_cofog");
  assert.equal(result.observations.length, 11);
  assert.equal(result.observations.every((row) => row.area === "IT" && row.year === 2023), true);
  assert.equal(result.caveats.length > 0, true);
  assert.equal(result.source.licenseId, "not-declared");

  const sanita = await queryPublicDataset({ dataset: "istat_cofog", territory: "ITF3", cofog: "G070" });
  assert.equal(sanita.observations.every((row) => row.function === "G070"), true);
});

test("la proiezione MCP istat_cofog rifiuta filtri non dichiarati", async () => {
  await assert.rejects(
    () => queryPublicDataset({ dataset: "istat_cofog", region: "Lazio" }),
    /Filtri non supportati/,
  );
});

test("la proiezione MCP consip_ordini rifiuta filtri non dichiarati", async () => {
  await assert.rejects(
    () => queryPublicDataset({ dataset: "consip_ordini", region: "Lazio" }),
    /Filtri non supportati/,
  );
});
