import { revalidateTag } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { jsonResponse, readBoundedBody } from "@/lib/http/public-post-guard";
import { commentSchema, issueSchema, osSecret, pushToGitHub, receiveComment, receiveIssue, REPO } from "@/lib/os/github";
import { validSignature } from "@/lib/os/github-text";
import { osEnabled, store } from "@/lib/os/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const event = z.object({
  action: z.string(),
  repository: z.object({ full_name: z.string() }),
  issue: issueSchema,
  comment: commentSchema.optional(),
});

/** GitHub calls this address for every change to issues and comments. */
export async function POST(request: Request) {
  const webhookSecret = (process.env.DVNS_OS_GITHUB_WEBHOOK_SECRET ?? "").trim();
  const secret = osSecret();
  if (!osEnabled() || !secret || webhookSecret.length < 20) return jsonResponse({ ok: false }, 503);

  const body = await readBoundedBody(request, { maxRequestBytes: 2_000_000 });
  if (body instanceof Response) return body;
  if (!validSignature(webhookSecret, body, request.headers.get("x-hub-signature-256"))) return jsonResponse({ ok: false }, 401);

  const kind = request.headers.get("x-github-event");
  if (kind !== "issues" && kind !== "issue_comment") return jsonResponse({ ok: true, ignored: true });
  let parsed;
  try {
    parsed = event.safeParse(JSON.parse(body));
  } catch {
    return jsonResponse({ ok: false }, 400);
  }
  if (!parsed.success) return jsonResponse({ ok: false }, 400);
  const { action, repository, issue, comment } = parsed.data;
  if (repository.full_name.toLowerCase() !== REPO.toLowerCase() || issue.pull_request) return jsonResponse({ ok: true, ignored: true });

  try {
    if (kind === "issues") {
      if (action === "deleted" || action === "transferred") await store.deletedOnGitHub("discussione", issue.number);
      else await receiveIssue(issue, secret);
    } else if (comment) {
      if (action === "deleted") await store.deletedOnGitHub("commento", comment.id);
      else {
        await receiveIssue(issue, secret);
        await receiveComment(issue.number, comment, secret);
      }
    }
  } catch (error) {
    // GitHub keeps the delivery, and an administrator can load the issues again.
    console.error(`[dvns-os] webhook ${kind}.${action}: ${error instanceof Error ? error.message : "errore"}`);
    return jsonResponse({ ok: false }, 503);
  }
  revalidateTag("dvns-os", { expire: 0 });
  after(() => pushToGitHub().catch(() => undefined));
  return jsonResponse({ ok: true });
}
