/** Public deficit and net bank loans by year, in millions of euro (scripts/etl/deficit_prestiti.py). */
export type Anno = Readonly<{ anno: number; deficit: number; interessi: number; pil: number; imprese: number; famiglie: number }>;
export type Fonte = Readonly<{ id: string; nome: string; ente: string; url: string; periodo: string; licenza: string }>;
export type DeficitPrestiti = Readonly<{
  observedAt: string;
  anni: readonly Anno[];
  /** Months after the last complete year: loans are known, the deficit is not. */
  inCorso: Readonly<{ anno: number; mesi: number; imprese: number; famiglie: number }> | null;
  fonti: readonly Fonte[];
}>;

const ANNI = ["anno", "deficit", "interessi", "pil", "imprese", "famiglie"];
const MESI = ["mese", "imprese", "famiglie", "impreseConsistenza", "famiglieConsistenza"];
const fail = (message: string): never => { throw new Error(`deficit-prestiti: ${message}`); };
const numero = (value: unknown, where: string): number => (typeof value === "number" && Number.isFinite(value) ? value : fail(`${where}: valore non numerico`));
const successivo = (mese: string): string => {
  const [anno, n] = mese.split("-").map(Number);
  return n === 12 ? `${anno + 1}-01` : `${anno}-${String(n + 1).padStart(2, "0")}`;
};
export const prestiti = (a: Readonly<{ imprese: number; famiglie: number }>): number => a.imprese + a.famiglie;

type Tabella = { columns: unknown[]; rows: unknown[][] };
export function assertDeficitPrestiti(value: unknown): DeficitPrestiti {
  const root = value as { schemaVersion?: number; datasetId?: string; observedAt?: string; periodo?: number[]; anni?: Tabella; mesi?: Tabella; fonti?: Fonte[] };
  if (root?.schemaVersion !== 1 || root.datasetId !== "deficit-prestiti" || !root.anni || !root.mesi || !root.periodo || !root.fonti) return fail("formato non riconosciuto");
  if (root.anni.columns.join() !== ANNI.join() || root.mesi.columns.join() !== MESI.join()) fail("colonne diverse da quelle attese");
  const mesi = root.mesi.rows.map((row) => ({ mese: String(row[0]), imprese: numero(row[1], String(row[0])), famiglie: numero(row[2], String(row[0])) }));
  if (mesi.some((m, i) => i > 0 && m.mese !== successivo(mesi[i - 1].mese))) fail("mesi mancanti o non ordinati");
  const somma = (righe: readonly { imprese: number; famiglie: number }[], chi: "imprese" | "famiglie") => righe.reduce((sum, m) => sum + m[chi], 0);
  const anni = root.anni.rows.map((row) => {
    const [anno, deficit, interessi, pil, imprese, famiglie] = row.map((cell) => numero(cell, String(row[0])));
    const suoi = mesi.filter((m) => m.mese.startsWith(`${anno}-`));
    if (suoi.length !== 12 || Math.abs(somma(suoi, "imprese") - imprese) > 0.01 || Math.abs(somma(suoi, "famiglie") - famiglie) > 0.01) fail(`${anno}: i dodici mesi non danno il totale`);
    if (!(pil > 0 && interessi > 0 && Math.abs(deficit) < pil)) fail(`${anno}: conti pubblici fuori scala`);
    return { anno, deficit, interessi, pil, imprese, famiglie };
  });
  const [primo, ultimo] = root.periodo;
  if (anni.length !== ultimo - primo + 1 || anni.some((a, i) => a.anno !== primo + i)) fail("anni mancanti o non ordinati");
  if (root.fonti.length === 0 || root.fonti.some((f) => !f.url.startsWith("https://"))) fail("fonte senza indirizzo");
  const nuovi = mesi.filter((m) => Number(m.mese.slice(0, 4)) === ultimo + 1);
  return {
    observedAt: String(root.observedAt), anni, fonti: root.fonti,
    inCorso: nuovi.length ? { anno: ultimo + 1, mesi: nuovi.length, imprese: somma(nuovi, "imprese"), famiglie: somma(nuovi, "famiglie") } : null,
  };
}

/** The comparisons written in words on the page; tests/deficit-prestiti.test.mjs pins the years. */
export function riassunto({ anni }: DeficitPrestiti) {
  const quali = (test: (a: Anno) => boolean) => anni.filter(test).map((a) => a.anno);
  const prestitiSopra = quali((a) => prestiti(a) > a.deficit);
  const svolta = prestitiSopra.at(-1)!;
  const somma = (righe: readonly Anno[]) => ({ imprese: righe.reduce((n, a) => n + a.imprese, 0), famiglie: righe.reduce((n, a) => n + a.famiglie, 0) });
  return {
    prestitiSopra, svolta,
    prestitiNegativi: quali((a) => prestiti(a) < 0),
    interessiSotto: quali((a) => a.interessi <= a.deficit),
    prima: somma(anni.filter((a) => a.anno <= svolta)),
    dopo: somma(anni.filter((a) => a.anno > svolta)),
  };
}
