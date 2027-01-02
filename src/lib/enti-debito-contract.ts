/**
 * Contract of the debt payments of Regioni, Province and Città metropolitane, built by scripts/etl/enti_debito.py.
 * The reader is fail-closed: totals by kind of authority must be the ones the single codes give.
 * Amounts are euro cents. `null` means that SIOPE has no payment under those codes: it is not a zero.
 */
export const GRUPPI = ["interessi", "rimborsi"] as const;
export type Gruppo = (typeof GRUPPI)[number];
export const FAMIGLIE = ["REGIONE", "PROVINCIA", "CITTA_METROP"] as const;
export type Famiglia = (typeof FAMIGLIE)[number];
export type Tipo = "regione" | "provincia-autonoma" | "provincia" | "consorzio" | "citta-metropolitana";
export type Voce = "mutui" | "obbligazioni" | "breve" | "leasing" | "derivati" | "mora" | "altro";
const VOCI: readonly Voce[] = ["mutui", "obbligazioni", "breve", "leasing", "derivati", "mora", "altro"];

const FAMIGLIA: Record<Tipo, Famiglia> = { regione: "REGIONE", "provincia-autonoma": "REGIONE", provincia: "PROVINCIA", consorzio: "PROVINCIA", "citta-metropolitana": "CITTA_METROP" };
export const famiglia = (tipo: Tipo): Famiglia => FAMIGLIA[tipo];

export type Parte = readonly [Voce, number];
export type Conto = Readonly<{ mesi: number; totale: number; interessi: number | null; rimborsi: number | null; voci: Readonly<Record<Gruppo, readonly Parte[]>> }>;
export type Ente = Readonly<{ id: string; ipa: string | null; nome: string; tipo: Tipo; anni: Readonly<Record<number, Conto>> }>;
export type Periodo = Readonly<{ anno: number; completo: boolean; scaricato: string }>;
export type Totale = Readonly<{ tipo: Famiglia; anno: number; enti: number; totale: number; interessi: number; rimborsi: number }>;
export type Fonte = Readonly<{ id: string; nome: string; ente: string; url: string; periodo: string }>;
export type EntiDebito = Readonly<{ observedAt: string; periodi: readonly Periodo[]; enti: readonly Ente[]; totali: readonly Totale[]; fonti: readonly Fonte[] }>;

const fail = (message: string): never => { throw new Error(`enti-debito: ${message}`); };
const importo = (value: unknown, where: string): number => (Number.isSafeInteger(value) ? (value as number) : fail(`${where}: importo non valido`));
const DATA = /^\d{4}-\d{2}-\d{2}$/u;

function righe(root: Record<string, unknown>, name: string, columns: readonly string[]): readonly (readonly unknown[])[] {
  const table = root[name] as { columns?: unknown[]; rows?: unknown[][] } | undefined;
  if (!table || !Array.isArray(table.rows) || table.columns?.join() !== columns.join()) return fail(`${name}: colonne diverse da quelle attese`);
  return table.rows;
}

