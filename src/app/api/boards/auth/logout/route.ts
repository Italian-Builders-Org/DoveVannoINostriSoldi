import { NextResponse } from "next/server";
import { readBoundedJson, rejectPublicPost } from "@/lib/http/public-post-guard";
import { boardsSessionCookieName, sessionCookieOptions } from "@/lib/boards/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GUARD = { maxRequestBytes: 1024 } as const;

export async function POST(request: Request) {
  const rejected = rejectPublicPost(request, GUARD);
  if (rejected) return rejected;
  const body = await readBoundedJson(request, GUARD);
  if (body instanceof Response) return body;
  const local = !process.env.VERCEL;
  const response = NextResponse.json({ ok: true, redirectTo: "/accedi" });
  response.cookies.set(boardsSessionCookieName(), "", {
    ...sessionCookieOptions(local),
    maxAge: 0,
  });
  return response;
}
