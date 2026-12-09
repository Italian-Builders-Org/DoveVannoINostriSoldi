import type { BoardTileFilters } from "@/lib/data/boards-document";
import type { BoardTileSeriesPayload } from "@/lib/boards/tile-series";

const DEFAULT_TRANSIENT_RETRIES = 5;
const DEFAULT_RETRY_DELAY_MS = 2_000;
const MAX_RETRY_DELAY_MS = 5_000;
const MAX_CONCURRENT_TILE_DATA_REQUESTS = 3;

let activeTileDataRequests = 0;
const waitingTileDataRequests: (() => void)[] = [];

type FetchBoardTileDataInput = {
  datasetId: string;
  filters?: BoardTileFilters;
  shareToken?: string;
};

type FetchBoardTileDataOptions = {
  signal?: AbortSignal;
  retries?: number;
  fetchImpl?: typeof fetch;
};

function retryDelayMs(response: Response): number {
  const raw = response.headers.get("retry-after");
  if (!raw) return DEFAULT_RETRY_DELAY_MS;
  const seconds = Number.parseInt(raw, 10);
  if (!Number.isFinite(seconds) || seconds < 0) return DEFAULT_RETRY_DELAY_MS;
  return Math.min(seconds * 1_000, MAX_RETRY_DELAY_MS);
}

function abortError(): DOMException {
  return new DOMException("The operation was aborted.", "AbortError");
}

function tileDataSlotRelease(): () => void {
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const next = waitingTileDataRequests.shift();
    if (next) {
      next();
    } else {
      activeTileDataRequests -= 1;
    }
  };
}

async function acquireTileDataSlot(signal?: AbortSignal): Promise<() => void> {
  if (signal?.aborted) throw abortError();
  if (activeTileDataRequests < MAX_CONCURRENT_TILE_DATA_REQUESTS) {
    activeTileDataRequests += 1;
    return tileDataSlotRelease();
  }
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort);
    };
    const waiter = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      const index = waitingTileDataRequests.indexOf(waiter);
      if (index >= 0) waitingTileDataRequests.splice(index, 1);
      cleanup();
      reject(abortError());
    };
    waitingTileDataRequests.push(waiter);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
  const release = tileDataSlotRelease();
  if (signal?.aborted) {
    release();
    throw abortError();
  }
  return release;
}

function waitForRetry(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(abortError());
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Legge una tile remota, ritentando solo la saturazione transitoria segnalata dal server. */
export async function fetchBoardTileData(
  input: FetchBoardTileDataInput,
  options: FetchBoardTileDataOptions = {},
): Promise<BoardTileSeriesPayload> {
  const fetcher = options.fetchImpl ?? fetch;
  const retries = options.retries ?? DEFAULT_TRANSIENT_RETRIES;
  for (let attempt = 0; ; attempt += 1) {
    const release = await acquireTileDataSlot(options.signal);
    let response: Response;
    let data: { error?: string; payload?: BoardTileSeriesPayload };
    try {
      response = await fetcher("/api/boards/tile-data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          datasetId: input.datasetId,
          filters: input.filters,
          ...(input.shareToken ? { shareToken: input.shareToken } : {}),
        }),
        signal: options.signal,
        credentials: "same-origin",
      });
      data = (await response.json().catch(() => ({}))) as {
        error?: string;
        payload?: BoardTileSeriesPayload;
      };
    } finally {
      release();
    }
    if (response.status === 503 && response.headers.has("retry-after") && attempt < retries) {
      await waitForRetry(retryDelayMs(response), options.signal);
      continue;
    }
    if (!response.ok || !data.payload) {
      throw new Error(data.error ?? "Dati non disponibili.");
    }
    return data.payload;
  }
}
