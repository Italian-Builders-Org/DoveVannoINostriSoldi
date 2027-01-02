import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import './helpers/register-ts-alias.mjs';
const { loadIntegratedSourceBundle } = await import('../src/lib/integrated-sources.ts');
const { validateDatabaseChunk, readDatabaseChunk, selectDatabaseReceipt, databaseConnectionUrl } = await import('../src/lib/integrated-supabase-reader.ts');

const bundle = await loadIntegratedSourceBundle();
const dataset = bundle.datasetsById.get('consip-winners-2024');
const proofKey = 'src/data/generated/integrated/rows/consip-winners-2024.part-00000.jsonl.gz';
const compressed = await readFile(proofKey);
const rows = gunzipSync(compressed).toString().trimEnd().split('\n').map(JSON.parse);
const records = rows.map((payload,i)=>({ ordinal:String(i+1),payload }));

test('DB payloads reproduce the pinned original chunk, preserving empty and zero cells', async()=>{
 const result = await validateDatabaseChunk(dataset,0,records,bundle.datasetProof.artifactSha256[proofKey]);
 assert.deepEqual(result.rows,rows);
 assert.equal(result.compressedBytes,compressed.length);
});
test('DB corruption, missing/duplicate ordinals and wrong release digest fail closed',async()=>{
 const changed=structuredClone(records); changed[0].payload.cells[0]='__CORRUPT__';
 await assert.rejects(validateDatabaseChunk(dataset,0,changed,bundle.datasetProof.artifactSha256[proofKey]));
 await assert.rejects(validateDatabaseChunk(dataset,0,records.slice(1),bundle.datasetProof.artifactSha256[proofKey]));
 await assert.rejects(validateDatabaseChunk(dataset,0,[records[0],...records.slice(0,-1)],bundle.datasetProof.artifactSha256[proofKey]));
 await assert.rejects(validateDatabaseChunk(dataset,0,records,'0'.repeat(64)));
});
test('every published chunk has the proof needed to read it from the database', async () => {
 // Production builds read the database and stop on the first chunk without a proof; CI reads local files and would not notice.
 const proofs = JSON.parse(await readFile('src/data/supabase-chunk-digests.json', 'utf8'));
 const chunks = Object.entries(bundle.datasetProof.artifactSha256).filter(([path]) => path.includes('/integrated/rows/'));
 assert.ok(chunks.length > 0);
 assert.deepEqual(chunks.filter(([, hash]) => !proofs[hash]).map(([path]) => path), []);
 assert.equal(Object.keys(proofs).length, new Set(chunks.map(([, hash]) => hash)).size);
});
test('unchanged datasets are read from the import that verified them, whatever release it belongs to', () => {
 const hash = bundle.datasetProof.artifactSha256[proofKey];
 const receipt = {
  snapshot_id: 'a'.repeat(64), metadata: structuredClone(dataset), compressed_sha256: hash, rows_count: rows.length,
  verified_rows: String(dataset.publicRows), rows_sha256: 'c'.repeat(64), expected_rows_sha256: 'c'.repeat(64),
 };
 const older = { ...receipt, snapshot_id: 'b'.repeat(64), metadata: { ...dataset, title: 'Titolo precedente' } };
 assert.equal(selectDatabaseReceipt([older, receipt], dataset, hash).snapshot_id, receipt.snapshot_id);
 for (const broken of [
  [], [older], [{ ...receipt, compressed_sha256: 'd'.repeat(64) }],
  [{ ...receipt, verified_rows: dataset.publicRows - 1 }], [{ ...receipt, rows_sha256: 'e'.repeat(64) }],
 ]) assert.throws(() => selectDatabaseReceipt(broken, dataset, hash), /assente o divergente/);
});
// Own id: memory is shared by the process and other cases must not find this chunk in it.
const retainedDataset = { ...dataset, id: 'consip-winners-2024-memoria' };
test('a verified chunk is read from the database once per instance and stays identical', async () => {
 const hash = bundle.datasetProof.artifactSha256[proofKey];
 let reads = 0;
 // jsonb does not keep the canonical key order: simulate a different one.
 const reversed = (value) => Object.fromEntries(Object.entries(value).reverse());
 const stored = records.map(({ ordinal, payload }) => ({
  ordinal, payload: reversed({ ...payload, cells: reversed(payload.cells) }),
 }));
 const read = (_bundle, entry, ordinal, expectedHash) => {
  reads += 1;
  return validateDatabaseChunk(entry, ordinal, stored, expectedHash);
 };
 const first = await readDatabaseChunk(bundle, retainedDataset, 0, hash, undefined, read);
 // Callers must not be able to alter what later requests receive.
 const expected = structuredClone(first);
 first.rows[0].cells[Object.keys(first.rows[0].cells)[0]] = '__CHANGED__';
 const second = await readDatabaseChunk(bundle, retainedDataset, 0, hash, undefined, read);
 assert.equal(reads, 1);
 assert.equal(JSON.stringify(second), JSON.stringify(expected));
 assert.deepEqual(second.rows, rows);

 const aborted = AbortSignal.abort();
 await assert.rejects(readDatabaseChunk(bundle, retainedDataset, 0, hash, aborted, read), { name: 'AbortError' });
});
test('failed reads and another release digest are never served from memory', async () => {
 const other = { ...dataset, id: 'consip-winners-2024-altro' };
 let reads = 0;
 const failing = async () => { reads += 1; throw new Error('guasto'); };
 await assert.rejects(readDatabaseChunk(bundle, other, 0, 'a'.repeat(64), undefined, failing), /guasto/);
 await assert.rejects(readDatabaseChunk(bundle, other, 0, 'a'.repeat(64), undefined, failing), /guasto/);
 assert.equal(reads, 2);
 // Same dataset and ordinal as a retained chunk, new digest: must read again.
 await assert.rejects(readDatabaseChunk(bundle, retainedDataset, 0, 'b'.repeat(64), undefined, failing), /guasto/);
 assert.equal(reads, 3);
});
test('DB configuration requires the selected project, TLS and no unexpected backend',()=>{
 const valid='postgresql://postgres.zvqhikeylxynsljwgosc:placeholder@aws-0-eu-west-1.pooler.supabase.com:5432/postgres?sslmode=require';
 assert.equal(databaseConnectionUrl(valid),valid);
 const scoped = valid.replace('postgres.', 'dvns_vercel_preview.');
 const transaction = scoped.replace(':5432/', ':6543/');
 assert.equal(databaseConnectionUrl(scoped), transaction);
 assert.equal(databaseConnectionUrl(transaction), transaction);
 assert.equal(databaseConnectionUrl(scoped.replace(':5432/', '/')), transaction);
 assert.throws(() => databaseConnectionUrl(scoped.replace(':5432/', ':5440/')));
 assert.throws(() => databaseConnectionUrl(valid.replace('postgres.', 'unexpected.')));

 for(const value of [undefined,'',valid.replace('zvqhikeylxynsljwgosc','another'),valid.replace('sslmode=require','sslmode=disable'),valid.replace('/postgres?','/other?'),valid+'&sslmode=disable']) assert.throws(()=>databaseConnectionUrl(value));
});

