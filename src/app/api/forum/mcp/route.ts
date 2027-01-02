import { createMcpHandler, getOAuthProtectedResourceMetadataUrl, OAuthError, OAuthErrorCode, requireBearerAuth } from "@modelcontextprotocol/server";
import { readBoundedBody } from "@/lib/http/public-post-guard";
import { runMcpExchangeWithDeadline } from "@/lib/mcp/request-deadline";
import { agentsOpen, missing } from "@/lib/os/agent-http";
import { fingerprint, MCP_PATH, SCOPE } from "@/lib/os/agent-oauth";
import { createAgentServer } from "@/lib/os/agent-server";
import { osOrigin } from "@/lib/os/outside";
import { store } from "@/lib/os/store";
import { SlidingWindowLimiter } from "@/lib/report/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const MAX_BYTES = 100_000;
/** Per warm instance and per connection; the database limits what stays written. */
const calls = new SlidingWindowLimiter({ windowMs: 60_000, max: 60 });

const handler = createMcpHandler(createAgentServer, {
  // The message could quote what the agent sent: only the fact goes to the logs.
  onerror: () => console.error("[dvns-os] richiesta MCP non riuscita"),
});

async function verifyAccessToken(token: string) {
  const key = fingerprint(token);
  const connection = await store.agentKey(key);
  if (!connection) throw new OAuthError(OAuthErrorCode.InvalidToken, "Collegamento scaduto o chiuso");
  return { token, clientId: "dvns-os", scopes: [SCOPE], expiresAt: connection.scade, extra: { key, connection: connection.id } };
}

function secure(response: Response): Response {
  response.headers.set("cache-control", "private, no-store");
  response.headers.set("x-content-type-options", "nosniff");
  return response;
}

export async function POST(request: Request): Promise<Response> {
  if (!agentsOpen(request)) return missing();
  const gate = requireBearerAuth({
    verifier: { verifyAccessToken }, requiredScopes: [SCOPE],
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(new URL(MCP_PATH, osOrigin())),
  });
  const authInfo = await gate(request);
  if (authInfo instanceof Response) return secure(authInfo);
  // Not the key: a program can change it as often as it likes.
  if (!calls.consume(String(authInfo.extra?.connection))) {
    return secure(Response.json({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "Troppe richieste. Riprova tra un minuto." } }, { status: 429, headers: { "retry-after": "60" } }));
  }
  const body = await readBoundedBody(request, { maxRequestBytes: MAX_BYTES });
  if (body instanceof Response) return body;
  let message: { id?: string | number; method?: string } | null = null;
  try { message = JSON.parse(body); } catch { /* the handler answers with the protocol's own error */ }
  return secure(await runMcpExchangeWithDeadline(
    new Request(request.url, { method: "POST", headers: request.headers, body, signal: request.signal }),
    (timed) => handler.fetch(timed, { authInfo }),
    12_000,
    // Nothing changes while an agent listens: the stream opens, as the protocol asks, and closes soon.
    { requestId: () => message?.id ?? null, isSubscription: () => message?.method === "subscriptions/listen", subscriptionLifetimeMs: 3_000 },
  ));
}

export function GET(request: Request): Response {
  return agentsOpen(request) ? secure(new Response(null, { status: 405, headers: { allow: "POST" } })) : missing();
}
