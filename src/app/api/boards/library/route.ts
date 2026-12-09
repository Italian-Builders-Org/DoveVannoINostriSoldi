import { NextResponse } from "next/server";
import { readBoundedJson, rejectPublicPost } from "@/lib/http/public-post-guard";
import {
  createCloudBoard,
  isCloudBoardsEnabled,
  listCloudBoards,
} from "@/lib/boards/cloud-store";
import { requireBoardsApiSession } from "@/lib/boards/api-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GUARD = { maxRequestBytes: 8 * 1024 } as const;

export async function GET() {
  const auth = await requireBoardsApiSession();
  if (auth.response) return auth.response;
  const session = auth.session;
  if (!isCloudBoardsEnabled()) {
    return NextResponse.json({ storage: "local", boards: [] as const });
  }
  try {
    const boards = await listCloudBoards(session.userId);
    return NextResponse.json({ storage: "cloud", boards });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Lettura board non riuscita.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const rejected = rejectPublicPost(request, GUARD);
  if (rejected) return rejected;
  const body = await readBoundedJson(request, GUARD);
  if (body instanceof Response) return body;
  const auth = await requireBoardsApiSession();
  if (auth.response) return auth.response;
  const session = auth.session;
  if (!isCloudBoardsEnabled()) {
    return NextResponse.json(
      { error: "Storage cloud non configurato. In anteprima locale usa localStorage." },
      { status: 503 },
    );
  }

  const record = typeof body === "object" && body ? (body as Record<string, unknown>) : {};
  const title = typeof record.title === "string" ? record.title : undefined;
  const category = typeof record.category === "string" ? record.category : undefined;

  try {
    const created = await createCloudBoard(session.userId, { title, category });
    return NextResponse.json({ storage: "cloud", board: created.meta, document: created.document });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Creazione non riuscita.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
