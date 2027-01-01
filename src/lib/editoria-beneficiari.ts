/** Who receives the public money for newspapers, radio and television. */

export type Categoria = Readonly<{ id: string; nome: string }>;
export type Diretto = Readonly<{ categoria: string; testata: string; impresa: string; importi: readonly (number | null)[]; anticipo: number | null }>;
export type Locale = Readonly<{ categoria: string; nome: string; societa: string; cent: number }>;
export type Beneficiari = Readonly<{
  schemaVersion: 1;
  observedAt: string;
  diretti: Readonly<{ anni: readonly number[]; annoAnticipo: number; categorie: readonly Categoria[]; beneficiari: readonly Diretto[] }>;
  locali: Readonly<{ annualita: number; categorie: readonly (Categoria & Readonly<{ risorseCent: number }>)[]; beneficiari: readonly Locale[] }>;
  poste: readonly Readonly<{ anno: number; pagatoCent: number; pagamenti: number }>[];
  fonti: readonly Readonly<{ id: string; label: string; url: string; sha256: string }>[];
}>;

export type Gruppo = "testate" | "locali";
/** One line of a ranking: one amount per column, null where the lists do not name it. */
export type Voce = Readonly<{ nome: string; societa: string; categoria: string; valori: readonly (number | null)[] }>;

function fail(message: string): never {
  throw new Error(`Snapshot beneficiari editoria: ${message}`);
}

const amount = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const maybe = (value: unknown) => value === null || amount(value);

export function parseBeneficiari(value: unknown): Beneficiari {
  const data = value as Beneficiari;
  if (data?.schemaVersion !== 1) fail("schema non riconosciuto");
  const { diretti, locali } = data;
  if (!diretti?.beneficiari.length || !locali?.beneficiari.length || !data.poste?.length) fail("elenchi mancanti");
  const dirette = new Set(diretti.categorie.map((c) => c.id));
  for (const row of diretti.beneficiari) {
    if (!row.testata || !dirette.has(row.categoria) || row.importi.length !== diretti.anni.length || !row.importi.every(maybe) || !maybe(row.anticipo)) fail(`voce non valida: ${row.testata}`);
  }
  for (const category of locali.categorie) {
    const rows = locali.beneficiari.filter((row) => row.categoria === category.id);
    if (rows.some((row) => !row.nome || !amount(row.cent))) fail(`${category.id}: voce non valida`);
    // Every row is rounded to the cent, so the sum may drift by a cent per row.
    if (!rows.length || Math.abs(rows.reduce((a, r) => a + r.cent, 0) - category.risorseCent) > rows.length) fail(`${category.id}: le righe non danno le risorse`);
  }
  if (!data.poste.every((p) => amount(p.pagatoCent))) fail("compensazioni a Poste non valide");
  if (!data.fonti?.length || data.fonti.some((f) => !f.url.startsWith("https://") || !/^[0-9a-f]{64}$/u.test(f.sha256))) fail("fonte senza indirizzo o impronta");
  return data;
}

/** Columns: the settled years and then the advance for newspapers, the single ranking year for local broadcasters. */
export function vociClassifica(data: Beneficiari, gruppo: Gruppo): Voce[] {
  return gruppo === "testate"
    ? data.diretti.beneficiari.map((r) => ({ nome: r.testata, societa: r.impresa, categoria: r.categoria, valori: [...r.importi, r.anticipo] }))
    : data.locali.beneficiari.map((r) => ({ nome: r.nome, societa: r.societa, categoria: r.categoria, valori: [r.cent] }));
}

export const totale = (rows: readonly Voce[], column: number): number => rows.reduce((a, r) => a + (r.valori[column] ?? 0), 0);
export const presenti = (rows: readonly Voce[], column: number): Voce[] =>
  rows.filter((r) => r.valori[column] !== null).sort((a, b) => b.valori[column]! - a.valori[column]! || a.nome.localeCompare(b.nome, "it"));
