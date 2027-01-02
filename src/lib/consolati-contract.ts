/** Italian consular network: State accounts, offices, staff, services and registered citizens (scripts/etl/consolati.py). Money in cents. */
const SERVIZI = ["passaporti", "carteIdentita", "documentiViaggio", "statoCivile", "cittadinanza"] as const;
const CATEGORIE = ["diplomatici", "dirigenti", "aree", "contratto", "esperti", "distaccati"] as const;
const COLONNE = ["area", "paese", "sede", "tipo", "iscritti", ...SERVIZI, ...CATEGORIE, "personale"];
const SOLDI = ["iniziale", "stanziato", "impegnato", "pagatoCompetenza", "pagatoResidui", "pagato"] as const;
/** The two programmes that pay the network abroad: embassies and consulates together. */
export const PROGRAMMI_RETE: readonly string[] = ["4.12", "4.13"];

type Servizi = Readonly<Record<(typeof SERVIZI)[number], number | null>>;
export type Importi = Readonly<Record<(typeof SOLDI)[number], number>>;
export type Sede = Servizi & Readonly<{ area: string; paese: string; sede: string; tipo: string; iscritti: number; /** null: an embassy, whose consular staff is not published. */ personale: number | null; /** Sum of the five services. */ pratiche: number }>;
export type Anno = Servizi & Readonly<{ anno: number; iscritti: number; attiNavigazione: number | null; attiNotarili: number | null; personaleConsolati: number; personaleAmbasciate: number; ufficiConsolari: number }>;
export type Programma = Importi & Readonly<{ anno: number; programma: string; nome: string }>;
export type Capitolo = Importi & Readonly<{ programma: string; capitolo: string; nome: string | null; azione: string }>;
export type Entrate = Readonly<{ anno: number; cittadinanza: number; dirittiConsolari: number; differenzeValuta: number }>;
export type Fonte = Readonly<{ id: string; nome: string; ente: string; url: string; periodo: string; licenza: string }>;
export type Visti = Readonly<{ paese: string; trattati2024: number; rilasciati2024: number; trattati2025: number; rilasciati2025: number }>;
export type Residenti = Readonly<{ anagrafeConsolare: number; aire: number; istat: number; paesi: readonly Readonly<{ paese: string; anagrafeConsolare: number; istat: number }>[] }>;
export type Consolati = Readonly<{
  observedAt: string; sedi: readonly Sede[]; anni: readonly Anno[]; visti: readonly Visti[]; residenti: Residenti; fonti: readonly Fonte[];
  programmi: readonly Programma[]; capitoli: readonly Capitolo[]; entrate: readonly Entrate[];
}>;

const fail = (message: string): never => { throw new Error(`consolati: ${message}`); };
const intero = (value: unknown, where: string): number => (Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : fail(`${where}: valore non intero`));
const facoltativo = (value: unknown, where: string): number | null => (value === null ? null : intero(value, where));
export const pratiche = (s: Servizi): number => SERVIZI.reduce((sum, k) => sum + (s[k] ?? 0), 0);

