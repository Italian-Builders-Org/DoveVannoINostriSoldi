import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { publicPageMetadata } = await import("../src/lib/page-metadata.ts");
const { buildShareFactCardPath, buildShareFactMessage } = await import("../src/lib/share-fact-card.ts");
const { STUDY_FACTS, buildHomeFacts } = await import("../src/lib/home-facts.ts");
const { eurostatCofogData, queryEurostatCofog } = await import("../src/lib/eurostat-cofog-snapshot.ts");

const year = eurostatCofogData.period.to;
const billions = (code) => queryEurostatCofog({ geo: "IT", year, function: code }).observations[0].amountCents / 1e11;

test("the comparisons written on the cards hold for the published data", () => {
  const health = 131.55822 / billions("GF07");
  assert.ok(health > 0.88 && health < 1, "«quasi quanto un anno di sanità» non regge più");
  const facts = Object.fromEntries(buildHomeFacts().map((fact) => [fact.id, fact]));
  assert.deepEqual(facts["superbonus-sanita"].visual.bars.map((bar) => [bar.amount, bar.width]), [["132 mld €", 90], ["146 mld €", 100]]);
});

const json = async (path) => JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
const millions = (value) => `${(value / 1e6).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mln €`;

test("the study cards match the figures of their study", async () => {
  const find = (data, name) => data.comuni.find((row) => row.name === name);
  const newYear = await json("src/data/generated/capodanno-piazza-2025.json");
  const [olbia, napoli] = [find(newYear, "Olbia"), find(newYear, "Napoli")];
  assert.equal(STUDY_FACTS.capodanno.value, millions(Number(olbia.total)));
  const widths = (fact) => fact.visual.bars.map((bar) => bar.width);
  assert.equal(STUDY_FACTS.capodanno.visual.bars[1].amount, millions(Number(napoli.total)));
  assert.deepEqual(widths(STUDY_FACTS.capodanno), [100, Math.round((napoli.total / olbia.total) * 100)]);
  const times = napoli.population / olbia.population;
  assert.ok(times > 14.5 && times < 15, "«quasi 15 volte» non regge più");

  const lights = await json("src/content/studies/luminarie-natale-2025.json");
  const [salerno, roma] = [find(lights, "Salerno"), find(lights, "Roma")];
  assert.equal(STUDY_FACTS.luminarie.value, millions(Number(salerno.total)));
  const ratio = Number(salerno.total) / Number(roma.total);
  assert.ok(ratio > 9 && ratio < 10, "«più di 9 volte» non regge più");
  assert.equal(STUDY_FACTS.luminarie.visual.bars[1].amount, `${Math.round(Number(roma.total) / 1000)} mila €`);
  assert.deepEqual(widths(STUDY_FACTS.luminarie), [100, Math.round(100 / ratio)]);
  assert.deepEqual([Math.round(roma.population / 1e5), Math.round(salerno.population / 1e3)], [27, 126]);

  const sisma = await json("src/data/generated/sisma-2016-centro-italia.json");
  assert.equal(STUDY_FACTS.sismaOpere.visual.bars[0].amount, String(sisma.pubblicaMacrofasi.conclusi.interventi));
  assert.equal(STUDY_FACTS.sismaOpere.visual.bars[1].amount, sisma.tracciabilita.opere.toLocaleString("it-IT", { useGrouping: "always" }));
  assert.deepEqual(widths(STUDY_FACTS.sismaOpere), [Math.round((684 / 3_667) * 100), 100]);
  assert.ok(!STUDY_FACTS.sismaOpere.detail);

  const { headline, pipeline } = await json("src/content/studies/childcare.json");
  const projects = pipeline.reduce((sum, row) => sum + row.projects, 0);
  const share = (part, whole) => Math.round((part / whole) * 10);
  assert.equal(STUDY_FACTS.nidi.value, `${headline.concluded} su ${projects.toLocaleString("it-IT", { useGrouping: "always" })}`);
  assert.equal(share(headline.concluded, projects), 1);
  assert.equal(share(pipeline.find((row) => row.maturity === "Collaudo non concluso").projects, projects), 4);

  const camera = (await json("src/content/studies/camera-presenze.json")).headline;
  assert.equal(STUDY_FACTS.camera.value, `${camera.votesBelow50} su ${camera.rows}`);
  assert.ok(camera.votesBelow50 / camera.rows > 0.22 && camera.votesBelow50 / camera.rows < 0.25, "«quasi 1 su 4» non regge più");
  assert.ok(STUDY_FACTS.camera.detail.startsWith(`${camera.votesBelow50 - camera.presenceBelow50} di loro`));

  const { totali } = await json("src/data/generated/partecipate-studio.json");
  const count = (value) => value.toLocaleString("it-IT", { useGrouping: "always" });
  assert.equal(STUDY_FACTS.consulenze.value, `${count(totali.diretti.n)} su ${count(totali.n)}`);
  assert.equal(Math.floor((totali.diretti.n / totali.n) * 10), 8);
  assert.ok(STUDY_FACTS.consulenze.detail.includes(`${Math.round(totali.diretti.eur / 1e6)} milioni`));

  // These studies live outside the repository: the receipt pins the version the card was
  // checked against. After a refresh, read the new figures on the page, then update both.
  assert.equal((await json("src/data/generated/studentati-pnrr.receipt.json")).sourceSha256,
    "ceabffe1c29741d4bcb7b8988cd0aada62168a7fd77f1177f4775d0f21964d94", "ricontrolla la card degli studentati");
  assert.equal((await json("src/data/generated/comuni-dissesto.receipt.json")).sourceSha256,
    "460bd9151537c26dc8167323b8e2f9676055c0a6da1b8fdad886ced4ba192394", "ricontrolla la card dei dissesti");
  for (const [study, sha256] of [
    ["comuni-consumo-suolo", "937d3d505df1d37eed7936280dacc03405970c6d716b7b0f5d9c993cd6a3e4a4"],
    ["appalti-senza-gara", "033eb9333e7e7df421484390de4ff2975dedf9967d077444e9019e6627ec79c4"],
    ["per-mille", "517342979347d223823d2e9d2d3172fad063dac7b326a68739d4c23222a2c3db"],
    ["superbonus", "ee47ad6bffee7105026bba7754d2033a14bce70ac5258e3160ad91869821d63c"],
    ["tax-credit-natale", "2b8a345f5130a90b5d60ac3302c115fbbc154a914c40e5906c193ef93805e52a"],
  ]) {
    assert.equal((await json(`src/data/generated/${study}.receipt.json`)).sourceSha256, sha256, `ricontrolla la card di ${study}`);
  }
});

