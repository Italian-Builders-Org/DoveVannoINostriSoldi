import { readBoundedBody } from "@/lib/http/public-post-guard";
import { agentsOpen, json, missing, oauthError } from "@/lib/os/agent-http";
import { registerClient, SCOPE } from "@/lib/os/agent-oauth";
import { osSecret } from "@/lib/os/github";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Dynamic client registration (RFC 7591). Nothing is stored: the id carries the registration. */
export async function POST(request: Request): Promise<Response> {
  if (!agentsOpen(request)) return missing();
  const body = await readBoundedBody(request, { maxRequestBytes: 20_000 });
  if (body instanceof Response) return body;
  let input: unknown;
  try { input = JSON.parse(body); } catch { return oauthError("invalid_client_metadata"); }
  const registered = registerClient(osSecret()!, input);
  if (!registered) return oauthError("invalid_redirect_uri");
  return json({
    client_id: registered.id, client_name: registered.client.name, redirect_uris: registered.client.redirects,
    grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none", scope: SCOPE,
  }, 201);
}