test('the isolated canary role can only connect from Vercel Preview', () => {
 const canary = 'postgresql://dvns_vercel_canary.zvqhikeylxynsljwgosc:placeholder@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=require';
 const previous = process.env.VERCEL_ENV;
 try {
  process.env.VERCEL_ENV = 'preview';
  assert.equal(databaseConnectionUrl(canary), canary);
  process.env.VERCEL_ENV = 'production';
  assert.throws(() => databaseConnectionUrl(canary));
 } finally {
  if (previous === undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV = previous;
 }
});

test('Supabase enabled without credentials fails instead of returning local rows', async()=>{
 const oldBackend=process.env.DVNS_DATA_BACKEND,oldUrl=process.env.DVNS_DATABASE_URL;
 process.env.DVNS_DATA_BACKEND='supabase';delete process.env.DVNS_DATABASE_URL;
 try {
  const {selectIntegratedDataset}=await import('../src/lib/integrated-public-view.ts');
  await assert.rejects(selectIntegratedDataset({datasetId:'consip-winners-2024',limit:1}), /Supabase non disponibile/);
  const {GET}=await import('../src/app/api/dati/[dataset]/route.ts');
  const response=await GET(new Request('http://localhost/api/dati/consip-winners-2024'),{params:Promise.resolve({dataset:'consip-winners-2024'})});
  assert.equal(response.status,503);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.deepEqual(await response.json(),{error:'Dati non disponibili: verifica di integrità non superata.'});
 } finally {
  if(oldBackend===undefined) delete process.env.DVNS_DATA_BACKEND; else process.env.DVNS_DATA_BACKEND=oldBackend;
  if(oldUrl===undefined) delete process.env.DVNS_DATABASE_URL; else process.env.DVNS_DATABASE_URL=oldUrl;
 }
});
