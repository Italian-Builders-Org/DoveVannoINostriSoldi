import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  readBoundedJson,
  rejectPublicPost,
} = await import("../src/lib/http/public-post-guard.ts");

function jsonRequest(body, headers = {}) {
  return new Request("http://localhost:3000/api/test", {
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

test("rejectPublicPost blocks cross-site browser posts before business logic", () => {
  const rejected = rejectPublicPost(jsonRequest("{}", { origin: "https://evil.example" }), { maxRequestBytes: 1024 });
  assert.equal(rejected?.status, 403);
  assert.equal(rejectPublicPost(jsonRequest("{}", { "content-type": "text/plain" }), { maxRequestBytes: 1024 })?.status, 415);
  assert.equal(rejectPublicPost(jsonRequest("{}"), { maxRequestBytes: 1024 }), null);
});

test("readBoundedJson parses bounded JSON and rejects oversize or invalid bodies", async () => {
  assert.deepEqual(await readBoundedJson(jsonRequest('{"ok":true}'), { maxRequestBytes: 1024 }), { ok: true });
  const oversized = await readBoundedJson(jsonRequest("x".repeat(64)), { maxRequestBytes: 8 });
  assert.equal(oversized instanceof Response, true);
  assert.equal(oversized.status, 413);
  const invalid = await readBoundedJson(jsonRequest("not json"), { maxRequestBytes: 1024 });
  assert.equal(invalid instanceof Response, true);
  assert.equal(invalid.status, 400);
});
