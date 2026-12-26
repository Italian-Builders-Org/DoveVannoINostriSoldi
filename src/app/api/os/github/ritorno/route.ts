import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { linkAccount } from "@/lib/os/github";
import { osOrigin } from "@/lib/os/outside";
import { currentSession } from "@/lib/os/session";
import { OsRefusal, osEnabled } from "@/lib/os/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const back = (outcome: string) => NextResponse.redirect(`${osOrigin()}/os/profilo/modifica?github=${outcome}`);

export async function GET(request: Request) {
  if (!osEnabled()) return new Response(null, { status: 404 });
  const query = new URL(request.url).searchParams;
  const jar = await cookies();
  const [state = "", verifier = ""] = (jar.get("dvns_os_github")?.value ?? "").split(".");
  jar.delete({ name: "dvns_os_github", path: "/api/os/github" });
  const received = Buffer.from(query.get("state") ?? "");
  const expected = Buffer.from(state);
  const code = query.get("code") ?? "";
  const session = await currentSession();
  if (!session || !state || received.length !== expected.length || !timingSafeEqual(received, expected) || !/^[\w-]{1,200}$/u.test(code)) {
    return back("annullato");
  }
  try {
    await linkAccount(session, code, verifier);
    return back("collegato");
  } catch (error) {
    if (error instanceof OsRefusal && error.code === "github_gia_usato") return back("gia-usato");
    console.error("[dvns-os] collegamento GitHub non riuscito");
    return back("errore");
  }
}
