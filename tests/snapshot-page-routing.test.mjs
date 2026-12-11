import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server.js';
import './helpers/register-ts-alias.mjs';
const { proxy } = await import('../src/proxy.ts');
const request = path => new NextRequest(`https://example.test${path}`);

test('canonical public snapshots rewrite to ISR without losing RSC parameters', () => {
  const response = proxy(request('/enti/c_e897/appalti?_rsc=abc'));
  assert.equal(response.headers.get('x-middleware-rewrite'), 'https://example.test/snapshot-pages/enti/c_e897/summary?_rsc=abc');
  assert.equal(proxy(request('/appalti/operatori/op-00000001')).headers.get('x-middleware-rewrite'), 'https://example.test/snapshot-pages/operatori/op-00000001');
});

test('filters and duplicate parameters never receive an unfiltered cached page', () => {
  for (const path of [
    '/enti/c_e897/appalti?cpv=12345678',
    '/enti/c_e897/appalti?awardYear=2024',
    '/enti/c_e897/appalti?view=concentration&metric=count&selection=top1',
    '/enti/c_e897/appalti?view=summary&view=awards',
    '/appalti/operatori/op-00000001?year=2024',
    '/appalti/operatori/op-00000001?page=2',
    '/comuni?q=Roma',
    '/comuni/confronta?ente=c_f205&ente=c_a783',
    '/comuni/confronta?ente=c_f205&regione=1&regione=0',
    '/studi/dvns-law?q=privacy&q=privacy',
    '/studi/dvns-law/report?pagina=1',
  ]) assert.equal(proxy(request(path)).headers.get('x-middleware-rewrite'), null, path);
});

test('operators ranking by value shares a dedicated deployment snapshot', () => {
  const rewritten = new URL(proxy(request('/enti/c_e897/appalti?view=operators&metric=value')).headers.get('x-middleware-rewrite'));
  assert.equal(rewritten.pathname, '/snapshot-pages/enti/c_e897/operators-value');
  assert.equal(
    proxy(request('/enti/c_e897/appalti?view=operators&metric=value&utm_source=share')).headers.get('x-middleware-rewrite'),
    'https://example.test/snapshot-pages/enti/c_e897/operators-value?view=operators&metric=value&utm_source=share',
  );
  const internal = proxy(request('/snapshot-pages/enti/c_e897/operators-value'));
  assert.equal(internal.status, 200);
  assert.equal(internal.headers.get('x-middleware-next'), '1');
  const filtered = proxy(request('/snapshot-pages/enti/c_e897/operators-value?cpv=12345678'));
  assert.equal(filtered.status, 307);
  assert.equal(filtered.headers.get('location'), 'https://example.test/enti/c_e897/appalti?cpv=12345678&view=operators&metric=value');
});

test('default pages and tracking parameters do not create uncached rendering variants', () => {
  assert.ok(proxy(request('/enti/c_e897/appalti?view=summary&page=1&pageSize=25&metric=count&utm_source=share')).headers.get('x-middleware-rewrite')?.includes('/snapshot-pages/enti/c_e897/summary'));
  assert.ok(proxy(request('/appalti/operatori/op-00000001?page=1&fbclid=tracking')).headers.get('x-middleware-rewrite')?.includes('/snapshot-pages/operatori/op-00000001'));
  assert.equal(proxy(request('/appalti/operatori/op-00000001?minAmount=100')).headers.get('x-middleware-rewrite'), null);
});

test('empty operator form fields share the first-page snapshot while actual and repeated filters stay dynamic', () => {
  const path = '/appalti/operatori/op-00000001';
  const fields = ['year', 'authority', 'procedure', 'minAmount', 'maxAmount'];
  const blankForm = fields.map(key => `${key}=`).join('&');
  for (const query of [blankForm, `page=1&${blankForm}`, 'page=', ...fields.map(key => `${key}=`)]) {
    assert.equal(proxy(request(`${path}?${query}`)).headers.get('x-middleware-rewrite'), `https://example.test/snapshot-pages/operatori/op-00000001?${query}`, query);
  }
  const rscQuery = `${blankForm}&_rsc=operator-cache-proof&fbclid=tracking`;
  const rsc = new NextRequest(`https://example.test${path}?${rscQuery}`, { headers: { rsc: '1', 'next-router-prefetch': '1' } });
  assert.equal(proxy(rsc).headers.get('x-middleware-rewrite'), `https://example.test/snapshot-pages/operatori/op-00000001?${rscQuery}`);
  assert.equal(proxy(request(`/snapshot-pages/operatori/op-00000001?${blankForm}`)).headers.get('x-middleware-next'), '1');
  for (const query of ['page=2', 'page=&page=', ...fields.flatMap(key => [`${key}=&${key}=`, `${key}=&${key}=invalid`, `${blankForm}&${key}=invalid`, `${key}=invalid`])]) {
    assert.equal(proxy(request(`${path}?${query}`)).headers.get('x-middleware-rewrite'), null, query);
  }
  const internalFiltered = proxy(request('/snapshot-pages/operatori/op-00000001?year=2024'));
  assert.equal(internalFiltered.status, 307);
  assert.equal(internalFiltered.headers.get('location'), `https://example.test${path}?year=2024`);
});

