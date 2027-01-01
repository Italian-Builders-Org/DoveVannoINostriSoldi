// Lists the sentences a page would leave in Italian for an English reader, as dictionary keys.
// It uses the site's own code, so a key can be copied as it is into public/i18n/en/<page>.json.
// Names of people, places and companies are listed too: they need no entry.
//   node --experimental-strip-types scripts/i18n/missing.mjs /debito /pnrr   (site running, DVNS_BASE_URL)
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { englishPage } from "../../src/lib/i18n/pages.ts";
import { hasWords, normalize, Translator } from "../../src/lib/i18n/text.ts";
import { defaultBaseUrl, launchBrowser } from "../browser/harness.mjs";

const base = defaultBaseUrl();
const folder = new URL("../../public/i18n/en/", import.meta.url);

/** Every sentence of the page with its pieces, read in Italian by the engine that translates it. */
const collector = `
  import { eachUnit, TRANSLATED_ATTRIBUTES } from "./src/lib/i18n/dom.ts";
  window.sentences = () => {
    const found = [];
    const read = (node) => node.nodeValue ?? "";
    eachUnit(document.body, read, ({ key, segments }) =>
      found.push({ key, pieces: segments.map(({ nodes }) => nodes.map(read).join("")) }));
    for (const name of TRANSLATED_ATTRIBUTES) for (const element of document.querySelectorAll("[" + name + "]")) {
      if (!element.closest("[translate=no],[data-italian]")) found.push({ text: element.getAttribute(name) });
    }
    found.push({ text: document.title });
    return found;
  };`;

export async function collectorSource() {
  const { outputFiles } = await build({
    stdin: { contents: collector, resolveDir: process.cwd(), loader: "ts" }, bundle: true, format: "iife", write: false,
  });
  return outputFiles[0].text;
}

/** The keys without an entry. A sentence made only of known pieces is covered. */
export function uncovered(sentences, translator) {
  const missing = new Set();
  for (const { key, pieces, text } of sentences) {
    const whole = key ?? normalize(text).key.trim();
    if (!hasWords(whole) || translator.lookup(whole) !== null) continue;
    if (pieces?.every((piece) => !hasWords(piece) || translator.translate(piece) !== null)) continue;
    missing.add(whole);
  }
  return [...missing];
}

export function pageTranslator(address) {
  const translator = new Translator();
  const path = englishPage(address) ?? address;
  for (const group of ["common", path === "/" ? "home" : path.slice(1).replaceAll("/", "--"), "rest"]) {
    const file = new URL(`${group}.json`, folder);
    if (fs.existsSync(file)) translator.add(JSON.parse(fs.readFileSync(file, "utf8")));
  }
  return translator;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const source = await collectorSource();
  const browser = await launchBrowser();
  for (const path of process.argv.slice(2)) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(new URL(path, base).href, { waitUntil: "load" });
    await page.evaluate(source);
    const missing = uncovered(await page.evaluate(() => window.sentences()), pageTranslator(path));
    console.log(`# ${path}: ${missing.length}`);
    for (const key of missing) console.log(JSON.stringify(key));
    await page.close();
  }
  await browser.close();
}
