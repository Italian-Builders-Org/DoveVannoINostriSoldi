import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  parseAnacSearchColumns,
  buildAnacCompactSearchIndex,
  queryAnacCompactIndex,
} = await import("../src/lib/data/anac-operator-search-index.ts");
const {
  parseMdsSearchColumns,
  buildMdsCompactSearchIndex,
  queryMdsCompactPage,
  materializeMdsSearchCandidate,
  formatEuroCents,
} = await import("../src/lib/data/medical-device-search-index.ts");
const { searchComuni, displayMunicipalityName } = await import("../src/lib/comuni-search.ts");
const { getMunicipalitySearchEntities } = await import("../src/lib/siope-municipality-detail.ts");
const {
  normalizeSearchText,
  searchSiteDocuments,
  searchGlobalLocalFallback,
} = await import("../src/lib/global-search.ts");
const {
  exactEuro,
  integer,
  decimal,
  compactEuro,
  billions,
  percent,
  longDate,
  shortDate,
  periodDateLabel,
} = await import("../src/lib/format.ts");

function normalizeOperatorKey(value) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^0-9A-Z]+/g, "");
}

test("anac-operator-search-index matches reference linear scan across limits, ties, accents and numeric queries", () => {
  const itCollator = new Intl.Collator("it");
  const rows = [
    { attributedAwardCount: 100, attributedValue: "500000.00", awardCount: 120, name: "ALFA COSTRUZIONI S.R.L.", ref: "op-00000001", schemaVersion: 1, searchKey: normalizeOperatorKey("ALFA COSTRUZIONI S.R.L."), yearMax: 2024, yearMin: 2020 },
    { attributedAwardCount: 90, attributedValue: "300000.00", awardCount: 120, name: "ALFA IMPIANTI S.P.A.", ref: "op-00000002", schemaVersion: 1, searchKey: normalizeOperatorKey("ALFA IMPIANTI S.P.A."), yearMax: 2022, yearMin: 2021 },
    { attributedAwardCount: 250, attributedValue: "900000.00", awardCount: 300, name: "BETA ALFA SERVIZI", ref: "op-00000003", schemaVersion: 1, searchKey: normalizeOperatorKey("BETA ALFA SERVIZI"), yearMax: 2024, yearMin: 2019 },
    { attributedAwardCount: 40, attributedValue: "12000.50", awardCount: 45, name: "SOCIETA' DELL'ALFA 2024", ref: "op-00000004", schemaVersion: 1, searchKey: normalizeOperatorKey("SOCIETA' DELL'ALFA 2024"), yearMax: 2024, yearMin: 2024 },
    { attributedAwardCount: 70, attributedValue: "44000.00", awardCount: 80, name: "CITTÀ DI MILANO SERVIZI", ref: "op-00000005", schemaVersion: 1, searchKey: normalizeOperatorKey("CITTÀ DI MILANO SERVIZI"), yearMax: 2023, yearMin: 2022 },
    { attributedAwardCount: 10, attributedValue: "0", awardCount: 10, name: "GAMMA 12345 LOGISTICA", ref: "op-00000006", schemaVersion: 1, searchKey: normalizeOperatorKey("GAMMA 12345 LOGISTICA"), yearMax: null, yearMin: null },
    { attributedAwardCount: 110, attributedValue: "1000.00", awardCount: 120, name: "ALFA-BETA GROUP", ref: "op-00000007", schemaVersion: 1, searchKey: normalizeOperatorKey("ALFA-BETA GROUP"), yearMax: 2023, yearMin: 2023 },
    { attributedAwardCount: 400, attributedValue: "1234567.89", awardCount: 500, name: "ZETA ENERGETICA", ref: "op-00000008", schemaVersion: 1, searchKey: normalizeOperatorKey("ZETA ENERGETICA"), yearMax: 2025, yearMin: 2018 },
  ];
  const jsonl = rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
  const raw = Buffer.from(jsonl, "utf8");
  const cols = parseAnacSearchColumns(raw, rows.length, 1_000, (v) => v);
  const index = buildAnacCompactSearchIndex(cols);

  const linearSearch = (rawQ, limit) => {
    const q = normalizeOperatorKey(rawQ);
    const matched = [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      if (r.searchKey.includes(q)) {
        matched.push({ r, prefix: r.searchKey.startsWith(q), idx: i });
      }
    }
    matched.sort((a, b) =>
      Number(b.prefix) - Number(a.prefix)
      || b.r.awardCount - a.r.awardCount
      || itCollator.compare(a.r.name, b.r.name)
      || a.idx - b.idx);
    return {
      matched: matched.length,
      refs: matched.slice(0, limit).map((x) => x.r.ref),
    };
  };

  for (const q of ["alf", "ALFA", "alfa beta", "citta", "Città", "12345", "dell alfa", "zet", "nonexistent"]) {
    const normQ = normalizeOperatorKey(q);
    for (const limit of [1, 3, 7, 50]) {
      const got = queryAnacCompactIndex(index, normQ, limit);
      const expected = linearSearch(q, limit);
      assert.equal(got.matched, expected.matched, `ANAC operator matched parity q=${JSON.stringify(q)} limit=${limit}`);
      assert.deepEqual(got.hits.map((hit) => hit.ref), expected.refs, `ANAC operator hits parity q=${JSON.stringify(q)} limit=${limit}`);
    }
  }
});

