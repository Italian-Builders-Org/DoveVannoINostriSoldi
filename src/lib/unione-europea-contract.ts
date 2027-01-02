/**
 * Contract of the "Italia e bilancio europeo" snapshot, built by scripts/etl/bilancio_ue.py.
 * The reader is fail-closed: balances, headings and contributions must add up again here.
 * Amounts are millions of euro at current prices.
 */

export const GRUPPI = ["agricoltura", "coesione", "ricerca", "sicurezza", "amministrazione", "altro"] as const;
export type Gruppo = (typeof GRUPPI)[number];
export const VOCI_VERSATE = ["rnl", "iva", "sconti", "plastica", "conguagli"] as const;
export type VoceVersata = (typeof VOCI_VERSATE)[number];

/** One State in one year. `ngeu` is null before 2021: the programme did not exist. */
export type Conto = Readonly<Record<Gruppo | VoceVersata | "versato" | "dazi" | "ricevuto" | "saldo" | "saldoOperativo" | "redditoNazionale" | "popolazione", number> & {
  paese: string; anno: number; ngeu: number | null;
}>;
export type Paese = Readonly<{ id: string; nome: string; dal: number; al: number }>;
export type Programma = Readonly<{ codice: string; nome: string; importo: number }>;
export type FonteDati = Readonly<{ id: string; nome: string; ente: string; url: string; periodo: string }>;
export type BilancioUe = Readonly<{
  version: string; observedAt: string; condizioni: string;
  anni: readonly number[]; paesi: readonly Paese[];
  gruppi: Readonly<Record<Gruppo, string>>;
  conti: readonly Conto[];
  /** The years of one State, in order. */
  paese: (id: string) => readonly Conto[];
  /** Programmes of the ordinary budget paid in one State in the last year: only the lines that are not the sum of others. */
  programmi: (id: string) => readonly Programma[];
  fonti: readonly FonteDati[];
}>;

const NUMERI = ["versato", ...VOCI_VERSATE, "dazi", "ricevuto", ...GRUPPI, "saldo", "saldoOperativo", "redditoNazionale", "popolazione"] as const;
/** Each figure is rounded to a thousand euro: a sum of six can drift by a few of them. */
const TOLLERANZA = 0.02;
const PRIMO_NGEU = 2021;

