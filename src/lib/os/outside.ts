import "server-only";
import { PUBLIC_OS_URL } from "@/lib/site";

/**
 * Local end-to-end checks replace GitHub and the mail service with one fake
 * server on this machine. On Vercel the setting is ignored.
 */
export function outsideOrigin(origin: "https://api.github.com" | "https://github.com" | "https://api.resend.com"): string {
  const fake = process.env.DVNS_OS_FAKE_SERVICES;
  if (!process.env.VERCEL && fake && /^http:\/\/127\.0\.0\.1:\d{2,5}$/u.test(fake)) return `${fake}/${new URL(origin).hostname}`;
  return origin;
}

/** Address used in emails and on GitHub, never taken from the request. */
export function osOrigin(): string {
  const local = process.env.DVNS_OS_LOCAL_ORIGIN;
  if (!process.env.VERCEL && local && /^http:\/\/127\.0\.0\.1:\d{2,5}$/u.test(local)) return local;
  return PUBLIC_OS_URL;
}
