/**
 * Runs the application flow (route handlers, driver, migration) on a disposable
 * local PostgreSQL. Email is intercepted: nothing leaves the machine.
 *
 *   COLLABORA_TEST_ADMIN_URL=postgresql://postgres:pw@127.0.0.1:5999/postgres npm run test:community:db
 *
 * It creates and drops its own database, and refuses hosts other than 127.0.0.1.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import "../../tests/helpers/register-ts-alias.mjs";

const adminUrl = new URL(process.env.COLLABORA_TEST_ADMIN_URL ?? "");
assert.equal(adminUrl.hostname, "127.0.0.1", "Solo un Postgres locale");
const name = `collabora_test_${process.pid}`;
const password = "solo-locale";
const quiet = { max: 1, onnotice: () => {} };
const server = postgres(adminUrl.href, quiet);
// Supabase provides these roles; a plain PostgreSQL does not.
for (const role of ["anon", "authenticated", "dvns_vercel_prod"]) {
  await server.unsafe(`do $$ begin if not exists (select from pg_roles where rolname='${role}') then create role ${role} nologin; end if; end $$`);
}
await server.unsafe(`create database ${name}`);
const databaseUrl = new URL(adminUrl);
databaseUrl.pathname = `/${name}`;
const admin = postgres(databaseUrl.href, quiet);
const webUrl = new URL(databaseUrl);
webUrl.username = "dvns_collabora_web";
webUrl.password = password;
const web = postgres(webUrl.href, quiet);

process.env.COLLABORA_DATABASE_URL = webUrl.href;
process.env.RESEND_API_KEY = "chiave-finta-locale";
process.env.COLLABORA_FROM_EMAIL = "collabora@example.it";
const sent = [];
let mailStatus = 200;
globalThis.fetch = async (url, init) => {
  assert.equal(String(url), "https://api.resend.com/emails");
  sent.push(JSON.parse(init.body));
  return new Response("{}", { status: mailStatus });
};
const { POST: apply } = await import("../../src/app/api/community/apply/route.ts");
const { POST: confirm } = await import("../../src/app/api/community/confirm/route.ts");
const { closeCommunityDatabase } = await import("../../src/lib/community/store.ts");

let visitor = 0;
async function post(handler, body) {
  visitor += 1;
  const response = await handler(new Request("https://example.test/api/community", {
    method: "POST",
    headers: {
      "content-type": "application/json", host: "example.test", origin: "https://example.test",
      "x-forwarded-for": `198.51.100.${visitor}`,
    },
    body: JSON.stringify(body),
  }));
  return { status: response.status, body: await response.json() };
}
const application = (email) => ({
  displayName: "Ada", email, contactUrl: "", roles: ["dati_fonti", "ricerca_analisi"], weeklyAvailability: "1_2_ore",
  usesAiAgents: false, topicsOfInterest: ["sanita"], pitch: "Posso censire i dati, \"anche\" quelli {regionali}.",
  privacyConsent: true, privacyNotice: "2026-12-26", openedAt: new Date(Date.now() - 60_000).toISOString(), website: "",
});
const lastCode = () => /\d{6}/u.exec(sent.at(-1).text)[0];
const table = "dvns_collabora.community_applications";
const step = (text) => console.log(`ok - ${text}`);

try {
  await admin.unsafe(await readFile(new URL("../../supabase/migrations/20261226113000_dvns_collabora_candidature.sql", import.meta.url), "utf8"));
  await admin.unsafe(`alter role dvns_collabora_web login password '${password}'`);

  const first = await post(apply, application("Ada@example.it"));
  assert.equal(first.status, 202);
  assert.deepEqual(sent.at(-1).to, ["ada@example.it"]);
  assert.doesNotMatch(JSON.stringify(sent.at(-1)), /censire/u);
  const id = first.body.applicationId;
  let [row] = await admin.unsafe(`select * from ${table}`);
  assert.equal(row.email_confirmed_at, null);
  assert.deepEqual(row.roles, ["dati_fonti", "ricerca_analisi"]);
  assert.equal(row.pitch_or_dataset, "Posso censire i dati, \"anche\" quelli {regionali}.");
  assert.ok(!JSON.stringify(row).includes(`"${lastCode()}"`));
  step("la candidatura entra non confermata e il codice non è salvato in chiaro");

  const code = lastCode();
  const wrong = code === "000000" ? "000001" : "000000";
  assert.equal((await post(confirm, { applicationId: id, code: wrong })).status, 400);
  assert.deepEqual((await post(confirm, { applicationId: id, code })).body, { ok: true, alreadyPresent: false });
  assert.equal((await post(confirm, { applicationId: id, code })).status, 410);
  step("codice errato rifiutato, corretto accettato una sola volta");

  const second = await post(apply, application("ada@example.it"));
  assert.deepEqual(Object.keys(second.body), Object.keys(first.body));
  assert.deepEqual((await post(confirm, { applicationId: second.body.applicationId, code: lastCode() })).body, { ok: true, alreadyPresent: true });
  assert.equal((await admin.unsafe(`select 1 from ${table}`)).length, 1);
  step("una seconda candidatura si scopre solo con il codice e non crea doppioni");

  const guess = await post(apply, application("bob@example.it"));
  const bobCode = lastCode();
  const bobWrong = bobCode === "000000" ? "000001" : "000000";
  for (let i = 0; i < 5; i += 1) await post(confirm, { applicationId: guess.body.applicationId, code: bobWrong });
  assert.equal((await post(confirm, { applicationId: guess.body.applicationId, code: bobCode })).status, 410);
  step("dopo cinque codici errati quello giusto non vale più");

  const burst = await Promise.all(Array.from({ length: 6 }, () => post(apply, application("carla@example.it"))));
  assert.deepEqual(burst.map((r) => r.status).sort(), [202, 202, 202, 429, 429, 429]);
  step("sei invii simultanei alla stessa email producono al massimo tre codici");

  const late = await post(apply, application("dario@example.it"));
  await admin.unsafe(`update ${table} set code_expires_at = now() - interval '1 second' where id = '${late.body.applicationId}'`);
  assert.equal((await post(confirm, { applicationId: late.body.applicationId, code: lastCode() })).status, 410);
  step("un codice scaduto non conferma");

  mailStatus = 500;
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args.join(" "));
  assert.equal((await post(apply, application("elena@example.it"))).status, 503);
  console.error = original;
  mailStatus = 200;
  assert.deepEqual(errors, ["[collabora] candidatura non salvata: email"]);
  step("se l'email non parte la persona lo sa e il log non contiene i suoi dati");

  for (const sql of [`select email from ${table}`, `update ${table} set status = 'accepted'`, `delete from ${table}`,
    "select dvns_collabora.delete_unconfirmed()"]) {
    await assert.rejects(web.unsafe(sql), { code: "42501" }, sql);
  }
  for (const role of ["anon", "authenticated", "dvns_vercel_prod"]) {
    await assert.rejects(admin.begin(async (tx) => {
      await tx.unsafe(`set local role ${role}`);
      await tx.unsafe(`select 1 from ${table}`);
    }), { code: "42501" });
  }
  step("il ruolo del sito e quelli degli altri lettori non possono leggere, modificare o cancellare");

  await assert.rejects(admin.unsafe(`update ${table} set status = 'accepted' where id = '${id}'`), { code: "23514" });
  await assert.rejects(admin.unsafe(`update ${table} set status = 'declined', review_notes = 'Motivo abbastanza lungo', reviewed_at = now() where id = '${id}'`), { code: "23514" });
  await admin.unsafe(`update ${table} set status = 'accepted', review_notes = 'Esperienza sui dati sanitari', reviewed_by = 'revisore', reviewed_at = now() where id = '${id}'`);
  step("una decisione senza revisore, data o motivo viene rifiutata");

  await admin.unsafe(`update ${table} set created_at = now() - interval '49 hours'`);
  await admin.unsafe("select dvns_collabora.delete_unconfirmed()");
  const left = await admin.unsafe(`select email from ${table}`);
  assert.deepEqual(left.map((r) => r.email), ["ada@example.it"]);
  step("dopo 48 ore restano solo le candidature confermate");

  await admin.unsafe(`insert into ${table} (id, display_name, email, roles, weekly_availability, pitch_or_dataset, privacy_notice)
    select gen_random_uuid(), 'Prova', 'p' || n || '@example.it', '{dati_fonti}', 'saltuaria', repeat('x', 20), '2026-12-26' from generate_series(1, 200) n`);
  assert.equal((await post(apply, application("fabio@example.it"))).status, 429);
  step("oltre 200 invii in un'ora il modulo si ferma per tutti");
} finally {
  await Promise.all([closeCommunityDatabase(), web.end(), admin.end()]);
  await server.unsafe(`drop database if exists ${name} with (force)`);
  await server.end();
}
