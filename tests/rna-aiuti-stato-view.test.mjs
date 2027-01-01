import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { validateRnaAiutiStatoBundle } = await import("../src/lib/data/rna-aiuti-stato-contract.ts");
const { italyRegionGeometry } = await import("../src/data/generated/italy-regions.ts");
const { buildRnaView, billionsFromCents, RNA_BIOMETHANE_ID, RNA_CURATED_IDS, RNA_FORM_NAMES, moreThanHundreds, shareLabel } = await import("../src/lib/rna-aiuti-stato-view.ts");

const json = async (path) => JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
const { data } = validateRnaAiutiStatoBundle(
  await json("src/data/generated/rna-aiuti-stato.data.json"),
  await json("src/data/generated/rna-aiuti-stato.meta.json"),
);
const view = buildRnaView(data);

const isGuarantee = (row) => row.form.startsWith("garanzia-");
const sum = (rows, value) => rows.reduce((total, row) => total + value(row), 0);
const element = (row) => row.elementCents;
const plain = sum(data.totals.filter((row) => !isGuarantee(row)), element);
const cents = (row) => row.cents;

test("the headline excludes every guarantee and each cut adds up to it", () => {
  // A single guarantee row slipping in would double the published total.
  assert.equal(view.totalCents, plain);
  assert.ok(plain > 267e11 && plain < 268e11, "il totale senza garanzie è cambiato: rileggi i testi della pagina");
  assert.equal(sum(view.years, (row) => row.totalCents), plain);
  assert.equal(sum(view.forms, cents), plain);
  assert.equal(sum(view.sizes, cents), plain);
  assert.equal(sum([...view.regions, ...view.otherPlaces], cents), plain);
  assert.equal(sum([...view.bodies.rows, view.bodies.rest], cents), plain);
  assert.equal(sum([...view.measures.rows, view.measures.rest], cents), plain);
  assert.equal(sum([...view.sectors.nace2.rows, ...view.sectors.nace21.rows], cents) + view.sectors.unknownCents, plain);
});

test("a guarantee changes only the guarantee section", () => {
  const more = structuredClone(data);
  for (const rows of [more.totals, ...Object.values(more.tables)]) for (const row of rows) if (isGuarantee(row)) row.elementCents *= 7;
  const changed = buildRnaView(more);
  for (const key of ["totalCents", "years", "forms", "bodies", "measures", "regions", "otherPlaces", "sectors", "sizes"]) {
    assert.deepEqual(changed[key], view[key], key);
  }
  assert.notEqual(changed.guarantees.elementCents, view.guarantees.elementCents);
});

test("guarantees keep the two measures and the two kinds apart", () => {
  const { guarantees } = view;
  const rows = data.totals.filter(isGuarantee);
  assert.equal(guarantees.elementCents, sum(rows, element));
  assert.equal(guarantees.framework.elementCents + guarantees.other.elementCents, guarantees.elementCents);
  assert.equal(guarantees.other.nominalCents, sum(rows.filter((row) => row.form === "garanzia-altra"), (row) => row.nominalCents));
  assert.equal(sum(guarantees.years, (row) => row.frameworkCents + row.otherCents), guarantees.elementCents);
  // Claims written on the page: nearly equal for the temporary frameworks, far apart for the rest.
  assert.ok(Math.abs(guarantees.framework.nominalCents / guarantees.framework.elementCents - 1) < 0.01);
  assert.ok(guarantees.other.nominalCents > guarantees.other.elementCents * 10);
  assert.deepEqual(guarantees.bodies.map((row) => row.name), ["Mediocredito Centrale (MCC)", "SACE"]);
  assert.ok(sum(guarantees.bodies, cents) / guarantees.elementCents > 0.99, "«quasi tutte» non regge più");
});

