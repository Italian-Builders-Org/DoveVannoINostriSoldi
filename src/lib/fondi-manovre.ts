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
  capitolo: string | null; capitoliSuccessivi: string | null; legame: Legame; prova: string; lettura: Lettura; esito: Esito | null; certezzaEsito: "alta" | "media" | "bassa" | null; nota: string | null; fontiEsito: readonly string[];
  previstoMln: number | null; stanziatoMln: number | null; pagatoMln: number | null;
  pagatoMinimoMln: number | null; pagatoMassimoMln: number | null;
  trasferitoPresidenzaMln: number | null; impegnatoPresidenzaMln: number | null; pagatoPresidenzaMln: number | null;
}>;
export type FondoLeggibile = Fondo & Readonly<{ stanziatoMln: number; pagatoMln: number }>;
export type Decreto = Readonly<{
  comma: number; oggetto: string; previstoEuro: number; legame: string; prova: string | null; capitolo: string | null; inElencoFebbraio2026: boolean; giratoPresidenza: boolean;
  inizialeEuro: number | null; definitivoEuro: number | null; impegnatoEuro: number | null; pagatoEuro: number | null; nonUsatoEuro: number | null;
}>;
export type DecretoSeguito = Decreto & Readonly<{ inizialeEuro: number; definitivoEuro: number; impegnatoEuro: number; pagatoEuro: number; nonUsatoEuro: number }>;
export type FondiManovre = Readonly<{
  schemaVersion: 1; datasetId: "fondi-manovre"; osservato: string; unita: string;
  provenienza: Readonly<{ titolare: string; licenza: "not-declared"; periodo: readonly [number, number]; documenti: number; sha256: Readonly<Record<string, string>> }>;
  fondi: readonly Fondo[]; decreti2025: readonly Decreto[];
  tagli2008: Readonly<{ decreto: string; capitoliTagliati: number; toltoEuro: number; fondi: readonly Readonly<{ id: string; toltoEuro: number; azzerato: boolean }>[] }>;
}>;

export class FondiManovreError extends Error {}
const fail = (message: string): never => { throw new FondiManovreError(`Fondi delle manovre: ${message}`); };

const PRIMA = 2008, ULTIMA = 2025;
/** Rows of the research tables: a shorter list is a damaged snapshot, not a new result. */
const FONDI = 557, DECRETI = 63;
/** Totals of the 2025 measures, in euro: a changed row must not pass as a new result. */
const TOTALI_2025 = { previsto: 3025818400, iniziale: 963367000, definitivo: 930392677, impegnato: 902389119.77, pagato: 765999951.55, presidenza: 37740000 };
const INPUT = ["data/decreti_2025.csv", "data/fondi.csv", "data/fondi_anni.csv", "data/tagli_2008.csv", "sources/manifest.json"];
const NORMA = "https://www.normattiva.it/";
const amount = (value: unknown) => value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0);
const optional = (value: unknown) => value === null || text(value);
const isDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(value) && new Date(`${value}T00:00:00Z`).toJSON()?.slice(0, 10) === value;
const text = (value: unknown) => typeof value === "string" && value.trim().length > 0;
/** Cents, to compare sums of euro without floating point noise. */
const cents = (value: number) => Math.round(value * 100);

const euroCents = (mln: number) => Math.round(mln * 1e8);

export const isLeggibile = (row: Fondo): row is FondoLeggibile => row.lettura === "leggibile";
export const isSeguito = (row: Decreto): row is DecretoSeguito => row.legame === "capitolo proprio";