test('declared crawlers share limits across expensive pages and host rewrites; browser and user agents remain usable', t => {
  let now = Date.now() + 600_000;
  t.mock.method(Date, 'now', () => now);
  const bot = (path, agent = 'Amazonbot/0.1', host = 'example.test') => new NextRequest(`https://${host}${path}`, { headers: { 'user-agent': agent, 'x-forwarded-for': '192.0.2.92' } });
  const paths = ['/comuni', '/dati/parti-atti', '/progetti/C12345678901234', '/appalti/operatori/op-00000001'];
  for (let hit = 0; hit < 30; hit++) assert.equal(proxy(bot(paths[hit % paths.length])).status, 200);
  assert.equal(proxy(bot('/', 'Amazonbot/0.1', 'comuni.dovevannoinostrisoldi.com')).status, 429);
  for (const agent of ['Claude-User/1.0', 'Claude-SearchBot/1.0', 'Googlebot/2.1', 'Mozilla/5.0', 'NotClaudeBot/1.0']) assert.equal(proxy(bot('/comuni', agent)).status, 200);
  now += 60_000;
  assert.equal(proxy(bot('/comuni')).status, 200);
});

test('Comuni selection and subdomain share a cache key while search stays dynamic', () => {
  assert.equal(proxy(request('/comuni?ente=c_f205')).headers.get('x-middleware-rewrite'), 'https://example.test/snapshot-pages/comuni/c_f205?ente=c_f205');
  const response = proxy(new NextRequest('https://comuni.dovevannoinostrisoldi.com/'));
  assert.equal(response.headers.get('x-middleware-rewrite'), 'https://comuni.dovevannoinostrisoldi.com/snapshot-pages/comuni/c_e897');
});

test('direct internal cache aliases redirect to the public URL and preserve filters', () => {
  const response = proxy(request('/snapshot-pages/enti/c_e897/summary?cpv=12345678'));
  assert.equal(response.status, 307);
  assert.equal(response.headers.get('location'), 'https://example.test/enti/c_e897/appalti?cpv=12345678&view=summary');
});

// The on-demand renderer also traverses the proxy for its internal URL.
test('default internal snapshots render without redirect loops or bypassing crawler limits', () => {
  assert.equal(proxy(request('/snapshot-pages/enti/c_e897/summary')).status, 200);
  assert.equal(proxy(request('/snapshot-pages/operatori/op-00000001')).status, 200);
  assert.equal(proxy(request('/snapshot-pages/comuni/c_f205?ente=c_f205')).status, 200);
  const filtered = proxy(request('/snapshot-pages/comuni/c_f205?q=Roma'));
  assert.equal(filtered.status, 307);
  assert.equal(new URL(filtered.headers.get('location')).pathname, '/comuni');
  assert.equal(proxy(request('/snapshot-pages/enti/c_e897/unknown')).status, 404);
});

