import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { databaseConnectionUrl, selectedDatabaseUrl } = await import("../src/lib/snapshot-database.ts");

const project = "zvqhikeylxynsljwgosc";
const pooler = "aws-0-eu-west-1.pooler.supabase.com";
const url = (role) => `postgresql://${role}.${project}:placeholder@${pooler}:6543/postgres?sslmode=require`;
const preview = url("dvns_vercel_preview");
const prod = url("dvns_vercel_prod");
const build = url("dvns_vercel_build");
const KEYS = ["VERCEL_ENV", "NEXT_PHASE", "DVNS_DATABASE_URL", "DVNS_PROD_DATABASE_URL", "DVNS_BUILD_DATABASE_URL"];

function withEnv(values, fn) {
  const previous = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  try {
    for (const k of KEYS) {
      if (values[k] === undefined) delete process.env[k];
      else process.env[k] = values[k];
    }
    return fn();
  } finally {
    for (const k of KEYS) {
      if (previous[k] === undefined) delete process.env[k];
      else process.env[k] = previous[k];
    }
  }
}

test("production runtime reads with its dedicated role when configured", () => {
  withEnv({ VERCEL_ENV: "production", DVNS_DATABASE_URL: preview, DVNS_PROD_DATABASE_URL: prod, DVNS_BUILD_DATABASE_URL: build }, () => {
    assert.equal(selectedDatabaseUrl(), prod);
    assert.equal(databaseConnectionUrl(), prod);
  });
});

test("production build reads with the build role, not the runtime one", () => {
  withEnv({ VERCEL_ENV: "production", NEXT_PHASE: "phase-production-build", DVNS_DATABASE_URL: preview, DVNS_PROD_DATABASE_URL: prod, DVNS_BUILD_DATABASE_URL: build }, () => {
    assert.equal(databaseConnectionUrl(), build);
  });
});

test("missing dedicated variables fall back to the shared reader", () => {
  withEnv({ VERCEL_ENV: "production", DVNS_DATABASE_URL: preview }, () => {
    assert.equal(databaseConnectionUrl(), preview);
  });
  withEnv({ VERCEL_ENV: "production", NEXT_PHASE: "phase-production-build", DVNS_DATABASE_URL: preview, DVNS_PROD_DATABASE_URL: prod }, () => {
    assert.equal(databaseConnectionUrl(), preview);
  });
  withEnv({ VERCEL_ENV: "production", DVNS_DATABASE_URL: preview, DVNS_PROD_DATABASE_URL: "" }, () => {
    assert.equal(databaseConnectionUrl(), preview);
  });
});

test("previews never use the production or build roles", () => {
  withEnv({ VERCEL_ENV: "preview", DVNS_DATABASE_URL: preview, DVNS_PROD_DATABASE_URL: prod, DVNS_BUILD_DATABASE_URL: build }, () => {
    assert.equal(databaseConnectionUrl(), preview);
  });
  withEnv({ VERCEL_ENV: "preview", DVNS_DATABASE_URL: prod }, () => {
    assert.throws(() => databaseConnectionUrl());
  });
  withEnv({ VERCEL_ENV: "preview", NEXT_PHASE: "phase-production-build", DVNS_DATABASE_URL: build }, () => {
    assert.throws(() => databaseConnectionUrl());
  });
});

test("each dedicated role is accepted only in its own phase", () => {
  withEnv({ VERCEL_ENV: "production", DVNS_DATABASE_URL: build }, () => {
    assert.throws(() => databaseConnectionUrl());
  });
  withEnv({ VERCEL_ENV: "production", NEXT_PHASE: "phase-production-build", DVNS_DATABASE_URL: prod }, () => {
    assert.throws(() => databaseConnectionUrl());
  });
  withEnv({}, () => {
    assert.throws(() => databaseConnectionUrl(prod));
    assert.throws(() => databaseConnectionUrl(build));
  });
});

test("dedicated roles keep TLS, project and transaction pooling checks", () => {
  withEnv({ VERCEL_ENV: "production" }, () => {
    assert.equal(databaseConnectionUrl(prod.replace(":6543/", ":5432/")), prod);
    for (const bad of [
      prod.replace("sslmode=require", "sslmode=disable"),
      prod.replace(project, "another"),
      prod.replace(pooler, "db.example.com"),
      prod.replace(":6543/", ":5440/"),
      prod.replace("placeholder@", "@"),
    ]) assert.throws(() => databaseConnectionUrl(bad), bad);
  });
});
