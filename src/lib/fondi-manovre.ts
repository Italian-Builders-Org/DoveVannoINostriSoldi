// New funds of the budget laws 2008-2025 followed in the State accounts: contract of the snapshot
// written by scripts/etl/fondi_manovre.py and the views of /studi/fondi-manovre.
// Every count and sum on the page is computed here from the single funds. A payment is accepted
// only for a fund with a chapter of its own: elsewhere the page must not be able to show one.

export const LETTURE = [
  "leggibile", "capitolo condiviso", "da ripartire o tolto", "girato alla Presidenza del Consiglio",
  "senza capitolo", "capitolo indicato, conto non ricostruito", "diviso fra molti capitoli",
] as const;
export type Lettura = (typeof LETTURE)[number];
export const ESITI = [
  "spostato su altri capitoli", "usato per lo scopo del fondo", "tagliato o usato per altro", "tagliato nel 2008",
  "in gran parte non usato", "pagato dal capitolo", "nessun pagamento sul capitolo", "rinviato agli anni dopo",
  "spostato, arrivo non trovato", "non trovato",
] as const;
export type Esito = (typeof ESITI)[number];
export type Legame = "diretto" | "dedotto" | "nessuno";

export type Fondo = Readonly<{
  id: string; manovra: number; legge: string; articolo: string; comma: string; fondo: string; norma: string;
  capitolo: string | null; legame: Legame; prova: string; lettura: Lettura; esito: Esito | null; nota: string | null; fonteEsito: string | null;
  previstoMln: number | null; stanziatoMln: number | null; pagatoMln: number | null;
  pagatoMinimoMln: number | null; pagatoMassimoMln: number | null;
  trasferitoPresidenzaMln: number | null; impegnatoPresidenzaMln: number | null; pagatoPresidenzaMln: number | null;
}>;
export type FondoLeggibile = Fondo & Readonly<{ stanziatoMln: number; pagatoMln: number }>;
export type Decreto = Readonly<{
  comma: number; oggetto: string; previstoEuro: number | null; legame: string; prova: string | null; capitolo: string | null; inElencoFebbraio2026: boolean;
  inizialeEuro: number | null; definitivoEuro: number | null; impegnatoEuro: number | null; pagatoEuro: number | null; nonUsatoEuro: number | null;
}>;
export type DecretoSeguito = Decreto & Readonly<{ inizialeEuro: number; definitivoEuro: number; impegnatoEuro: number; pagatoEuro: number; nonUsatoEuro: number }>;
export type FondiManovre = Readonly<{
  schemaVersion: 1; datasetId: "fondi-manovre"; osservato: string; unita: string;
  fondi: readonly Fondo[]; decreti2025: readonly Decreto[];
  tagli2008: Readonly<{ decreto: string; capitoliTagliati: number; toltoEuro: number; fondi: readonly Readonly<{ id: string; toltoEuro: number; azzerato: boolean }>[] }>;
}>;

export class FondiManovreError extends Error {}
const fail = (message: string): never => { throw new FondiManovreError(`Fondi delle manovre: ${message}`); };

const PRIMA = 2008, ULTIMA = 2025;
const NORMA = "https://www.normattiva.it/";
const amount = (value: unknown) => value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0);
const text = (value: unknown) => typeof value === "string" && value.trim().length > 0;
/** Cents, to compare sums of euro without floating point noise. */
const cents = (value: number) => Math.round(value * 100);

export const isLeggibile = (row: Fondo): row is FondoLeggibile => row.lettura === "leggibile";
export const isSeguito = (row: Decreto): row is DecretoSeguito => row.legame === "capitolo proprio";

