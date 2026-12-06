import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { WORK_DEATHS } from "../src/lib/ex-ilva-work-deaths.ts";

const host = (url) => new URL(url).hostname.split(".").slice(-2).join(".");

test("every case has a public act or two independent publishers", () => {
  for (const item of WORK_DEATHS) {
    const acts = item.sources.filter((s) => s.act);
    const publishers = new Set(item.sources.map((s) => s.publisher));
    assert.ok(acts.length > 0 || publishers.size >= 2, `${item.date}: fonti insufficienti`);
    assert.ok(item.sources.every((s) => new URL(s.url).protocol === "https:"), item.date);
    if (!acts.length) assert.ok(new Set(item.sources.map((s) => host(s.url))).size >= 2, `${item.date}: stesso sito`);
  }
});

test("cases are in order of time and agree with their date", () => {
  let previous = 0;
  for (const item of WORK_DEATHS) {
    assert.ok(item.year >= previous, item.date);
    previous = item.year;
    assert.ok(item.date.includes(String(item.year)), item.date);
  }
});

test("nobody is named and no age is given", () => {
  // Ages differ between sources and the names add nothing the list needs.
  for (const item of WORK_DEATHS) {
    const text = `${item.place} ${item.how}`;
    assert.doesNotMatch(text, /\b\d{2} anni\b|\bdi nome\b|\bsi chiamava\b/u, item.date);
    const words = text.split(/\s+/u).slice(1);
    const pairs = words.filter((word, i) => /^[A-Z][a-zà-ù]+$/u.test(word) && /^[A-Z][a-zà-ù]+$/u.test(words[i + 1] ?? ""));
    assert.deepEqual(pairs, [], item.date);
  }
});

test("the list carries no yearly count", () => {
  const source = readFileSync(new URL("../src/app/studi/ex-ilva/plant-deaths.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /WORK_DEATHS\.length|cases\.length\}/u);
});