export function parseFondiManovre(raw: unknown): FondiManovre {
  const data = raw as FondiManovre;
  if (!data || data.schemaVersion !== 1 || data.datasetId !== "fondi-manovre" || !isDate(data.osservato) || data.osservato < "2026-12-28" || !text(data.unita)) fail("schema non riconosciuto");
  const p = data.provenienza;
  if (!text(p?.titolare) || p.licenza !== "not-declared" || p.periodo?.[0] !== PRIMA || p.periodo?.[1] !== ULTIMA || p.documenti !== 217
    || Object.keys(p.sha256 ?? {}).sort().join() !== INPUT.join() || !Object.values(p.sha256).every((hash) => /^[0-9a-f]{64}$/u.test(hash))) fail("provenienza");
  if (!Array.isArray(data.fondi) || !Array.isArray(data.decreti2025) || !Array.isArray(data.tagli2008?.fondi)) fail("liste mancanti");
  if (data.fondi.length !== FONDI || data.decreti2025.length !== DECRETI) fail(`righe: ${data.fondi.length} fondi e ${data.decreti2025.length} decreti`);
  const byId = new Map<string, Fondo>();
  for (const row of data.fondi) {
    if (byId.has(row.id)) fail(`fondo ripetuto: ${row.id}`);
    byId.set(row.id, row);
    if (!Number.isInteger(row.manovra) || row.manovra < PRIMA || row.manovra > ULTIMA || !row.id.startsWith(String(row.manovra))) fail(`${row.id}: manovra`);
    if (![row.fondo, row.legge, row.comma, row.prova].every(text) || !row.norma.startsWith(NORMA) || ![row.nota, row.capitolo, row.capitoliSuccessivi].every(optional)) fail(`${row.id}: campi mancanti`);
    if ((row.certezzaEsito !== null && row.esito === null) || ![null, "alta", "media", "bassa"].includes(row.certezzaEsito)) fail(`${row.id}: certezza dell'esito`);
    if (!Array.isArray(row.fontiEsito) || !row.fontiEsito.every((url) => /^https:\/\/\S+$/u.test(url))) fail(`${row.id}: fonte dell'esito`);
    if (!LETTURE.includes(row.lettura)) fail(`${row.id}: lettura sconosciuta`);
    if ((row.legame === "nessuno") !== (row.lettura === "senza capitolo") || !["diretto", "dedotto", "nessuno"].includes(row.legame)) fail(`${row.id}: legame`);
    if ((row.lettura === "da ripartire o tolto") !== (row.esito !== null) || (row.esito !== null && !ESITI.includes(row.esito))) fail(`${row.id}: esito`);
    if (![row.previstoMln, row.stanziatoMln, row.pagatoMln, row.pagatoMinimoMln, row.pagatoMassimoMln, row.trasferitoPresidenzaMln, row.impegnatoPresidenzaMln, row.pagatoPresidenzaMln].every(amount)) fail(`${row.id}: importo`);
    // A payment outside a chapter of its own would credit the fund with somebody else's money.
    const own = row.lettura === "leggibile";
    if (own !== (row.pagatoMln !== null) || own !== (row.stanziatoMln !== null)) fail(`${row.id}: pagato attribuito dove non si legge`);
    if (own && (!text(row.capitolo) || !(row.stanziatoMln! > 0) || row.pagatoMln! > row.stanziatoMln!)) fail(`${row.id}: conto del capitolo`);
    const presidenza = [row.trasferitoPresidenzaMln, row.impegnatoPresidenzaMln, row.pagatoPresidenzaMln];
    if (row.lettura !== "girato alla Presidenza del Consiglio" && presidenza.some((v) => v !== null)) fail(`${row.id}: Presidenza fuori posto`);
    if ((presidenza[1] === null) !== (presidenza[2] === null) || (presidenza[2] ?? 0) > (presidenza[1] ?? 0)) fail(`${row.id}: conto della Presidenza`);
    if (row.lettura !== "capitolo condiviso" && row.pagatoMinimoMln !== null) fail(`${row.id}: minimo e massimo fuori posto`);
    if ((row.pagatoMinimoMln === null) !== (row.pagatoMassimoMln === null) || (row.pagatoMinimoMln ?? 0) > (row.pagatoMassimoMln ?? 0)) fail(`${row.id}: minimo e massimo`);
  }
  const commi = new Set<number>();
  for (const row of data.decreti2025) {
    if (commi.has(row.comma)) fail(`decreto ripetuto: comma ${row.comma}`);
    commi.add(row.comma);
    if (!Number.isInteger(row.comma) || !text(row.oggetto) || typeof row.inElencoFebbraio2026 !== "boolean" || typeof row.giratoPresidenza !== "boolean") fail(`comma ${row.comma}: campi mancanti`);
    const values = [row.inizialeEuro, row.definitivoEuro, row.impegnatoEuro, row.pagatoEuro, row.nonUsatoEuro];
    if (row.previstoEuro === null || (isSeguito(row) && !text(row.capitolo)) || ![row.previstoEuro, ...values].every(amount)) fail(`comma ${row.comma}: importo`);
    if (values.some((v) => (v === null) === isSeguito(row))) fail(`comma ${row.comma}: importi e legame`);
    if (isSeguito(row) && (cents(row.impegnatoEuro) + cents(row.nonUsatoEuro) !== cents(row.definitivoEuro) || cents(row.pagatoEuro) > cents(row.impegnatoEuro))) fail(`comma ${row.comma}: conto che non torna`);
  }
  const m = manovra2025(data.decreti2025);
  const { iniziale, definitivo, impegnato, pagato } = m.tutti;
  if (JSON.stringify({ previsto: m.previsto, iniziale, definitivo, impegnato, pagato, presidenza: m.presidenza.pagato }) !== JSON.stringify(TOTALI_2025)) fail("totali della manovra 2025");
  const { toltoEuro, capitoliTagliati, decreto, fondi: tagli } = data.tagli2008;
  if (!text(decreto) || !Number.isInteger(capitoliTagliati) || capitoliTagliati < tagli.length || !Number.isFinite(toltoEuro)
    || new Set(tagli.map((cut) => cut.id)).size !== tagli.length || tagli.reduce((all, cut) => all + cut.toltoEuro, 0) > toltoEuro) fail("totale dei tagli 2008");
  for (const cut of tagli) {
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
  // Whole cents: 0.09 / 0.1 is 0.8999999999999999 in floating point.
  const paid = euroCents(row.pagatoMln), all = euroCents(row.stanziatoMln);
  const reaches = (percent: number) => paid * 100 >= percent * all;
  return reaches(90) ? "90% o più" : reaches(50) ? "Dal 50 al 90%" : reaches(2) ? "Dal 2 al 50%" : "Meno del 2%";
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
    previsto: decreti.reduce((all, row) => all + cents(row.previstoEuro), 0) / 100,
    tutti: group(rows),
    presidenza: group(rows.filter((r) => r.giratoPresidenza)),
    inElenco: group(rows.filter((r) => r.inElencoFebbraio2026)),
    fuoriElenco: group(rows.filter((r) => !r.inElencoFebbraio2026)),
    fermi: rows.filter((r) => r.impegnatoEuro === 0).sort((a, b) => b.definitivoEuro + b.inizialeEuro - a.definitivoEuro - a.inizialeEuro || a.comma - b.comma),
  };
}