export function parseFondiManovre(raw: unknown): FondiManovre {
  const data = raw as FondiManovre;
  if (!data || data.schemaVersion !== 1 || data.datasetId !== "fondi-manovre" || !/^\d{4}-\d{2}-\d{2}$/u.test(data.osservato)) fail("schema non riconosciuto");
  if (!Array.isArray(data.fondi) || !Array.isArray(data.decreti2025) || !Array.isArray(data.tagli2008?.fondi) || !data.fondi.length) fail("liste mancanti");
  const byId = new Map<string, Fondo>();
  for (const row of data.fondi) {
    if (byId.has(row.id)) fail(`fondo ripetuto: ${row.id}`);
    byId.set(row.id, row);
    if (!Number.isInteger(row.manovra) || row.manovra < PRIMA || row.manovra > ULTIMA || !row.id.startsWith(String(row.manovra))) fail(`${row.id}: manovra`);
    if (![row.fondo, row.legge, row.comma, row.prova].every(text) || !row.norma.startsWith(NORMA)) fail(`${row.id}: campi mancanti`);
    if (!LETTURE.includes(row.lettura)) fail(`${row.id}: lettura sconosciuta`);
    if ((row.legame === "nessuno") !== (row.lettura === "senza capitolo") || !["diretto", "dedotto", "nessuno"].includes(row.legame)) fail(`${row.id}: legame`);
    if ((row.lettura === "da ripartire o tolto") !== (row.esito !== null) || (row.esito !== null && !ESITI.includes(row.esito))) fail(`${row.id}: esito`);
    if (![row.previstoMln, row.stanziatoMln, row.pagatoMln, row.pagatoMinimoMln, row.pagatoMassimoMln, row.trasferitoPresidenzaMln, row.impegnatoPresidenzaMln, row.pagatoPresidenzaMln].every(amount)) fail(`${row.id}: importo`);
    // A payment outside a chapter of its own would credit the fund with somebody else's money.
    const own = row.lettura === "leggibile";
    if (own !== (row.pagatoMln !== null) || own !== (row.stanziatoMln !== null)) fail(`${row.id}: pagato attribuito dove non si legge`);
    if (own && !(row.stanziatoMln! > 0)) fail(`${row.id}: stanziato assente`);
    if (row.lettura !== "girato alla Presidenza del Consiglio" && row.trasferitoPresidenzaMln !== null) fail(`${row.id}: trasferito fuori posto`);
    if ((row.pagatoMinimoMln === null) !== (row.pagatoMassimoMln === null) || (row.pagatoMinimoMln ?? 0) > (row.pagatoMassimoMln ?? 0)) fail(`${row.id}: minimo e massimo`);
  }
  const commi = new Set<number>();
  for (const row of data.decreti2025) {
    if (commi.has(row.comma)) fail(`decreto ripetuto: comma ${row.comma}`);
    commi.add(row.comma);
    const values = [row.inizialeEuro, row.definitivoEuro, row.impegnatoEuro, row.pagatoEuro, row.nonUsatoEuro];
    if (![row.previstoEuro, ...values].every(amount)) fail(`comma ${row.comma}: importo`);
    if (values.some((v) => (v === null) === isSeguito(row))) fail(`comma ${row.comma}: importi e legame`);
    if (isSeguito(row) && (cents(row.impegnatoEuro) + cents(row.nonUsatoEuro) !== cents(row.definitivoEuro) || cents(row.pagatoEuro) > cents(row.impegnatoEuro))) fail(`comma ${row.comma}: conto che non torna`);
  }
  for (const cut of data.tagli2008.fondi) {
    const row = byId.get(cut.id) ?? fail(`taglio di un fondo sconosciuto: ${cut.id}`);
    if (row.manovra !== 2008 || !(cut.toltoEuro > 0) || cut.azzerato !== (row.esito === "tagliato nel 2008")) fail(`${cut.id}: taglio`);
  }
  if (data.fondi.filter((row) => row.esito === "tagliato nel 2008").length !== data.tagli2008.fondi.filter((row) => row.azzerato).length) fail("fondi azzerati nel 2008");
  return data;
}

export const PERIODI = ["2008-2014", "2015-2018", "2019-2025"] as const;
export type Periodo = (typeof PERIODI)[number];
export const periodo = (manovra: number): Periodo => (manovra <= 2014 ? "2008-2014" : manovra <= 2018 ? "2015-2018" : "2019-2025");

export const QUOTE = ["90% o più", "Dal 50 al 90%", "Dal 2 al 50%", "Meno del 2%"] as const;
export type Quota = (typeof QUOTE)[number];
export function quota(row: FondoLeggibile): Quota {
  const part = row.pagatoMln / row.stanziatoMln;
  return part >= 0.9 ? "90% o più" : part >= 0.5 ? "Dal 50 al 90%" : part >= 0.02 ? "Dal 2 al 50%" : "Meno del 2%";
}

