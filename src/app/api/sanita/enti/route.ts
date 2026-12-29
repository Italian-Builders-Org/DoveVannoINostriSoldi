import { displayEntityName } from "@/lib/entity-display-name";
import { ssnCceSnapshot as data } from "@/lib/ssn-cce-snapshot";

// Built once for the search on the health page. Null where the source has no value.
export const dynamic = "force-static";

export function GET() {
  return Response.json(data.entities.map((e) => ({
    id: e.id, nome: displayEntityName(e.name), regione: e.region,
    v: (["productionCosts", "personnelCost", "purchasedServices", "healthcareWorkServices"] as const).map((k) => (e.missing[k] ? null : e.values[k])),
  })));
}
