import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const lib = await import("../src/lib/leggi-di-bilancio.ts");
const raw = readFileSync(new URL("../src/data/generated/leggi-di-bilancio.json", import.meta.url), "utf8");
const clone = () => JSON.parse(raw);
const data = lib.parseLeggiDiBilancio(clone());

const rejects = (change, pattern) => {
  const copy = clone();
  change(copy);
  assert.throws(() => lib.parseLeggiDiBilancio(copy), (error) => error instanceof lib.LeggiDiBilancioError && pattern.test(error.message));
};

test("a snapshot whose rows and totals disagree is refused", () => {
  rejects((d) => { d.leggi.pop(); }, /invece di dieci/u);
  rejects((d) => { d.leggi[3].anno = 2031; }, /fuori ordine/u);
  // One recall lost or repeated: the ranking no longer adds up.
  rejects((d) => { d.richiami.splice(d.richiami.findIndex((r) => r.bersagli.some(([a, c]) => r.verso === 2015 && a === "1" && c === "200")), 1); }, /comma 2015\.1\.200/u);
  rejects((d) => { d.richiami.push(d.richiami[0]); }, /ripetuto/u);
  rejects((d) => { d.bersagli.pop(); }, /incompleto/u);
  rejects((d) => { d.richiami[0].verso = d.richiami[0].da; }, /impossibile/u);
  rejects((d) => { d.richiami[0].comma = 5000; }, /inesistente/u);
  rejects((d) => { d.richiami[0].azioni = ["cancella"]; }, /azioni/u);
});

test("the map gives back every recall, in the cell of its two laws", () => {
  const map = lib.datiMatrice(data);
  assert.equal(Object.values(map.celle).reduce((n, rows) => n + rows.length, 0), data.richiami.length);
  for (const law of lib.righeLeggi(data)) {
    const cells = Object.entries(map.celle).filter(([key]) => key.startsWith(`${law.anno}-`));
    assert.equal(new Set(cells.flatMap(([, rows]) => rows.map(([art, comma]) => `${art}.${comma}`))).size, law.richiamanti);
    assert.equal(cells.length, law.leggiRichiamate);
    assert.equal(map.celle[lib.cella(law.anno, law.anno - 1)].length, law.versoPrecedente);
  }
  const years = new Set(map.leggi.map((l) => l.anno));
  for (const r of data.richiami) assert.ok(years.has(r.verso) && years.has(r.da));
});

test("a long list of commi is written short and loses none", () => {
  assert.equal(lib.elencoCommi([["1", "11"], ["1", "12"], ["1", "13"], ["1", "29"], ["2", "197"]]), "11-13, 29; art. 2: 197");
  assert.equal(lib.elencoCommi([["1", "128"], ["1", "129"]]), "128, 129");
  assert.equal(lib.elencoCommi([["1", "177"], ["1", "178"], ["1", "178-bis"], ["1", "179"]]), "177, 178, 178-bis, 179");
  assert.equal(lib.elencoCommi([]), "");
});

test("every recurring comma of article 1 has a title, and no title is left over", () => {
  const ids = data.bersagli.filter((b) => b.misura).map((b) => lib.commaId(b.anno, b.art, b.comma));
  assert.deepEqual(Object.keys(lib.TITOLI).sort(), ids.sort());
});

test("every step of a story is a comma that recalls that measure", () => {
  // A wrong comma number in the editorial text would send the reader to another rule.
  for (const story of lib.STORIE) {
    const [verso, art, comma] = story.bersaglio;
    for (const step of story.tappe) {
      const recall = data.richiami.find((r) => r.da === step.anno && r.art === 1 && r.comma === step.comma && r.verso === verso);
      assert.ok(recall, `${story.id}: il comma ${step.comma} del ${step.anno} non richiama la legge ${verso}`);
      // Law 2025 rewrites article 5 in a list of changes that names the comma inside its letters.
      if (story.id !== "rivalutazione" || step.anno !== 2025) {
        assert.ok(recall.bersagli.some(([a, c]) => a === art && c === comma), `${story.id}: ${step.anno}`);
      }
    }
  }
});

test("Normattiva addresses tell the published text from the one in force", () => {
  const law = { legge: "190/2014", data: "2014-12-23" };
  assert.equal(lib.normattiva(law, 1, true), "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:2014-12-23;190@originale~art1");
  assert.equal(lib.normattiva(law, "5-bis", false), "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:2014-12-23;190~art5bis");
});