test("medical-device-search-index matches linear scan, handles >32 distinct years without bitmask overflow, and preserves -0.00", async () => {
  // Build 40 distinct years (2000..2039) to exercise years past index 31 (1 << 31 overflow boundary).
  const allYears = Array.from({ length: 40 }, (_, i) => String(2000 + i));
  const records = [];
  for (let i = 0; i < 40; i += 1) {
    const yr = allYears[i];
    const num = String(10000 + i);
    const ref = `dm-${i.toString(16).padStart(20, "0")}`;
    records.push({
      number: num,
      ref,
      schemaVersion: 1,
      scopes: [i % 5, 10 + (i % 3)],
      searchKey: `${num} CATETERE DISPOSITIVO Y${yr}`,
      type: i % 2 === 0 ? "1" : "2",
      years: { [yr]: { rows: i + 1, spending: `${(i + 1) * 10}.50` } },
    });
  }
  // Add a negative-zero spending row on both canonical fast-path and fallback non-canonical key-order path.
  const negZeroFast = {
    number: "99001",
    ref: "dm-00000000000000099001",
    schemaVersion: 1,
    scopes: [1],
    searchKey: "99001 SIRINGA NEGZERO FAST",
    type: "1",
    years: { "2021": { rows: 1, spending: "-0.00" } },
  };
  const negZeroFallback = {
    schemaVersion: 1,
    ref: "dm-00000000000000099002",
    type: "2",
    number: "99002",
    searchKey: "99002 SIRINGA NEGZERO FALLBACK",
    scopes: [1],
    years: { "2021": { rows: 1, spending: "-0.00" } },
  };
  records.push(negZeroFast, negZeroFallback);

  const jsonl = records.map((r) => JSON.stringify(r)).join("\n") + "\n";
  const cols = await parseMdsSearchColumns(Buffer.from(jsonl, "utf8"), records.length, 20, (v) => v);
  const index = await buildMdsCompactSearchIndex(cols);

  // Verify formatEuroCents preserves -0 and both fast & fallback rows materialize "-0.00".
  assert.equal(formatEuroCents(-0), "-0.00");
  assert.equal(formatEuroCents(0), "0.00");
  assert.equal(formatEuroCents(-125), "-1.25");
  assert.equal(materializeMdsSearchCandidate(index, 40).years["2021"].spending, "-0.00");
  assert.equal(materializeMdsSearchCandidate(index, 41).years["2021"].spending, "-0.00");

  // Verify years past index 31 (year #32 = 2031, #33 = 2032, #40 = 2039) match ONLY their exact doc
  // and NEVER wrap around onto year #0 (2000) or year #1 (2001).
  for (const targetIdx of [0, 1, 30, 31, 32, 35, 39]) {
    const yr = 2000 + targetIdx;
    const outcome = queryMdsCompactPage(index, "catetere", "CATETERE", 0, yr, -1, null, 0, 25);
    assert.equal(outcome.matched, 1, `year ${yr} (idx ${targetIdx}) must match exactly 1 record`);
    assert.equal(outcome.pageDocs[0], targetIdx, `year ${yr} must return doc ${targetIdx}`);
  }

  // Reference linear scan parity across filters, scopes, and pagination.
  const linearQuery = (q, typeCode, year, singleScopeId, start, size) => {
    const folded = q.normalize("NFKD").toUpperCase().replace(/[^0-9A-Z]+/g, "");
    const digitsOnly = /^\d+$/.test(folded);
    const hits = [];
    for (let i = 0; i < records.length; i += 1) {
      const r = records[i];
      if (!r.searchKey.includes(folded)) continue;
      if (typeCode !== 0 && Number(r.type) !== typeCode) continue;
      if (year !== null && !Object.hasOwn(r.years, String(year))) continue;
      if (singleScopeId >= 0 && !r.scopes.includes(singleScopeId)) continue;
      const score = digitsOnly && r.number === folded ? 0 : r.searchKey.startsWith(folded) ? 1 : 2;
      const totalCents = Object.values(r.years).reduce((acc, y) => {
        const [w, f] = y.spending.split(".");
        return acc + BigInt(w) * BigInt(100) + BigInt(w.startsWith("-") ? `-${f}` : f);
      }, BigInt(0));
      hits.push({ doc: i, score, totalCents, type: Number(r.type), number: r.number, ref: r.ref });
    }
    hits.sort((a, b) =>
      a.score - b.score
      || (a.totalCents === b.totalCents ? 0 : a.totalCents > b.totalCents ? -1 : 1)
      || a.type - b.type
      || a.number.localeCompare(b.number, "en", { numeric: true })
      || a.ref.localeCompare(b.ref));
    return {
      matched: hits.length,
      pageDocs: hits.slice(start, start + size).map((x) => x.doc),
    };
  };

  for (const [q, typeCode, year, scopeId, start, size] of [
    ["catetere", 0, null, -1, 0, 10],
    ["catetere", 1, null, -1, 5, 10],
    ["catetere", 0, 2033, -1, 0, 10],
    ["catetere", 0, null, 2, 0, 10],
    ["10035", 0, null, -1, 0, 10],
    ["siringa", 0, 2021, 1, 0, 10],
  ]) {
    const folded = q.normalize("NFKD").toUpperCase().replace(/[^0-9A-Z]+/g, "");
    const got = queryMdsCompactPage(index, q, folded, typeCode, year, scopeId, null, start, size);
    const exp = linearQuery(q, typeCode, year, scopeId, start, size);
    assert.equal(got.matched, exp.matched, `MDS matched parity ${q}/${typeCode}/${year}/${scopeId}`);
    assert.deepEqual([...got.pageDocs], exp.pageDocs, `MDS pageDocs parity ${q}/${typeCode}/${year}/${scopeId}`);
  }
});

