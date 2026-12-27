import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import type { Viewer } from "@/lib/os/model";
import { osOrigin } from "@/lib/os/outside";
import { osEnabled, store } from "@/lib/os/store";

const COOKIE = "dvns_os";
const SIXTY_DAYS = 60 * 24 * 60 * 60;

/** The database keeps this, so a copy of the table does not open any account. */
const fingerprint = (token: string) => createHash("sha256").update(token).digest("hex");

export const newSessionToken = () => randomBytes(32).toString("base64url");
export { fingerprint };

/** Fingerprint of the current session, or null for visitors. */
export async function currentSession(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  return token && /^[\w-]{43}$/u.test(token) ? fingerprint(token) : null;
}

export async function startSession(token: string): Promise<void> {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: osOrigin().startsWith("https:"), path: "/", maxAge: SIXTY_DAYS,
  });
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

/** For the browser: whose notices these are and from which sign-in. Neither half can be turned back into what it comes from. */
export const phoneMark = (session: string, name: string) => [`nome:${name}`, `segno:${session}`].map((part) => fingerprint(part).slice(0, 16)).join(".");

export type Access = Readonly<{ session: string | null; viewer: Viewer | null }>;

/** One read for each request, shared by the layout and the page. */
export const readAccess = cache(async (): Promise<Access> => {
  // The cookie comes first: it keeps these pages out of the build, where the missing database would make them 404 forever.
  const session = await currentSession();
  if (!osEnabled()) notFound();
  const viewer = session ? await store.viewer(session) : null;
  return { session: viewer ? session : null, viewer };
});
