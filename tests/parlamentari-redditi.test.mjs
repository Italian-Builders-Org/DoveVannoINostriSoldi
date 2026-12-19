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