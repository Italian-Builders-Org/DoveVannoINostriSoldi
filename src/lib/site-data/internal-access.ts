import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { selectedDatabaseUrl } from "@/lib/snapshot-database";

/**
 * The generic reader answers the MCP server only: a public URL returning any
 * published file would be the easiest way to copy the whole site. Both sides
 * run on the same deployment and derive a short-lived key from a secret they
 * already share, so there is no new credential to store.
 */
export const INTERNAL_HEADER = "x-dvns-interno";
const WINDOW_MS = 5 * 60 * 1000;

function secret(): string | null {
  const shared = selectedDatabaseUrl();
  if (shared) return shared;
  // Without a secret the door stays shut online; a local copy has nothing to protect.
  return process.env.VERCEL === "1" ? null : "copia-locale";
}
const keyFor = (value: string, window: number): string => createHmac("sha256", value).update(`dati-sito:${window}`).digest("hex");

export function internalKey(now = Date.now()): string | null {
  const value = secret();
  return value ? keyFor(value, Math.floor(now / WINDOW_MS)) : null;
}

export function isInternalRequest(request: Request, now = Date.now()): boolean {
  const value = secret(), received = request.headers.get(INTERNAL_HEADER) ?? "";
  if (!value || !/^[0-9a-f]{64}$/u.test(received)) return false;
  const window = Math.floor(now / WINDOW_MS), given = Buffer.from(received);
  return [window, window - 1, window + 1].some((at) => timingSafeEqual(given, Buffer.from(keyFor(value, at))));
}
