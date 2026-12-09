import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { fetchBoardTileData } = await import("../src/lib/boards/tile-data-client.ts");

function successResponse() {
  return new Response(JSON.stringify({
    payload: {
      datasetId: "siope_comuni",
      title: "Serie",
      periodLabel: "2025",
      unitLabel: "euro",
      caveat: null,
      provenance: {
        readAt: "2026-01-01T00:00:00.000Z",
        periodLabel: "2025",
        caveat: null,
        sourceIds: [],
        datasetId: "siope_comuni",
      },
      series: [],
      points: [],
      kpi: null,
    },
  }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function saturatedResponse() {
  return new Response(JSON.stringify({ error: "Servizio temporaneamente saturo." }), {
    status: 503,
    headers: { "content-type": "application/json", "retry-after": "0" },
  });
}

function flushMicrotasks() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

test("fetchBoardTileData retries a transient tile-data saturation response", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return calls === 1 ? saturatedResponse() : successResponse();
  };

  try {
    const payload = await fetchBoardTileData(
      { datasetId: "siope_comuni", filters: { year: 2025 } },
      { retries: 2 },
    );
    assert.equal(payload.datasetId, "siope_comuni");
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetchBoardTileData bounds retries when saturation persists", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return saturatedResponse();
  };

  try {
    await assert.rejects(
      fetchBoardTileData({ datasetId: "siope_comuni", filters: {} }, { retries: 2 }),
      /satur/i,
    );
    assert.equal(calls, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetchBoardTileData bounds browser fan-out before it reaches the server limit", async () => {
  const originalFetch = globalThis.fetch;
  const completions = [];
  let calls = 0;
  let active = 0;
  let maxActive = 0;
  globalThis.fetch = () => {
    calls += 1;
    active += 1;
    maxActive = Math.max(maxActive, active);
    return new Promise((resolve) => {
      completions.push(() => {
        active -= 1;
        resolve(successResponse());
      });
    });
  };

  try {
    const requests = Array.from({ length: 5 }, () =>
      fetchBoardTileData({ datasetId: "siope_comuni", filters: {} }, { retries: 0 }),
    );
    await flushMicrotasks();
    assert.equal(calls, 3);
    assert.equal(maxActive, 3);

    for (let index = 0; index < 5; index += 1) {
      const complete = completions.shift();
      assert.ok(complete);
      complete();
      await flushMicrotasks();
    }
    await Promise.all(requests);
    assert.equal(maxActive, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
