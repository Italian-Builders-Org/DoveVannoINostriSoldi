import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const lib = await import("../src/lib/fondi-manovre.ts");
const raw = readFileSync(new URL("../src/data/generated/fondi-manovre.json", import.meta.url), "utf8");
const clone = () => JSON.parse(raw);
const data = lib.parseFondiManovre(clone());

const rejects = (change, pattern) => {
  const copy = clone();
  change(copy);
  assert.throws(() => lib.parseFondiManovre(copy), (error) => error instanceof lib.FondiManovreError && pattern.test(error.message));
};
const first = (d, lettura) => d.fondi.find((f) => f.lettura === lettura);

test("a fund cannot show a payment that is not certainly its own", () => {
  rejects((d) => { first(d, "capitolo condiviso").pagatoMln = 0; }, /pagato attribuito/u);
  rejects((d) => { first(d, "leggibile").lettura = "capitolo condiviso"; }, /pagato attribuito/u);
  rejects((d) => { first(d, "girato alla Presidenza del Consiglio").pagatoMln = 5; }, /pagato attribuito/u);
  rejects((d) => { first(d, "leggibile").pagatoMln = null; }, /pagato attribuito/u);
  rejects((d) => { first(d, "senza capitolo").legame = "dedotto"; }, /legame/u);
  rejects((d) => { first(d, "leggibile").pagatoMln = first(d, "leggibile").stanziatoMln * 10; }, /conto del capitolo/u);
  rejects((d) => { first(d, "leggibile").capitolo = null; }, /conto del capitolo/u);
  rejects((d) => { first(d, "leggibile").pagatoPresidenzaMln = 1; }, /Presidenza fuori posto/u);
  rejects((d) => { first(d, "senza capitolo").trasferitoPresidenzaMln = 1; }, /Presidenza fuori posto/u);
  rejects((d) => { const row = d.fondi.find((f) => f.pagatoPresidenzaMln > 0); row.impegnatoPresidenzaMln = row.pagatoPresidenzaMln / 2; }, /conto della Presidenza/u);
  rejects((d) => { const row = first(d, "senza capitolo"); row.pagatoMinimoMln = 1; row.pagatoMassimoMln = 2; }, /minimo e massimo fuori posto/u);
  rejects((d) => { d.fondi.find((f) => f.pagatoMassimoMln !== null).pagatoMassimoMln = null; }, /minimo e massimo/u);
});

