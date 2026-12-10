import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";
import nextConfig from "../next.config.ts";

// DVNS Boards and its email login were removed. Old bookmarks and shared board
// links must reach the home page, not a 404 or a stale login form.
test("old Boards routes redirect permanently to the home page", async () => {
  const redirects = await nextConfig.redirects();
  for (const source of ["/accedi/:path*", "/dashboard/:path*", "/condividi/:path*"]) {
    const rule = redirects.find((entry) => entry.source === source);
    assert.ok(rule, `manca il redirect per ${source}`);
    assert.equal(rule.destination, "/");
    assert.equal(rule.permanent, true);
  }
});

test("no page or API of Boards is left to shadow the redirects", () => {
  for (const dir of ["accedi", "dashboard", "condividi", "api/boards"]) {
    assert.equal(existsSync(new URL(`../src/app/${dir}`, import.meta.url)), false, dir);
  }
});