test('Conto Annuale occupation hub and institution pages share ISR while search stays dynamic', () => {
  const hub = '/personale-pa/conto-annuale';
  for (const query of ['', '?_rsc=proof&utm_source=share', '?q=']) {
    const response = proxy(request(`${hub}${query}`));
    assert.equal(response.headers.get('x-middleware-rewrite'), `https://example.test/snapshot-pages/personale-pa/conto-annuale${query}`);
  }
  assert.equal(proxy(request(`${hub}?q=Roma`)).headers.get('x-middleware-rewrite'), null);
  assert.equal(proxy(request(`${hub}?q=&q=`)).headers.get('x-middleware-rewrite'), null);
  for (const code of ['6144', '8659', '3']) {
    assert.equal(
      proxy(request(`${hub}/${code}`)).headers.get('x-middleware-rewrite'),
      `https://example.test/snapshot-pages/personale-pa/conto-annuale/${code}`,
    );
  }
  assert.equal(proxy(request('/snapshot-pages/personale-pa/conto-annuale')).headers.get('x-middleware-next'), '1');
  const filtered = proxy(request('/snapshot-pages/personale-pa/conto-annuale?q=Roma'));
  assert.equal(filtered.status, 307);
  assert.equal(filtered.headers.get('location'), `https://example.test${hub}?q=Roma`);
});

test('dataset first pages share ISR while searches, pagination and ambiguous inputs remain dynamic', () => {
  const path = '/dati/affidamenti-diretti';
  for (const query of ['', '?_rsc=proof&utm_source=share', '?q=&limit=50&offset=0&cursor=&pagina=1']) {
    const response = proxy(request(`${path}${query}`));
    assert.equal(response.headers.get('x-middleware-rewrite'), `https://example.test/snapshot-pages/dati/affidamenti-diretti${query}`);
  }
  for (const query of ['q=Roma', 'limit=25', 'offset=50', 'cursor=token', 'pagina=2', 'limit=invalid', 'q=&q=', 'pagina=1&pagina=2']) {
    assert.equal(proxy(request(`${path}?${query}`)).headers.get('x-middleware-rewrite'), null, query);
  }
  for (const options of [{method:'POST'}, {headers:{authorization:'Bearer example'}}]) {
    assert.equal(proxy(new NextRequest(`https://example.test${path}`, options)).headers.get('x-middleware-rewrite'), null);
  }
  assert.equal(proxy(request('/snapshot-pages/dati/affidamenti-diretti')).headers.get('x-middleware-next'), '1');
  const filtered = proxy(request('/snapshot-pages/dati/affidamenti-diretti?q=Roma'));
  assert.equal(filtered.status, 307);
  assert.equal(filtered.headers.get('location'), `https://example.test${path}?q=Roma`);
  assert.equal(proxy(request('/snapshot-pages/dati/invalid--id')).status, 404);
});

test('comuni confronta and DVNS Law reuse ISR snapshots for stable query strings', () => {
  const compareBase = '/comuni/confronta?ente=c_f205';
  for (const query of ['', '&con=c_a783,c_b563', '&regione=1&zona=1&costa=1', '&_rsc=proof']) {
    const path = `${compareBase}${query}`;
    assert.equal(
      proxy(request(path)).headers.get('x-middleware-rewrite'),
      `https://example.test/snapshot-pages/comuni/confronta${path.slice('/comuni/confronta'.length)}`,
      path,
    );
  }
  assert.equal(proxy(request('/snapshot-pages/comuni/confronta?ente=c_f205')).headers.get('x-middleware-next'), '1');
  const filteredCompare = proxy(request('/snapshot-pages/comuni/confronta?ente=c_f205&ente=c_a783'));
  assert.equal(filteredCompare.status, 307);
  assert.equal(filteredCompare.headers.get('location'), 'https://example.test/comuni/confronta?ente=c_f205&ente=c_a783');

  const study = '/studi/dvns-law';
  for (const query of ['', '?categoria=rinvio_abrogato&pagina=2', '?_rsc=dvns']) {
    const response = proxy(request(`${study}${query}`));
    assert.equal(response.headers.get('x-middleware-rewrite'), `https://example.test/snapshot-pages/studi/dvns-law${query}`, query);
  }
  assert.equal(proxy(request('/snapshot-pages/studi/dvns-law')).headers.get('x-middleware-next'), '1');
  const filteredStudy = proxy(request('/snapshot-pages/studi/dvns-law?q=a&q=b'));
  assert.equal(filteredStudy.status, 307);
  assert.equal(filteredStudy.headers.get('location'), 'https://example.test/studi/dvns-law?q=a&q=b');

  assert.equal(
    proxy(request('/studi/dvns-law/report')).headers.get('x-middleware-rewrite'),
    'https://example.test/snapshot-pages/studi/dvns-law/report',
  );
  assert.equal(proxy(request('/snapshot-pages/studi/dvns-law/report')).headers.get('x-middleware-next'), '1');
});
