import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  buildSnapshot,
  DATA_PATH,
  ParlamentariRedditiContractError,
  parseDichiarazioneRow,
  parseParlamentareRow,
  matchesChamberFilter,
  sortMembers,
  STUDY_PATH,
} = await import("../src/lib/parlamentari-redditi.ts");

const parlamentare = {
  source_id: "cam-1",
  chamber: "camera",
  is_governo: false,
  governo_role: null,
  full_name: "Mario Rossi",
  surname: "Rossi",
  first_name: "Mario",
  gruppo: "Partito Demo",
  gruppo_abbr: "PD",
  coalizione: null,
  regione_circoscrizione: "Lombardia",
  professione: "Avvocato",
  cessato: false,
  photo_url: null,
  profile_url: "https://www.camera.it/esempio",
  governo_profile_url: null,
};

const dichiarazione2025 = {
  source_id: "cam-1",
  declaration_year: 2025,
  tax_year: 2024,
  reddito_complessivo: 120000,
  reddito_imponibile: 100000,
  reddito_riferimento: 100000,
  imposta_lorda: 28000,
  modello: "Redditi PF",
  pdf_url: "https://www.camera.it/pdf.pdf",
  official_page_url: "https://www.camera.it/scheda",
  notes: null,
};

const dichiarazione2026 = {
  ...dichiarazione2025,
  declaration_year: 2026,
  tax_year: 2025,
  reddito_complessivo: 130000,
  reddito_imponibile: 110000,
  reddito_riferimento: 110000,
};

test("route pubbliche: banca dati e studio editoriale", () => {
  assert.equal(DATA_PATH, "/parlamentari");
  assert.equal(STUDY_PATH, "/studi/redditi-parlamentari");
});

