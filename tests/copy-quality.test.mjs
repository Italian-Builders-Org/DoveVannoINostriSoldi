import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import test from "node:test";

const root = new URL("..", import.meta.url);
const uiRoots = ["src/app", "src/components"];

async function filesBelow(relativePath) {
  const absolutePath = new URL(`${relativePath}/`, root);
  const entries = await readdir(absolutePath, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const child = join(relativePath, entry.name);
    if (entry.isDirectory()) files.push(...await filesBelow(child));
    if (entry.isFile() && extname(entry.name) === ".tsx") files.push(child);
  }
  return files;
}

test("readme shows current UI screenshots of the main public areas", async () => {
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  assert.match(readme, /https:\/\/www\.dovevannoinostrisoldi\.com/);
  assert.doesNotMatch(readme, /buymeacoffee\.com|Buy me an AI compute|docs\/readme\/brand-mark\.png/);
  for (const file of [
    "home.jpg",
    "territori.jpg",
    "governi.jpg",
    "istruzione.jpg",
    "imprese.jpg",
    "controlli.jpg",
    "dati.jpg",
    "confronto-territori.jpg",
    "debito.jpg",
    "sanita.jpg",
    "mcp.jpg",
  ]) {
    assert.match(readme, new RegExp(`docs/readme/${file}`));
    await readFile(new URL(`../docs/readme/${file}`, import.meta.url));
  }
});

test("project code is dual-licensed AGPL with optional commercial terms", async () => {
  const [license, commercial, readme, contributing, notices, termini, llms] = await Promise.all([
    readFile(new URL("../LICENSE", import.meta.url), "utf8"),
    readFile(new URL("../COMMERCIAL.md", import.meta.url), "utf8"),
    readFile(new URL("../README.md", import.meta.url), "utf8"),
    readFile(new URL("../CONTRIBUTING.md", import.meta.url), "utf8"),
    readFile(new URL("../THIRD_PARTY_NOTICES.md", import.meta.url), "utf8"),
    readFile(new URL("../src/app/termini/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../public/llms.txt", import.meta.url), "utf8"),
  ]);
  assert.match(license, /GNU AFFERO GENERAL PUBLIC LICENSE/);
  assert.match(license, /COMMERCIAL\.md/);
  assert.match(commercial, /licenza commerciale/i);
  assert.match(readme, /COMMERCIAL\.md/);
  assert.match(readme, /Affero GPL/);
  assert.match(contributing, /Affero GPL v3/);
  assert.match(notices, /AGPL-3\.0/);
  assert.match(termini, /Affero/);
  assert.match(llms, /AGPL-3\.0/);
  assert.doesNotMatch(`${readme}\n${termini}\n${llms}\n${notices}`, /licenza MIT|MIT License/i);
});

test("the licence asks for credit and protects the DVNS name without touching the AGPL text", async () => {
  const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const [license, readme, commercial, contributing, termini, footer] = await Promise.all(
    ["LICENSE", "README.md", "COMMERCIAL.md", "CONTRIBUTING.md", "src/app/termini/page.tsx", "src/components/site-footer.tsx"].map(read),
  );
  const start = license.indexOf("                    GNU AFFERO GENERAL PUBLIC LICENSE\n");
  const terms = license.slice(0, start);
  assert.equal(createHash("sha256").update(license.slice(start)).digest("hex"), "0d96a4ff68ad6d4b6f1f30f713b18d5184912ba8dd389f86aa7710db079abcb0", "testo AGPL modificato");
  // Section 7 allows only these kinds of terms: any other restriction could be removed by whoever receives the code.
  assert.match(terms, /section 7/iu);
  for (const letter of ["7(b)", "7(c)", "7(d)", "7(e)"]) assert.ok(terms.includes(letter), `manca ${letter}`);
  const credit = "Basato su DoveVannoINostriSoldi (DVNS)";
  for (const [name, text] of Object.entries({ license: terms, readme, commercial, termini })) assert.ok(text.replace(/\s+/gu, " ").includes(credit), `${name}: dicitura assente`);
  assert.match(contributing, /sezione 7/u);
  // The credit must be kept in the legal notices of the interface: the site has to show its own.
  assert.equal(footer.match(/<LegalNotice \/>/gu)?.length, 2, "note legali assenti da un piè di pagina");
  assert.match(footer, /senza garanzia/u);
  assert.match(footer, /REPO_URL\}\/blob\/main\/LICENSE/u);
});

test("public copy avoids old branding, dash separators and known filler phrases", async () => {
  const files = ["README.md", ...(await Promise.all(uiRoots.map(filesBelow))).flat()];
  const forbidden = [
    /Trasparenza ?Italia/i,
    /trasparenzaitalia/i,
    /—|–/,
    /Sei numeri, sei significati diversi/i,
    /La dashboard principale resta valida/i,
    /\b85,4%\b/,
    /\b(?:129|142|155|165|195|200)x differenza\b/i,
    /muro (?:dei|del) 39[.\s]?900/i,
    /potenzialmente frazionati/i,
    /cimitero dei progetti/i,
    /Spesa vera/i,
    /Quanto pagano i Comuni/i,
    /Quanto paga il tuo territorio/i,
  ];

  for (const file of files) {
    const content = await readFile(new URL(file, root), "utf8");
    for (const pattern of forbidden) {
      assert.doesNotMatch(content, pattern, `${file} contiene ${pattern}`);
    }
  }
});
