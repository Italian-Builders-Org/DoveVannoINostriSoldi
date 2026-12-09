import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const routes = [
  "../src/app/api/boards/auth/session-from-supabase/route.ts",
  "../src/app/api/boards/auth/request-otp/route.ts",
  "../src/app/api/boards/auth/verify-otp/route.ts",
  "../src/app/api/boards/auth/delete-account/route.ts",
  "../src/app/api/boards/auth/logout/route.ts",
  "../src/app/api/boards/feedback/route.ts",
  "../src/app/api/boards/library/route.ts",
  "../src/app/api/boards/share/route.ts",
  "../src/app/api/boards/tile-data/route.ts",
];

function post(path, body = "{}", headers = {}) {
  return new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      host: "localhost:3000",
      origin: "http://localhost:3000",
      ...headers,
    },
    body,
  });
}

test("boards POST routes reject cross-site origin before auth or business logic", async () => {
  for (const path of routes) {
    const { POST } = await import(path);
    const response = await POST(post("/api/boards/test", "{}", { origin: "https://evil.example" }));
    assert.equal(response.status, 403, path);
  }
});

test("boards POST routes reject oversized bodies before parsing", async () => {
  for (const path of routes) {
    const { POST } = await import(path);
    const response = await POST(post("/api/boards/test", "x".repeat(40 * 1024)));
    assert.equal(response.status, 413, path);
  }
});
