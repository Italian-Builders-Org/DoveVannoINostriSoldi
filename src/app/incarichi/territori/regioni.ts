import type { ConsulentiRegionaliYear } from "@/lib/consulenti-regionali-snapshot";

type Territorio = ConsulentiRegionaliYear["territories"][number];

const chiave = (etichetta: string) => etichetta.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z]+/gu, " ").trim();

/**
 * The source writes the same region in two ways ("Emilia-Romagna" and "Emilia Romagna"): here they
 * are one row, on the name with most assignments. The API keeps the labels as published.
 */
export function regioniUnite(territori: readonly Territorio[]) {
  const unite = new Map<string, Territorio & { etichette: number }>();
  for (const t of [...territori].sort((a, b) => b.assignments - a.assignments)) {
    const id = chiave(t.territoryLabel);
    const prima = unite.get(id);
    unite.set(id, prima ? {
      ...prima,
      etichette: prima.etichette + 1,
      assignments: prima.assignments + t.assignments,
      completedAssignments: prima.completedAssignments + t.completedAssignments,
      individualRecipients: prima.individualRecipients + t.individualRecipients,
      organizationRecipients: prima.organizationRecipients + t.organizationRecipients,
      paidCents: prima.paidCents + t.paidCents,
    } : { ...t, etichette: 1 });
  }
  return [...unite.values()].sort((a, b) => b.paidCents - a.paidCents);
}

/** "Valle d'Aosta/Vallée d'Aoste" becomes "Valle d'Aosta". */
export const nomeRegione = (etichetta: string) => etichetta.split("/")[0];
