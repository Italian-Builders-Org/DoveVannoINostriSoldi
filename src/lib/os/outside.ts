import "server-only";
import { PUBLIC_OS_URL } from "@/lib/site";

/**
 * Local end-to-end checks replace GitHub, the mail and the push services with one fake
 * server on this machine. On Vercel the setting is ignored.
 */
export function outsideOrigin(origin: string): string {
  const fake = process.env.DVNS_OS_FAKE_SERVICES;
  if (!process.env.VERCEL && fake && /^http:\/\/127\.0\.0\.1:\d{2,5}$/u.test(fake)) return `${fake}/${new URL(origin).hostname}`;
  return origin;
}

/** The same for a whole address. */
export function outsideAddress(address: URL): URL {
  const origin = outsideOrigin(address.origin);
  return origin === address.origin ? address : new URL(`${origin}${address.pathname}${address.search}`);
}

/** Address used in emails and on GitHub, never taken from the request. */
export function osOrigin(): string {
  const local = process.env.DVNS_OS_LOCAL_ORIGIN;
  if (!process.env.VERCEL && local && /^http:\/\/127\.0\.0\.1:\d{2,5}$/u.test(local)) return local;
  return PUBLIC_OS_URL;
}
