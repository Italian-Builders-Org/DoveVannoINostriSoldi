import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { lawDatabaseConnectionUrl } = await import("../src/lib/snapshot-database.ts");
const { dvnsLawConnection } = await import("../src/lib/dvns-law-store.ts");

const project = "zvqhikeylxynsljwgosc";
const pooler = "aws-0-eu-west-1.pooler.supabase.com";
const reader = `postgresql://dvns_vercel_leggi.${project}:placeholder@${pooler}:6543/postgres?sslmode=require`;
const owner = `postgresql://postgres.${project}:placeholder@${pooler}:6543/postgres?sslmode=require`;
const preview = owner.replace("postgres.", "dvns_vercel_preview.");

function withEnv(values, fn) {
  const keys = Object.keys(values);
  const previous = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  try {
    for (const k of keys) {
      if (values[k] === undefined) delete process.env[k];
      else process.env[k] = values[k];
    }
    return fn();
  } finally {
    for (const k of keys) {
      if (previous[k] === undefined) delete process.env[k];
      else process.env[k] = previous[k];
    }
  }
}

test("DVNS Law accepts only its read-only role, through the transaction pooler", () => {
  assert.equal(lawDatabaseConnectionUrl(reader), reader);
  // Session pooling (5432) or no port is rewritten to transaction pooling.
  assert.equal(lawDatabaseConnectionUrl(reader.replace(":6543/", ":5432/")), reader);
  assert.equal(lawDatabaseConnectionUrl(reader.replace(":6543/", "/")), reader);
  assert.equal(lawDatabaseConnectionUrl(reader.replace("sslmode=require", "sslmode=verify-full")), reader.replace("sslmode=require", "sslmode=verify-full"));
});

test("DVNS Law refuses the owner, the shared preview role and unexpected backends", () => {
  for (const value of [
    undefined,
    "",
    owner,
    preview,
    `postgresql://postgres:placeholder@db.${project}.supabase.co:5432/postgres?sslmode=require`,
    reader.replace(project, "another"),
    reader.replace(pooler, "aws-0-us-east-1.pooler.supabase.com"),
    reader.replace(":6543/", ":5440/"),
    reader.replace(":placeholder@", "@"),
    reader.replace("/postgres?", "/other?"),
    reader.replace("sslmode=require", "sslmode=disable"),
    `${reader}&sslmode=require`,
    reader.replace("postgresql:", "http:"),
  ]) {
    assert.throws(() => lawDatabaseConnectionUrl(value), /DVNS Law/u, String(value));
  }
});

test("the error never echoes the connection string", () => {
  try {
    lawDatabaseConnectionUrl(owner.replace("placeholder", "s3cret"));
    assert.fail("expected an error");
  } catch (error) {
    assert.doesNotMatch(String(error), /s3cret|postgres\./u);
  }
});

test("production reads DVNS Law only through the dedicated role, never the shared URL", () => {
  withEnv({ VERCEL_ENV: "production", DVNS_LAW_DATABASE_URL: reader, DVNS_DATABASE_URL: owner }, () => {
    assert.equal(dvnsLawConnection(), "law");
  });
  for (const shared of [owner, preview]) {
    withEnv({ VERCEL_ENV: "production", DVNS_LAW_DATABASE_URL: undefined, DVNS_DATABASE_URL: shared }, () => {
      assert.equal(dvnsLawConnection(), null);
    });
  }
  // A misconfigured dedicated URL does not fall back to the owner in production.
  withEnv({ VERCEL_ENV: "production", DVNS_LAW_DATABASE_URL: owner, DVNS_DATABASE_URL: owner }, () => {
    assert.equal(dvnsLawConnection(), null);
  });
});

test("outside production the shared URL keeps previews and local runs working", () => {
  withEnv({ VERCEL_ENV: "preview", DVNS_LAW_DATABASE_URL: undefined, DVNS_DATABASE_URL: preview }, () => {
    assert.equal(dvnsLawConnection(), "shared");
  });
  withEnv({ VERCEL_ENV: "preview", DVNS_LAW_DATABASE_URL: reader, DVNS_DATABASE_URL: preview }, () => {
    assert.equal(dvnsLawConnection(), "law");
  });
  withEnv({ VERCEL_ENV: undefined, DVNS_LAW_DATABASE_URL: undefined, DVNS_DATABASE_URL: undefined }, () => {
    assert.equal(dvnsLawConnection(), null);
  });
});