test("Trento and Bolzano become one region and the other places stay out of the map", () => {
  assert.deepEqual(view.regions.map((row) => row.code).sort(), italyRegionGeometry.map((row) => row.code).sort());
  const own = (key) => sum(data.tables.region.filter((row) => row.key === key && !isGuarantee(row)), element);
  const alpine = view.regions.find((row) => row.code === "04");
  assert.equal(alpine.cents, own("trento") + own("bolzano"));
  assert.deepEqual(alpine.parts.map((part) => [part.name, part.cents]), [["Bolzano", own("bolzano")], ["Trento", own("trento")]]);
  assert.deepEqual(view.otherPlaces.map((row) => row.id).sort(), ["estero", "extra-regio", "piu-regioni"]);
  const unknown = structuredClone(data);
  unknown.dimensions.region.push({ id: "atlantide", label: "Atlantide" });
  unknown.tables.region.push({ year: 2026, key: "atlantide", form: "prestito", components: 1, elementCents: 1, nominalCents: 1 });
  assert.throws(() => buildRnaView(unknown), /atlantide/u, "una regione nuova non deve sparire dalla pagina");
});

test("the two NACE versions stay separate, each with the names of its own sections", async () => {
  const { nace2, nace21 } = view.sectors;
  const name = (group, letter) => group.rows.find((row) => row.letter === letter).name;
  // Same letter, different activity: this is why the two lists are never added.
  assert.equal(name(nace2, "K"), "Attività finanziarie e assicurative");
  assert.equal(name(nace21, "L"), "Attività finanziarie e assicurative");
  assert.match(name(nace21, "K"), /^Telecomunicazioni/u);
  const atlas = await json("src/data/generated/company-atlas-snapshot.json");
  const official = new Map(Object.values(atlas).flat().filter((row) => row?.code && row?.label).map((row) => [row.code, row.label]));
  assert.ok(official.size >= 22, "nomi ATECO 2025 non trovati");
  for (const row of nace21.rows) assert.equal(row.name, official.get(row.letter), `sezione ${row.letter}`);
  for (const group of [nace2, nace21]) {
    assert.ok(Math.abs(sum(group.rows, (row) => row.share) - 100) < 1e-6);
    assert.deepEqual(new Set(group.rows.slice(0, 2).map((row) => row.letter)), new Set(["C", "D"]), "«energia e industria» non regge più");
  }
  assert.deepEqual([nace2.from, nace21.from], [2016, 2025]);
});

test("the first and the last year say what they cover", () => {
  assert.equal(view.years[0].note, "solo dicembre");
  assert.equal(view.years.at(-1).note, "fino al 2 dicembre");
  assert.equal(view.lastGrantDate, "2026-12-02");
  assert.ok(view.years.slice(1, -1).every((row) => row.note === null));
  const autumn = structuredClone(data);
  autumn.period = { from: "2016-10", to: "2026-09", partialMonth: "2026-09", lastGrantDate: "2026-09-14" };
  const notes = buildRnaView(autumn).years.map((row) => row.note);
  assert.deepEqual([notes[0], notes.at(-1)], ["da ottobre", "fino al 14 settembre"]);
});

test("the biomethane explanation holds for the published data", () => {
  const { biomethane, years } = view;
  const own = data.tables.measure.filter((row) => row.key === RNA_BIOMETHANE_ID);
  assert.ok(own.every((row) => row.form === "sovvenzione"), "il grafico la disegna dentro i contributi");
  assert.equal(biomethane.totalCents, sum(own, element));
  const [before, last] = years.slice(-2);
  assert.equal(last.biomethaneCents, sum(own.filter((row) => row.year === last.year), element));
  assert.ok(last.totalCents > before.totalCents * 1.5, "«sale» non regge più");
  assert.ok(last.biomethaneCents > last.totalCents / 2, "«più della metà» non regge più");
  assert.ok(last.totalCents - last.biomethaneCents < before.totalCents - before.biomethaneCents, "«senza questa misura sarebbe più basso» non regge più");
});

