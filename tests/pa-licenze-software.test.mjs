import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertLicenzeSnapshot, buildLicenzeView } = await import("../src/lib/pa-licenze-software.ts");

function vendor(name, cents, openSource = false) {
  return { vendor: name, cents, orders: 1, openSource };
}

function year(value, vendors, extra = {}) {
  const cents = vendors.reduce((sum, item) => sum + item.cents, 0);
  return {
    year: value,
    cents,
    orders: vendors.length,
    allConventionsCents: cents * 2,
    byVendor: vendors,
    byConvention: [{ convention: "LICENZE SOFTWARE MULTIBRAND 7", cents, orders: vendors.length }],
    byAdministrationType: [{ type: "COMUNI", cents, orders: vendors.length }],
    ...extra,
  };
}

function contract(cig, cents, product, group, amountKind = "aggiudicato") {
  return { cig, buyer: "UNIVERSITA DI PROVA", group, product, object: "LICENZE CHATGPT TEAM", cents, amountKind, procedure: "AFFIDAMENTO DIRETTO", published: "2025-03-01" };
}

function aiSection() {
  return {
    cohort: "CIG pubblicati nel 2025",
    products: [{ id: "openai", label: "OpenAI (ChatGPT e API)" }, { id: "copilot", label: "Microsoft Copilot" }, { id: "piu-prodotti", label: "Più prodotti IA nello stesso contratto" }],
    buyerGroups: [{ id: "universita", label: "Università ed enti di ricerca" }, { id: "fuori-ipa", label: "Stazioni appaltanti non presenti nell'Indice PA" }],
    classes: { ia: "solo IA", misto: "misto", formazione: "corsi", "accordo-quadro": "tetto", escluso: "falso positivo" },
    candidates: 6,
    byClass: [{ class: "ia", cigs: 4 }, { class: "misto", cigs: 1 }, { class: "accordo-quadro", cigs: 1 }],
    counted: { cents: 900, cigs: 3, buyers: 2, awardedCigs: 2, baseCigs: 1 },
    notCounted: [{ status: "senza-esito", cigs: 1 }],
    byProduct: [{ product: "openai", cents: 600, cigs: 2 }, { product: "copilot", cents: 300, cigs: 1 }],
    byBuyerGroup: [{ group: "universita", cents: 800, cigs: 2 }, { group: "fuori-ipa", cents: 100, cigs: 1 }],
    contracts: [
      contract("B000000001", 500, "openai", "universita"),
      contract("B000000002", 300, "copilot", "universita"),
      contract("B000000003", 100, "openai", "fuori-ipa", "base"),
    ],
    frameworks: [{ cig: "B63A338AAD", buyer: "CRUI", object: "SOLUZIONI OPENAI", cents: 3000000000, procedure: "PROCEDURA NEGOZIATA", published: "2025-03-26", note: "Tetto di spesa." }],
    artefacts: { classificationSha256: "f".repeat(64), classificationPath: "scripts/etl/specs/pa-software-ia-2025.classification.json", awardsSha256: "f".repeat(64), awardsLastModified: "2026-01-15", cigArchives: [] },
  };
}