test("a damaged snapshot is refused", () => {
  rejects((d) => { d.fondi[1] = d.fondi[0]; }, /ripetuto/u);
  rejects((d) => { d.fondi.pop(); }, /righe/u);
  rejects((d) => { d.decreti2025 = []; }, /righe/u);
  rejects((d) => { d.osservato = "2026-99-99"; }, /schema/u);
  rejects((d) => { d.fondi.find((f) => f.fontiEsito.length).fontiEsito[0] = "javascript:alert(1)"; }, /fonte dell'esito/u);
  rejects((d) => { d.fondi.find((f) => f.fontiEsito.length).fontiEsito[0] += " https://example.test/"; }, /fonte dell'esito/u);
  rejects((d) => { d.osservato = "2000-01-01"; }, /schema/u);
  rejects((d) => { delete d.unita; }, /schema/u);
  rejects((d) => { delete d.provenienza; }, /provenienza/u);
  rejects((d) => { d.provenienza.licenza = "CC BY 4.0"; }, /provenienza/u);
  rejects((d) => { d.provenienza.sha256["data/fondi.csv"] = ""; }, /provenienza/u);
  rejects((d) => { first(d, "leggibile").certezzaEsito = "alta"; }, /certezza/u);
  const seguito = (d) => d.decreti2025.find((r) => r.comma === 103);
  rejects((d) => { seguito(d).capitolo = null; }, /importo/u);
  rejects((d) => { seguito(d).previstoEuro = null; }, /importo/u);
  rejects((d) => { seguito(d).inizialeEuro = 0; }, /totali della manovra 2025/u);
  rejects((d) => { seguito(d).giratoPresidenza = true; }, /totali della manovra 2025/u);
  rejects((d) => { d.decreti2025[1] = d.decreti2025[0]; }, /decreto ripetuto/u);
  rejects((d) => { d.decreti2025[0].inElencoFebbraio2026 = "false"; }, /campi mancanti/u);
  rejects((d) => { d.decreti2025.find((r) => r.pagatoEuro > 0).pagatoEuro *= 10; }, /non torna/u);
  rejects((d) => { d.tagli2008.toltoEuro = null; }, /totale dei tagli/u);
  rejects((d) => { d.tagli2008.fondi[0].toltoEuro *= 1000; }, /totale dei tagli/u);
  rejects((d) => { d.tagli2008.fondi[0].id = d.fondi.find((f) => f.manovra === 2020).id; }, /taglio/u);
  rejects((d) => { d.fondi[0].manovra = 2026; }, /manovra/u);
  rejects((d) => { d.fondi[0].prova = ""; }, /campi mancanti/u);
  rejects((d) => { d.fondi[0].norma = "https://example.test/"; }, /campi mancanti/u);
  rejects((d) => { first(d, "da ripartire o tolto").esito = "sprecato"; }, /esito/u);
  rejects((d) => { first(d, "leggibile").stanziatoMln = -1; }, /importo/u);
  rejects((d) => { d.decreti2025.find((r) => r.pagatoEuro > 0).impegnatoEuro += 0.01; }, /non torna/u);
  rejects((d) => { d.decreti2025.find((r) => r.pagatoEuro !== null).legame = "capitolo condiviso"; }, /importi e legame/u);
  rejects((d) => { d.tagli2008.fondi = d.tagli2008.fondi.filter((r) => !r.azzerato); }, /azzerati/u);
});

test("the readings and the shares cover every fund once, as in the research README", () => {
  const readme = readFileSync(new URL("../research/fondi-manovre-2008-2025/README.md", import.meta.url), "utf8");
  const letture = lib.contaLetture(data.fondi);
  assert.equal(letture.reduce((n, r) => n + r.fondi, 0), data.fondi.length);
  for (const { id, fondi } of letture) assert.match(readme, new RegExp(`^\\| ${id[0].toUpperCase()}${id.slice(1)} \\|.*\\| ${fondi} \\|$`, "mu"));
  const periodi = lib.quotePerPeriodo(data.fondi);
  for (const p of periodi) assert.equal(p.quote.reduce((a, n) => a + n, 0), p.fondi);
  lib.QUOTE.forEach((q, i) => {
    const row = periodi.map((p) => p.quote[i]);
    assert.ok(readme.includes(`| ${q} | ${row.join(" | ")} | ${row.reduce((a, n) => a + n, 0)} |`), q);
  });
});

test("a share on the threshold stays in the higher group", () => {
  const at = (pagatoMln) => lib.quota({ pagatoMln, stanziatoMln: 100 });
  assert.deepEqual([100, 90, 89.9, 50, 49.9, 2, 1.9, 0].map(at), ["90% o più", "90% o più", "Dal 50 al 90%", "Dal 50 al 90%", "Dal 2 al 50%", "Dal 2 al 50%", "Meno del 2%", "Meno del 2%"]);
});

test("89.96% is not 90%: the share is computed on the cents, not on rounded millions", () => {
  const row = data.fondi.find((f) => f.id === "2008-2/324-505");
  assert.equal(row.pagatoMln, 1.61953244);
  assert.equal(row.stanziatoMln, 1.800261);
  assert.equal(lib.quota(row), "Dal 50 al 90%");
  // 0.09 / 0.1 is 0.8999999999999999 in floating point, but it is exactly 90%.
  assert.equal(lib.quota({ pagatoMln: 0.09, stanziatoMln: 0.1 }), "90% o più");
  assert.equal(lib.quota({ pagatoMln: 0.89999999, stanziatoMln: 1 }), "Dal 50 al 90%");
});

test("the 2025 totals are the ones read in the accounts", () => {
  const m = lib.manovra2025(data.decreti2025);
  assert.deepEqual({ decreti: m.decreti, previsto: m.previsto }, { decreti: 63, previsto: 3025818400 });
  assert.deepEqual(m.tutti, { fondi: 32, iniziale: 963367000, definitivo: 930392677, impegnato: 902389119.77, pagato: 765999951.55, nonUsato: 28003557.23, fermi: 5 });
  assert.deepEqual([m.presidenza.fondi, m.presidenza.pagato], [9, 37740000]);
  assert.deepEqual([m.inElenco.fondi, m.fuoriElenco.fondi, m.fuoriElenco.fermi], [11, 21, 0]);
  assert.deepEqual(m.fermi.map((r) => r.comma).sort((a, b) => a - b), [118, 241, 315, 346, 894]);
});

test("the browser receives each fund unchanged", () => {
  for (const row of data.fondi) for (const [key, value] of Object.entries(lib.compatto(row))) assert.deepEqual(value, row[key], `${row.id}: ${key}`);
  for (const key of ["prova", "nota", "esito", "fontiEsito", "stanziatoMln", "pagatoMln", "pagatoPresidenzaMln"]) assert.ok(key in lib.compatto(data.fondi[0]), key);
});

test("the 2025 measures split in two groups that add up to the whole", () => {
  const m = lib.manovra2025(data.decreti2025);
  for (const key of ["fondi", "iniziale", "definitivo", "impegnato", "pagato", "nonUsato", "fermi"]) {
    assert.equal(Math.round((m.inElenco[key] + m.fuoriElenco[key]) * 100), Math.round(m.tutti[key] * 100), key);
  }
  assert.equal(m.fermi.length, m.tutti.fermi);
  assert.ok(m.fermi.every((r) => r.pagatoEuro === 0));
});

test("the search finds a comma by number, words without accents and nothing for nonsense", () => {
  const cerca = (q, more = {}) => lib.cercaFondi(data.fondi, { q, manovra: "", lettura: "", ...more });
  assert.ok(cerca("comma 59").length > 0 && cerca("comma 59").every((f) => f.comma === "59"));
  assert.deepEqual(cerca("parita genere").map((f) => f.id), cerca("PARITÀ  genere").map((f) => f.id));
  assert.ok(cerca("parita genere").length > 0);
  assert.equal(cerca("zzzz").length, 0);
  // A phone types the curly apostrophe, and the placeholder suggests commas.
  assert.ok(cerca("dell'infanzia").length > 0);
  assert.equal(cerca("dell’infanzia").length, cerca("dell'infanzia").length);
  assert.deepEqual(cerca("asili, nido").map((f) => f.id), cerca("asili nido").map((f) => f.id));
  assert.equal(cerca("comma 59,").length, cerca("comma 59").length);
  assert.equal(cerca("").length, data.fondi.length);
  assert.ok(cerca("", { manovra: "2008", lettura: "leggibile" }).every((f) => f.manovra === 2008 && f.lettura === "leggibile"));
});
