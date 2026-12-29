import "server-only";

/**
 * One JSON answer from a route of this site. The caller of the MCP never
 * chooses the host, and nothing of the request is forwarded.
 */
export async function readOwnApi(url: URL, options: { headers?: Record<string, string>; maxBytes: number; signal?: AbortSignal; unavailable: string }): Promise<{ status: number; ok: boolean; payload: unknown }> {
  const deadline = AbortSignal.timeout(11_000);
  const response = await fetch(url, {
    headers: { Accept: "application/json", ...options.headers }, redirect: "error", cache: "no-store",
    signal: options.signal ? AbortSignal.any([options.signal, deadline]) : deadline,
  });
  const text = await response.text();
  if (Buffer.byteLength(text) > options.maxBytes) throw new Error("Risposta troppo grande: usa un filtro o un limit più basso.");
  try {
    return { status: response.status, ok: response.ok, payload: JSON.parse(text) };
  } catch {
    throw new Error(`${options.unavailable} (HTTP ${response.status}).`);
  }
}