export function assertEntiDebito(value: unknown): EntiDebito {
  const root = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  if (root.schemaVersion !== 1 || root.datasetId !== "enti-debito" || !DATA.test(String(root.observedAt))) return fail("formato non riconosciuto");
  const periodi = root.periodi as Periodo[], fonti = root.fonti as Fonte[], voci = root.voci as { codice: string; gruppo: Gruppo; tipo: Voce }[];
  if (!Array.isArray(periodi) || periodi.length === 0 || periodi.some((p, i) => typeof p.completo !== "boolean" || !DATA.test(p.scaricato) || p.completo !== Number(p.scaricato.slice(0, 4)) > p.anno || (i > 0 && p.anno !== periodi[i - 1].anno + 1))) return fail("periodi non validi");
  if (!Array.isArray(fonti) || fonti.length !== periodi.length || fonti.some((f) => !f.url.startsWith("https://"))) return fail("fonti non valide");
  const classi = new Map(voci.map((v) => [v.codice, v]));
  if (classi.size !== voci.length || voci.some((v) => !GRUPPI.includes(v.gruppo) || !VOCI.includes(v.tipo))) fail("voci non valide");

  const conti = new Map<string, { mesi: number; totale: number; somme: Record<Gruppo, Map<Voce, number>> }>();
  for (const [ente, anno, mesi, totale] of righe(root, "pagamenti", ["ente", "anno", "mesi", "totale"])) {
    const key = `${ente} ${anno}`;
    if (conti.has(key) || !periodi.some((p) => p.anno === anno) || !Array.isArray(mesi) || mesi.length === 0 || mesi.length > 12) fail(`${key}: pagamenti non validi`);
    conti.set(key, { mesi: (mesi as unknown[]).length, totale: importo(totale, key), somme: { interessi: new Map(), rimborsi: new Map() } });
  }
  const visti = new Set<string>();
  for (const [ente, anno, codice, centesimi] of righe(root, "dettaglio", ["ente", "anno", "codice", "centesimi"])) {
    const key = `${ente} ${anno}`, voce = classi.get(String(codice)), conto = conti.get(key);
    if (!voce || !conto || visti.has(`${key} ${codice}`)) return fail(`${key} ${codice}: voce senza pagamenti, ignota o ripetuta`);
    visti.add(`${key} ${codice}`);
    const somme = conto.somme[voce.gruppo];
    somme.set(voce.tipo, (somme.get(voce.tipo) ?? 0) + importo(centesimi, key));
  }
  const ids = new Set<string>();
  const enti = righe(root, "enti", ["id", "ipa", "nome", "tipo", "regione", "codiceSiope"]).map((row): Ente => {
    const [id, ipa, nome, tipo] = row as [string, string | null, string, Tipo];
    if (!id || ids.has(id) || !nome || !(tipo in FAMIGLIA) || (ipa !== null && ipa !== id)) fail(`${id}: ente non valido`);
    ids.add(id);
    const anni: Record<number, Conto> = {};
    for (const { anno } of periodi) {
      const conto = conti.get(`${id} ${anno}`);
      if (!conto) continue;
      conti.delete(`${id} ${anno}`);
      const parti = (gruppo: Gruppo): Parte[] => VOCI.flatMap((voce) => (conto.somme[gruppo].has(voce) ? [[voce, conto.somme[gruppo].get(voce)!] as const] : []));
      const dettaglio = { interessi: parti("interessi"), rimborsi: parti("rimborsi") };
      const somma = (gruppo: Gruppo) => (dettaglio[gruppo].length ? dettaglio[gruppo].reduce((t, [, n]) => t + n, 0) : null);
      anni[anno] = { mesi: conto.mesi, totale: conto.totale, interessi: somma("interessi"), rimborsi: somma("rimborsi"), voci: dettaglio };
    }
    if (Object.keys(anni).length === 0) fail(`${id}: nessun anno`);
    return { id, ipa, nome, tipo, anni };
  });
  if (conti.size > 0) fail("pagamenti senza ente");

  const totali = righe(root, "totali", ["tipo", "anno", "enti", "totale", "interessi", "rimborsi"]).map((row) => {
    const [tipo, anno, numero, totale, interessi, rimborsi] = row as [Famiglia, number, number, number, number, number];
    return { tipo, anno, enti: numero, totale, interessi, rimborsi };
  });
  if (totali.length !== FAMIGLIE.length * periodi.length) fail("totali mancanti");
  for (const tipo of FAMIGLIE) for (const { anno } of periodi) {
    const suoi = enti.filter((e) => famiglia(e.tipo) === tipo && e.anni[anno]).map((e) => e.anni[anno]);
    const somma = (read: (c: Conto) => number | null) => suoi.reduce((t, c) => t + (read(c) ?? 0), 0);
    const scritto = totali.find((t) => t.tipo === tipo && t.anno === anno);
    if (!scritto || scritto.enti !== suoi.length || scritto.totale !== somma((c) => c.totale) || scritto.interessi !== somma((c) => c.interessi) || scritto.rimborsi !== somma((c) => c.rimborsi)) fail(`${tipo} ${anno}: i totali non sono la somma degli enti`);
  }
  return { observedAt: String(root.observedAt), periodi, enti, totali, fonti };
}

/** Euro on every 100 paid by the authority; null when there is nothing to divide. */
export const quota = (parte: number | null, totale: number): number | null => (parte === null || totale <= 0 ? null : (100 * parte) / totale);

/** Every kind of debt in one year, for all the authorities. */
export function composizione(data: EntiDebito, anno: number, gruppo: Gruppo): readonly Parte[] {
  const somme = new Map<Voce, number>();
  for (const e of data.enti) for (const [voce, n] of e.anni[anno]?.voci[gruppo] ?? []) somme.set(voce, (somme.get(voce) ?? 0) + n);
  return [...somme].sort((a, b) => b[1] - a[1]);
}

const semplice = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").toLowerCase().trim();
/** Every word of the text at the start of a word of the name or of the kind of authority. The order stays alphabetical. */
export function cerca(enti: readonly Ente[], testo: string, tipi: Readonly<Record<Tipo, string>>): readonly Ente[] {
  const parole = semplice(testo).split(" ").filter(Boolean);
  return parole.length === 0 ? enti : enti.filter((e) => parole.every((p) => ` ${semplice(`${tipi[e.tipo]} ${e.nome}`)}`.includes(` ${p}`)));
}