function snapshot(overrides = {}) {
  return {
    schemaVersion: 2,
    datasetId: "pa-licenze-software",
    partialYear: 2026,
    sources: {
      consip: { owner: "Consip", landingUrl: "https://dati.consip.it/", license: "CC-BY-4.0", licenseUrl: "https://x", acquiredAt: "2026-11-26", assets: { "convenzioni-2026": { url: "https://dati.consip.it/x.csv", sha256: "f".repeat(64), lastModified: "2026-11-25" } } },
      anac: { owner: "ANAC", landingUrl: "https://dati.anticorruzione.it/opendata", license: "CC-BY-SA-4.0", licenseUrl: "https://x", cohort: "CIG pubblicati nel 2025" },
      siope: { owner: "RGS", landingUrl: "https://www.siope.it/", license: "non dichiarata dalla fonte" },
      ipa: { url: "https://indicepa.gov.it/x", sha256: "a".repeat(64), acquiredAt: "2026-11-26", license: "CC-BY-4.0" },
      ipaCategories: { datasetUrl: "https://indicepa.gov.it/ipa-dati/dataset/categorie-enti", sha256: "a".repeat(64), acquiredAt: "2026-12-10", license: "CC-BY-4.0" },
      cigDetailUrl: "https://dati.anticorruzione.it/superset/dashboard/dettaglio_cig/?cig=",
    },
    consip: {
      families: [{ id: "multibrand", label: "Licenze Software Multibrand" }],
      conventions: [
        year(2025, [vendor("Microsoft", 600), vendor("Red Hat", 300, true), vendor("SUSE", 100, true)]),
        year(2026, [vendor("Microsoft", 50)]),
      ],
      mepa: [{ year: 2025, cents: 70, orders: null, allMepaCents: 700, byAdministrationType: [{ type: "COMUNI", cents: 70, orders: null }] }],
      mepaCategories: ["Licenze software-Mepa Beni"],
      cloudServices: [{ id: "iaas-paas", label: "Infrastruttura e piattaforma (IaaS e PaaS)" }, { id: "crm", label: "CRM e marketing" }],
      cloud: [
        { year: 2024, cents: 500, orders: 3, byService: [{ service: "iaas-paas", cents: 500, orders: 3 }], byVendor: [{ vendor: null, cents: 500, orders: 3 }] },
        {
          year: 2026,
          cents: 1000,
          orders: 5,
          byService: [{ service: "iaas-paas", cents: 700, orders: 3 }, { service: "crm", cents: 300, orders: 2 }],
          byVendor: [{ vendor: "Microsoft", cents: 600, orders: 2 }, { vendor: "Salesforce", cents: 300, orders: 2 }, { vendor: null, cents: 100, orders: 1 }],
        },
      ],
    },
    anac: {
      cohort: "CIG pubblicati nel 2025",
      cpvDivision: "48",
      cents: 1000,
      awards: 3,
      attributedCents: 800,
      byCpv: [{ code: "48000000-8", label: "PACCHETTI SOFTWARE", cents: 1000, awards: 3 }],
      topVendors: [{ vendor: "ITALWARE S.R.L.", cents: 800, awards: 2 }],
      topEntities: [{ codiceIpa: "inps", entity: "INPS", cents: 1000, awards: 3 }],
      largestAwards: [{ cig: "B7377A7739", codiceIpa: "inps", entity: "INPS", vendor: null, cpv: "48000000-8", cents: 600, awardedAt: null }],
      artefacts: { cpvMetaSha256: "b".repeat(64), awardsMetaSha256: "c".repeat(64) },
    },
    siope: {
      code: "5205",
      label: "Licenze software",
      entityType: "ASL",
      byYear: [{ year: 2025, cents: 2413708990, entities: 29, monthsObserved: 12 }],
      releaseId: "d".repeat(64),
      fileSha256: "e".repeat(64),
    },
    ia: aiSection(),
    ...overrides,
  };
}

test("accepts a well-formed snapshot", () => {
  const parsed = assertLicenzeSnapshot(snapshot());
  assert.equal(parsed.consip.conventions.length, 2);
  assert.equal(parsed.consip.mepa[0].orders, null);
  assert.equal(parsed.partialYearUpdatedAt, "2026-11-25");
});

test("refuses a year whose total is not the sum of its vendors", () => {
  const broken = snapshot();
  broken.consip.conventions[0].cents += 1;
  assert.throws(() => assertLicenzeSnapshot(broken), /somma/);
});

test("refuses attributed ANAC amounts above the total and a wrong CPV division", () => {
  const over = snapshot();
  over.anac.attributedCents = 2000;
  assert.throws(() => assertLicenzeSnapshot(over), /attribuit/);
  const division = snapshot();
  division.anac.byCpv[0].code = "30200000-1";
  assert.throws(() => assertLicenzeSnapshot(division), /divisione/);
});

test("accepts the bare CPV form ANAC publishes, refuses anything else", () => {
  // Regression: the whole snapshot was refused because ANAC published "48218000".
  const bare = snapshot();
  bare.anac.byCpv[0].code = "48218000";
  assert.equal(assertLicenzeSnapshot(bare).anac.byCpv[0].code, "48218000");
  for (const code of ["4821800", "48218000-", "48218000-12", "48218000 9"]) {
    const broken = snapshot();
    broken.anac.byCpv[0].code = code;
    assert.throws(() => assertLicenzeSnapshot(broken), /divisione/, code);
  }
});