test("the other sentences of the page hold for the published data", () => {
  assert.deepEqual(view.bodies.rows.slice(0, 3).map((row) => row.name), ["GSE (Gestore Servizi Energetici)", "Agenzia delle Entrate", "INPS"]);
  const three = sum(view.bodies.rows.slice(0, 3), (row) => row.share);
  assert.ok(three >= 50 && three < 52, "«metà degli importi da tre enti» non regge più");
  assert.equal(view.measures.rows[0].id, RNA_BIOMETHANE_ID);
  const small = view.sizes.find((row) => row.id === "pmi").share;
  assert.ok(small > 65 && small < 68.4, "«due terzi» non regge più");
});

test("bodies and measures have a readable name and keep the original one", () => {
  const shown = [...view.bodies.rows, ...view.measures.rows, ...view.measures.rows.flatMap((row) => row.body ?? [])];
  for (const row of shown) {
    const original = data.dimensions.body.concat(data.dimensions.measure).find((item) => item.label === row.originalName);
    assert.ok(original, `titolo originale perso: ${row.name}`);
    assert.ok(row.curated, `manca il nome da mostrare per «${row.originalName}»`);
    assert.ok(row.name.length <= 80, row.name);
    assert.doesNotMatch(row.name, /…|\.\.\.|—|^[a-z]/u, row.name);
  }
  // The Register keeps a renewed scheme under a new code: the period tells the two rows apart.
  const labels = view.measures.rows.map((row) => `${row.name} ${row.from}-${row.to}`);
  assert.equal(new Set(labels).size, labels.length);
  // An entry that enters the list with new data shows its own name instead of a wrong or empty one.
  const renamed = structuredClone(data);
  for (const row of [...renamed.dimensions.body, ...renamed.tables.body, ...renamed.aids.body]) {
    if (row.id === "inps") row.id = "ente-nuovo";
    if (row.key === "inps") row.key = "ente-nuovo";
  }
  assert.equal(buildRnaView(renamed).bodies.rows[2].name, "inps");
});

test("every name written by hand still points to an entry of the data", () => {
  // An id that changes upstream would silently bring back the raw name.
  const known = {
    body: data.dimensions.body.map((item) => item.id),
    measure: [...data.dimensions.measure.map((item) => item.id), ...data.companies.map((row) => row.mainMeasure)],
    company: data.companies.map((row) => row.taxCode),
  };
  for (const table of ["body", "measure", "company"]) {
    const ids = new Set(known[table]);
    assert.deepEqual(RNA_CURATED_IDS[table].filter((id) => !ids.has(id)), [], table);
  }
});

test("a measure used by several bodies is not credited to one of them", () => {
  for (const row of view.measures.rows) {
    const item = data.dimensions.measure.find((entry) => entry.id === row.id);
    assert.equal(row.bodies, item.bodies);
    assert.equal(row.body?.originalName ?? null, item.bodies === 1 ? item.body : null, row.name);
    assert.equal(row.largestAidCents, item.largestAidCents);
  }
  assert.ok(view.measures.rows.some((row) => row.body === null));
});

test("the years chart splits every year into parts that add up, and its notes hold", () => {
  for (const row of view.years) {
    assert.equal(row.otherCents + row.covidCents + row.ukraineCents + row.biomethaneCents, row.totalCents);
    assert.ok(row.otherCents >= 0);
  }
  const year = (value) => view.years.find((row) => row.year === value);
  const covid = view.years.map((row) => row.covidCents).sort((a, b) => b - a);
  assert.deepEqual(new Set(covid.slice(0, 2)), new Set([year(2023).covidCents, year(2024).covidCents]));
  assert.equal(Math.max(...view.years.map((row) => row.ukraineCents)), year(2025).ukraineCents);
  // «soprattutto per gli sgravi sui contributi dei lavoratori al Sud»
  assert.ok(view.measureInYear("24418", 2025) + view.measureInYear("33167", 2025) > year(2025).ukraineCents / 2);
  assert.ok(view.measureInYear("12527", 2021) > year(2021).covidCents);
  // The single large aid belongs to 2021: no other year of its measure is big enough.
  const { measure, cents } = view.companies.singleAids[0];
  assert.ok(view.measureInYear(measure.id, 2021) >= cents);
  for (const row of view.years) if (row.year !== 2021) assert.ok(view.measureInYear(measure.id, row.year) < cents);
});

