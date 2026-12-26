import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  validateIstatPensionsSnapshot,
  validateIstatPensionsSnapshotFast,
} = await import("../src/lib/data/istat-pensions-contract.ts");
const {
  cameraAttiVotiSnapshotSchema,
  parseCameraAttiVotiSnapshot,
} = await import("../src/lib/data/camera-atti-voti-contract.ts");
const {
  senatoAttiVotiSnapshotSchema,
  parseSenatoAttiVotiSnapshot,
} = await import("../src/lib/data/senato-atti-voti-contract.ts");
const { queryPublicDataset } = await import("../src/lib/mcp/datasets.ts");

test("istat-pensions fast validator matches Zod schema output identically and rejects identical mutations", () => {
  const raw = JSON.parse(fs.readFileSync("src/data/generated/istat-pensions-2012-2022.data.json", "utf8"));
  const fastOut = validateIstatPensionsSnapshotFast(raw);
  const zodOut = validateIstatPensionsSnapshot(raw);
  assert.equal(JSON.stringify(fastOut), JSON.stringify(zodOut));

  const mutations = [
    (d) => { d.extraKey = true; },
    (d) => { d.period.to = 2023; },
    (d) => { d.territories[0].kind = "comune"; },
    (d) => { d.pensionBenefits.observations[0].year = 2011; },
    (d) => { d.pensionBenefits.observations[0].pensionType = "INVALID"; },
    (d) => { d.pensioners.observations[0].pensionType = "SURV"; },
  ];
  for (const [idx, mutate] of mutations.entries()) {
    const copy = structuredClone(raw);
    mutate(copy);
    assert.throws(() => validateIstatPensionsSnapshot(copy), undefined, `zod mutation ${idx}`);
    assert.throws(() => validateIstatPensionsSnapshotFast(copy), undefined, `fast mutation ${idx}`);
  }
});

test("Camera and Senato atti-voti parsers match full Zod schema byte-for-byte and reject identical mutations", () => {
  const camRaw = JSON.parse(fs.readFileSync("src/data/generated/camera-atti-voti-xix.json", "utf8"));
  const camFast = parseCameraAttiVotiSnapshot(camRaw);
  const camZod = cameraAttiVotiSnapshotSchema.parse(camRaw);
  assert.equal(JSON.stringify(camFast), JSON.stringify(camZod));

  const camMutations = [
    (d) => { d.extraTop = 1; },
    (d) => { d.finalVotes[0].votes["not-digits"] = "F"; },
    (d) => { d.finalVotes[0].votes[Object.keys(d.finalVotes[0].votes)[0]] = "X"; },
    (d) => { d.finalVotes[0].favorevoli += 1; },
    (d) => { d.acts[0].uri = "https://bad..host:99999/x"; },
  ];
  for (const [idx, mutate] of camMutations.entries()) {
    const copy = structuredClone(camRaw);
    mutate(copy);
    assert.throws(() => cameraAttiVotiSnapshotSchema.parse(copy), undefined, `cam zod ${idx}`);
    assert.throws(() => parseCameraAttiVotiSnapshot(copy), undefined, `cam fast ${idx}`);
  }

  const senRaw = JSON.parse(fs.readFileSync("src/data/generated/senato-atti-voti-xix.json", "utf8"));
  const senFast = parseSenatoAttiVotiSnapshot(senRaw);
  const senZod = senatoAttiVotiSnapshotSchema.parse(senRaw);
  assert.equal(JSON.stringify(senFast), JSON.stringify(senZod));

  const senMutations = [
    (d) => { d.extraTop = 1; },
    (d) => { d.finalVotes[0].votes["bad_id"] = "F"; },
    (d) => { d.finalVotes[0].votes[Object.keys(d.finalVotes[0].votes)[0]] = "Z"; },
    (d) => { d.finalVotes[0].votanti += 1; },
    (d) => { d.acts[0].officialPage = "not a url"; },
  ];
  for (const [idx, mutate] of senMutations.entries()) {
    const copy = structuredClone(senRaw);
    mutate(copy);
    assert.throws(() => senatoAttiVotiSnapshotSchema.parse(copy), undefined, `sen zod ${idx}`);
    assert.throws(() => parseSenatoAttiVotiSnapshot(copy), undefined, `sen fast ${idx}`);
  }
});

test("MCP dataset cache keys do not collide on NUL-containing user inputs", async () => {
  // Under `${year}\0${code}\0${query}\0${region}`, (query="roma", region="Lazio") and
  // (query="roma\0Lazio", region=undefined) both serialized to "2025\0\0roma\0Lazio".
  const valid = await queryPublicDataset({ dataset: "siope_comuni", year: 2025, query: "roma", region: "Lazio" });
  assert.ok(valid.municipalities.length > 0);
  const forged = await queryPublicDataset({ dataset: "siope_comuni", year: 2025, query: "roma\u0000Lazio" });
  assert.equal(forged.filters.region, null);
  assert.equal(forged.filters.query, "roma\u0000Lazio");
  assert.equal(forged.municipalities.length, 0);

  // Same check for mef_irpef_comunale where (query="roma", limit=5) vs NUL-injected query must not collide.
  const irpefValid = await queryPublicDataset({ dataset: "mef_irpef_comunale", query: "roma", limit: 5 });
  assert.ok(irpefValid.data.length > 0);
  const irpefForged = await queryPublicDataset({ dataset: "mef_irpef_comunale", query: "roma\u0000\u00005" });
  assert.equal(irpefForged.data.length, 0);
});

test("RealEstateMap populates native datalist options before the user starts typing", () => {
  const source = fs.readFileSync("src/components/real-estate-map.tsx", "utf8");
  assert.match(source, /<datalist id="patrimonio-comuni">/);
  assert.doesNotMatch(source, /if\s*\(!q\)\s*return\s*\[\s*\];/);
  assert.match(source, /if\s*\(!q\)\s*return\s*searchOptions\.slice\(0,\s*MAX_DATALIST_OPTIONS\)/);
});