type Radice = {
  schemaVersion?: number; datasetId?: string; observedAt?: string; sedi?: { columns: string[]; rows: (string | number | null)[][] }; anni?: Anno[]; visti?: Visti[]; residenti?: Residenti; fonti?: Fonte[];
  bilancio?: { programmi: Programma[]; capitoli: Capitolo[]; entrate: Entrate[] };
};
export function assertConsolati(value: unknown): Consolati {
  const root = value as Radice;
  if (root?.schemaVersion !== 1 || root.datasetId !== "consolati" || !root.sedi || !root.anni || !root.visti || !root.residenti || !root.bilancio || !root.fonti) return fail("formato non riconosciuto");
  if (root.sedi.columns.join() !== COLONNE.join()) fail("colonne diverse da quelle attese");
  const sedi = root.sedi.rows.map((row): Sede => {
    const r = Object.fromEntries(COLONNE.map((name, i) => [name, row[i]])), dove = `${r.paese}, ${r.sede}`;
    const servizi = Object.fromEntries(SERVIZI.map((k) => [k, facoltativo(r[k], dove)])) as Servizi;
    const personale = facoltativo(r.personale, dove);
    if (personale !== null && CATEGORIE.reduce((sum, k) => sum + (facoltativo(r[k], dove) ?? 0), 0) !== personale) fail(`${dove}: le categorie non danno il personale`);
    return { area: String(r.area), paese: String(r.paese), sede: String(r.sede), tipo: String(r.tipo), iscritti: intero(r.iscritti, dove), personale, pratiche: pratiche(servizi), ...servizi };
  });
  const ultimo = root.anni.at(-1) ?? fail("nessun anno");
  const somma = (leggi: (s: Sede) => number | null) => sedi.reduce((sum, s) => sum + (leggi(s) ?? 0), 0);
  for (const k of ["iscritti", ...SERVIZI] as const) if (somma((s) => s[k]) !== ultimo[k]) fail(`${k}: le sedi non danno il totale`);
  if (somma((s) => s.personale) !== ultimo.personaleConsolati || sedi.filter((s) => s.personale !== null).length !== ultimo.ufficiConsolari) fail("personale: le sedi non danno il totale");
  if (root.residenti.anagrafeConsolare !== ultimo.iscritti) fail("iscritti diversi fra le due tavole");
  const { programmi, capitoli, entrate } = root.bilancio;
  for (const p of programmi) {
    for (const k of SOLDI) intero(p[k], `${p.anno} ${p.programma} ${k}`);
    if (p.pagatoCompetenza + p.pagatoResidui !== p.pagato) fail(`${p.anno} ${p.programma}: i pagamenti non danno la cassa`);
    if (p.anno === ultimo.anno) for (const k of SOLDI) if (capitoli.filter((c) => c.programma === p.programma).reduce((sum, c) => sum + c[k], 0) !== p[k]) fail(`${p.programma}: i capitoli non danno il programma`);
  }
  if (root.anni.some((a) => PROGRAMMI_RETE.some((code) => !programmi.some((p) => p.anno === a.anno && p.programma === code)) || !entrate.some((e) => e.anno === a.anno))) fail("anno senza conti");
  if (root.fonti.length === 0 || root.fonti.some((f) => !f.url.startsWith("https://"))) fail("fonte senza indirizzo");
  return { observedAt: String(root.observedAt), sedi, anni: root.anni, visti: root.visti, residenti: root.residenti, fonti: root.fonti, programmi, capitoli, entrate };
}

/** What the page says in words; tests/consolati.test.mjs pins it. */
export function riassunto(dati: Consolati) {
  const consolari = dati.sedi.filter((s): s is Sede & { personale: number } => s.personale !== null);
  const tot = (righe: readonly Sede[], leggi: (s: Sede) => number | null) => righe.reduce((sum, s) => sum + (leggi(s) ?? 0), 0);
  const perAddetto = [...consolari].sort((a, b) => b.iscritti / b.personale - a.iscritti / a.personale);
  const gruppo = (righe: readonly Sede[]) => ({ uffici: righe.length, iscritti: tot(righe, (s) => s.iscritti), personale: tot(righe, (s) => s.personale), pratiche: tot(righe, (s) => s.pratiche) });
  const rete = (anno: number): Importi => {
    const righe = dati.programmi.filter((p) => p.anno === anno && PROGRAMMI_RETE.includes(p.programma));
    return Object.fromEntries(SOLDI.map((k) => [k, righe.reduce((sum, p) => sum + p[k], 0)])) as Importi;
  };
  return {
    rete, consolari: gruppo(consolari), ambasciate: gruppo(dati.sedi.filter((s) => s.personale === null)),
    aree: [...new Set(dati.sedi.map((s) => s.area))].map((area) => ({ area, ...gruppo(consolari.filter((s) => s.area === area)) })),
    massimo: perAddetto[0], minimo: perAddetto.at(-1)!,
    visti: { trattati: dati.visti.reduce((n, v) => n + v.trattati2025, 0), rilasciati: dati.visti.reduce((n, v) => n + v.rilasciati2025, 0) },
  };
}