export const contaLetture = (fondi: readonly Fondo[]) => LETTURE.map((id) => ({ id, fondi: fondi.filter((row) => row.lettura === id).length }));

export const quotePerPeriodo = (fondi: readonly Fondo[]) => PERIODI.map((id) => {
  const rows = fondi.filter(isLeggibile).filter((row) => periodo(row.manovra) === id);
  return { id, fondi: rows.length, quote: QUOTE.map((q) => rows.filter((row) => quota(row) === q).length) };
});

export function manovra2025(decreti: readonly Decreto[]) {
  const rows = decreti.filter(isSeguito);
  const sum = (list: readonly DecretoSeguito[], pick: (row: DecretoSeguito) => number) => list.reduce((all, row) => all + cents(pick(row)), 0) / 100;
  const group = (list: readonly DecretoSeguito[]) => ({
    fondi: list.length,
    iniziale: sum(list, (r) => r.inizialeEuro), definitivo: sum(list, (r) => r.definitivoEuro), impegnato: sum(list, (r) => r.impegnatoEuro),
    pagato: sum(list, (r) => r.pagatoEuro), nonUsato: sum(list, (r) => r.nonUsatoEuro),
    fermi: list.filter((r) => r.impegnatoEuro === 0).length,
  });
  return {
    decreti: decreti.length,
    previsto: decreti.reduce((all, row) => all + cents(row.previstoEuro ?? 0), 0) / 100,
    tutti: group(rows),
    inElenco: group(rows.filter((r) => r.inElencoFebbraio2026)),
    fuoriElenco: group(rows.filter((r) => !r.inElencoFebbraio2026)),
    fermi: rows.filter((r) => r.impegnatoEuro === 0).sort((a, b) => b.definitivoEuro + b.inizialeEuro - a.definitivoEuro - a.inizialeEuro || a.comma - b.comma),
  };
}

/** What the browser needs to search the funds. */
export type FondoCompatto = Pick<Fondo, "id" | "manovra" | "articolo" | "comma" | "fondo" | "norma" | "legame" | "prova" | "lettura" | "esito" | "nota" | "fonteEsito"
  | "stanziatoMln" | "pagatoMln" | "pagatoMinimoMln" | "pagatoMassimoMln" | "trasferitoPresidenzaMln" | "pagatoPresidenzaMln">;
export const compatto = (row: Fondo): FondoCompatto => ({
  id: row.id, manovra: row.manovra, articolo: row.articolo, comma: row.comma, fondo: row.fondo, norma: row.norma, legame: row.legame, prova: row.prova,
  lettura: row.lettura, esito: row.esito, nota: row.nota, fonteEsito: row.fonteEsito, stanziatoMln: row.stanziatoMln, pagatoMln: row.pagatoMln,
  pagatoMinimoMln: row.pagatoMinimoMln, pagatoMassimoMln: row.pagatoMassimoMln, trasferitoPresidenzaMln: row.trasferitoPresidenzaMln, pagatoPresidenzaMln: row.pagatoPresidenzaMln,
});

const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export type Filtri = Readonly<{ q: string; manovra: string; lettura: string }>;
/** Words in any order, on name, note and comma; "comma 59" finds the comma, not every 59. */
export function cercaFondi<T extends Pick<Fondo, "fondo" | "nota" | "comma" | "manovra" | "lettura">>(rows: readonly T[], { q, manovra, lettura }: Filtri): T[] {
  const comma = /\bcomma\s+(\d+)\b/u.exec(plain(q))?.[1];
  const words = plain(q).replace(/\bcomma\s+\d+\b/u, " ").split(/\s+/u).filter(Boolean);
  return rows.filter((row) => (!manovra || row.manovra === Number(manovra)) && (!lettura || row.lettura === lettura) && (!comma || row.comma === comma)
    && words.every((word) => word === row.comma || plain(`${row.fondo} ${row.nota ?? ""}`).includes(word)));
}