test("comuni-search matches reference linear ranking and truncates fractional limits identically to Array.prototype.slice", () => {
  const entities = getMunicipalitySearchEntities();
  const collator = new Intl.Collator("it");
  const norm = (v) =>
    v.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("it-IT").replace(/[^a-z0-9]+/g, " ").trim();
  const prepared = entities
    .map((e) => ({
      hit: { codiceIpa: e.codiceIpa, name: e.denominazione, province: null, region: null, taxCode: e.codiceFiscale ?? "" },
      normName: norm(e.denominazione),
      normDisplay: norm(displayMunicipalityName(e.denominazione)),
      normCode: norm(e.codiceIpa),
    }))
    .sort((a, b) => collator.compare(a.hit.name, b.hit.name));

  const linearSearch = (q, limit) => {
    const needle = norm(q);
    if (needle.length < 2) return [];
    const matched = prepared.filter((e) => e.normName.includes(needle) || e.normCode.includes(needle));
    const rankOf = (e) => {
      if (e.normDisplay === needle) return 0;
      if (e.normDisplay.startsWith(`${needle} `)) return 1;
      if (e.normDisplay.startsWith(needle)) return 2;
      return 3;
    };
    matched.sort((a, b) => rankOf(a) - rankOf(b) || collator.compare(a.hit.name, b.hit.name));
    return matched.slice(0, limit).map((e) => e.hit.codiceIpa);
  };

  for (const q of ["ro", "roma", "san", "san giovanni", "forlì", "l'aquila", "comune di milano", "c_f205", "zzzzzz"]) {
    for (const limit of [1, 5, 12]) {
      assert.deepEqual(
        searchComuni(q, limit).map((h) => h.codiceIpa),
        linearSearch(q, limit),
        `comuni-search parity q=${JSON.stringify(q)} limit=${limit}`,
      );
    }
  }

  // Fractional limit edge cases must match Array.prototype.slice(0, limit).
  assert.equal(searchComuni("san", 2.5).length, 2);
  assert.deepEqual(
    searchComuni("san", 2.5).map((h) => h.codiceIpa),
    linearSearch("san", 2.5),
  );
  assert.equal(searchComuni("san", 0.5).length, 0);
  assert.deepEqual(
    searchComuni("roma", -1.5).map((h) => h.codiceIpa),
    linearSearch("roma", -1.5),
  );
});

