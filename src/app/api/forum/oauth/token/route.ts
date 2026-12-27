import { readBoundedBody } from "@/lib/http/public-post-guard";
import { agentsOpen, json, missing, oauthError } from "@/lib/os/agent-http";
import { challengeOf, fingerprint, newSecret, readClient, SCOPE, validResource } from "@/lib/os/agent-oauth";
import { osSecret } from "@/lib/os/github";
import { osOrigin } from "@/lib/os/outside";
import { store } from "@/lib/os/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

/** Gives an agent its keys: the first time for the code the member allowed, then for the last refresh token. */
export async function POST(request: Request): Promise<Response> {
  if (!agentsOpen(request)) return missing();
  const body = await readBoundedBody(request, { maxRequestBytes: 20_000 });
  if (body instanceof Response) return body;
  const input = new URLSearchParams(body);
  const value = (name: string) => input.get(name) ?? "";
  const grant = value("grant_type");
  if (grant !== "authorization_code" && grant !== "refresh_token") return oauthError("unsupported_grant_type");
  if (!readClient(osSecret()!, value("client_id"))) return oauthError("invalid_client", 401);
  if (!validResource(osOrigin(), input.get("resource"))) return oauthError("invalid_target");
  const client = fingerprint(value("client_id"));
  const [key, refresh] = [newSecret(), newSecret()];
  let done: boolean;
  try {
    if (grant === "authorization_code") {
      const verifier = value("code_verifier");
      if (!/^[\w.~-]{43,128}$/u.test(verifier)) return oauthError("invalid_grant");
      done = await store.exchangeCode({
        code: fingerprint(value("code")), client, redirect: value("redirect_uri"), challenge: challengeOf(verifier), key: fingerprint(key), refresh: fingerprint(refresh),
      });
    } else {
      done = await store.refreshAgent({ refresh: fingerprint(value("refresh_token")), client, key: fingerprint(key), next: fingerprint(refresh) });
    }
  } catch (error) {
    console.error(`[dvns-os] chiavi agente: ${error instanceof Error && error.message.startsWith("Database DVNS Forum") ? error.message : "non riuscito"}`);
    return oauthError("server_error", 500);
  }
  return done ? json({ access_token: key, token_type: "Bearer", expires_in: 3_600, refresh_token: refresh, scope: SCOPE }) : oauthError("invalid_grant");
}
