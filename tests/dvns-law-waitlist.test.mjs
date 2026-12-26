import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { parseWaitlistRequest, WAITLIST_PROFILES, WAITLIST_NOTICE_VERSION } = await import("../src/lib/dvns-law-waitlist.ts");
const { POST } = await import("../src/app/api/dvns-law/lista-attesa/route.ts");

const valid = { email: " Nome@Studio.it ", profile: "studio_legale", interest: " Le versioni ", consent: true, website: "" };
const request = (body, headers = {}) => new Request("https://example.test/api/dvns-law/lista-attesa", {
  method: "POST",
  headers: { "content-type": "application/json", host: "example.test", origin: "https://example.test", ...headers },
  body: JSON.stringify(body),
});

test("the waiting list accepts a valid address, normalised", () => {
  assert.deepEqual(parseWaitlistRequest(valid), { ok: true, entry: { email: "nome@studio.it", profile: "studio_legale", interest: "Le versioni" }, bot: false });
});

test("the waiting list refuses bad addresses, unknown profiles and missing consent", () => {
  for (const email of ["", "nome", "nome@studio", "a b@studio.it", "<x>@studio.it", `${"a".repeat(250)}@studio.it`, null, ["a@b.it"]]) {
    assert.equal(parseWaitlistRequest({ ...valid, email }).ok, false, String(email));
  }
  assert.equal(parseWaitlistRequest({ ...valid, profile: "boh" }).ok, false);
  assert.equal(parseWaitlistRequest({ ...valid, interest: "x".repeat(501) }).ok, false);
  assert.equal(parseWaitlistRequest({ ...valid, interest: "" }).entry.interest, null);
  assert.equal(parseWaitlistRequest({ ...valid, consent: "true" }).ok, false);
  assert.equal(parseWaitlistRequest(null).ok, false);
});

test("form profiles and notice version match what the database accepts", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20261223205402_dvns_law_lista_attesa.sql", import.meta.url), "utf8");
  const allowed = [...sql.match(/profilo in \(([^)]+)\)/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(allowed, WAITLIST_PROFILES.map(([id]) => id));
  assert.match(WAITLIST_NOTICE_VERSION, /^\d{4}-\d{2}-\d{2}$/);
});

test("the endpoint rejects foreign origins and never claims success without a database", async () => {
  delete process.env.DVNS_LAW_DATABASE_URL;
  assert.equal((await POST(request(valid, { origin: "https://altro.test" }))).status, 403);
  assert.equal((await POST(request({ ...valid, consent: false }))).status, 400);
  const logged = [];
  const original = console.error;
  console.error = (...args) => logged.push(args.join(" "));
  try {
    const response = await POST(request(valid));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).ok, false);
  } finally {
    console.error = original;
  }
  assert.doesNotMatch(logged.join(" "), /studio\.it/i);
});
