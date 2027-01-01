import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { REQUEST_SUBJECT, buildRequestText, mailtoHref, missingFields, previewSegments } = await import("../src/lib/accesso-civico/request.ts");
const { parseProcedures, getProcedure } = await import("../src/lib/accesso-civico/procedures.ts");
const { readIpaContacts, obligationCertain } = await import("../src/lib/accesso-civico/contacts.ts");

const file = JSON.parse(await readFile(new URL("../src/data/generated/accesso-civico-procedure.json", import.meta.url), "utf8"));

const person = {
  ente: "Comune di Esempio",
  ufficio: "Ufficio relazioni con il pubblico",
  documenti: "Contratto di pulizia delle scuole, anno 2025",
  nome: "Ada",
  cognome: "Rossi",
  recapito: "ada@example.org",
  identificazione: "documento",
};

test("la richiesta cita la norma, identifica chi chiede e non aggiunge motivazioni", () => {
  const text = buildRequestText(person);
  for (const part of [
    "Comune di Esempio", "Ufficio relazioni con il pubblico", REQUEST_SUBJECT, "Ada Rossi", "ada@example.org",
    "Contratto di pulizia delle scuole, anno 2025", "art. 5, comma 2, del decreto legislativo 14 marzo 2013, n. 33",
    "art. 5, comma 3", "art. 5, comma 4", "art. 5-bis, comma 4", "30 giorni", "art. 5, comma 6",
  ]) assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /undefined|null|Nascita|Residenza/u);
});

test("i dati facoltativi compaiono solo se compilati", () => {
  const text = buildRequestText({ ...person, natoA: "Lecce", natoIl: "01/02/1990", residenza: "Via Roma 1, Lecce" });
  assert.match(text, /Nascita: Lecce, 01\/02\/1990/u);
  assert.match(text, /Residenza: Via Roma 1, Lecce/u);
  assert.match(buildRequestText({ ...person, natoIl: "01/02/1990" }), /Nascita: 01\/02\/1990/u);
  assert.doesNotMatch(buildRequestText({ ...person, natoA: "   " }), /Nascita/u);
});

test("la chiusura dipende da come ci si identifica (art. 65 CAD)", () => {
  assert.match(buildRequestText(person), /Firma: _+[\s\S]*Allegato: copia di un documento di identità/u);
  const digital = buildRequestText({ ...person, identificazione: "firma-digitale" });
  assert.match(digital, /Firmato digitalmente/u);
  assert.doesNotMatch(digital, /Allegato:/u);
  const certified = buildRequestText({ ...person, identificazione: "pec" });
  assert.match(certified, /PEC personale/u);
  assert.doesNotMatch(certified, /Allegato:|Firmato digitalmente/u);
});

test("senza oggetto, nome o recapito la richiesta è incompleta", () => {
  assert.deepEqual(missingFields(person), []);
  assert.deepEqual(missingFields({ ...person, documenti: " ", nome: "", cognome: "", recapito: "" }), ["documenti", "nome", "cognome", "recapito"]);
});

test("l'anteprima segna i campi mancanti e coincide con la richiesta quando è completa", () => {
  const empty = previewSegments({ ...person, documenti: "", nome: " ", cognome: "", recapito: "" });
  assert.deepEqual(empty.filter((segment) => segment.blank).map((segment) => segment.text), ["Nome", "Cognome", "Email o PEC", "Cosa chiedi"]);
  const full = previewSegments(person);
  assert.equal(full.some((segment) => segment.blank), false);
  assert.equal(full.map((segment) => segment.text).join(""), buildRequestText(person));
});

test("il link email porta solo destinatario e oggetto, mai dati di chi scrive", () => {
  const href = mailtoHref("protocollo@pec.comune.esempio.it");
  assert.equal(href, `mailto:protocollo@pec.comune.esempio.it?subject=${encodeURIComponent(REQUEST_SUBJECT)}`);
  for (const value of [undefined, "", "non-un-indirizzo", "a@b.it?body=ciao", "a@b.it,c@d.it", "a@b.it\nbcc:x@y.it"]) {
    assert.equal(mailtoHref(value), null, String(value));
  }
});

test("ogni procedura ha ente, fonte ufficiale, data e recapiti validi", () => {
  const data = parseProcedures(file);
  assert.equal(data.procedure.length, 33);
  for (const code of ["m_inf", "c_f205", "c_d969", "m_it"]) assert.ok(getProcedure(code), code);
  for (const code of ["c_a345", "c_b519", "c_g942", "c_a271", "c_zzzz"]) assert.equal(getProcedure(code), null, code);
});

test("una procedura senza provenienza o con recapiti rotti blocca il caricamento", () => {
  const broken = (change) => {
    const copy = structuredClone(file);
    change(copy.procedure);
    return () => parseProcedures(copy);
  };
  assert.throws(broken((rows) => rows.push(structuredClone(rows[0]))), /ripetuto/u);
  assert.throws(broken((rows) => { rows[0].fonte = "http://example.org"; }), /fonte/u);
  assert.throws(broken((rows) => { delete rows[0].fonte; }), /fonte/u);
  assert.throws(broken((rows) => { rows[0].ente = " "; }), /ente/u);
  assert.throws(broken((rows) => { rows[0].verificatoIl = "ieri"; }), /verificatoIl/u);
  assert.throws(broken((rows) => { rows[0].codiceIpa = "a/b"; }), /codiceIpa/u);
  assert.throws(broken((rows) => { rows[0].recapiti = [{ tipo: "PEC", valore: "x", ufficio: "URP" }]; }), /recapito/u);
  assert.throws(broken((rows) => { rows[0].recapiti = [{ tipo: "Online", valore: "http://example.org", ufficio: "URP" }]; }), /recapito/u);
  assert.throws(broken((rows) => { rows[0].recapiti = [{ tipo: "Fax", valore: "06", ufficio: "URP" }]; }), /recapito/u);
  assert.throws(broken((rows) => { rows[0].recapiti = []; rows[0].destinatario = null; }), /destinatario/u);
});

test("IndicePA irraggiungibile resta un errore distinto da ente inesistente", async () => {
  const entity = { codiceIpa: "m_inf" };
  assert.deepEqual(await readIpaContacts("m_inf", async () => entity), { status: "ok", entity });
  assert.deepEqual(await readIpaContacts("m_inf", async () => null), { status: "not-found" });
  assert.deepEqual(await readIpaContacts("m_inf", async () => { throw new Error("timeout"); }), { status: "unavailable" });
});

test("l'obbligo si dà per certo solo per le pubbliche amministrazioni", () => {
  assert.equal(obligationCertain("Pubbliche Amministrazioni"), true);
  for (const value of ["Gestori di Pubblici Servizi", "Stazioni Appaltanti", null]) assert.equal(obligationCertain(value), false, String(value));
});
