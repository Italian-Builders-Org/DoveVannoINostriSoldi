import { anacCigSnapshot } from "@/lib/anac-cig-snapshot";

export type Procedura = Readonly<{ id: string; nome: string; originale: string; contratti: number; cents: number }>;

/** ANAC prints the labels in capitals; "ND" plus a code means that the procedure is not described. */
export function nomeProcedura(originale: string): string {
  if (/^ND\b/.test(originale)) return originale === "ND" ? "Procedura non indicata" : `Procedura non descritta (codice ${originale.slice(3)})`;
  const testo = originale.toLowerCase()
    .replace("societa'", "società").replace("piu'", "più").replace("parternariato", "partenariato").replace("/convenzione", " o convenzione");
  return testo.charAt(0).toUpperCase() + testo.slice(1);
}

const { allLabels, allLabelsAmountEuroCents, totalPositiveAmountEuroCents } = anacCigSnapshot.procedureChoice;
export const CONTRATTI = anacCigSnapshot.population.records;
export const VALORE_CENTS = totalPositiveAmountEuroCents;

export const PROCEDURE: readonly Procedura[] = Object.entries(allLabels)
  .map(([originale, contratti]) => ({ id: originale, nome: nomeProcedura(originale), originale, contratti, cents: allLabelsAmountEuroCents[originale as keyof typeof allLabelsAmountEuroCents] }))
  .sort((a, b) => b.contratti - a.contratti);

const pesa = (p: Procedura) => p.contratti >= CONTRATTI / 100 || p.cents >= VALORE_CENTS / 100;

/** Procedures worth at least 1% of the contracts or of the value, then one row with all the others. */
export function procedurePrincipali(): readonly Procedura[] {
  const altre = PROCEDURE.filter((p) => !pesa(p));
  const somma = (chiave: "contratti" | "cents") => altre.reduce((s, p) => s + p[chiave], 0);
  return [...PROCEDURE.filter(pesa), { id: "altre", nome: `Le altre ${altre.length} procedure`, originale: "", contratti: somma("contratti"), cents: somma("cents") }];
}
