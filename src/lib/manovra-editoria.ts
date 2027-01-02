export const GRUPPI = ["editoria", "emittenti", "rai"] as const;
export type Gruppo = (typeof GRUPPI)[number];

export type Serie = readonly (number | null)[];
export type Voce = Readonly<{ id: string; nome: string; capitolo: string | null; valori: Serie }>;
export type Consuntivo = Readonly<{
  anno: number; gruppo: Gruppo;
  inizialeCent: number; definitivoCent: number; impegnatoCent: number; pagatoCent: number; arretratiCent: number;
}>;
export type Norma = Readonly<{ comma: string; nome: string; dentro: Gruppo | null; importi: Readonly<Record<string, number>> }>;
export type Ponte = Readonly<{ leggeVigente: number; governo: number; camera: number }>;

export type Editoria = Readonly<{
  schemaVersion: 1;
  version: string;
  observedAt: string;
  legge: Readonly<{ id: string; pubblicata: string; url: string }>;
  anni: readonly number[];
  gruppi: Readonly<Record<Gruppo, Readonly<{ totale: readonly number[]; successivi: Readonly<Record<"2028" | "2029", number>>; voci: readonly Voce[] }>>>;
  bilancio2027: Readonly<Record<Gruppo, Ponte>>;
  consuntivo: readonly Consuntivo[];
  norme: readonly Norma[];
  fuori: readonly Voce[];
  fonti: readonly Readonly<{ id: string; label: string; url: string; sha256: string }>[];
}>;

function fail(reason: string): never {
  throw new Error(`editoria nella manovra 2027: ${reason}`);
}

const amount = (value: unknown) => Number.isSafeInteger(value);
const somma = (values: readonly (number | null)[]) => values.reduce<number>((a, v) => a + (v ?? 0), 0);

export function parseEditoria(value: unknown): Editoria {
  const data = value as Editoria;
  if (data?.schemaVersion !== 1) fail("schema non riconosciuto");
  if (!Array.isArray(data.anni) || data.anni.at(-1) !== 2027) fail("anni mancanti");
  const series = (voce: Voce) => Array.isArray(voce.valori) && voce.valori.length === data.anni.length && voce.valori.every((v) => v === null || amount(v));
  for (const group of GRUPPI) {
    const entry = data.gruppi?.[group];
    if (!entry?.voci.length || !entry.voci.every(series)) fail(`${group}: voci non valide`);
    if (entry.totale.length !== data.anni.length || entry.totale.some((t, i) => !amount(t) || t !== somma(entry.voci.map((v) => v.valori[i])))) fail(`${group}: le voci non danno il totale`);
    if (!amount(entry.successivi?.["2028"]) || !amount(entry.successivi?.["2029"])) fail(`${group}: anni successivi mancanti`);
    const ponte = data.bilancio2027?.[group];
    if (!ponte || ponte.leggeVigente + ponte.governo + ponte.camera !== entry.totale.at(-1)) fail(`${group}: il passaggio al 2027 non arriva alla legge`);
  }
  if (!data.consuntivo?.length) fail("consuntivo mancante");
  for (const row of data.consuntivo) {
    const initial = data.gruppi[row.gruppo]?.totale[data.anni.indexOf(row.anno)];
    if (initial === undefined || row.inizialeCent !== initial * 100) fail(`${row.anno}: stanziamento iniziale diverso dalla legge`);
    if (![row.definitivoCent, row.impegnatoCent, row.pagatoCent, row.arretratiCent].every(amount)) fail(`${row.anno}: importi non validi`);
    if (row.pagatoCent < 0 || row.pagatoCent > row.impegnatoCent || row.impegnatoCent > row.definitivoCent) fail(`${row.anno}: pagato, impegnato e definitivo incoerenti`);
  }
  if (!data.fuori?.every(series) || !data.norme?.length) fail("voci fuori totale o norme mancanti");
  if (!data.fonti?.length || data.fonti.some((f) => !f.url.startsWith("https://") || !/^[0-9a-f]{64}$/u.test(f.sha256))) fail("fonte senza indirizzo o impronta");
  return data;
}

export function confronto(data: Editoria, groups: readonly Gruppo[]): { ora: number; prima: number } {
  const at = (index: number) => somma(groups.map((g) => data.gruppi[g].totale.at(index)!));
  return { ora: at(-1), prima: at(-2) };
}