function fail(message: string): never {
  throw new Error(`bilancio-ue: ${message}`);
}
function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${label}: oggetto mancante`);
  return value as Record<string, unknown>;
}
function list(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value) || value.length === 0) fail(`${label}: elenco mancante`);
  return value;
}
function table(value: unknown, label: string): Record<string, unknown>[] {
  const { columns, rows } = record(value, label);
  const names = list(columns, label).map(String);
  return list(rows, label).map((row) => {
    if (!Array.isArray(row) || row.length !== names.length) fail(`${label}: riga incompleta`);
    return Object.fromEntries(names.map((name, i) => [name, row[i]]));
  });
}
function text(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) fail(`${label}: testo mancante`);
  return value;
}
function number(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(`${label}: numero non valido`);
  return value;
}
const same = (a: number, b: number, label: string, tolerance = TOLLERANZA) => { if (!(Math.abs(a - b) <= tolerance)) fail(`${label}: ${a} invece di ${b}`); };
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

export function assertBilancioUe(payload: unknown): BilancioUe {
  const root = record(payload, "documento");
  if (root.schemaVersion !== 1 || root.datasetId !== "bilancio-ue") fail("documento non riconosciuto");
  const anni = list(root.anni, "anni").map((anno) => number(anno, "anno"));
  if (anni.some((anno, i) => !Number.isInteger(anno) || (i > 0 && anno !== anni[i - 1] + 1))) fail("anni non consecutivi");
  const paesi = list(root.paesi, "paesi").map((value) => {
    const row = record(value, "paese"), id = text(row.id, "paese");
    return { id, nome: text(row.nome, id), dal: number(row.dal, id), al: number(row.al, id) };
  });

  const conti = table(root.conti, "conti").map((row): Conto => {
    const paese = text(row.paese, "conto"), anno = number(row.anno, paese), dove = `${paese} ${anno}`;
    const numeri = Object.fromEntries(NUMERI.map((name) => [name, number(row[name], `${dove}, ${name}`)])) as Record<(typeof NUMERI)[number], number>;
    const ngeu = row.ngeu === null ? null : number(row.ngeu, `${dove}, ngeu`);
    if ((ngeu === null) !== (anno < PRIMO_NGEU)) fail(`${dove}: Next Generation EU fuori dal suo periodo`);
    if (numeri.popolazione <= 0 || numeri.redditoNazionale <= 0) fail(`${dove}: popolazione o reddito non validi`);
    same(numeri.saldo, numeri.ricevuto - numeri.versato, `${dove}, saldo`);
    same(sum(GRUPPI.map((name) => numeri[name])), numeri.ricevuto, `${dove}, voci ricevute`);
    same(sum(VOCI_VERSATE.map((name) => numeri[name])), numeri.versato, `${dove}, voci versate`);
    return { ...numeri, paese, anno, ngeu };
  });
  const unione = table(root.unione, "unione");
  for (const anno of anni) {
    const own = conti.filter((c) => c.anno === anno);
    const attesi = paesi.filter((p) => p.dal <= anno && anno <= p.al).map((p) => p.id);
    if (own.length !== attesi.length || attesi.some((id) => !own.some((c) => c.paese === id))) fail(`${anno}: Paesi mancanti o doppi`);
    const totale = unione.find((row) => row.anno === anno) ?? fail(`${anno}: totale mancante`);
    same(sum(own.map((c) => c.ricevuto)), number(totale.ue, `${anno}, totale`), `${anno}, spesa nei Paesi`, 0.05);
    same(sum(own.map((c) => c.versato)), number(totale.versato, `${anno}, versato`), `${anno}, versamenti`, 0.05);
    same(sum(own.map((c) => c.saldoOperativo)), 0, `${anno}, saldi operativi`, 0.05);
  }

  const gruppi = Object.fromEntries(list(root.gruppi, "gruppi").map((value) => { const row = record(value, "gruppo"); return [text(row.id, "gruppo"), text(row.nome, "gruppo")]; })) as Record<Gruppo, string>;
  if (GRUPPI.some((id) => !gruppi[id])) fail("gruppi di spesa mancanti");
  const dettaglio = new Map(list(root.dettaglio, "dettaglio").map((value) => [number(record(value, "dettaglio").anno, "dettaglio"), value]));
  if (anni.some((anno) => !dettaglio.has(anno))) fail("dettaglio incompleto");
  const perPaese = new Map(paesi.map((p) => [p.id, conti.filter((c) => c.paese === p.id).sort((a, b) => a.anno - b.anno)]));
  return {
    version: text(root.version, "versione"), observedAt: text(root.observedAt, "data"), condizioni: text(root.condizioni, "condizioni"),
    anni, paesi, gruppi, conti,
    paese: (id) => perPaese.get(id) ?? fail(`${id}: Paese assente`),
    programmi: (id) => {
      const anno = anni.at(-1)!, righe = table(dettaglio.get(anno), `dettaglio ${anno}`).filter((row) => row.sezione === "spesa" && row.codice);
      const codici = righe.map((row) => String(row.codice));
      const singole = righe
        .filter((row) => !codici.some((codice) => codice !== row.codice && codice.startsWith(String(row.codice))))
        .map((row) => ({ codice: String(row.codice), nome: String(row.nome), importo: row[id] === null ? 0 : number(row[id], `${id}, ${row.nome}`) }));
      same(sum(singole.map((p) => p.importo)), perPaese.get(id)?.at(-1)?.ricevuto ?? NaN, `${id}, programmi del ${anno}`, 0.1);
      return singole;
    },
    fonti: list(root.fonti, "fonti").map((value) => { const row = record(value, "fonte"); return { id: text(row.id, "fonte"), nome: text(row.nome, "fonte"), ente: text(row.ente, "fonte"), url: text(row.url, "fonte"), periodo: text(row.periodo, "fonte") }; }),
  };
}

/** Series for the browser: one list per figure, aligned with the years, null out of the Union. */
export type SeriePaese = Readonly<{ id: string; nome: string; versato: readonly (number | null)[]; ricevuto: readonly (number | null)[]; uffici: readonly (number | null)[]; ngeu: readonly (number | null)[]; reddito: readonly (number | null)[]; abitanti: readonly (number | null)[] }>;

export function seriePaesi(data: BilancioUe): readonly SeriePaese[] {
  return data.paesi.map((p) => {
    const own = new Map(data.paese(p.id).map((c) => [c.anno, c]));
    const serie = (read: (c: Conto) => number | null) => data.anni.map((anno) => { const c = own.get(anno); return c ? read(c) : null; });
    return {
      id: p.id, nome: p.nome, versato: serie((c) => c.versato), ricevuto: serie((c) => c.ricevuto), uffici: serie((c) => c.amministrazione),
      ngeu: serie((c) => c.ngeu), reddito: serie((c) => Math.round(c.redditoNazionale)), abitanti: serie((c) => c.popolazione),
    };
  });
}
