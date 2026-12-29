import { nomeOspedale } from "@/lib/sanita-servizi";
import { loadSanitaServizi } from "@/lib/sanita-store";

// Built once: every reader receives the same file from the CDN.
export const dynamic = "force-static";

export function GET() {
  return Response.json(loadSanitaServizi().ospedali.map((o) => ({ ...o, nome: nomeOspedale(o.nome) })));
}
