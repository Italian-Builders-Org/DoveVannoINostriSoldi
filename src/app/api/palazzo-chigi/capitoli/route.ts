import { loadCapitoli } from "@/lib/palazzo-chigi-store";

// Built once: every reader receives the same file from the CDN.
export const dynamic = "force-static";

export function GET() {
  return Response.json(loadCapitoli());
}
