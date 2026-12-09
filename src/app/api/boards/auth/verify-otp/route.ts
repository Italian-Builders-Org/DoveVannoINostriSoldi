import { NextResponse } from "next/server";
import { readBoundedJson, rejectPublicPost } from "@/lib/http/public-post-guard";
import { verifyBoardsOtp } from "@/lib/boards/otp";
import {
  boardsSessionCookieName,
  buildSessionCookieValue,
  sessionCookieOptions,
  userIdFromEmail,
} from "@/lib/boards/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GUARD = { maxRequestBytes: 8 * 1024 } as const;

export async function POST(request: Request) {
  const rejected = rejectPublicPost(request, GUARD);
  if (rejected) return rejected;
  const body = await readBoundedJson(request, GUARD);
  if (body instanceof Response) return body;
  const record = typeof body === "object" && body ? (body as Record<string, unknown>) : {};
  const email = typeof record.email === "string" ? record.email : "";
  const code = typeof record.code === "string" ? record.code : "";
  const result = await verifyBoardsOtp(email, code);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  const value = buildSessionCookieValue({
    email: result.email,
    userId: result.userId || userIdFromEmail(result.email),
    issuedAt: Date.now(),
  });
  if (!value) {
    return NextResponse.json({ error: "Sessione non configurabile." }, { status: 503 });
  }

  const local = !process.env.VERCEL;
  const response = NextResponse.json({ ok: true, email: result.email, redirectTo: "/dashboard" });
  response.cookies.set(boardsSessionCookieName(), value, sessionCookieOptions(local));
  return response;
}
