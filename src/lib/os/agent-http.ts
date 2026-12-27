import "server-only";
import { oauthMetadataResponse } from "@modelcontextprotocol/server";
import { metadata } from "@/lib/os/agent-oauth";
import { osSecret } from "@/lib/os/github";
import { osOrigin } from "@/lib/os/outside";
import { osEnabled } from "@/lib/os/store";

const NO_STORE = { "cache-control": "no-store", "x-content-type-options": "nosniff" };

/**
 * The same application answers for the main site, whose public MCP server asks
 * for no account: there these addresses must not exist.
 */
export const agentsOpen = (request: Request) =>
  osEnabled() && osSecret() !== null && request.headers.get("host")?.toLowerCase() === new URL(osOrigin()).host;

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });
export const oauthError = (error: string, status = 400) => json({ error }, status);
export const missing = () => new Response(null, { status: 404, headers: NO_STORE });

export function agentMetadata(request: Request): Response {
  return (agentsOpen(request) && oauthMetadataResponse(request, metadata(osOrigin()))) || missing();
}
