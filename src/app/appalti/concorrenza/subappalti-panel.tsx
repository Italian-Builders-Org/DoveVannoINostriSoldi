import type { AppaltiConcorrenzaIndicatore } from "@/lib/appalti-concorrenza";
import { buildSubappaltiPresentation } from "@/lib/appalti-concorrenza-subappalti-links";
import { parseSubappaltiConcorrenza } from "@/lib/appalti-concorrenza-subappalti";
import { SubappaltiSection } from "./subappalti-section";

type Rows = readonly AppaltiConcorrenzaIndicatore[];

export async function SubappaltiAnacPanel({ rows }: { rows: Rows }) {
  const parsed = parseSubappaltiConcorrenza(rows);
  if (!parsed.disponibile) return null;
  const data = buildSubappaltiPresentation(parsed);
  return <SubappaltiSection data={data} />;
}