test("every card has a source and a share image and message within the limits", () => {
  const facts = buildHomeFacts();
  assert.equal(facts.length, 16);
  assert.equal(new Set(facts.map((fact) => fact.id)).size, facts.length);
  for (const fact of facts) {
    assert.match(fact.sourceHref, /^https:\/\//);
    assert.ok(fact.source.length > 0);
    // Throws when a field is longer than the share image accepts.
    assert.match(buildShareFactCardPath(fact), /^\/api\/share\/card\?/);
    const message = buildShareFactMessage(fact);
    assert.ok(message.includes(fact.value) && message.endsWith(fact.path));
    assert.ok(message.length <= 280, `${fact.id}: ${message.length} caratteri, troppi per un post su X`);
  }
});

test("a page with its own preview shows it on every network, not the default logo", async () => {
  for (const [file, image] of [
    ["comuni/mappa", "mappa-dei-comuni"], ["comuni/dissesto", "comuni-dissesto"], ["politici", "mappa-politica"],
    ["comuni/riscossione", "comuni-riscossione"], ["comuni/consumo-suolo", "comuni-consumo-suolo"], ["appalti/senza-gara", "appalti-senza-gara"], ["imprese/aiuti-di-stato", "aiuti-di-stato"], ["studi/leggi-di-bilancio", "leggi-di-bilancio"], ["studi/spesa-informatica", "spesa-informatica"], ["studi/deficit-e-prestiti", "deficit-e-prestiti"], ["tribunali", "tribunali"], ["unione-europea", "unione-europea"], ["comuni/anagrafe", "comuni-anagrafe"], ["debito/enti-territoriali", "debito-enti-territoriali"], ["simulatori/come-si-potevano-spendere", "simulatore-spesa"],
  ]) {
    const source = await readFile(new URL(`../src/app/${file}/page.tsx`, import.meta.url), "utf8");
    assert.ok(source.includes(`image: "/og/${image}.jpg"`), file);
    const { size } = await stat(new URL(`../public/og/${image}.jpg`, import.meta.url));
    // WhatsApp drops previews heavier than about 300 KB.
    assert.ok(size > 10_000 && size < 300_000, `${image}: ${size} byte`);
  }
  const metadata = publicPageMetadata({ path: "/politici", title: "x", image: "/og/mappa-politica.jpg" });
  assert.equal(metadata.openGraph.images[0].url, "/og/mappa-politica.jpg");
  // The root layout sets twitter:image to the logo for every page.
  assert.match(metadata.other["twitter:image"], /^https:\/\/.+\/og\/mappa-politica\.jpg$/);
});
