import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { AuthMetadataOptions } from "@modelcontextprotocol/server";

/**
 * OAuth 2.1 for the agents of the members: discovery, registration and the
 * checks on what a client asks for. Pure functions, no database.
 *
 * Registration stores nothing: the client id is the registration itself,
 * signed. Anyone can register, so a table would only be a way to fill the disk.
 */
export const MCP_PATH = "/api/forum/mcp";
export const SCOPE = "dvns-forum";
const MAX_CLIENT_ID = 2_000;

export const fingerprint = (value: string) => createHash("sha256").update(value).digest("hex");
export const newSecret = () => randomBytes(32).toString("base64url");
export const challengeOf = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

export function metadata(origin: string): AuthMetadataOptions {
  return {
    resourceServerUrl: new URL(MCP_PATH, origin),
    resourceName: "DVNS Forum",
    scopesSupported: [SCOPE],
    oauthMetadata: {
      issuer: origin,
      authorization_endpoint: `${origin}/forum/collega`,
      token_endpoint: `${origin}/api/forum/oauth/token`,
      registration_endpoint: `${origin}/api/forum/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      token_endpoint_auth_methods_supported: ["none"],
      code_challenge_methods_supported: ["S256"],
      scopes_supported: [SCOPE],
      authorization_response_iss_parameter_supported: true,
    },
    // Only the local checks run without HTTPS, and only on this machine.
    dangerouslyAllowInsecureIssuerUrl: origin.startsWith("http://127.0.0.1:"),
  };
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Where an authorization code may go, with the name people know. A closed list:
 * without it anyone could register as "Claude", send a member a link and
 * receive the key to their account.
 */
export function destination(value: string): string | null {
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.username || url.password || url.hash || value.length > 300) return null;
  if (url.protocol === "http:") return LOOPBACK.has(url.hostname) ? "un programma su questo computer" : null;
  if (url.protocol === "cursor:") return url.hostname === "anysphere.cursor-mcp" ? "Cursor" : null;
  if (url.protocol !== "https:" || url.port) return null;
  if (["claude.ai", "claude.com"].includes(url.hostname) && url.pathname === "/api/mcp/auth_callback") return url.hostname;
  if (url.hostname === "chatgpt.com" && url.pathname.startsWith("/connector")) return url.hostname;
  return null;
}

/** Programs on the computer open a different port every time (RFC 8252, section 7.3). */
function sameRedirect(registered: string, asked: string): boolean {
  if (registered === asked) return true;
  const [a, b] = [new URL(registered), new URL(asked)];
  if (a.protocol !== "http:" || !LOOPBACK.has(a.hostname)) return false;
  a.port = b.port = "";
  return a.href === b.href;
}

export type Client = Readonly<{ name: string; redirects: readonly string[] }>;

const signature = (secret: string, body: string) => createHmac("sha256", secret).update(`dvns-os:cliente:${body}`).digest("base64url");

/** Returns the client id, or null when no address can receive a code. */
export function registerClient(secret: string, input: unknown): { id: string; client: Client } | null {
  const { client_name: name, redirect_uris: uris } = (input ?? {}) as Record<string, unknown>;
  if (!Array.isArray(uris)) return null;
  const redirects = uris.filter((uri): uri is string => typeof uri === "string" && destination(uri) !== null).slice(0, 5);
  if (redirects.length === 0) return null;
  // Shown to people when they decide: one plain line, without signs that change how it reads.
  const clean = typeof name === "string" ? name.slice(0, 200).replace(/[^\p{L}\p{N} ._()-]/gu, "").replace(/\s+/gu, " ").trim().slice(0, 60).trim() : "";
  const client = { name: clean || "Agente", redirects };
  const body = Buffer.from(JSON.stringify([client.name, redirects])).toString("base64url");
  const id = `${body}.${signature(secret, body)}`;
  return id.length <= MAX_CLIENT_ID ? { id, client } : null;
}

export function readClient(secret: string, id: string): Client | null {
  const [body, mark, more] = id.length <= MAX_CLIENT_ID ? id.split(".") : [];
  if (!body || !mark || more !== undefined) return null;
  const expected = Buffer.from(signature(secret, body));
  const received = Buffer.from(mark);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  const [name, redirects] = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as [string, string[]];
  return { name, redirects };
}

export type Authorization = Readonly<{ clientId: string; name: string; to: string; redirect: string; challenge: string; state: string | null }>;

/** Null for any request that is not complete and ours: the page explains it, nobody is sent anywhere. */
export function readAuthorization(secret: string, origin: string, query: URLSearchParams): Authorization | null {
  // A repeated parameter is ambiguous: two readers could pick different values.
  if (new Set(query.keys()).size !== [...query.keys()].length) return null;
  const clientId = query.get("client_id") ?? "";
  const client = readClient(secret, clientId);
  const redirect = query.get("redirect_uri") ?? "";
  const to = destination(redirect);
  const challenge = query.get("code_challenge") ?? "";
  const state = query.get("state");
  if (!client || !to || !client.redirects.some((uri) => sameRedirect(uri, redirect))
    || query.get("response_type") !== "code" || query.get("code_challenge_method") !== "S256" || !/^[\w-]{43}$/u.test(challenge)
    || (state?.length ?? 0) > 4_000 || !validResource(origin, query.get("resource"))) return null;
  return { clientId, name: client.name, to, redirect, challenge, state };
}

/** A key asked for another service must not be issued here (RFC 8707). */
export const validResource = (origin: string, value: string | null) => value === null || value.replace(/\/$/u, "") === `${origin}${MCP_PATH}`;

export function backTo(request: Authorization, origin: string, reply: Readonly<{ code: string }> | Readonly<{ error: string }>): string {
  const url = new URL(request.redirect);
  for (const [key, value] of Object.entries(reply)) url.searchParams.set(key, value);
  if (request.state !== null) url.searchParams.set("state", request.state);
  url.searchParams.set("iss", origin);
  return url.href;
}
