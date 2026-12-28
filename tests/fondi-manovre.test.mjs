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
});

test("a damaged snapshot is refused", () => {
  rejects((d) => { d.fondi.push(d.fondi[0]); }, /ripetuto/u);
  rejects((d) => { d.fondi[0].manovra = 2026; }, /manovra/u);
  rejects((d) => { d.fondi[0].prova = ""; }, /campi mancanti/u);
  rejects((d) => { d.fondi[0].norma = "https://example.test/"; }, /campi mancanti/u);
  rejects((d) => { first(d, "da ripartire o tolto").esito = "sprecato"; }, /esito/u);
  rejects((d) => { first(d, "leggibile").stanziatoMln = -1; }, /importo/u);
  rejects((d) => { d.decreti2025.find((r) => r.pagatoEuro > 0).impegnatoEuro += 0.01; }, /non torna/u);
  rejects((d) => { d.decreti2025.find((r) => r.pagatoEuro !== null).legame = "capitolo condiviso"; }, /importi e legame/u);
  rejects((d) => { d.tagli2008.fondi.pop(); d.tagli2008.fondi.pop(); }, /azzerati/u);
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
  assert.equal(cerca("").length, data.fondi.length);
  assert.ok(cerca("", { manovra: "2008", lettura: "leggibile" }).every((f) => f.manovra === 2008 && f.lettura === "leggibile"));
});
