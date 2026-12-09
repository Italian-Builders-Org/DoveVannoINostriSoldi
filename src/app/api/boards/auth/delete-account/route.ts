import { NextResponse } from "next/server";
import { readBoundedJson, rejectPublicPost } from "@/lib/http/public-post-guard";
import { boardsAuthMode } from "@/lib/boards/auth-mode";
import { deleteCloudAccountData, isCloudBoardsEnabled } from "@/lib/boards/cloud-store";
import { requireBoardsApiSession } from "@/lib/boards/api-session";
import {
  boardsSessionCookieName,
  sessionCookieOptions,
} from "@/lib/boards/session";
import { supabaseAdminDeleteUser } from "@/lib/boards/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GUARD = { maxRequestBytes: 8 * 1024 } as const;

/** Conferma tipizzata: evita click accidentali. */
export const DELETE_ACCOUNT_CONFIRMATION = "ELIMINA";

export async function POST(request: Request) {
  const rejected = rejectPublicPost(request, GUARD);
  if (rejected) return rejected;
  const body = await readBoundedJson(request, GUARD);
  if (body instanceof Response) return body;
  const auth = await requireBoardsApiSession();
  if (auth.response) return auth.response;
  const session = auth.session;

  const record = typeof body === "object" && body ? (body as Record<string, unknown>) : {};
  const confirm = typeof record.confirm === "string" ? record.confirm.trim() : "";
  if (confirm !== DELETE_ACCOUNT_CONFIRMATION) {
    return NextResponse.json(
      {
        error: `Per confermare digita esattamente ${DELETE_ACCOUNT_CONFIRMATION}.`,
      },
      { status: 400 },
    );
  }

  const mode = boardsAuthMode();
  if (mode === "unavailable") {
    return NextResponse.json({ error: "Servizio account non disponibile." }, { status: 503 });
  }

  try {
    if (mode === "supabase" && isCloudBoardsEnabled()) {
      await deleteCloudAccountData(session.userId);
      await supabaseAdminDeleteUser(session.userId);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Cancellazione non riuscita.";
    return NextResponse.json({ error: message }, { status: 502 });
  }

  const local = !process.env.VERCEL;
  const response = NextResponse.json({
    ok: true,
    redirectTo: "/accedi",
    clearLocalUserId: session.userId,
  });
  response.cookies.set(boardsSessionCookieName(), "", {
    ...sessionCookieOptions(local),
    maxAge: 0,
  });
  return response;
}
