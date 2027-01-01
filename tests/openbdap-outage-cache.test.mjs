process.env.DVNS_SOURCE_FETCH_USE_GLOBAL = "1";

import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { fetchOfficialSource } = await import("../src/lib/data/source-fetch.ts");
const URL_OPENBDAP = "https://bdap-opendata.rgs.mef.gov.it/SpodCkanApi/api/3/action/package_search?q=x";
const html = () => new Response("<html>manutenzione</html>", { status: 200, headers: { "content-type": "text/html" } });
const json = () => Response.json({ success: true });

async function read(answers) {
  const original = globalThis.fetch;
  const lifetimes = [];
  globalThis.fetch = async (_url, init) => {
    lifetimes.push(init.next.revalidate);
    return answers[Math.min(lifetimes.length, answers.length) - 1]();
  };
  try {
    return { response: await fetchOfficialSource("openbdap", URL_OPENBDAP, { kind: "discovery" }), lifetimes };
  } finally {
    globalThis.fetch = original;
  }
}

// A maintenance page is a 200, so the data cache would keep it as long as real data and hide the recovery for hours.
test("a cached maintenance page is asked again with a short lifetime", async () => {
  const outage = await read([html]);
  assert.equal(outage.lifetimes.length, 2);
  assert.ok(outage.lifetimes[0] > 3_600 && outage.lifetimes[1] <= 300);
  assert.match(await outage.response.text(), /manutenzione/u);

  const recovered = await read([html, json]);
  assert.deepEqual(await recovered.response.json(), { success: true });
});

test("a valid answer is read once with its normal lifetime", async () => {
  assert.equal((await read([json])).lifetimes.length, 1);
});