test("refuses a malformed CIG, which would break the verification link", () => {
  const broken = snapshot();
  broken.anac.largestAwards[0].cig = "javascript:alert(1)";
  assert.throws(() => assertLicenzeSnapshot(broken), /CIG/);
});

test("view uses the last complete year, never the partial one, and keeps open source apart", () => {
  const view = buildLicenzeView(assertLicenzeSnapshot(snapshot()));
  assert.equal(view.referenceYear.year, 2025);
  assert.equal(view.referenceYear.openSourceCents, 400);
  assert.equal(view.referenceYear.proprietaryCents, 600);
  assert.equal(view.referenceYear.vendors[0].share, 0.6);
  assert.equal(view.partialYear.year, 2026);
  assert.equal(view.anacAttributedShare, 0.8);
});

test("view refuses to pick a reference year when only the partial year exists", () => {
  const only = snapshot();
  only.consip.conventions = [only.consip.conventions[1]];
  assert.throws(() => buildLicenzeView(assertLicenzeSnapshot(only)), /anno completo/);
});

test("refuses the previous schema without cloud and AI sections", () => {
  const old = snapshot({ schemaVersion: 1 });
  assert.throws(() => assertLicenzeSnapshot(old), /schemaVersion/);
});

test("cloud years must add up by service and by provider, with the unnamed provider kept", () => {
  const parsed = assertLicenzeSnapshot(snapshot());
  assert.equal(parsed.consip.cloud[1].byVendor[2].vendor, null);
  const services = snapshot();
  services.consip.cloud[1].byService[0].cents += 1;
  assert.throws(() => assertLicenzeSnapshot(services), /somma/);
  const vendors = snapshot();
  vendors.consip.cloud[1].byVendor.pop();
  assert.throws(() => assertLicenzeSnapshot(vendors), /somma/);
  const unknown = snapshot();
  unknown.consip.cloud[0].byService[0].service = "consulenza";
  assert.throws(() => assertLicenzeSnapshot(unknown), /servizio/);
});

test("AI totals must match their contracts, products and buyer groups", () => {
  const parsed = assertLicenzeSnapshot(snapshot());
  assert.equal(parsed.ia.counted.cents, 900);
  for (const mutate of [
    (s) => { s.ia.counted.cents += 1; },
    (s) => { s.ia.byProduct[0].cents += 1; },
    (s) => { s.ia.byBuyerGroup[1].cents -= 1; },
    (s) => { s.ia.counted.awardedCigs = 3; },
    (s) => { s.ia.candidates = 7; },
    (s) => { s.ia.byProduct[0].product = "mistral"; },
    (s) => { s.ia.contracts[0].group = "ministeri"; },
    (s) => { s.ia.contracts[0].amountKind = "stimato"; },
    (s) => { s.ia.contracts[0].cig = "javascript:"; },
    (s) => { s.ia.notCounted[0].status = "conteggiato"; },
  ]) {
    const broken = snapshot();
    mutate(broken);
    assert.throws(() => assertLicenzeSnapshot(broken), undefined, mutate.toString());
  }
});

test("a framework ceiling stays outside the AI total", () => {
  const view = buildLicenzeView(assertLicenzeSnapshot(snapshot()));
  assert.equal(view.ia.counted.cents, 900);
  assert.equal(view.ia.frameworks[0].cents, 3000000000);
  assert.equal(view.ia.productLabel("piu-prodotti"), "Più prodotti IA nello stesso contratto");
  assert.equal(view.ia.groupLabel("fuori-ipa"), "Stazioni appaltanti non presenti nell'Indice PA");
  assert.equal(view.ia.otherClassCigs, 2);
});

test("cloud view keeps years in order and measures what Consip leaves unnamed", () => {
  const view = buildLicenzeView(assertLicenzeSnapshot(snapshot()));
  assert.deepEqual(view.cloudYears.map((year) => year.year), [2024, 2026]);
  assert.equal(view.cloudYears[0].namedShare, 0);
  assert.equal(view.cloudYears[1].namedShare, 0.9);
  assert.equal(view.cloudServiceLabel("crm"), "CRM e marketing");
});
