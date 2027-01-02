/**
 * Disposable copy of DVNS Forum on this machine: its own database with the real
 * migration, fake GitHub and mail, and the site on a free port.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import postgres from "postgres";
import { startFakeServices } from "./servizi-finti.mjs";

const quiet = { max: 1, onnotice: () => {} };
const REPOSITORY = "italian-builders-org/dovevannoinostrisoldi";

const freePort = () => new Promise((resolve) => {
  const probe = createServer().listen(0, "127.0.0.1", () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

export async function createDatabase() {
  const adminUrl = new URL(process.env.DVNS_OS_TEST_ADMIN_URL ?? "postgresql://postgres:postgres@127.0.0.1:5432/postgres");
  assert.equal(adminUrl.hostname, "127.0.0.1", "Solo un PostgreSQL locale");
  const name = `dvns_os_prova_${process.pid}`;
  const server = postgres(adminUrl.href, quiet);
  // Supabase provides these roles; a plain PostgreSQL does not.
  for (const role of ["anon", "authenticated"]) {
    await server.unsafe(`do $$ begin if not exists (select from pg_roles where rolname='${role}') then create role ${role} nologin; end if; end $$`);
  }
  await server.unsafe(`create database ${name}`);
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const db = postgres(url.href, quiet);
  const password = randomBytes(12).toString("hex");
  for (const migration of ["20261227131718_dvns_os.sql", "20261227132021_dvns_os_agenti.sql", "20261227132049_dvns_os_argomenti.sql", "20261227153119_dvns_os_telefoni.sql", "20261229113131_dvns_os_link.sql", "20261229122514_dvns_os_issue_scelte.sql", "20261229145149_dvns_os_categorie.sql", "20261229160613_dvns_os_altre_categorie.sql"]) {
    await db.unsafe(readFileSync(new URL(`../../supabase/migrations/${migration}`, import.meta.url), "utf8"));
  }
  await db.unsafe(`alter role dvns_os_web login password '${password}'`);
  const webUrl = new URL(url);
  webUrl.username = "dvns_os_web";
  webUrl.password = password;
  return {
    db, webUrl: webUrl.href,
    async close() {
      await db.end();
      await server.unsafe(`drop database ${name} with (force)`);
      await server.unsafe("alter role dvns_os_web nologin password null");
      await server.end();
    },
  };
}

export async function startSite({ adminEmail, dev = false }) {
  const database = await createDatabase();
  const port = await freePort();
  const siteUrl = `http://127.0.0.1:${port}`;
  const webhookSecret = randomBytes(24).toString("hex");
  const fake = await startFakeServices({ repository: REPOSITORY, siteUrl, webhookSecret });
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2_048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  const env = {
    ...process.env,
    DVNS_OS_OPEN: "1", DVNS_OS_DATABASE_URL: database.webUrl, DVNS_OS_FAKE_SERVICES: fake.url, DVNS_OS_LOCAL_ORIGIN: siteUrl,
    DVNS_OS_SECRET: randomBytes(24).toString("hex"), DVNS_OS_GITHUB_WEBHOOK_SECRET: webhookSecret,
    DVNS_OS_FROM_EMAIL: "os@example.it", DVNS_OS_ADMIN_EMAIL: adminEmail, DVNS_OS_RESEND_API_KEY: "chiave-finta-locale",
    REPORT_GITHUB_APP_ID: "1", REPORT_GITHUB_INSTALLATION_ID: "2", REPORT_GITHUB_APP_PRIVATE_KEY: privateKey,
  };
  delete env.VERCEL;
  // Pages kept from an earlier run belong to a database that no longer exists.
  rmSync(`.next/${dev ? "dev/" : ""}cache/fetch-cache`, { recursive: true, force: true });
  const site = spawn(process.execPath, ["node_modules/next/dist/bin/next", dev ? "dev" : "start", "-H", "127.0.0.1", "-p", String(port)], { env, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  for (const stream of [site.stdout, site.stderr]) stream.on("data", (chunk) => { log += chunk; });
  const close = async () => {
    const ended = new Promise((resolve) => site.once("exit", resolve));
    if (site.exitCode === null) { site.kill("SIGTERM"); await ended; }
    mkdirSync("artifacts/browser", { recursive: true });
    writeFileSync("artifacts/browser/os-server.log", log);
    await fake.close();
    await database.close();
  };
  const deadline = Date.now() + 90_000;
  for (;;) {
    const ready = await fetch(`${siteUrl}/forum`).then((response) => response.status, () => 0);
    if (ready === 200) break;
    if (site.exitCode !== null || Date.now() > deadline) {
      await close();
      throw new Error(`Il sito non parte (HTTP ${ready}).\n${log.slice(-3_000)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return { siteUrl, port, webhookSecret, db: database.db, webUrl: database.webUrl, fake, log: () => log, close };
}
