import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";
const { PARTY_SYMBOLS, partySymbol } = await import("../src/lib/politici-symbols.ts");
const { symbolResponse } = await import("../src/lib/politici-symbol-response.ts");

const png = [137, 80, 78, 71, 13, 10, 26, 10];
const pngSize = (bytes) => ({ width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) });

test("symbols have unique identifiers and explicit provenance without inventing mixed-group membership", () => {
  assert.equal(new Set(PARTY_SYMBOLS.map(s => s.family)).size, PARTY_SYMBOLS.length);
  for (const s of PARTY_SYMBOLS) {
    assert.equal(new URL(s.assetUrl).protocol, "https:");
    assert.equal(new URL(s.sourceUrl).protocol, "https:");
    assert.ok(s.credit && s.version && s.label);
  }
  for (const id of ["misto", "autonomie", "noi-moderati", "constructor", "__proto__", "https://localhost/"]) assert.equal(partySymbol(id), null);
  // The only Forza Italia file on the official site is a pale watermark: on the white symbol
  // ground it rendered as an empty square, so the group shows its initials like Misto.
  assert.equal(partySymbol("forza-italia"), null);
});

test("every symbol is a committed PNG locked by SHA-256, small enough for a 28px badge", () => {
  for (const s of PARTY_SYMBOLS) {
    assert.match(s.localPath, /^\/politici-simboli\/[a-z0-9-]+\.png$/);
    const bytes = readFileSync(new URL(`../public${s.localPath}`, import.meta.url));
    assert.deepEqual([...bytes.subarray(0, 8)], png, s.family);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), s.sha256, s.family);
    assert.equal(bytes.length, s.bytes, s.family);
    const { width, height } = pngSize(bytes);
    assert.ok(Math.max(width, height) <= 256 && Math.min(width, height) > 0, `${s.family}: ${width}x${height}`);
    // The file downloaded from the official asset stays traceable.
    assert.match(s.original.sha256, /^[0-9a-f]{64}$/);
    assert.ok(s.original.bytes > 0);
  }
});

test("the symbol route serves the committed copy and never calls the party site", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("no network"); };
  try {
    const known = await symbolResponse("fratelli-italia");
    assert.equal(known.status, 308);
    assert.equal(known.headers.get("location"), partySymbol("fratelli-italia").localPath);
    assert.match(known.headers.get("cache-control"), /max-age/);
    const unknown = await symbolResponse("misto");
    assert.equal(unknown.status, 404);
    assert.equal((await symbolResponse("https://evil.example/x.png")).status, 404);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls, 0);
});

test("the symbol folder declares the logos as third-party marks outside the AGPL licence", () => {
  const notice = readFileSync(new URL("../public/politici-simboli/NOTICE.md", import.meta.url), "utf8");
  assert.match(notice, /Non sono coperti dalla licenza AGPL-3\.0/);
  for (const s of PARTY_SYMBOLS) {
    assert.ok(notice.includes(s.localPath.split("/").pop()), s.family);
    assert.ok(notice.includes(s.sourceUrl), s.family);
    assert.ok(notice.includes(s.original.sha256.slice(0, 12)), s.family);
  }
});
