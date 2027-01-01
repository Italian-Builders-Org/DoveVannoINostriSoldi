import assert from "node:assert/strict";
import { existsSync, globSync, readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";
import { fill, normalize, Translator } from "../src/lib/i18n/text.ts";
import { DICTIONARY_VERSION } from "../src/lib/i18n/manifest.ts";
import { dictionaryName, ENGLISH_PAGES, englishPage, hasEnglish } from "../src/lib/i18n/pages.ts";
import { italianPlaces, italianQuery, italianStems } from "../src/lib/i18n/search.ts";

const { TRANSLATED_ATTRIBUTES } = await import("../src/lib/i18n/dom.ts");

const english = (text) => { const { key, values } = normalize(text); return fill(key, values); };

test("figures keep their value when they change format", () => {
  for (const [italian, expected] of [
    ["1.234,5", "1,234.5"], ["12.345.678", "12,345,678"], ["0,7%", "0.7%"], ["2026", "2026"],
    ["1.234,56 €", "€1,234.56"], ["−3,2 mld €", "−€3.2bn"], ["€ 1.200", "€1,200"], ["-1.250 euro", "-€1,250"],
    ["141,5 miliardi di euro", "€141.5 billion"], ["2 milioni", "2 million"], ["1,5 mln €", "€1.5m"], ["12\u00a0miliardi", "12 billion"],
    ["1° gennaio 2026", "1 January 2026"], ["30 dic 2026", "30 Dec 2026"], ["dicembre 2025", "December 2025"], ["2019-2026", "2019-2026"],
  ]) assert.equal(english(italian), expected, italian);
});

test("codes, laws and dates in digits are not read as amounts", () => {
  for (const text of ["D.Lgs. 36/2023", "M2C1I1.1", "29/12/2026", "CO2", "v1.3", "A22", "2026-12-29", "08:30"]) assert.equal(english(text), text);
});

test("one entry covers the same sentence with other figures and names", () => {
  const translator = new Translator();
  translator.add({
    "Nel {0} lo Stato ha speso {1}": "In {0} the State spent {1}",
    "Spesa di {a} nel {0}": "Spending of {a} in {0}",
    "Totale: {0} su {1}": "Total: {0} out of {1}",
    "Lombardia": "Lombardy",
    "Nessun risultato per “{a}”.": "No results for “{a}”.",
  });
  assert.equal(translator.translate("Nessun risultato per “affitti case”."), "No results for “affitti case”.", "a word typed by the reader");
  assert.equal(translator.translate("Nel 2024 lo Stato ha speso 1,2 miliardi di euro"), "In 2024 the State spent €1.2 billion");
  assert.equal(translator.translate("Spesa di Lombardia nel 2025"), "Spending of Lombardy in 2025");
  assert.equal(translator.translate("Spesa di Ala di Stura nel 2025"), "Spending of Ala di Stura in 2025");
  assert.equal(translator.translate("Spesa di Marche, Lombardia e Lazio nel 2025"), "Spending of Marche, Lombardy and Lazio in 2025");
  assert.equal(translator.translate("Spesa di Rossi e Figli nel 2025"), "Spending of Rossi e Figli in 2025", "the name of a firm is not a list");
  assert.equal(translator.translate(" Totale: 1.000 su 2.500 "), " Total: 1,000 out of 2,500 ");
  assert.equal(translator.translate("Spesa di tutti gli enti locali nel 2025"), null, "a wildcard covers a name, never half a sentence");
  assert.equal(translator.translate("Una frase nuova con 1.000 euro"), null, "an unknown sentence stays Italian, figures included");
});

const tags = (text) => (text.match(/<\/?\d+\/?>/g) ?? []).join("");
const holes = (text) => (text.match(/\{(?:\d+|[a-z])\}/g) ?? []).sort().join("");

test("every entry keeps the figures and the markup of the Italian sentence", () => {
  const hash = createHash("sha256");
  for (const file of readdirSync("public/i18n/en").sort()) {
    const text = readFileSync(`public/i18n/en/${file}`, "utf8");
    for (const [key, value] of Object.entries(JSON.parse(text))) {
      assert.equal(tags(value), tags(key), `${file}: ${key}`);
      assert.equal(holes(value), holes(key), `${file}: ${key}`);
      assert.ok(value.trim(), `${file}: ${key}`);
    }
    hash.update(file).update(text);
  }
  // A changed dictionary with the old version would stay in browsers' caches for a year.
  assert.equal(DICTIONARY_VERSION, hash.digest("hex").slice(0, 12), "run node scripts/i18n/version.mjs");
});

test("every page declared in English exists and has its dictionary", () => {
  for (const page of ENGLISH_PAGES) {
    const file = page === "/" ? "src/app/page.tsx" : `src/app${page}/page.tsx`;
    assert.ok(existsSync(file) || page === "/studi/2026-08", page);
    const name = dictionaryName(page);
    const dictionary = JSON.parse(readFileSync(`public/i18n/en/${name}.json`, "utf8"));
    assert.ok(Object.keys(dictionary).length > 0, `${page}: empty dictionary`);
  }
});

test("a page with a variable address shares one dictionary across all its addresses", () => {
  for (const path of ["/enti/c_a944/accesso-civico", "/enti/m_it/accesso-civico/"]) {
    assert.equal(englishPage(path), "/enti/[codice]/accesso-civico", path);
    assert.equal(dictionaryName(englishPage(path)), "enti--accesso-civico", path);
  }
  for (const path of ["/enti/c_a944", "/enti/accesso-civico", "/enti/c_a944/accesso-civico/altro", "/enti/a/b/accesso-civico"]) {
    assert.equal(hasEnglish(path), false, path);
  }
  assert.equal(dictionaryName("/"), "home");
  assert.equal(dictionaryName("/spese/sanita"), "spese--sanita");
});

test("who a verified request is addressed to is readable in English", () => {
  const translator = new Translator();
  for (const name of ["common", "enti--accesso-civico"]) translator.add(JSON.parse(readFileSync(`public/i18n/en/${name}.json`, "utf8")));
  for (const { destinatario } of JSON.parse(readFileSync("src/data/generated/accesso-civico-procedure.json", "utf8")).procedure) {
    if (destinatario) assert.ok(translator.translate(`A: ${destinatario}`), destinatario);
  }
});

test("the search box looks up English words in the Italian index and leaves names alone", () => {
  assert.equal(italianQuery("Train delays"), "treni ritardi");
  assert.equal(italianQuery("the municipality of Cuneo"), "comune Cuneo");
  // «sanità» alone gives the towns of the Sannio first, «servizio sanitario» the page.
  assert.equal(italianQuery("healthcare"), "servizio sanitario");
  assert.equal(italianQuery("public health spending"), "servizio sanitario");
  assert.equal(italianQuery("health Lombardy"), "sanità lombardia");
  assert.equal(italianQuery("sanità"), "sanità");
  assert.equal(italianQuery("budget law 2027"), "manovra 2027");
  assert.equal(italianQuery("budget"), "manovra");
  assert.equal(italianPlaces("Municipality of Rome"), "comune di roma");
  assert.equal(italianPlaces("land"), "land", "the start of Landriano, not the soil");
  assert.equal(italianStems("loan"), "prestit");
  assert.equal(italianStems("Meloni"), "Meloni");
  assert.equal(italianQuery("constructor"), "constructor");
});

test("a style tied to a translated label also knows its English text", () => {
  const translator = new Translator();
  for (const file of readdirSync("public/i18n/en")) translator.add(JSON.parse(readFileSync(`public/i18n/en/${file}`, "utf8")));
  const attributes = TRANSLATED_ATTRIBUTES.join("|");
  for (const file of globSync("src/**/*.css")) {
    for (const [rule, , label] of readFileSync(file, "utf8").matchAll(new RegExp(`\\[(${attributes})[~|^$*]?="([^"]+)"\\][^{,]*`, "gu"))) {
      const english = translator.translate(label);
      const selector = readFileSync(file, "utf8").split("\n").find((line) => line.includes(rule.split("]")[0]));
      assert.ok(english === null || english === label || selector.includes(`"${english}"`), `${file}: ${label} is «${english}» in English`);
    }
  }
});