/** What the browser needs to search the funds. */
export type FondoCompatto = Pick<Fondo, "id" | "manovra" | "articolo" | "comma" | "fondo" | "norma" | "capitolo" | "capitoliSuccessivi" | "legame" | "prova" | "lettura" | "esito" | "certezzaEsito" | "nota" | "fontiEsito"
  | "stanziatoMln" | "pagatoMln" | "pagatoMinimoMln" | "pagatoMassimoMln" | "trasferitoPresidenzaMln" | "pagatoPresidenzaMln">;
export const compatto = (row: Fondo): FondoCompatto => ({
  id: row.id, manovra: row.manovra, articolo: row.articolo, comma: row.comma, fondo: row.fondo, norma: row.norma, capitolo: row.capitolo, capitoliSuccessivi: row.capitoliSuccessivi, legame: row.legame, prova: row.prova,
  lettura: row.lettura, esito: row.esito, certezzaEsito: row.certezzaEsito, nota: row.nota, fontiEsito: row.fontiEsito, stanziatoMln: row.stanziatoMln, pagatoMln: row.pagatoMln,
  pagatoMinimoMln: row.pagatoMinimoMln, pagatoMassimoMln: row.pagatoMassimoMln, trasferitoPresidenzaMln: row.trasferitoPresidenzaMln, pagatoPresidenzaMln: row.pagatoPresidenzaMln,
});

/** Phones type a curly apostrophe, the names have a straight one. */
const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").replace(/[’‘]/gu, "'").toLowerCase();
export type Filtri = Readonly<{ q: string; manovra: string; lettura: string }>;
/** Words in any order, on name, note and comma; "comma 59" finds the comma, not every 59. */
export function cercaFondi<T extends Pick<Fondo, "fondo" | "nota" | "comma" | "manovra" | "lettura">>(rows: readonly T[], { q, manovra, lettura }: Filtri): T[] {
  const comma = /\bcomma\s+(\d+)\b/u.exec(plain(q))?.[1];
  const words = plain(q).replace(/\bcomma\s+\d+\b/u, " ").split(/[\s,;]+/u).filter(Boolean);
  return rows.filter((row) => (!manovra || row.manovra === Number(manovra)) && (!lettura || row.lettura === lettura) && (!comma || row.comma === comma)
    && words.every((word) => word === row.comma || plain(`${row.fondo} ${row.nota ?? ""}`).includes(word)));
}
