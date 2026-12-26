import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const contract = await import("../src/lib/community/application.ts");
const { communityDatabaseUrl } = await import("../src/lib/community/store.ts");
const { POST: apply } = await import("../src/app/api/community/apply/route.ts");
const { POST: confirm } = await import("../src/app/api/community/confirm/route.ts");
const { parseApplication, applicationTimingRejection } = contract;

const valid = () => ({
  displayName: " Ada ", email: " Ada@Example.IT ", contactUrl: "https://github.com/ada", roles: ["dati_fonti"],
  weeklyAvailability: "1_2_ore", usesAiAgents: true, aiToolsNote: "", topicsOfInterest: ["sanita"],
  selectedTaskSlug: "censimento-sanita", pitch: "Posso censire i dati regionali sui pronto soccorso.",
  privacyConsent: true, privacyNotice: "2026-12-26", openedAt: new Date(Date.now() - 60_000).toISOString(), website: "",
});
const request = (path, body, headers = {}) => new Request(`https://example.test${path}`, {
  method: "POST",
  headers: { "content-type": "application/json", host: "example.test", origin: "https://example.test", ...headers },
  body: JSON.stringify(body),
});

test("a valid application is normalised and empty options become null", () => {
  const { ok, value } = parseApplication(valid());
  assert.equal(ok, true);
  assert.equal(value.displayName, "Ada");
  assert.equal(value.email, "ada@example.it");
  assert.equal(value.aiToolsNote, null);
});

test("invalid, unknown or oversized fields are refused in Italian without echoing them", () => {
  const cases = {
    displayName: ["a", "x".repeat(81), "Ada\nLovelace", null],
    email: ["ada", "ada@example", "a b@example.it", `${"a".repeat(250)}@example.it`, ["a@b.it"]],
    contactUrl: ["http://example.it", "javascript:alert(1)", "https://user:pw@example.it", "https://x.it/<b>"],
    roles: [[], ["admin"], ["dati_fonti", "dati_fonti"], "dati_fonti"],
    weeklyAvailability: ["sempre", null],
    usesAiAgents: ["true"],
    topicsOfInterest: [["calcio"]],
    selectedTaskSlug: ["../etc", "Con Spazi"],
    pitch: ["breve", "x".repeat(1001)],
    privacyConsent: [false, "true", undefined],
    status: ["accepted"],
    "chiave-segreta": ["x"],
  };
  for (const [field, values] of Object.entries(cases)) {
    for (const value of values) {
      const result = parseApplication({ ...valid(), [field]: value });
      assert.equal(result.ok, false, `${field}: ${JSON.stringify(value)}`);
      assert.doesNotMatch(result.message, /invalid|expected|unrecognized|chiave-segreta/i);
    }
  }
  assert.equal(parseApplication(null).ok, false);
});

test("forms sent too fast, too late or from the future are refused", () => {
  const now = Date.parse("2026-12-26T12:00:00Z");
  const opened = (ms) => new Date(now - ms).toISOString();
  assert.equal(applicationTimingRejection(opened(10_000), now), null);
  for (const ms of [1_000, 25 * 3_600_000, -60_000]) assert.notEqual(applicationTimingRejection(opened(ms), now), null);
});

test("form choices match what the database accepts", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20261226113000_dvns_collabora_candidature.sql", import.meta.url), "utf8");
  const list = (pattern) => [...sql.match(pattern)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(list(/roles <@ array\[([^\]]+)\]/), [...contract.COMMUNITY_ROLES]);
  assert.deepEqual(list(/topics_of_interest <@ array\[([^\]]+)\]/), [...contract.COMMUNITY_TOPICS]);
  assert.deepEqual(list(/weekly_availability in \(([^)]+)\)/), [...contract.COMMUNITY_AVAILABILITY]);
});

test("only the restricted role on the site project is accepted", () => {
  const good = "postgresql://dvns_collabora_web.zvqhikeylxynsljwgosc:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=require";
  assert.equal(communityDatabaseUrl(good), good);
  for (const bad of [
    undefined, "", good.replace("dvns_collabora_web", "postgres"), good.replace("zvqhikeylxynsljwgosc", "abcdefghijklmnopqrst"),
    good.replace("dvns_collabora_web", "dvns_vercel_prod"),
    good.replace("sslmode=require", "sslmode=disable"), good.replace("pooler.supabase.com", "evil.test"), good.replace(":pw@", "@"),
  ]) assert.throws(() => communityDatabaseUrl(bad), /mancante o non valida/);
  const local = "postgresql://dvns_collabora_web:pw@127.0.0.1:5999/test";
  process.env.VERCEL = "1";
  try { assert.throws(() => communityDatabaseUrl(local)); } finally { delete process.env.VERCEL; }
});

test("endpoints refuse foreign origins, hide the honeypot and log no personal data when unavailable", async () => {
  delete process.env.COLLABORA_DATABASE_URL;
  const path = "/api/community/apply";
  assert.equal((await apply(request(path, valid(), { origin: "https://altro.test" }))).status, 403);
  assert.equal((await apply(request(path, { ...valid(), website: "x" }))).status, 202);
  const logged = [];
  const original = console.error;
  console.error = (...args) => logged.push(args.join(" "));
  try {
    assert.equal((await apply(request(path, valid()))).status, 503);
    const body = { applicationId: "7b0c2d3e-0d6b-4c5e-9a43-0f3e5f0a1b2c", code: "123456" };
    assert.equal((await confirm(request("/api/community/confirm", body))).status, 503);
    assert.equal((await confirm(request("/api/community/confirm", { ...body, code: "12" }))).status, 400);
  } finally {
    console.error = original;
  }
  assert.equal(logged.length, 2);
  assert.doesNotMatch(logged.join(" "), /example\.it|Ada|pronto soccorso/i);
});
