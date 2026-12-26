import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authorizeUrl } from "@/lib/os/github";
import { osOrigin } from "@/lib/os/outside";
import { currentSession } from "@/lib/os/session";
import { osEnabled, store } from "@/lib/os/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Sends an accepted member to GitHub, to allow DVNS OS to write in their name. */
export async function GET() {
  if (!osEnabled()) return new Response(null, { status: 404 });
  const session = await currentSession();
  const viewer = session ? await store.viewer(session) : null;
  if (viewer?.stato !== "attivo") return NextResponse.redirect(`${osOrigin()}/os/entra`);
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const url = authorizeUrl(state, verifier);
  if (!url) return NextResponse.redirect(`${osOrigin()}/os/profilo/modifica?github=non-disponibile`);
  (await cookies()).set("dvns_os_github", `${state}.${verifier}`, {
    httpOnly: true, sameSite: "lax", secure: Boolean(process.env.VERCEL), path: "/api/os/github", maxAge: 600,
  });
  return NextResponse.redirect(url);
}
