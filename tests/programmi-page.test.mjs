import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../src/app/programmi/page.tsx", import.meta.url), "utf8");
const navigation = await readFile(new URL("../src/lib/site-navigation.ts", import.meta.url), "utf8");
const discovery = await readFile(new URL("../src/lib/public-discovery.ts", import.meta.url), "utf8");
const llms = await readFile(new URL("../public/llms.txt", import.meta.url), "utf8");

test("programmi 2027 teaser is linked from Institutions and discovery", () => {
  assert.match(page, /ShareFactButton/);
  assert.match(navigation, /href: "\/programmi", label: "Programmi elettorali 2027"/);
  assert.match(discovery, /"\/programmi"/);
  assert.match(llms, /\/programmi/);
});