test("global-search preserves NFKD normalization, apostrophe handling and deterministic local ranking", () => {
  assert.equal(normalizeSearchText("L’Aquila - Città!"), normalizeSearchText("l'aquila citta"));
  for (const q of ["sanità", "debito pubblico", "pensioni", "milano", "comune di roma", "zzzzzzzz"]) {
    const docs = searchSiteDocuments(q);
    const local = searchGlobalLocalFallback({ query: q });
    assert.ok(Array.isArray(docs));
    assert.ok(Array.isArray(local.groups));
    if (q === "zzzzzzzz") {
      assert.equal(docs.length, 0);
      assert.equal(local.total, 0);
      assert.equal(local.groups.length, 0);
    } else {
      assert.ok(local.total > 0, `expected results for ${q}`);
    }
  }
});

test("format.ts fast paths match Intl.NumberFormat and Intl.DateTimeFormat across edge cases and DST boundaries", () => {
  const euroFmt = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 2, useGrouping: "always" });
  const intFmt = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
  const dec1Fmt = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
  const dec2Fmt = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
  const pct1Fmt = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const longDateFmt = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" });
  const shortDateFmt = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Rome" });

  const values = [
    0, -0, 0.004, -0.004, 0.005, -0.005, 1.255, -1.255, 999.999, 1000, 1234.56,
    999_999.99, 1_000_000, 12_345_678.9, 1_000_000_000, 70_940_000_000, -70_940_000_000,
    1e15 + 123, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY,
  ];
  for (const v of values) {
    assert.equal(exactEuro(v), euroFmt.format(v), `exactEuro(${Object.is(v, -0) ? "-0" : v})`);
    assert.equal(integer(v), intFmt.format(v), `integer(${Object.is(v, -0) ? "-0" : v})`);
    assert.equal(decimal(v, 1), dec1Fmt.format(v), `decimal1(${Object.is(v, -0) ? "-0" : v})`);
    assert.equal(decimal(v, 2), dec2Fmt.format(v), `decimal2(${Object.is(v, -0) ? "-0" : v})`);
    assert.equal(percent(v, 1), `${pct1Fmt.format(v)}%`, `percent1(${Object.is(v, -0) ? "-0" : v})`);
    assert.equal(billions(v), dec2Fmt.format(v / 1e9), `billions(${Object.is(v, -0) ? "-0" : v})`);
    const expectedCompact = Math.abs(v) >= 1e9
      ? `${dec2Fmt.format(v / 1e9)} mld €`
      : Math.abs(v) >= 1e6
        ? `${dec1Fmt.format(v / 1e6)} mln €`
        : euroFmt.format(v);
    assert.equal(compactEuro(v), expectedCompact, `compactEuro(${Object.is(v, -0) ? "-0" : v})`);
  }

  const dates = [
    "1900-02-28", "2000-02-29", "2024-02-29", "2026-03-29T00:30:00Z", "2026-03-29T01:30:00Z",
    "2026-03-29T22:30:00Z", "2026-10-25T00:30:00Z", "2026-10-25T01:30:00Z", "2026-10-25T23:30:00Z",
    "2025-12-31T23:30:00Z", "2099-12-31T23:00:00Z", "2026-06-15T12:00:00+02:00",
  ];
  for (const d of dates) {
    assert.equal(longDate(d), longDateFmt.format(new Date(d)), `longDate(${d})`);
    assert.equal(shortDate(d), shortDateFmt.format(new Date(d)), `shortDate(${d})`);
  }
  assert.equal(periodDateLabel("2026-02-31"), "2026-02-31");
  assert.equal(periodDateLabel("2026-09-30"), longDateFmt.format(new Date("2026-09-30T12:00:00Z")));
});