test("entrambe le pagine restano dynamic come gli altri reader da database", () => {
  for (const path of ["src/app/parlamentari/page.tsx", "src/app/studi/redditi-parlamentari/page.tsx"]) {
    assert.match(readFileSync(path, "utf8"), /export const dynamic = ["']force-dynamic["']/);
  }
});

test("parseParlamentareRow accetta una riga camera valida", () => {
  const row = parseParlamentareRow(parlamentare);
  assert.equal(row.sourceId, "cam-1");
  assert.equal(row.chamber, "camera");
  assert.equal(row.fullName, "Mario Rossi");
});

test("parseDichiarazioneRow preferisce il reddito di riferimento già calcolato", () => {
  const row = parseDichiarazioneRow(dichiarazione2025);
  assert.equal(row.redditoRiferimento, 100000);
  assert.equal(row.declarationYear, 2025);
});

test("buildSnapshot aggrega mediana e variazioni anno su anno", () => {
  const snapshot = buildSnapshot([parlamentare], [dichiarazione2025, dichiarazione2026]);
  assert.equal(snapshot.totals.parlamentari, 1);
  assert.equal(snapshot.totals.dichiarazioni, 2);
  assert.equal(snapshot.topEarners["2026"][0]?.amount, 110000);
  assert.equal(snapshot.yoyVariations[0]?.delta, 10000);
  const y2025 = snapshot.yearKpis.find((k) => k.declarationYear === 2025);
  assert.equal(y2025?.median, 100000);
});

test("buildSnapshot rifiuta dichiarazioni orfane", () => {
  assert.throws(
    () => buildSnapshot([parlamentare], [{ ...dichiarazione2025, source_id: "altro" }]),
    ParlamentariRedditiContractError,
  );
});
// Second member: 2026 filed with the total income (RN1) only. RN1 >= RN4, so mixing
// it with RN4 values inflates medians, rankings and year-on-year changes.
const senatore = {
  ...parlamentare,
  source_id: "sen-1",
  chamber: "senato",
  full_name: "Anna Bianchi",
  gruppo: "Gruppo Misto",
  gruppo_abbr: "Misto",
};
const sen2025 = { ...dichiarazione2025, source_id: "sen-1", reddito_complessivo: 90000, reddito_imponibile: 80000, reddito_riferimento: 80000 };
const sen2026Rn1Only = { ...dichiarazione2026, source_id: "sen-1", reddito_complessivo: 400000, reddito_imponibile: null, reddito_riferimento: 400000 };
const ministro = { ...parlamentare, source_id: "gov-1", chamber: "governo", is_governo: true, governo_role: "Ministro", full_name: "Carla Verdi", gruppo: null, gruppo_abbr: null };
const deputatoMinistro = { ...parlamentare, source_id: "cam-2", is_governo: true, governo_role: "Ministro", full_name: "Luca Neri" };

test("confronti solo sull'imponibile RN4: chi ha solo RN1 non entra in classifiche, mediane e variazioni", () => {
  const snapshot = buildSnapshot([parlamentare, senatore], [dichiarazione2025, dichiarazione2026, sen2025, sen2026Rn1Only]);
  assert.deepEqual(snapshot.topEarners["2026"].map((row) => row.sourceId), ["cam-1"]);
  assert.deepEqual(snapshot.yoyVariations.map((row) => row.sourceId), ["cam-1"]);
  const y2026 = snapshot.yearKpis.find((k) => k.declarationYear === 2026);
  assert.equal(y2026.declarations, 2);
  assert.equal(y2026.people, 1);
  assert.equal(y2026.rn1Only, 1);
  assert.equal(y2026.median, 110000);
});

test("copertura per Camera calcolata dai dati, non scritta nel testo", () => {
  const snapshot = buildSnapshot([parlamentare, senatore], [dichiarazione2025, dichiarazione2026, sen2025]);
  const y2026 = snapshot.yearKpis.find((k) => k.declarationYear === 2026);
  assert.deepEqual(y2026.byChamber, {
    camera: { profiles: 1, declarations: 1 },
    senato: { profiles: 1, declarations: 0 },
  });
});

test("mediane 2025-2026 confrontate sulle stesse persone", () => {
  const snapshot = buildSnapshot([parlamentare, senatore], [dichiarazione2025, dichiarazione2026, sen2025]);
  assert.deepEqual(snapshot.paired, { people: 1, median2025: 100000, median2026: 110000 });
});

test("il confronto tra istituzioni riguarda Camera e Senato; i gruppi escludono chi non ha gruppo", () => {
  const snapshot = buildSnapshot([parlamentare, senatore, ministro], [dichiarazione2025, sen2025, { ...dichiarazione2025, source_id: "gov-1" }]);
  assert.deepEqual(snapshot.chamberByYear[2025].map((row) => row.chamber), ["camera", "senato"]);
  assert.ok(snapshot.groupByYear[2025].every((row) => row.gruppo !== "Senza gruppo"));
});

test("il filtro Governo segue l'incarico, anche per deputati e senatori", () => {
  const snapshot = buildSnapshot([parlamentare, deputatoMinistro, ministro], [dichiarazione2025]);
  const byId = new Map(snapshot.members.map((m) => [m.sourceId, m]));
  assert.equal(matchesChamberFilter(byId.get("cam-2"), "governo"), true);
  assert.equal(matchesChamberFilter(byId.get("gov-1"), "governo"), true);
  assert.equal(matchesChamberFilter(byId.get("cam-1"), "governo"), false);
  assert.equal(matchesChamberFilter(byId.get("cam-2"), "camera"), true);
});

test("chi non ha la dichiarazione dell'anno resta in fondo in entrambi gli ordinamenti", () => {
  const snapshot = buildSnapshot([parlamentare, senatore], [dichiarazione2025, dichiarazione2026, sen2025]);
  assert.deepEqual(sortMembers(snapshot.members, "income_asc", 2026).map((m) => m.sourceId), ["cam-1", "sen-1"]);
  assert.deepEqual(sortMembers(snapshot.members, "income_desc", 2026).map((m) => m.sourceId), ["cam-1", "sen-1"]);
});

test("testi: niente stato scritto a mano, RN4 definito correttamente, nessun aggregatore terzo", () => {
  const files = [
    "src/components/parlamentari-redditi/methodology-section.tsx",
    "src/components/parlamentari-redditi/kpi-strip.tsx",
    "src/components/parlamentari-redditi/editorial.tsx",
    "src/app/parlamentari/page.tsx",
    "src/app/studi/redditi-parlamentari/page.tsx",
  ].map((path) => readFileSync(path, "utf8")).join("\n");
  assert.doesNotMatch(files, /ancora in corso|fine ottobre|entrambe le Camere|finanziamentipartiti|banca dati ufficiale/);
  assert.doesNotMatch(files, /deduzioni e detrazioni/);
  assert.doesNotMatch(files, /all: ["']unset/);
});

test("distribuzione dell'imponibile per fasce: conta solo RN4, fasce contigue, totale uguale alle persone", () => {
  const rows = [
    [dichiarazione2025, parlamentare],
    [{ ...sen2025, reddito_imponibile: 45000 }, senatore],
  ];
  const snapshot = buildSnapshot(rows.map(([, p]) => p), rows.map(([d]) => d));
  const bins = snapshot.distribution[2025];
  assert.equal(bins.reduce((sum, b) => sum + b.count, 0), snapshot.yearKpis.find((k) => k.declarationYear === 2025).people);
  for (let i = 1; i < bins.length; i += 1) assert.equal(bins[i].from, bins[i - 1].to);
  assert.equal(bins.find((b) => b.from <= 100000 && (b.to === null || 100000 < b.to)).count, 1);
  assert.equal(bins[0].count, 1);
});

// Deputies who sat in the Senate in earlier legislatures also have an empty senator card in the source table.
const senatoreVuoto = {
  ...parlamentare,
  source_id: "sen-9",
  chamber: "senato",
  full_name: "Mario Rossi",
  gruppo: null,
  gruppo_abbr: null,
};

test("chi è deputato oggi non conta anche come senatore per la scheda vuota di una legislatura passata", () => {
  const completo = { ...parlamentare, full_name: "Mario Luigi D'angelo Rossi" };
  for (const [deputato, nome] of [
    [parlamentare, "Mario Rossi"],
    [parlamentare, "MARIO ROSSI"],
    [completo, "Mario D'Angelo Rossi"],
  ]) {
    const snapshot = buildSnapshot([deputato, { ...senatoreVuoto, full_name: nome }], [dichiarazione2025]);
    assert.deepEqual(snapshot.members.map((m) => m.sourceId), ["cam-1"], nome);
    assert.equal(snapshot.totals.parlamentari, 1);
    assert.equal(snapshot.yearKpis[0].byChamber.senato.profiles, 0);
  }
});

test("restano le schede del Senato con dichiarazioni, con un gruppo o senza un deputato omonimo", () => {
  const ids = (snapshot) => snapshot.members.map((m) => m.sourceId).sort();
  assert.deepEqual(ids(buildSnapshot([parlamentare, senatoreVuoto], [dichiarazione2025, { ...sen2025, source_id: "sen-9" }])), ["cam-1", "sen-9"]);
  assert.deepEqual(ids(buildSnapshot([parlamentare, { ...senatoreVuoto, gruppo: "FdI" }], [dichiarazione2025])), ["cam-1", "sen-9"]);
  assert.deepEqual(ids(buildSnapshot([parlamentare, { ...senatoreVuoto, full_name: "Mario Bianchi" }], [dichiarazione2025])), ["cam-1", "sen-9"]);
});

test("un imponibile incompatibile con il complessivo resta fuori dai confronti, il complessivo si vede ancora", () => {
  const illeggibile = { ...dichiarazione2025, reddito_complessivo: 144754, reddito_imponibile: 5, reddito_riferimento: 5 };
  const snapshot = buildSnapshot([parlamentare], [illeggibile, dichiarazione2026]);
  const [d2025] = snapshot.members[0].declarations;
  assert.equal(d2025.redditoImponibile, null);
  assert.equal(d2025.redditoRiferimento, null);
  assert.equal(d2025.redditoComplessivo, 144754);
  assert.deepEqual(snapshot.yoyVariations, []);
  assert.equal(snapshot.yearKpis.find((k) => k.declarationYear === 2025).rn1Only, 1);
  // Low figures that agree with the total income, or come without it, are real data.
  assert.equal(parseDichiarazioneRow({ ...illeggibile, reddito_complessivo: 1500, reddito_imponibile: 1197 }).redditoImponibile, 1197);
  assert.equal(parseDichiarazioneRow({ ...illeggibile, reddito_complessivo: null, reddito_imponibile: 1197 }).redditoImponibile, 1197);
  assert.equal(parseDichiarazioneRow({ ...illeggibile, reddito_complessivo: 9000, reddito_imponibile: 0 }).redditoImponibile, 0);
});

test("lo stesso gruppo scritto in maiuscolo e minuscolo è uno solo; il Misto di Camera e Senato resta distinto", () => {
  const riga = (id, gruppo, extra = {}) => ({ ...parlamentare, source_id: id, full_name: `Persona ${id}`, gruppo, ...extra });
  const snapshot = buildSnapshot(
    [
      riga("cam-1", "Lega - Salvini Premier"),
      riga("cam-2", "LEGA - SALVINI PREMIER"),
      riga("cam-3", "LEGA - SALVINI PREMIER"),
      riga("cam-4", "MISTO"),
      riga("cam-5", "MISTO-Minoranze Linguistiche"),
      riga("sen-6", "Misto", { chamber: "senato" }),
    ],
    ["cam-1", "cam-2", "cam-3"].map((source_id) => ({ ...dichiarazione2025, source_id })),
  );
  assert.deepEqual(snapshot.gruppi, ["Lega - Salvini Premier", "Misto - Minoranze Linguistiche", "Misto (Camera)", "Misto (Senato)"]);
  assert.deepEqual(snapshot.groupByYear[2025].map((g) => [g.gruppo, g.count]), [["Lega - Salvini Premier", 3]]);
});

test("la sigla mostrata alla Camera segue il gruppo attuale, non quello di elezione", () => {
  const sigla = (gruppo, gruppo_abbr, chamber = "camera") => parseParlamentareRow({ ...parlamentare, gruppo, gruppo_abbr, chamber }).gruppoAbbr;
  assert.equal(sigla("Fratelli d'Italia", "M5S"), "FdI");
  assert.equal(sigla("FORZA ITALIA - BERLUSCONI PRESIDENTE - PPE", "Lega"), "FI");
  assert.equal(sigla("MISTO-Sud chiama Nord", "FdI"), "Misto");
  assert.equal(sigla("Azione-Popolari europeisti riformatori-Renew Europe", "Az-IV"), "AZ");
  assert.equal(sigla("Gruppo nuovo", "GN"), "GN");
  assert.equal(sigla("LSP-PSd'Az", "Lega", "senato"), "Lega");
});