test("biomethane is counted in aids, not in components", () => {
  const own = data.aids.measure.filter((row) => row.key === RNA_BIOMETHANE_ID);
  assert.equal(view.biomethane.aids, sum(own, (row) => row.aids));
  assert.equal(view.biomethane.lastYearAids, own.find((row) => row.year === 2026).aids);
});

test("risk finance keeps the Register's label and bodies are counted by name", () => {
  assert.equal(RNA_FORM_NAMES["finanziamento-rischio"], "Misure per il finanziamento del rischio");
  assert.deepEqual([6730, 6701, 6700].map(moreThanHundreds), [6700, 6700, 6600]);
  assert.ok(view.bodies.rest.members > moreThanHundreds(view.bodies.rest.members));
});

test("the companies keep the order, the figures and the registered name", () => {
  const { companies } = view;
  assert.deepEqual(companies.all.map((row) => [row.id, row.originalName, row.cents, row.aids, row.measure.originalName]),
    data.companies.map((row) => [row.taxCode, row.name, row.elementCents, row.aids, row.mainMeasureTitle]));
  assert.equal(companies.all.length, 50);
  assert.equal(companies.cents, sum(data.companies, element));
  assert.ok(Math.abs(companies.share - (companies.cents / plain) * 100) < 1e-9);
  assert.equal(sum([...companies.rows, companies.rest], cents), plain);
  assert.ok(companies.all.every((row) => /^\d{11}$/u.test(row.id)), "un codice di 16 caratteri è di una persona");
  assert.ok(companies.all.every((row) => row.measure.curated && row.measure.name.length <= 80), "manca il titolo breve di una misura");
});

test("company names are readable and carry one spelling per legal form", () => {
  const names = view.companies.all.map((row) => row.name);
  for (const expected of ["Enel Produzione S.p.A.", "STMicroelectronics S.r.l.", "A2A S.p.A.", "Neoagroenergie S.r.l.", "Fastweb S.p.A.", "Società agricola Agriman S.r.l.",
    "Società agricola Ecolife Biogas S.r.l.", "Ingegneria Sostenibile S.r.l.", "Acciaierie d'Italia S.p.A.", "Alitalia - Società Aerea Italiana S.p.A."]) {
    assert.ok(names.includes(expected), `${expected} manca in: ${names.join(" | ")}`);
  }
  for (const name of names) {
    assert.doesNotMatch(name, /S\.P\.A|S\.R\.L|SPA|SRL|Srl|Responsabilit|'$|\s{2}|—/u, name);
    if (name !== "Aler Milano") assert.match(name, /S\.p\.A\.|S\.r\.l\.|a r\.l\./u, name);
  }
  assert.ok(names.includes("Aler Milano"), "la nota sull'ente pubblico non serve più");
  assert.equal(new Set(names).size, names.length);
});

test("the single aid behind a measure is tied to its company once", () => {
  const [only, ...others] = view.companies.singleAids;
  assert.deepEqual(others, []);
  assert.equal(only.company.name, "Vercelli S.r.l.");
  assert.equal(only.measure.id, "9587");
  assert.ok(only.companyShare > 99, "«quasi tutto l'importo» non regge più");
  assert.ok(only.measureShare > 50);
  // The note about long-term amounts names these two measures.
  for (const id of ["12527", RNA_BIOMETHANE_ID]) assert.ok(view.companies.all.some((row) => row.measure.id === id));
});

test("small amounts never read as zero", () => {
  assert.equal(billionsFromCents(40_70950164999), "40,71");
  assert.equal(billionsFromCents(2_0000_0000), "meno di 0,01");
  assert.equal(billionsFromCents(0), "0");
  assert.deepEqual([0, 0.049, 0.05, 12.34].map(shareLabel), ["0,0%", "meno di 0,1%", "0,1%", "12,3%"]);
});
