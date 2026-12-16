/** Per-phase wall clock inside a parent request; aborts with TimeoutError for slow-provider fallback. */
export async function runWithPhaseDeadline<T>(
  parentSignal: AbortSignal,
  timeoutMs: number,
  operation: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1) throw new Error("Phase deadline must be a positive integer");
  parentSignal.throwIfAborted();
  const controller = new AbortController();
  const signal = AbortSignal.any([parentSignal, controller.signal]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort(new DOMException("Assistant phase deadline exceeded", "TimeoutError"));
      reject(new DOMException("Assistant phase deadline exceeded", "TimeoutError"));
    }, timeoutMs);
  });
  try {
    return await Promise.race([operation(signal), deadline]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function isPhaseTimeout(error: unknown): boolean {
  return error instanceof DOMException && error.name === "TimeoutError" && error.message.includes("phase deadline");
}