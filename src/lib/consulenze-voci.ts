import { rgsConsultingSnapshot } from "@/lib/rgs-consulting-snapshot";

export type VoceConsulenza = Readonly<{
  id: string; ministero: string; ufficio: string; nome: string; tipo: "studi" | "collaborazioni"; capitolo: string; piano: string;
  /** Cents paid each year. Null when the item is not in that year's accounts, zero when it is there and nothing was paid. */
  pagato: readonly (number | null)[];
}>;

const SIGLE = new Set("PNRR MEF UE UAMA CCISS OCSE UNESCO PA".split(" "));
const PROPRI: Readonly<Record<string, string>> = {
  formez: "Formez", tesoro: "Tesoro", "trento": "Trento", stoccolma: "Stoccolma", "incentivi.gov.it": "incentivi.gov.it",
  "dell'ocse": "dell'OCSE", "dell'unesco": "dell'UNESCO", "dall'ue": "dall'UE", "d'europa": "d'Europa",
};

/** Proper names made of several words, and the letters that the 2025 file lost. */
const FRASI: readonly (readonly [RegExp, string])[] = [
  [/\b(generale dello|titoli di|aiuti di) stato\b/gu, "$1 Stato"], [/made in italy/gu, "Made in Italy"], [/unione europea/gu, "Unione europea"],
  [/consiglio d'Europa/gu, "Consiglio d'Europa"], [/Trento nord/gu, "Trento Nord"], [/ \((diag|diss)\)$/gu, ""],
  [/\bnonch per\b/gu, "nonché per"], [/\buniversit e\b/gu, "università e"], [/,(?=\p{L})/gu, ", "],
];

/** The accounts write names in capitals, with an apostrophe in place of the accent. Words are never changed. */
export function leggibile(testo: string): string {
  const accenti = testo.trim()
    .replace(/¿USO/gu, "'USO").replace(/A¿/gu, "À")
    .replace(/(NONCH|PERCH|BENCH)E'/gu, "$1É")
    .replace(/([AEIOU])'(?=[\s,.;:)]|$)/gu, (_, v: string) => ({ A: "À", E: "È", I: "Ì", O: "Ò", U: "Ù" })[v]!);
  if (accenti !== accenti.toUpperCase()) return accenti.replace(/\.$/u, "");
  const parole = accenti.split(/(\s+)/u).map((p) => {
    const nuda = p.replace(/[.,;:]+$/u, "");
    if (SIGLE.has(nuda)) return p;
    return (PROPRI[nuda.toLowerCase()] ?? nuda.toLowerCase()) + p.slice(nuda.length);
  }).join("");
  const frasi = FRASI.reduce((t, [da, a]) => t.replace(da, a), parole);
  return frasi.replace(/(^|(?<!\b(?:n|co|art|lgs))\. )(\p{Ll})/gu, (_, a: string, b: string) => a + b.toUpperCase()).replace(/\.$/u, "");
}

/** "MINISTERO DELL'ECONOMIA E DELLE FINANZE" becomes "Economia e finanze". */
export function ministero(nome: string): string {
  const corto = nome.toLowerCase().replace(/a'(?=[ ,])/gu, "à")
    .replace(/^ministero (dell'|della |delle |degli |del |dei )/u, "").replace(/ (e|,) (dell'|della |delle |degli |del |dei )/gu, " $1 ").replace(/, (dell'|della |delle |degli |del |dei )/gu, ", ")
    .replace("made in italy", "Made in Italy");
  return corto.charAt(0).toUpperCase() + corto.slice(1);
}

/** One entry per accounting item, with both years side by side. */
export function leggiConsulenze() {
  const { rows, years } = rgsConsultingSnapshot;
  const gruppi = new Map<string, { voce: Omit<VoceConsulenza, "pagato">; pagato: (number | null)[] }>();
  // Oldest first: some names lose their accented letters in the 2025 file, so the 2024 spelling wins.
  for (const row of [...rows].sort((a, b) => a.year - b.year)) {
    const id = `${row.forecastCode}-${row.chapterNumber}-${row.managementPlanNumber}`;
    const tipo = row.ce3Code === "2" ? "studi" : "collaborazioni";
    const g = gruppi.get(id) ?? {
      voce: { id, ministero: ministero(row.administration), ufficio: leggibile(row.responsibilityCenter), nome: leggibile(row.managementPlan), tipo, capitolo: row.chapterNumber, piano: row.managementPlanNumber } as const,
      pagato: years.map(() => null),
    };
    const i = years.findIndex((y) => y === row.year);
    if (i < 0 || g.pagato[i] !== null) throw new Error(`Consulenze: voce ripetuta o fuori periodo: ${row.id}`);
    if (g.voce.tipo !== tipo || g.voce.ministero !== ministero(row.administration)) throw new Error(`Consulenze: voce classificata in due modi: ${id}`);
    g.pagato[i] = row.paidCashCents;
    gruppi.set(id, g);
  }
  const ultimo = years.length - 1;
  const voci: VoceConsulenza[] = [...gruppi.values()].map((g) => ({ ...g.voce, pagato: g.pagato }))
    .sort((a, b) => (b.pagato[ultimo] ?? 0) - (a.pagato[ultimo] ?? 0) || (b.pagato[0] ?? 0) - (a.pagato[0] ?? 0) || a.id.localeCompare(b.id));
  const somma = (di: readonly VoceConsulenza[]) => years.map((_, i) => di.reduce((s, v) => s + (v.pagato[i] ?? 0), 0));
  const ministeri = [...new Set(voci.map((v) => v.ministero))]
    .map((nome) => ({ nome, pagato: somma(voci.filter((v) => v.ministero === nome)) }))
    .sort((a, b) => b.pagato[ultimo] - a.pagato[ultimo]);
  return { anni: years, voci, ministeri, totale: somma(voci), studi: somma(voci.filter((v) => v.tipo === "studi")), collaborazioni: somma(voci.filter((v) => v.tipo === "collaborazioni")) };
}
