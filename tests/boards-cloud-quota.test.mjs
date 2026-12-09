import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  CLOUD_BOARDS_MAX_PER_USER,
  assertCloudBoardsQuota,
} = await import("../src/lib/boards/cloud-store.ts");

test("cloud board quota rejects creation at the per-user limit", () => {
  assert.doesNotThrow(() => assertCloudBoardsQuota(CLOUD_BOARDS_MAX_PER_USER - 1));
  assert.throws(() => assertCloudBoardsQuota(CLOUD_BOARDS_MAX_PER_USER), /quota|massimo/i);
});

test("boards quota migration preserves data, is transactional per owner and bounds document storage", () => {
  const sql = readFileSync("supabase/migrations/20261209120000_boards_quotas.sql", "utf8");
  assert.match(sql, /pg_advisory_xact_lock/i);
  assert.match(sql, /count\(\*\).*owner_id/is);
  assert.match(sql, new RegExp(`>=\\s*${CLOUD_BOARDS_MAX_PER_USER}`));
  assert.match(sql, /octet_length\(document::text\)\s*<=\s*786432/i);
  assert.match(sql, /char_length\(id\)\s*<=\s*80/i);
  assert.match(sql, /having count\(\*\) > 20/i);
  assert.match(sql, /senza bonifica manuale/i);
  assert.match(sql, /char_length\(id\)\s*>\s*80/i);
  assert.match(sql, /octet_length\(document::text\)\s*>\s*786432/i);
  assert.match(sql, /drop constraint if exists boards_id_length_check/i);
  assert.match(sql, /drop constraint if exists boards_document_storage_check/i);
  assert.match(sql, /enforce_boards_quota\(\)[\s\S]*set search_path = ''/i);
  assert.doesNotMatch(sql, /\bdelete\s+from\s+boards_private\.boards\b/i);
  assert.doesNotMatch(sql, /\btruncate\b/i);
});
