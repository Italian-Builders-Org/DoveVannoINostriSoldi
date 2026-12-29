import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { regioni, nazionali, piuRegioni, pnrrSintesi, missioni, misure, amministrazioni, attuatori, maggiori, enteNoto, titoloProgetto, nomeMisura, fineprevista, pagato } = await import("../src/lib/pnrr-sintesi.ts");
const { comuniConNome, nomeComune, PROVINCE } = await import("../src/lib/pnrr-luoghi.ts");
const { pnrrMatchingRows, pnrrProjectMetadata, pnrrPaymentsMetadata } = await import("../src/lib/pnrr-projects-index.ts");
const { selectPnrrProjects } = await import("../src/lib/integrated-public-view.ts");
const { siteFileEntries } = await import("../src/lib/site-data/catalog.ts");

const cents = (value) => { const [euro, parte = ""] = value.split(","); return Number(euro) * 100 + Number(parte.padEnd(2, "0")); };

test("i grafici e la ricerca danno gli stessi numeri", async () => {
  assert.equal(pnrrSintesi.totals.registrations, pnrrProjectMetadata.coverage.projectRows);
  assert.equal(pnrrSintesi.totals.paidCents, pnrrPaymentsMetadata.totals.matchedPaymentPnrrCents);
  for (const mission of missioni) {
    const { paymentSummary, matchedRows } = await selectPnrrProjects({ mission: mission.code, limit: 1 });
    assert.deepEqual([matchedRows, cents(paymentSummary.fundingPnrr), cents(paymentSummary.paymentPnrr)], [mission.registrations, mission.fundingCents, mission.paidCents], mission.name);
  }
});

test("ogni collegamento dei grafici trova i progetti che promette", async () => {
  for (const measure of misure.slice(0, 15)) {
    const rows = await pnrrMatchingRows({ measure: measure.code });
    // Eight rows of the source leave the measure empty and are recovered from the submeasure.
    assert.ok(rows.length > 0 && Math.abs(rows.length - measure.registrations) <= 8, measure.code);
  }
  for (const body of attuatori.slice(0, 15)) assert.equal((await pnrrMatchingRows({ code: body.code })).length, body.registrations, body.name);
  // A Region's link also finds the projects shared with other Regions, which its bar leaves out.
  for (const region of regioni) assert.ok((await pnrrMatchingRows({ region: region.code })).length >= region.registrations, region.name);
  for (const project of maggiori.slice(0, 12)) assert.ok((await pnrrMatchingRows({ cup: project.cup })).length >= 1, project.cup);
});

test("Regioni, progetti in più Regioni e progetti nazionali restano separati", () => {
  assert.equal(regioni.length, 20);
  assert.ok(regioni.every((r) => r.residents > 100_000));
  assert.equal(nazionali.residents, null);
  assert.equal(piuRegioni.residents, null);
  assert.equal(fineprevista().reduce((n, f) => n + f.progetti, 0), pnrrSintesi.totals.registrations - pnrrSintesi.taxCredits.length);
  assert.equal(pagato({ paidCents: 0, withPaymentRow: 0 }), null);
  assert.equal(pagato({ paidCents: 0, withPaymentRow: 1 }), 0);
});

test("i nomi mostrati nei grafici non sono quelli tagliati dalla fonte", () => {
  for (const { name } of [...amministrazioni.slice(0, 12), ...attuatori.slice(0, 15)]) {
    if (name.trim().length >= 38 || /^(?:MIN|PCM|GIUST)\b/u.test(name)) assert.ok(enteNoto(name), name);
  }
  for (const project of maggiori.slice(0, 12)) assert.notEqual(titoloProgetto(project).toUpperCase(), project.title.toUpperCase(), project.title);
  for (const measure of misure.slice(0, 15)) assert.ok(nomeMisura(measure).length <= 45, measure.name);
});

test("un Comune si cerca per nome anche con accenti, nomi doppi e codici vecchi e nuovi", async () => {
  assert.deepEqual(comuniConNome(" matera ").map((c) => c.code), ["077014"]);
  assert.equal(nomeComune("077014"), "Matera");
  assert.deepEqual(comuniConNome("Muggiò").map((c) => c.code), comuniConNome("MUGGIO'").map((c) => c.code));
  assert.deepEqual(comuniConNome("Meda").map((c) => c.provincia), ["Monza e della Brianza", "Milano"]);
  assert.deepEqual(comuniConNome("Montagna sulla Strada del Vino").map((c) => c.code), ["021053"]);
  for (const testo of ["", "Atlantide", "%", "__proto__"]) assert.deepEqual(comuniConNome(testo), []);
  for (const nome of ["Matera", "Meda", "Roma"]) for (const town of comuniConNome(nome)) {
    assert.equal((await pnrrMatchingRows({ territory: town.code })).length, town.registrazioni, town.code);
  }
  assert.ok(PROVINCE.length >= 105 && PROVINCE.every((p) => /^\d{3}$/u.test(p.code) && p.nome));
});

test("sintesi e luoghi si leggono anche dall'MCP", () => {
  const codes = [...siteFileEntries().keys()];
  for (const code of ["pnrr-sintesi", "pnrr-luoghi"]) assert.ok(codes.includes(code), code);
});
