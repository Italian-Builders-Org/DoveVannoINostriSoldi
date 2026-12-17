/**
 * DVNS Law: contract and aggregations for the published findings of the
 * experiment on formal errors in Italian legislation.
 *
 * Rows come from the database (one row per published finding, see
 * dvns-law-store.ts) and are validated here, fail-closed: a row that breaks
 * the contract makes the whole page unavailable instead of showing a partial
 * or mislabelled list. Every number on the page is computed from these rows or
 * read from the study summary; nothing is typed into the page by hand.
 */

export const CATEGORIES = [
  "rinvio_a_norma_abrogata",
  "rinvio_a_disposizione_inesistente",
  "rinvio_che_si_rompera_il_2027",
  "termine_scaduto_alla_pubblicazione",
  "data_impossibile",
  "parola_ripetuta",
  "numerazione_doppia",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const BLOCKS = ["statale_vigente", "statale_abrogati", "regionale"] as const;
export type Block = (typeof BLOCKS)[number];

export const GRADES = ["certo", "probabile"] as const;
export type Grade = (typeof GRADES)[number];

export type TextKind = "consolidato" | "originale" | "non_noto";

export const CATEGORY_LABEL: Record<Category, string> = {
  rinvio_a_norma_abrogata: "Rinvio a norma abrogata",
  rinvio_a_disposizione_inesistente: "Rinvio a disposizione inesistente",
  rinvio_che_si_rompera_il_2027: "Rinvio che si romperà nel 2027",
  termine_scaduto_alla_pubblicazione: "Termine già scaduto alla pubblicazione",
  data_impossibile: "Data impossibile",
  parola_ripetuta: "Parola ripetuta",
  numerazione_doppia: "Numerazione doppia",
};

/** One sentence per class: what is wrong, said plainly. */
export const CATEGORY_MEANING: Record<Category, string> = {
  rinvio_a_norma_abrogata: "Il comma rimanda a una norma che nel frattempo è stata abrogata.",
  rinvio_a_disposizione_inesistente: "Il comma rimanda a un articolo o a un comma che nella norma citata non c'è.",
  rinvio_che_si_rompera_il_2027: "Il comma rimanda a una norma la cui abrogazione è già fissata per il 2027.",
  termine_scaduto_alla_pubblicazione: "Il comma fissa un termine che era già passato quando la norma è stata pubblicata.",
  data_impossibile: "Il testo cita una data che non esiste nel calendario.",
  parola_ripetuta: "Una parola compare due volte di seguito, per un refuso.",
  numerazione_doppia: "Due articoli della stessa norma hanno lo stesso numero.",
};

export const CATEGORY_GROUPS: { key: string; label: string; hint: string; categories: Category[] }[] = [
  {
    key: "rinvii",
    label: "Rinvii",
    hint: "il testo rimanda a qualcosa che non c'è più, o che non c'è mai stato",
    categories: ["rinvio_a_norma_abrogata", "rinvio_a_disposizione_inesistente", "rinvio_che_si_rompera_il_2027"],
  },
  { key: "date", label: "Date", hint: "una data impossibile o già passata", categories: ["data_impossibile", "termine_scaduto_alla_pubblicazione"] },
  { key: "testo", label: "Testo", hint: "un refuso", categories: ["parola_ripetuta"] },
  { key: "numerazione", label: "Numerazione", hint: "lo stesso numero usato due volte", categories: ["numerazione_doppia"] },
];

export const BLOCK_LABEL: Record<Block, string> = {
  statale_vigente: "Stato, in vigore",
  statale_abrogati: "Stato, poi abrogato",
  regionale: "Regioni e Province autonome",
};

export type ActRef = {
  /** Readable name of the act, e.g. "Decreto-legge 3 agosto 1976, n. 537". */
  label: string;
  year: number | null;
  title: string | null;
};

export type Finding = {
  id: string;
  block: Block;
  category: Category;
  grade: Grade;
  entity: string;
  act: ActRef;
  where: string | null;
  quote: string | null;
  reference: string | null;
  target: ActRef | null;
  officialNote: string | null;
  brokenOn: string | null;
  /** Only for acts later repealed: when the citing act itself was repealed. */
  citingRepealedOn: string | null;
  textKind: TextKind | null;
  check: "online" | "copia_ufficiale" | "lettura_manuale";
  links: { citing: string | null; target: string | null; repealing: string | null };
  referenceDate: string;
};

export class DvnsLawContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DvnsLawContractError";
  }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;

function fail(id: unknown, message: string): never {
  throw new DvnsLawContractError(`Reperto ${typeof id === "string" ? id : "?"}: ${message}`);
}

function optionalText(row: Record<string, unknown>, key: string): string | null {
  const value = row[key];
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") fail(row.id, `${key} non è testo`);
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * The database driver returns `date` columns as Date objects at UTC midnight;
 * local exports carry the same day as ISO text. Both become "YYYY-MM-DD".
 */
function isoDay(value: unknown): unknown {
  if (!(value instanceof Date)) return value;
  return Number.isNaN(value.getTime()) ? "data non valida" : value.toISOString().slice(0, 10);
}

function optionalDate(row: Record<string, unknown>, key: string): string | null {
  const value = optionalText({ ...row, [key]: isoDay(row[key]) }, key);
  if (value !== null && !ISO_DATE.test(value)) fail(row.id, `${key} non è una data ISO`);
  return value;
}

/** Only links to the official sources over http(s); anything else is dropped from the page. */
function optionalLink(row: Record<string, unknown>, key: string): string | null {
  const value = optionalText(row, key);
  if (value === null) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    fail(row.id, `${key} non è un URL`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") fail(row.id, `${key} usa un protocollo non ammesso`);
  return value;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

/** "1° gennaio 2027", "8 dicembre 2026": the first of the month is written as an ordinal, as in Italian law. */
export function italianDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d === 1 ? "1°" : d} ${MONTHS[m - 1]} ${y}`;
}

/** "all'8 dicembre 2026", "al 9 dicembre 2026": the article elides before 8 and 11. */
export function atDate(iso: string): string {
  const day = Number(iso.slice(8, 10));
  return `${day === 8 || day === 11 ? "all'" : "al "}${italianDate(iso)}`;
}

/**
 * Some official texts carry C1 control characters left by old encodings (for example U+009B where
 * the printed text has "°"). They render as boxes and carry no meaning, so they are dropped from
 * quotes; every other character, typos included, is kept as published.
 */
export function cleanQuote(text: string | null): string | null {
  return text === null ? null : text.replace(/[\u0080-\u009f]/gu, "");
}

const ACT_TYPE: Record<string, string> = {
  legge: "Legge",
  "decreto.legge": "Decreto-legge",
  "decreto.legislativo": "Decreto legislativo",
  "decreto.del.presidente.della.repubblica": "Decreto del Presidente della Repubblica",
  "decreto.del.presidente.del.consiglio.dei.ministri": "Decreto del Presidente del Consiglio dei ministri",
  "regio.decreto": "Regio decreto",
  "regio.decreto.legge": "Regio decreto-legge",
  "decreto.luogotenenziale": "Decreto luogotenenziale",
  "decreto.legislativo.luogotenenziale": "Decreto legislativo luogotenenziale",
  "decreto.legislativo.del.capo.provvisorio.dello.stato": "Decreto legislativo del Capo provvisorio dello Stato",
  decreto: "Decreto",
};

function actTypeFromUrn(type: string): string {
  return ACT_TYPE[type] ?? type.replaceAll(".", " ").replace(/^./u, (c) => c.toUpperCase());
}

/**
 * Normattiva links carry the act in the URN: urn:nir:<autorità>:<tipo>:<data>;<numero>.
 * The authority is "stato" for most acts and a ministry for ministerial decrees.
 */
function stateActFromLink(link: string | null): { type: string; date: string; number: string } | null {
  if (!link) return null;
  const match = /urn:nir:[a-z.]+:([a-z.]+):(\d{4}-\d{2}-\d{2});([0-9A-Za-z-]+)/u.exec(link);
  return match ? { type: actTypeFromUrn(match[1]), date: match[2], number: match[3] } : null;
}

const PROVINCES = new Set(["Provincia di Bolzano", "Provincia di Trento"]);

function regionalAct(entity: string, citing: Record<string, unknown>): ActRef {
  const kind = PROVINCES.has(entity) ? "Legge provinciale" : "Legge regionale";
  const date = typeof citing.data === "string" && ISO_DATE.test(citing.data) ? citing.data : null;
  let year = typeof citing.anno === "number" ? citing.anno : date ? Number(date.slice(0, 4)) : null;
  let number = typeof citing.numero === "string" || typeof citing.numero === "number" ? String(citing.numero) : null;
  const key = typeof citing.chiave === "string" ? /^(\d{4})_(\d+)/u.exec(citing.chiave) : null;
  if (key) {
    year ??= Number(key[1]);
    number ??= key[2];
  }
  const when = date ? italianDate(date) : year ? String(year) : null;
  const label = `${kind} ${entity}${when ? ` ${when}` : ""}${number ? `, n. ${number}` : ""}`;
  return { label, year, title: null };
}

function stateAct(citing: Record<string, unknown> | null, link: string | null): ActRef {
  const fromLink = stateActFromLink(link);
  const title = citing && typeof citing.titolo === "string" ? citing.titolo.trim() || null : null;
  if (fromLink) {
    return { label: `${fromLink.type} ${italianDate(fromLink.date)}, n. ${fromLink.number}`, year: Number(fromLink.date.slice(0, 4)), title };
  }
  const date = citing && typeof citing.data === "string" && ISO_DATE.test(citing.data) ? citing.data : null;
  const type = citing && typeof citing.tipo === "string" ? citing.tipo : null;
  const number = citing && (typeof citing.numero === "string" || typeof citing.numero === "number") ? String(citing.numero) : null;
  if (type && date) {
    const pretty = type.toLowerCase().replace(/^./u, (c) => c.toUpperCase());
    return { label: `${pretty} ${italianDate(date)}${number ? `, n. ${number}` : ""}`, year: Number(date.slice(0, 4)), title };
  }
  return { label: "Atto statale", year: date ? Number(date.slice(0, 4)) : null, title };
}

function targetAct(row: Record<string, unknown>, link: string | null): ActRef | null {
  const target = record(row.bersaglio);
  const fromLink = stateActFromLink(link);
  if (fromLink) {
    const title = target && typeof target.titolo === "string" ? target.titolo.trim() || null : null;
    return { label: `${fromLink.type} ${italianDate(fromLink.date)}, n. ${fromLink.number}`, year: Number(fromLink.date.slice(0, 4)), title };
  }
  return null;
}

/** "art_7__para_4.__point_c" → "art. 7, comma 4, lettera c"; texts already readable are kept. */
export function formatWhere(value: string | null): string | null {
  if (!value) return null;
  if (!value.includes("_")) return value;
  const parts = value.split("__").map((part) => part.replace(/\.$/u, ""));
  const out: string[] = [];
  for (const part of parts) {
    const [kind, ...rest] = part.split("_");
    const id = rest.join("_");
    if (kind === "art") out.push(`art. ${id}`);
    else if (kind === "para") out.push(`comma ${id}`);
    else if (kind === "point") out.push(`lettera ${id}`);
    else out.push(part);
  }
  return out.join(", ");
}

function textKind(row: Record<string, unknown>, citing: Record<string, unknown> | null): TextKind | null {
  const raw = (optionalText(row, "testo_citante") ?? (citing && typeof citing.testo === "string" ? citing.testo : null))?.toLowerCase() ?? null;
  if (raw === null) return null;
  if (raw.includes("consolidato")) return "consolidato";
  if (raw.includes("originale")) return "originale";
  if (raw === "non_noto") return "non_noto";
  return null;
}

export function parseFinding(value: unknown): Finding {
  const row = record(value);
  if (!row) throw new DvnsLawContractError("Reperto non è un oggetto");
  const id = row.id;
  if (typeof id !== "string" || !/^[A-Z]{1,2}\d{3,5}$/u.test(id)) fail(id, "id non valido");
  const block = row.blocco;
  if (typeof block !== "string" || !(BLOCKS as readonly string[]).includes(block)) fail(id, `blocco sconosciuto: ${String(block)}`);
  const category = row.categoria;
  if (typeof category !== "string" || !(CATEGORIES as readonly string[]).includes(category)) fail(id, `categoria sconosciuta: ${String(category)}`);
  const grade = row.grado;
  if (typeof grade !== "string" || !(GRADES as readonly string[]).includes(grade)) fail(id, `grado sconosciuto: ${String(grade)}`);
  const check = row.verifica;
  if (check !== "online" && check !== "copia_ufficiale" && check !== "lettura_manuale") fail(id, `verifica sconosciuta: ${String(check)}`);
  const referenceDate = optionalDate(row, "data_riferimento");
  if (!referenceDate) fail(id, "data di riferimento assente");

  const regional = block === "regionale";
  const entity = optionalText(row, "ente") ?? (regional ? null : "Stato");
  if (!entity) fail(id, "ente assente per un atto regionale");
  if (regional && entity === "Stato") fail(id, "atto regionale attribuito allo Stato");

  const citing = record(row.citante);
  const links = {
    citing: optionalLink(row, "link_citante"),
    target: optionalLink(row, "link_bersaglio"),
    repealing: optionalLink(row, "link_abrogante"),
  };
  const act = regional ? regionalAct(entity, citing ?? {}) : stateAct(citing, links.citing);
  const brokenOn = optionalDate(row, "data_rottura");
  const citingRepealedOn = citing && typeof citing.abrogato_il === "string" && ISO_DATE.test(citing.abrogato_il) ? citing.abrogato_il : null;
  if (category === "rinvio_a_norma_abrogata" && !brokenOn) fail(id, "rinvio a norma abrogata senza data di rottura");
  if (block === "statale_abrogati" && category === "rinvio_a_norma_abrogata" && !citingRepealedOn) fail(id, "atto abrogato senza data di abrogazione");

  return {
    id,
    block: block as Block,
    category: category as Category,
    grade: grade as Grade,
    entity,
    act,
    where: formatWhere(optionalText(row, "dove")),
    quote: cleanQuote(optionalText(row, "citazione")),
    reference: optionalText(row, "rinvio"),
    target: targetAct(row, links.target),
    officialNote: optionalText(row, "nota_ufficiale"),
    brokenOn,
    citingRepealedOn,
    textKind: textKind(row, citing),
    check,
    links,
    referenceDate,
  };
}

export function parseFindings(rows: unknown): Finding[] {
  if (!Array.isArray(rows)) throw new DvnsLawContractError("I reperti non sono un elenco");
  if (rows.length === 0) throw new DvnsLawContractError("Nessun reperto pubblicato");
  const seen = new Set<string>();
  const findings = rows.map((row) => {
    const finding = parseFinding(row);
    if (seen.has(finding.id)) fail(finding.id, "id duplicato");
    seen.add(finding.id);
    return finding;
  });
  const dates = new Set(findings.map((f) => f.referenceDate));
  if (dates.size !== 1) throw new DvnsLawContractError("I reperti hanno date di riferimento diverse");
  return findings.sort((a, b) => a.id.localeCompare(b.id));
}

/** Years between two ISO dates, counted in whole months like the study's own scripts. */
/**
 * Whole calendar months, in years to one decimal. This is the study's own
 * method: it reproduces the published summary for repealed acts (median 2.3,
 * mean 6.7, max 53.9, 60 over ten years). Counting days instead would move it
 * to 2.4 and 61, so the page would disagree with the study.
 */
export function yearsBetween(from: string, to: string): number {
  const months = (Number(to.slice(0, 4)) * 12 + Number(to.slice(5, 7))) - (Number(from.slice(0, 4)) * 12 + Number(from.slice(5, 7)));
  return Math.round((months / 12) * 10) / 10;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export type DurationStats = { count: number; median: number; mean: number; max: number; overTen: number };

function durationStats(values: number[]): DurationStats {
  return {
    count: values.length,
    median: Math.round(median(values) * 10) / 10,
    mean: Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 10) / 10,
    max: Math.max(...values),
    overTen: values.filter((v) => v > 10).length,
  };
}

export type DvnsLawView = {
  total: number;
  referenceDate: string;
  byGrade: Record<Grade, number>;
  byBlock: Record<Block, number>;
  byCategory: { category: Category; total: number; byBlock: Record<Block, number> }[];
  byCheck: Record<Finding["check"], number>;
  /** Broken references still in force: how long they have been broken at the reference date. */
  brokenInForce: Record<"statale_vigente" | "regionale", DurationStats>;
  /** Repealed acts: how long the reference stayed broken before the act itself was repealed. */
  brokenBeforeRepeal: DurationStats;
  /** Year a reference broke, by block (broken references only). */
  brokenByYear: { year: number; byBlock: Record<Block, number> }[];
  brokenByDecadeRepealed: { decade: number; count: number }[];
  regions: { entity: string; references: number; typos: number; dates: number; total: number }[];
  textKinds: Record<TextKind | "ignoto", number>;
  years: number[];
  entities: string[];
};

function zeroBlocks(): Record<Block, number> {
  return { statale_vigente: 0, statale_abrogati: 0, regionale: 0 };
}

export function buildView(findings: Finding[]): DvnsLawView {
  const referenceDate = findings[0].referenceDate;
  const byGrade: Record<Grade, number> = { certo: 0, probabile: 0 };
  const byBlock = zeroBlocks();
  const byCheck = { online: 0, copia_ufficiale: 0, lettura_manuale: 0 };
  const byCategoryMap = new Map<Category, Record<Block, number>>(CATEGORIES.map((c) => [c, zeroBlocks()]));
  const inForce = { statale_vigente: [] as number[], regionale: [] as number[] };
  const beforeRepeal: number[] = [];
  const byYear = new Map<number, Record<Block, number>>();
  const decades = new Map<number, number>();
  const regions = new Map<string, { references: number; typos: number; dates: number }>();
  const textKinds = { consolidato: 0, originale: 0, non_noto: 0, ignoto: 0 };
  const years = new Set<number>();

  for (const f of findings) {
    byGrade[f.grade] += 1;
    byBlock[f.block] += 1;
    byCheck[f.check] += 1;
    byCategoryMap.get(f.category)![f.block] += 1;
    textKinds[f.textKind ?? "ignoto"] += 1;
    if (f.act.year) years.add(f.act.year);
    if (f.category === "rinvio_a_norma_abrogata" && f.brokenOn) {
      if (f.block === "statale_abrogati") {
        beforeRepeal.push(yearsBetween(f.brokenOn, f.citingRepealedOn!));
        const decade = Math.floor(Number(f.brokenOn.slice(0, 4)) / 10) * 10;
        decades.set(decade, (decades.get(decade) ?? 0) + 1);
      } else {
        inForce[f.block].push(yearsBetween(f.brokenOn, referenceDate));
      }
      const year = Number(f.brokenOn.slice(0, 4));
      const bucket = byYear.get(year) ?? zeroBlocks();
      bucket[f.block] += 1;
      byYear.set(year, bucket);
    }
    if (f.block === "regionale") {
      const r = regions.get(f.entity) ?? { references: 0, typos: 0, dates: 0 };
      if (f.category === "rinvio_a_norma_abrogata") r.references += 1;
      else if (f.category === "parola_ripetuta") r.typos += 1;
      else if (f.category === "data_impossibile") r.dates += 1;
      regions.set(f.entity, r);
    }
  }

  return {
    total: findings.length,
    referenceDate,
    byGrade,
    byBlock,
    byCategory: CATEGORIES.map((category) => {
      const blocks = byCategoryMap.get(category)!;
      return { category, total: blocks.statale_vigente + blocks.statale_abrogati + blocks.regionale, byBlock: blocks };
    }),
    byCheck,
    brokenInForce: { statale_vigente: durationStats(inForce.statale_vigente), regionale: durationStats(inForce.regionale) },
    brokenBeforeRepeal: durationStats(beforeRepeal),
    brokenByYear: [...byYear.entries()].sort((a, b) => a[0] - b[0]).map(([year, byBlock]) => ({ year, byBlock })),
    brokenByDecadeRepealed: [...decades.entries()].sort((a, b) => a[0] - b[0]).map(([decade, count]) => ({ decade, count })),
    regions: [...regions.entries()]
      .map(([entity, r]) => ({ entity, ...r, total: r.references + r.typos + r.dates }))
      .sort((a, b) => b.total - a.total || a.entity.localeCompare(b.entity)),
    textKinds,
    years: [...years].sort((a, b) => a - b),
    entities: [...new Set(findings.map((f) => f.entity))].sort((a, b) => (a === "Stato" ? -1 : b === "Stato" ? 1 : a.localeCompare(b))),
  };
}

export type Filters = {
  categoria: Category | null;
  blocco: Block | null;
  grado: Grade | null;
  ente: string | null;
  anno: number | null;
  q: string | null;
  pagina: number;
};

export const PAGE_SIZE = 25;

function single(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  return v && v.trim() !== "" ? v.trim() : null;
}

/** Unknown values are ignored, never echoed: the filter set is closed. */
export function parseFilters(params: Record<string, string | string[] | undefined>, view: Pick<DvnsLawView, "entities" | "years">): Filters {
  const categoria = single(params.categoria);
  const blocco = single(params.blocco);
  const grado = single(params.grado);
  const ente = single(params.ente);
  const anno = Number(single(params.anno));
  const q = single(params.q);
  const pagina = Number(single(params.pagina));
  return {
    categoria: categoria && (CATEGORIES as readonly string[]).includes(categoria) ? (categoria as Category) : null,
    blocco: blocco && (BLOCKS as readonly string[]).includes(blocco) ? (blocco as Block) : null,
    grado: grado && (GRADES as readonly string[]).includes(grado) ? (grado as Grade) : null,
    ente: ente && view.entities.includes(ente) ? ente : null,
    anno: Number.isInteger(anno) && view.years.includes(anno) ? anno : null,
    q: q ? q.slice(0, 80) : null,
    pagina: Number.isInteger(pagina) && pagina > 0 ? pagina : 1,
  };
}

function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function applyFilters(findings: Finding[], filters: Filters) {
  const needle = filters.q ? normalize(filters.q) : null;
  const matched = findings.filter(
    (f) =>
      (!filters.categoria || f.category === filters.categoria) &&
      (!filters.blocco || f.block === filters.blocco) &&
      (!filters.grado || f.grade === filters.grado) &&
      (!filters.ente || f.entity === filters.ente) &&
      (!filters.anno || f.act.year === filters.anno) &&
      (!needle ||
        normalize([f.id, f.act.label, f.act.title ?? "", f.quote ?? "", f.reference ?? "", f.officialNote ?? ""].join(" ")).includes(needle)),
  );
  const pages = Math.max(1, Math.ceil(matched.length / PAGE_SIZE));
  const page = Math.min(filters.pagina, pages);
  return { total: matched.length, pages, page, rows: matched.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) };
}

export function hasActiveFilters(filters: Filters): boolean {
  // The page number is navigation, not a filter: page 2 of the full list has nothing to clear.
  return Boolean(filters.categoria || filters.blocco || filters.grado || filters.ente || filters.anno || filters.q);
}

const COUNT_FORMAT = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });

/** "1 errore", "12 errori", "1 errore su 1.658". */
export function errorCount(total: number, of?: number): string {
  const head = `${COUNT_FORMAT.format(total)} ${total === 1 ? "errore" : "errori"}`;
  return of === undefined ? head : `${head} su ${COUNT_FORMAT.format(of)}`;
}

/**
 * Definite article before a percentage written in Italian ("85,5" is read "ottantacinque"):
 * l' before otto/ottanta, uno and undici, lo before zero, il otherwise.
 */
export function percentArticle(formatted: string): "il " | "l'" | "lo " {
  const whole = formatted.split(",")[0].replace(/\./g, "");
  if (whole === "0") return "lo ";
  if (whole.startsWith("8") || whole === "1" || whole === "11") return "l'";
  return "il ";
}

function comparable(text: string): string {
  return normalize(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** True when the quoted passage is nothing more than the reference shown above it. */
export function quoteRepeatsReference(quote: string | null, reference: string | null): boolean {
  if (!quote || !reference) return false;
  return comparable(quote) === comparable(reference);
}

/* ------------------------------------------------------------------ summary */

export type Interval = { low: number; central: number; high: number };

export type DvnsLawSummary = {
  coverage: {
    analyzedShareAll: number;
    analyzedShareInForce: number;
    regionalShare: number;
    stateActs: number;
    stateInForce: number;
    stateRepealed: number;
    regionalCollected: number;
    regionalRead: number;
    analyzedTotal: number;
  };
  estimate: { inForce: Interval; method: string };
  precision: { key: string; label: string; value: string }[];
  excluded: { stateNotConclusive: number; regionalProbableKeptAsCount: number };
  lean: { theorems: number; skipped: number };
  manualChecks: { findingsRead: number; clausesReadTwice: number };
  simplify: {
    referencesToFix: { state: number; regional: number; savedByClause: number };
    topRepealingActs: { note: string; count: number }[];
    onlyExpiredTerms: { candidates: number; estimated: number; precision: string };
  };
  burden: {
    chainsDirect: { median: number; p90: number };
    chainsTwoSteps: { median: number; p90: number; p99: number; shareOverTen: number };
    businessReferences: { total: number; business: number; byArea: { area: string; state: number; regional: number }[] };
    officialMeasures: { source: string; figure: string; url: string }[];
    caveat: string;
    hypothesis: string;
  };
  sources: { name: string; url: string; license: string; licenseUrl: string | null; commercialUse: boolean; checkedOn: string | null }[];
};

function num(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new DvnsLawContractError(`Riepilogo: ${path} non è un numero`);
  return value;
}

function str(value: unknown, path: string): string {
  if (typeof value !== "string" || value.trim() === "") throw new DvnsLawContractError(`Riepilogo: ${path} non è testo`);
  return value.trim();
}

function obj(value: unknown, path: string): Record<string, unknown> {
  const r = record(value);
  if (!r) throw new DvnsLawContractError(`Riepilogo: ${path} assente`);
  return r;
}

function interval(value: unknown, path: string): Interval {
  if (!Array.isArray(value) || value.length !== 3) throw new DvnsLawContractError(`Riepilogo: ${path} non è un intervallo`);
  const [low, central, high] = value.map((v, i) => num(v, `${path}[${i}]`));
  if (!(low <= central && central <= high)) throw new DvnsLawContractError(`Riepilogo: ${path} non è ordinato`);
  return { low, central, high };
}

const PRECISION_LABEL: Record<string, string> = {
  statale_vigente_rinvii: "Rinvii statali in vigore",
  regionali_rinvii: "Rinvii regionali",
  blocco1: "Rinvii in atti poi abrogati",
  date_impossibili: "Date impossibili",
  parole_ripetute_statali: "Parole ripetute, Stato",
  ripetizioni_regionali: "Parole ripetute, Regioni",
  termini_scaduti: "Termini scaduti alla pubblicazione",
};

/**
 * Precision is stored as the study wrote it ("20/22", "46/47 (campioni di 30 e 20), ...").
 * The card headline is the sample ratio only when there is one main sample; when the text
 * reports several samples of equal weight, the headline says so instead of picking the best.
 */
export function precisionDisplay(value: string): { figure: string; note: string | null } {
  const ratio = (text: string) => text.replace(/(\d+)\/(\d+)/gu, "$1 su $2");
  const note = ratio(value).replace(/certo_storico/gu, "casi storici certi");
  const outside = value.replace(/\([^)]*\)/gu, "");
  const ratios = [...outside.matchAll(/\d+\/\d+/gu)].map((m) => m[0]);
  const figure = ratios.length >= 3 ? `${ratios.length} campioni` : ratio(ratios[0] ?? value);
  return { figure, note: note === figure ? null : note };
}

/** Source names describe the source, not how it was reached. */
export function publicSourceName(name: string): string {
  return name
    .replace(/\s*\(copie Wayback\)/giu, " (copie archiviate)")
    .replace(/,?\s*API\b(\s+BDF)?/gu, "")
    .replace(/\s*\(NIR XML\)/gu, "")
    .replace(/\s{2,}/gu, " ")
    .trim();
}

/**
 * The summary is stored as one JSON document per key, mirroring the study's
 * own result files (coverage, estimate, precision, exclusions, Lean counts,
 * simplification and bureaucratic burden).
 */
export function parseSummary(entries: Record<string, unknown>, sourceRows: unknown): DvnsLawSummary {
  const coverage = obj(entries.copertura, "copertura");
  const universe = obj(coverage.universo, "copertura.universo");
  const analyzed = obj(coverage.analizzati, "copertura.analizzati");
  const shares = obj(coverage.quote, "copertura.quote");
  const estimate = obj(coverage.stima, "copertura.stima");
  const summary = obj(entries.riepilogo, "riepilogo");
  const excluded = obj(summary.esclusi, "riepilogo.esclusi");
  const precision = obj(summary.precisione, "riepilogo.precisione");
  const lean = obj(summary.lean, "riepilogo.lean");
  const manual = obj(summary.verifiche_a_mano, "riepilogo.verifiche_a_mano");
  const simplify = obj(entries.semplificazione, "semplificazione");
  const toFix = obj(simplify.rinvii_da_correggere, "semplificazione.rinvii_da_correggere");
  const expired = obj(simplify.articoli_con_soli_termini_scaduti, "semplificazione.articoli_con_soli_termini_scaduti");
  const chains = obj(simplify.catene_di_rinvii, "semplificazione.catene_di_rinvii");
  const direct = obj(chains.diretti, "catene.diretti");
  const twoSteps = obj(chains.entro_due_passi, "catene.entro_due_passi");
  const burden = obj(entries.peso_burocratico, "peso_burocratico");
  const indicators = obj(burden.indicatori, "peso_burocratico.indicatori");
  const business = obj(indicators.rinvii_rotti_vigenti_in_materie_che_toccano_le_imprese, "peso.imprese");
  const byArea = obj(business.per_area, "peso.imprese.per_area");

  const stateNotConclusive =
    num(excluded.v1_verifica_online_non_conclusiva, "esclusi.v1") + num(excluded.b1_verifica_online_non_conclusiva, "esclusi.b1");

  const areas = new Map<string, { state: number; regional: number }>();
  for (const [key, value] of Object.entries(byArea)) {
    const [area, block] = key.split("|");
    const a = areas.get(area) ?? { state: 0, regional: 0 };
    if (block === "regionale") a.regional += num(value, key);
    else a.state += num(value, key);
    areas.set(area, a);
  }

  const leanTotal = num(lean.totale, "lean.totale");
  const skipped = lean.saltati;
  if (!Array.isArray(skipped)) throw new DvnsLawContractError("Riepilogo: lean.saltati non è un elenco");

  const sources = Array.isArray(sourceRows) ? sourceRows : [];
  if (sources.length === 0) throw new DvnsLawContractError("Riepilogo: nessuna fonte");

  return {
    coverage: {
      analyzedShareAll: num(shares.tutto, "quote.tutto"),
      analyzedShareInForce: num(shares.tutto_in_vigore, "quote.tutto_in_vigore"),
      regionalShare: num(shares.regionale, "quote.regionale"),
      stateActs: num(universe.atti_statali_1861_2026, "universo.atti_statali"),
      stateInForce: num(universe.atti_statali_vigenti, "universo.vigenti"),
      stateRepealed: num(universe.atti_statali_abrogati, "universo.abrogati"),
      regionalCollected: num(analyzed.regionali_raccolti, "analizzati.regionali_raccolti"),
      regionalRead: num(analyzed.regionali_letti, "analizzati.regionali_letti"),
      analyzedTotal:
        num(analyzed.statale_vigente, "analizzati.statale_vigente") +
        num(analyzed.statale_abrogati, "analizzati.statale_abrogati") +
        num(analyzed.regionali_letti, "analizzati.regionali_letti"),
    },
    estimate: { inForce: interval(estimate.tutto_vigente, "stima.tutto_vigente"), method: str(estimate.metodo, "stima.metodo") },
    precision: Object.entries(PRECISION_LABEL).map(([key, label]) => ({ key, label, value: str(precision[key], `precisione.${key}`) })),
    excluded: {
      stateNotConclusive,
      regionalProbableKeptAsCount: num(obj(entries.lacune, "lacune").regionali_probabili_solo_conteggio, "lacune.regionali_probabili_solo_conteggio"),
    },
    lean: { theorems: leanTotal, skipped: skipped.length },
    manualChecks: {
      findingsRead: num(manual.reperti_letti_in_questo_giro, "verifiche.reperti"),
      clausesReadTwice: num(manual.commi_letti_due_volte, "verifiche.commi"),
    },
    simplify: {
      referencesToFix: {
        state: num(toFix.statali_vigenti, "rinvii.statali"),
        regional: num(toFix.regionali_vigenti, "rinvii.regionali"),
        savedByClause: num(toFix.di_cui_salvati_da_clausola, "rinvii.salvati"),
      },
      topRepealingActs: (Array.isArray(toFix.per_abrogazione) ? toFix.per_abrogazione : [])
        .slice(0, 5)
        .map((entry, i) => {
          if (!Array.isArray(entry)) throw new DvnsLawContractError(`Riepilogo: per_abrogazione[${i}] non valido`);
          return { note: str(entry[0], `per_abrogazione[${i}]`), count: num(entry[1], `per_abrogazione[${i}]`) };
        }),
      onlyExpiredTerms: {
        candidates: num(expired.candidati, "termini.candidati"),
        estimated: num(expired.stima_veri, "termini.stima_veri"),
        precision: str(expired.precisione_campione, "termini.precisione"),
      },
    },
    burden: {
      chainsDirect: { median: num(direct.mediana, "diretti.mediana"), p90: num(direct.p90, "diretti.p90") },
      chainsTwoSteps: {
        median: num(twoSteps.mediana, "due_passi.mediana"),
        p90: num(twoSteps.p90, "due_passi.p90"),
        p99: num(twoSteps.p99, "due_passi.p99"),
        shareOverTen: num(twoSteps.quota_oltre_10, "due_passi.quota_oltre_10"),
      },
      businessReferences: {
        total: num(business.totale_rinvi_vigenti, "imprese.totale"),
        business: num(business.imprese_almeno_una, "imprese.imprese"),
        byArea: [...areas.entries()].map(([area, a]) => ({ area, ...a })).sort((a, b) => b.state + b.regional - (a.state + a.regional)),
      },
      officialMeasures: (Array.isArray(burden.misure_ufficiali) ? burden.misure_ufficiali : []).map((m, i) => {
        const r = obj(m, `misure_ufficiali[${i}]`);
        return { source: str(r.fonte, "fonte"), figure: str(r.dato, "dato"), url: str(r.url, "url") };
      }),
      caveat: str(burden.avvertenza, "peso.avvertenza"),
      hypothesis: str(burden.ipotesi, "peso.ipotesi"),
    },
    sources: sources.map((s, i) => {
      const r = obj(s, `fonti[${i}]`);
      return {
        name: publicSourceName(str(r.nome, `fonti[${i}].nome`)),
        url: str(r.url, `fonti[${i}].url`),
        license: str(r.licenza, `fonti[${i}].licenza`),
        licenseUrl: typeof r.licenza_url === "string" ? r.licenza_url : null,
        commercialUse: r.uso_commerciale_consentito === true,
        checkedOn: (() => {
          const day = isoDay(r.licenza_verificata_il);
          return typeof day === "string" && ISO_DATE.test(day) ? day : null;
        })(),
      };
    }),
  };
}

/* ------------------------------------------------------------------ v2 study */

export const V2_CATEGORIES = [
  "rinvio_a_norma_abrogata",
  "data_atto_citato_errata",
  "atto_citato_inesistente",
  "rinvio_a_disposizione_inesistente",
  "parola_ripetuta",
] as const;
export type V2Category = (typeof V2_CATEGORIES)[number];

export const V2_OUTCOMES = [
  "confermato",
  "condizionato",
  "dubbio",
  "non_piu_nel_vigente",
  "falso_positivo",
  "non_verificabile",
] as const;
export type V2Outcome = (typeof V2_OUTCOMES)[number];

export const V2_CATEGORY_LABEL: Record<V2Category, string> = {
  rinvio_a_norma_abrogata: "Rinvio a norma abrogata",
  data_atto_citato_errata: "Data dell'atto citato sbagliata",
  atto_citato_inesistente: "Atto citato che non esiste",
  rinvio_a_disposizione_inesistente: "Rinvio a disposizione inesistente",
  parola_ripetuta: "Parola ripetuta",
};

export const V2_CATEGORY_MEANING: Record<V2Category, string> = {
  rinvio_a_norma_abrogata: CATEGORY_MEANING.rinvio_a_norma_abrogata,
  data_atto_citato_errata: "La data citata non è quella dell'atto con quel numero.",
  atto_citato_inesistente: "Il numero o l'anno dell'atto citato è sbagliato.",
  rinvio_a_disposizione_inesistente: CATEGORY_MEANING.rinvio_a_disposizione_inesistente,
  parola_ripetuta: CATEGORY_MEANING.parola_ripetuta,
};

export const V2_CATEGORY_GROUPS: { key: string; label: string; hint: string; categories: V2Category[] }[] = [
  {
    key: "rinvii",
    label: "Rinvii",
    hint: "il testo rimanda a qualcosa che non c'è più, o che non c'è mai stato",
    categories: ["rinvio_a_norma_abrogata", "rinvio_a_disposizione_inesistente"],
  },
  {
    key: "date",
    label: "Date",
    hint: "una data sbagliata, impossibile o già passata",
    categories: ["data_atto_citato_errata"],
  },
  {
    key: "atti",
    label: "Atti citati",
    hint: "la legge citata non esiste con quel numero",
    categories: ["atto_citato_inesistente"],
  },
  { key: "testo", label: "Testo", hint: "un refuso", categories: ["parola_ripetuta"] },
];

/** Nine rows on the page: seven v1 classes plus the two v2-only classes. */
export const PUBLISHED_TYPE_ROWS: {
  key: string;
  label: string;
  meaning: string;
  v1: Category | null;
  v2: V2Category | null;
}[] = [
  { key: "rinvio_a_norma_abrogata", label: CATEGORY_LABEL.rinvio_a_norma_abrogata, meaning: CATEGORY_MEANING.rinvio_a_norma_abrogata, v1: "rinvio_a_norma_abrogata", v2: "rinvio_a_norma_abrogata" },
  {
    key: "rinvio_a_disposizione_inesistente",
    label: CATEGORY_LABEL.rinvio_a_disposizione_inesistente,
    meaning: CATEGORY_MEANING.rinvio_a_disposizione_inesistente,
    v1: "rinvio_a_disposizione_inesistente",
    v2: "rinvio_a_disposizione_inesistente",
  },
  { key: "rinvio_che_si_rompera_il_2027", label: CATEGORY_LABEL.rinvio_che_si_rompera_il_2027, meaning: CATEGORY_MEANING.rinvio_che_si_rompera_il_2027, v1: "rinvio_che_si_rompera_il_2027", v2: null },
  {
    key: "termine_scaduto_alla_pubblicazione",
    label: CATEGORY_LABEL.termine_scaduto_alla_pubblicazione,
    meaning: CATEGORY_MEANING.termine_scaduto_alla_pubblicazione,
    v1: "termine_scaduto_alla_pubblicazione",
    v2: null,
  },
  { key: "data_impossibile", label: CATEGORY_LABEL.data_impossibile, meaning: CATEGORY_MEANING.data_impossibile, v1: "data_impossibile", v2: null },
  { key: "data_atto_citato_errata", label: V2_CATEGORY_LABEL.data_atto_citato_errata, meaning: V2_CATEGORY_MEANING.data_atto_citato_errata, v1: null, v2: "data_atto_citato_errata" },
  { key: "atto_citato_inesistente", label: V2_CATEGORY_LABEL.atto_citato_inesistente, meaning: V2_CATEGORY_MEANING.atto_citato_inesistente, v1: null, v2: "atto_citato_inesistente" },
  { key: "parola_ripetuta", label: CATEGORY_LABEL.parola_ripetuta, meaning: CATEGORY_MEANING.parola_ripetuta, v1: "parola_ripetuta", v2: "parola_ripetuta" },
  { key: "numerazione_doppia", label: CATEGORY_LABEL.numerazione_doppia, meaning: CATEGORY_MEANING.numerazione_doppia, v1: "numerazione_doppia", v2: null },
];

export const V2_OUTCOME_LABEL: Record<V2Outcome, string> = {
  confermato: "Errori confermati",
  condizionato: "Salvati da una clausola",
  non_piu_nel_vigente: "Non più nel testo in vigore",
  dubbio: "Dubbi",
  falso_positivo: "Falsi positivi",
  non_verificabile: "Non verificabili",
};

export const V2_OUTCOME_MEANING: Record<V2Outcome, string> = {
  confermato: "La frase sbagliata è ancora nel testo in vigore.",
  condizionato: "La legge che abroga dice che i richiami alla vecchia norma valgono per la nuova.",
  non_piu_nel_vigente: "Il comma è stato riscritto dopo la pubblicazione.",
  dubbio: "Per esempio, la pagina della norma citata non riporta l'abrogazione.",
  falso_positivo: "Il sistema ha segnalato un errore che la verifica non conferma.",
  non_verificabile: "Non si è potuto controllare sulla pagina ufficiale.",
};

export type V2Conteggio = { categoria: V2Category; esito: V2Outcome; n: number };

export type V2Segnalazione = {
  id: string;
  categoria: V2Category;
  esito: V2Outcome;
  atto: string;
  articolo: string | null;
  comma: string | null;
  citazione: string | null;
  link: string;
  referenceDate: string;
};

export type DueAnalisi = {
  dataRiferimento: string;
  totalePubblicati: number;
  prima: {
    attiAnalizzati: number;
    pubblicati: number;
    certi: number;
    probabili: number;
    perBlocco: Record<Block, number>;
    superatiSulVigente11Dicembre: number;
  };
  seconda: {
    commiAnalizzati: number;
    segnalazioni: number;
    confermati: number;
    giaTraIPubblicatiDellaPrima: number;
    pagineConsultateCirca: number;
    perEsito: Record<V2Outcome, number>;
    falsiPositiviDaLeggeDiConversione: number;
  };
  rinviiStataliVigenti: {
    rinvii: number;
    salvatiDaClausola: number;
    medianaAnni: number;
    massimoAnni: number;
    oltre10Anni: number;
    metodo: string;
  };
  dati: { repository: string; licenza: string; prima: string; seconda: string };
  newsletter: { numero: number; uscita: string; formato: string };
};

export type EsempioPrima = { analisi: "prima"; id: string; titolo: string };
export type EsempioSeconda = {
  analisi: "seconda";
  id: string;
  titolo: string;
  dove: string;
  cosaNonVa: string;
  linkExtra?: { etichetta: string; url: string };
};
export type Esempio = EsempioPrima | EsempioSeconda;

export type SecondAnalysisView = {
  conteggi: V2Conteggio[];
  byCategoriaEsito: Map<string, number>;
  byEsito: Record<V2Outcome, number>;
  byCategoriaConfermato: Record<V2Category, number>;
  totaleSegnalazioni: number;
};

function intCount(value: unknown, path: string): number {
  const n = num(value, path);
  if (!Number.isInteger(n) || n < 0) throw new DvnsLawContractError(`Riepilogo: ${path} non è un conteggio`);
  return n;
}

export function parseV2Conteggi(rows: unknown): V2Conteggio[] {
  if (!Array.isArray(rows)) throw new DvnsLawContractError("Conteggi v2 non sono un elenco");
  const parsed: V2Conteggio[] = rows.map((row, i) => {
    const r = obj(row, `conteggi[${i}]`);
    const categoria = r.categoria;
    if (typeof categoria !== "string" || !(V2_CATEGORIES as readonly string[]).includes(categoria)) {
      throw new DvnsLawContractError(`Conteggi v2: categoria sconosciuta ${String(categoria)}`);
    }
    const esito = r.esito;
    if (typeof esito !== "string" || !(V2_OUTCOMES as readonly string[]).includes(esito)) {
      throw new DvnsLawContractError(`Conteggi v2: esito sconosciuto ${String(esito)}`);
    }
    return { categoria: categoria as V2Category, esito: esito as V2Outcome, n: intCount(r.n, `conteggi[${i}].n`) };
  });
  const seen = new Set<string>();
  for (const c of parsed) {
    const key = `${c.categoria}|${c.esito}`;
    if (seen.has(key)) throw new DvnsLawContractError(`Conteggi v2: coppia duplicata ${key}`);
    seen.add(key);
  }
  return parsed;
}

export function buildSecondAnalysisView(conteggi: V2Conteggio[]): SecondAnalysisView {
  const byCategoriaEsito = new Map<string, number>();
  const byEsito = Object.fromEntries(V2_OUTCOMES.map((o) => [o, 0])) as Record<V2Outcome, number>;
  const byCategoriaConfermato = Object.fromEntries(V2_CATEGORIES.map((c) => [c, 0])) as Record<V2Category, number>;
  let totaleSegnalazioni = 0;
  for (const c of conteggi) {
    byCategoriaEsito.set(`${c.categoria}|${c.esito}`, c.n);
    byEsito[c.esito] += c.n;
    totaleSegnalazioni += c.n;
    if (c.esito === "confermato") byCategoriaConfermato[c.categoria] += c.n;
  }
  return { conteggi, byCategoriaEsito, byEsito, byCategoriaConfermato, totaleSegnalazioni };
}

export function parseV2Segnalazione(value: unknown): V2Segnalazione {
  const row = obj(value, "segnalazione");
  const id = str(row.id, "id");
  const categoria = row.categoria;
  if (typeof categoria !== "string" || !(V2_CATEGORIES as readonly string[]).includes(categoria)) {
    throw new DvnsLawContractError(`Segnalazione ${id}: categoria sconosciuta`);
  }
  const esito = row.esito;
  if (typeof esito !== "string" || !(V2_OUTCOMES as readonly string[]).includes(esito)) {
    throw new DvnsLawContractError(`Segnalazione ${id}: esito sconosciuto`);
  }
  const referenceDate = optionalDate(row, "data_riferimento");
  if (!referenceDate) throw new DvnsLawContractError(`Segnalazione ${id}: data di riferimento assente`);
  const link = optionalLink(row, "link");
  if (!link || !link.startsWith("https://")) throw new DvnsLawContractError(`Segnalazione ${id}: link non https`);
  return {
    id,
    categoria: categoria as V2Category,
    esito: esito as V2Outcome,
    atto: str(row.atto, "atto"),
    articolo: optionalText(row, "articolo"),
    comma: optionalText(row, "comma"),
    citazione: cleanQuote(optionalText(row, "citazione")),
    link,
    referenceDate,
  };
}

export function parseV2Segnalazioni(rows: unknown): V2Segnalazione[] {
  if (!Array.isArray(rows)) throw new DvnsLawContractError("Segnalazioni v2 non sono un elenco");
  const seen = new Set<string>();
  return rows.map((row) => {
    const s = parseV2Segnalazione(row);
    if (seen.has(s.id)) throw new DvnsLawContractError(`Segnalazione ${s.id}: id duplicato`);
    seen.add(s.id);
    return s;
  });
}

function blockFromSummaryKey(key: string): Block {
  if (key === "statali_vigenti") return "statale_vigente";
  if (key === "statali_abrogati") return "statale_abrogati";
  if (key === "regionali") return "regionale";
  throw new DvnsLawContractError(`Riepilogo: blocco sconosciuto ${key}`);
}

export function parseDueAnalisi(value: unknown, view: DvnsLawView, second: SecondAnalysisView): DueAnalisi {
  const d = obj(value, "due_analisi");
  const dataRiferimento = optionalDate(d, "data_riferimento");
  if (!dataRiferimento) throw new DvnsLawContractError("Riepilogo: due_analisi.data_riferimento assente");

  const prima = obj(d.prima, "due_analisi.prima");
  const primaPubblicati = intCount(prima.pubblicati, "prima.pubblicati");
  const primaCerti = intCount(prima.certi, "prima.certi");
  const primaProbabili = intCount(prima.probabili, "prima.probabili");
  if (primaPubblicati !== view.total) throw new DvnsLawContractError("Riepilogo: prima.pubblicati non coincide con i reperti");
  if (primaCerti !== view.byGrade.certo || primaProbabili !== view.byGrade.probabile) {
    throw new DvnsLawContractError("Riepilogo: prima certi/probabili non coincidono con i reperti");
  }
  const perBloccoRaw = obj(prima.per_blocco, "prima.per_blocco");
  const perBlocco = zeroBlocks();
  for (const [key, value] of Object.entries(perBloccoRaw)) {
    perBlocco[blockFromSummaryKey(key)] = intCount(value, `prima.per_blocco.${key}`);
  }
  for (const b of BLOCKS) {
    if (perBlocco[b] !== view.byBlock[b]) throw new DvnsLawContractError(`Riepilogo: prima.per_blocco.${b} non coincide`);
  }

  const seconda = obj(d.seconda, "due_analisi.seconda");
  const segnalazioni = intCount(seconda.segnalazioni, "seconda.segnalazioni");
  const confermati = intCount(seconda.confermati, "seconda.confermati");
  if (segnalazioni !== second.totaleSegnalazioni) throw new DvnsLawContractError("Riepilogo: seconda.segnalazioni non coincide con i conteggi");
  if (confermati !== second.byEsito.confermato) throw new DvnsLawContractError("Riepilogo: seconda.confermati non coincide con i conteggi");

  const perEsitoRaw = obj(seconda.per_esito, "seconda.per_esito");
  const perEsito = Object.fromEntries(V2_OUTCOMES.map((o) => [o, 0])) as Record<V2Outcome, number>;
  for (const outcome of V2_OUTCOMES) {
    perEsito[outcome] = intCount(perEsitoRaw[outcome], `seconda.per_esito.${outcome}`);
    if (perEsito[outcome] !== second.byEsito[outcome]) {
      throw new DvnsLawContractError(`Riepilogo: seconda.per_esito.${outcome} non coincide con i conteggi`);
    }
  }

  const totalePubblicati = intCount(d.totale_pubblicati, "totale_pubblicati");
  if (totalePubblicati !== primaPubblicati + confermati) {
    throw new DvnsLawContractError("Riepilogo: totale_pubblicati non coincide con le due analisi");
  }

  const rinvii = obj(d.rinvii_statali_vigenti, "rinvii_statali_vigenti");
  const dati = obj(d.dati, "dati");
  const newsletter = obj(d.newsletter, "newsletter");
  const uscita = optionalDate(newsletter, "uscita");
  if (!uscita) throw new DvnsLawContractError("Riepilogo: newsletter.uscita assente");

  return {
    dataRiferimento,
    totalePubblicati,
    prima: {
      attiAnalizzati: intCount(prima.atti_analizzati, "prima.atti_analizzati"),
      pubblicati: primaPubblicati,
      certi: primaCerti,
      probabili: primaProbabili,
      perBlocco,
      superatiSulVigente11Dicembre: intCount(prima.superati_sul_vigente_11_dicembre, "prima.superati_sul_vigente_11_dicembre"),
    },
    seconda: {
      commiAnalizzati: intCount(seconda.commi_analizzati, "seconda.commi_analizzati"),
      segnalazioni,
      confermati,
      giaTraIPubblicatiDellaPrima: intCount(seconda.gia_tra_i_pubblicati_della_prima, "seconda.gia_tra_i_pubblicati_della_prima"),
      pagineConsultateCirca: intCount(seconda.pagine_consultate_circa, "seconda.pagine_consultate_circa"),
      perEsito,
      falsiPositiviDaLeggeDiConversione: intCount(seconda.falsi_positivi_da_legge_di_conversione, "seconda.falsi_positivi_da_legge_di_conversione"),
    },
    rinviiStataliVigenti: {
      rinvii: intCount(rinvii.rinvii, "rinvii.rinvii"),
      salvatiDaClausola: intCount(rinvii.salvati_da_clausola, "rinvii.salvati_da_clausola"),
      medianaAnni: num(rinvii.mediana_anni, "rinvii.mediana_anni"),
      massimoAnni: num(rinvii.massimo_anni, "rinvii.massimo_anni"),
      oltre10Anni: intCount(rinvii.oltre_10_anni, "rinvii.oltre_10_anni"),
      metodo: str(rinvii.metodo, "rinvii.metodo"),
    },
    dati: {
      repository: str(dati.repository, "dati.repository"),
      licenza: str(dati.licenza, "dati.licenza"),
      prima: str(dati.prima, "dati.prima"),
      seconda: str(dati.seconda, "dati.seconda"),
    },
    newsletter: { numero: intCount(newsletter.numero, "newsletter.numero"), uscita, formato: str(newsletter.formato, "newsletter.formato") },
  };
}

function httpsLink(value: unknown, path: string): string {
  const url = str(value, path);
  if (!url.startsWith("https://")) throw new DvnsLawContractError(`Riepilogo: ${path} non è https`);
  return url;
}

export function parseEsempi(value: unknown, findings: Finding[], v2Rows: V2Segnalazione[]): Esempio[] {
  if (!Array.isArray(value)) throw new DvnsLawContractError("Riepilogo: esempi non è un elenco");
  const byId = new Map(findings.map((f) => [f.id, f]));
  const v2ById = new Map(v2Rows.map((r) => [r.id, r]));
  return value.map((entry, i) => {
    const r = obj(entry, `esempi[${i}]`);
    const analisi = r.analisi;
    const id = str(r.id, `esempi[${i}].id`);
    const titolo = str(r.titolo, `esempi[${i}].titolo`);
    if (analisi === "prima") {
      if (!byId.has(id)) throw new DvnsLawContractError(`Riepilogo: esempio prima ${id} assente dai reperti`);
      return { analisi: "prima", id, titolo };
    }
    if (analisi === "seconda") {
      const row = v2ById.get(id);
      if (!row || row.esito !== "confermato") throw new DvnsLawContractError(`Riepilogo: esempio seconda ${id} non confermato o assente`);
      const dove = str(r.dove, `esempi[${i}].dove`);
      const cosaNonVa = str(r.cosa_non_va, `esempi[${i}].cosa_non_va`);
      const extra = r.link_extra;
      let linkExtra: EsempioSeconda["linkExtra"];
      if (extra !== undefined && extra !== null) {
        const link = obj(extra, `esempi[${i}].link_extra`);
        linkExtra = { etichetta: str(link.etichetta, "link_extra.etichetta"), url: httpsLink(link.url, "link_extra.url") };
      }
      return { analisi: "seconda", id, titolo, dove, cosaNonVa, linkExtra };
    }
    throw new DvnsLawContractError(`Riepilogo: esempi[${i}].analisi sconosciuta`);
  });
}

export type PublishedTypeRow = {
  key: string;
  label: string;
  meaning: string;
  v1ByBlock: Record<Block, number>;
  v2Confirmed: number;
  total: number;
};

export function buildPublishedTypeRows(view: DvnsLawView, second: SecondAnalysisView): PublishedTypeRow[] {
  return PUBLISHED_TYPE_ROWS.map((row) => {
    const v1ByBlock = zeroBlocks();
    let v1Total = 0;
    if (row.v1) {
      const cat = view.byCategory.find((c) => c.category === row.v1);
      if (cat) {
        for (const b of BLOCKS) v1ByBlock[b] = cat.byBlock[b];
        v1Total = cat.total;
      }
    }
    const v2Confirmed = row.v2 ? second.byCategoriaConfermato[row.v2] : 0;
    return { key: row.key, label: row.label, meaning: row.meaning, v1ByBlock, v2Confirmed, total: v1Total + v2Confirmed };
  });
}

export type PublishedGroupRow = { key: string; label: string; hint: string; total: number };

export function buildPublishedGroups(view: DvnsLawView, second: SecondAnalysisView): PublishedGroupRow[] {
  const groups: { key: string; label: string; hint: string; v1Cats: Category[]; v2Cats: V2Category[] }[] = [
    {
      key: "rinvii",
      label: "Rinvii",
      hint: "il testo rimanda a qualcosa che non c'è più, o che non c'è mai stato",
      v1Cats: ["rinvio_a_norma_abrogata", "rinvio_a_disposizione_inesistente", "rinvio_che_si_rompera_il_2027"],
      v2Cats: ["rinvio_a_norma_abrogata", "rinvio_a_disposizione_inesistente"],
    },
    {
      key: "date",
      label: "Date",
      hint: "una data sbagliata, impossibile o già passata",
      v1Cats: ["data_impossibile", "termine_scaduto_alla_pubblicazione"],
      v2Cats: ["data_atto_citato_errata"],
    },
    { key: "atti", label: "Atti citati", hint: "la legge citata non esiste con quel numero", v1Cats: [], v2Cats: ["atto_citato_inesistente"] },
    { key: "testo", label: "Testo", hint: "un refuso", v1Cats: ["parola_ripetuta"], v2Cats: ["parola_ripetuta"] },
    { key: "numerazione", label: "Numerazione", hint: "lo stesso numero usato due volte", v1Cats: ["numerazione_doppia"], v2Cats: [] },
  ];
  return groups.map((g) => {
    let total = 0;
    for (const c of g.v1Cats) total += view.byCategory.find((x) => x.category === c)?.total ?? 0;
    for (const c of g.v2Cats) total += second.byCategoriaConfermato[c];
    return { key: g.key, label: g.label, hint: g.hint, total };
  });
}

export function v2OutcomeTable(second: SecondAnalysisView): { categoria: V2Category; label: string; byEsito: Record<V2Outcome, number>; total: number }[] {
  return V2_CATEGORIES.map((categoria) => {
    const byEsito = Object.fromEntries(V2_OUTCOMES.map((o) => [o, second.byCategoriaEsito.get(`${categoria}|${o}`) ?? 0])) as Record<V2Outcome, number>;
    const total = V2_OUTCOMES.reduce((sum, o) => sum + byEsito[o], 0);
    return { categoria, label: V2_CATEGORY_LABEL[categoria], byEsito, total };
  }).filter((row) => row.total > 0);
}


/* ------------------------------------------------------------------ */
/* Report v2: le norme più richiamate e le misure del loro testo.      */
/* ------------------------------------------------------------------ */

/** Un articolo entra nella grande catena quando i suoi rinvii portano ad almeno tante norme. */
export const CATENA_SOGLIA = 1000;
/** Righe lette per ciascuna tabella: la pagina ne mostra al massimo tante. */
export const RICHIAMI_ARTICOLI_MAX = 100;
export const RICHIAMI_ATTI_MAX = 20;

export type ArticoloRichiamato = {
  id: string;
  posizione: number;
  articolo: string;
  atto: string;
  nomeAtto: string;
  inAllegato: boolean;
  link: string | null;
  leggiCitanti: number;
  attiCitanti: number;
  regionaliCitanti: number;
  commi: number | null;
  commaPiuCitato: string | null;
  parole: number | null;
  gulpease: number | null;
  fraseMedia: number | null;
  fraseMax: number | null;
  rinviiNelTesto: number | null;
  clausoleDeroga: number | null;
  /** null quando la catena non è calcolata (articoli in allegato o senza testo). */
  nellaCatena: boolean | null;
};

export type AttoRichiamato = {
  codice: string;
  posizione: number;
  atto: string;
  nomeAtto: string;
  link: string | null;
  leggiCitanti: number;
  attiCitanti: number;
  articoliCitati: number;
  parole: number | null;
  gulpease: number | null;
  fraseMedia: number | null;
  clausoleDeroga: number | null;
};

export type NormeRichiamate = {
  dataRiferimento: string;
  totali: {
    attiStataliVigenti: number;
    attiCitanti: number;
    rinviiContati: number;
    articoliCitati: number;
    articoliInClassifica: number;
    articoliDaAlmenoDieciLeggi: number;
    /** Rinvii segnati letti nei testi, note comprese; null se il riepilogo non li riporta. */
    rinviiLetti: number | null;
    /** Rinvii contati verso un altro atto in vigore, anche quando non indicano un articolo. */
    rinviiContatiAdAtto: number | null;
  };
  mediane: { gulpease: number; fraseMedia: number } | null;
  articoli: ArticoloRichiamato[];
  atti: AttoRichiamato[];
  metodo: string[];
  limiti: string[];
  /** null finché il riepilogo non contiene i dati dei grafici. */
  concentrazione: ConcentrazioneRinvii | null;
  leggibilita: Leggibilita | null;
  citazioniLeggibilita: CitazioniLeggibilita | null;
};

/** Gruppi di articoli e quota di rinvii che ricevono, più la curva di concentrazione. */
export type ConcentrazioneRinvii = {
  articoliCitati: number;
  rinviiContati: number;
  gruppi: { gruppo: string; articoli: number; rinvii: number }[];
  /** Articoli ordinati da quello che riceve più rinvii: quota di articoli e quota cumulata di rinvii. */
  curva: { percentoArticoli: number; articoli: number; rinvii: number; percentoRinvii: number }[];
  citatiDaUnaSolaLegge: number | null;
};

export type MisureTesto = {
  articoli: number;
  conTesto: number | null;
  gulpeaseMediana: number;
  fraseMediaMediana: number;
};

export type Leggibilita = {
  classifica: MisureTesto;
  tuttiArticoliCitati: MisureTesto;
  articoliInVigoreCorpo: MisureTesto | null;
};

export type Correlazione = { n: number; rho: number; p: number };

export type ClasseCitazioni = {
  da: number;
  a: number | null;
  articoli: number;
  gulpeaseQ1: number;
  gulpeaseMediana: number;
  gulpeaseQ3: number;
  fraseMediaMediana: number | null;
};

export type CitazioniLeggibilita = {
  gulpease: Correlazione;
  fraseMedia: Correlazione | null;
  classi: ClasseCitazioni[];
};

function richiamiFail(message: string): never {
  throw new DvnsLawContractError(`Norme richiamate: ${message}`);
}

/** I numeri decimali arrivano dal database come testo: accettiamo entrambe le forme. */
function decimal(value: unknown, path: string): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n)) richiamiFail(`${path} non è un numero`);
  return n;
}

function count(value: unknown, path: string): number {
  const n = decimal(value, path);
  if (n === null || !Number.isInteger(n) || n < 0) richiamiFail(`${path} non è un conteggio`);
  return n;
}

function optionalCount(value: unknown, path: string): number | null {
  return value === null || value === undefined ? null : count(value, path);
}

function text(value: unknown, path: string): string {
  if (typeof value !== "string" || value.trim() === "") richiamiFail(`${path} non è testo`);
  return value.trim();
}

function normattivaLink(value: unknown, path: string): string | null {
  if (value === null || value === undefined) return null;
  const link = text(value, path);
  if (!link.startsWith("https://www.normattiva.it/")) richiamiFail(`${path} non porta a Normattiva`);
  return link;
}

const CODICI: [RegExp, string][] = [
  [/codice di procedura civile/iu, "Codice di procedura civile"],
  [/codice di procedura penale/iu, "Codice di procedura penale"],
  [/codice civile/iu, "Codice civile"],
  [/codice penale/iu, "Codice penale"],
];

/** Il nome con cui un lettore riconosce l'atto: per i codici il nome del codice, per gli altri tipo, data e numero. */
export function nomeAtto(atto: string, titolo: string | null): string {
  for (const [re, nome] of CODICI) if (titolo && re.test(titolo) && titolo.length < 90) return nome;
  return atto;
}

function articoloLabel(articolo: string): string {
  return `Art. ${articolo}`;
}

export function parseArticoloRichiamato(value: unknown, i: number): ArticoloRichiamato {
  const r = record(value);
  if (!r) richiamiFail(`articolo ${i} assente`);
  const p = `articoli[${i}]`;
  const atto = text(r.atto, `${p}.atto`);
  const titolo = typeof r.atto_titolo === "string" ? r.atto_titolo : null;
  const testo = r.testo_disponibile === true;
  const inAllegato = r.in_allegato === true;
  const raggiungibili = optionalCount(r.articoli_raggiungibili, `${p}.articoli_raggiungibili`);
  const commi = optionalCount(r.commi, `${p}.commi`);
  const comma = typeof r.comma_piu_citato === "string" && r.comma_piu_citato.trim() !== "" ? r.comma_piu_citato.trim() : null;
  return {
    id: text(r.id, `${p}.id`),
    posizione: count(r.posizione, `${p}.posizione`),
    articolo: articoloLabel(text(r.articolo, `${p}.articolo`)),
    atto,
    nomeAtto: nomeAtto(atto, titolo),
    inAllegato,
    link: normattivaLink(r.link, `${p}.link`),
    leggiCitanti: count(r.atti_legislativi_citanti, `${p}.atti_legislativi_citanti`),
    attiCitanti: count(r.atti_citanti, `${p}.atti_citanti`),
    regionaliCitanti: count(r.atti_regionali_citanti ?? 0, `${p}.atti_regionali_citanti`),
    commi,
    commaPiuCitato: comma,
    parole: testo ? optionalCount(r.parole, `${p}.parole`) : null,
    gulpease: testo ? decimal(r.gulpease, `${p}.gulpease`) : null,
    fraseMedia: testo ? decimal(r.frase_media, `${p}.frase_media`) : null,
    fraseMax: testo ? optionalCount(r.frase_max, `${p}.frase_max`) : null,
    rinviiNelTesto: testo && !inAllegato ? optionalCount(r.rinvii_nel_testo, `${p}.rinvii_nel_testo`) : null,
    clausoleDeroga: testo ? optionalCount(r.clausole_deroga, `${p}.clausole_deroga`) : null,
    nellaCatena: raggiungibili === null || inAllegato ? null : raggiungibili >= CATENA_SOGLIA,
  };
}

export function parseAttoRichiamato(value: unknown, i: number): AttoRichiamato {
  const r = record(value);
  if (!r) richiamiFail(`atto ${i} assente`);
  const p = `atti[${i}]`;
  const atto = text(r.atto, `${p}.atto`);
  const titolo = typeof r.atto_titolo === "string" ? r.atto_titolo : null;
  const testo = r.testo_disponibile === true;
  return {
    codice: text(r.atto_codice, `${p}.atto_codice`),
    posizione: count(r.posizione, `${p}.posizione`),
    atto,
    nomeAtto: nomeAtto(atto, titolo),
    link: normattivaLink(r.link, `${p}.link`),
    leggiCitanti: count(r.atti_legislativi_citanti, `${p}.atti_legislativi_citanti`),
    attiCitanti: count(r.atti_citanti, `${p}.atti_citanti`),
    articoliCitati: count(r.articoli_citati, `${p}.articoli_citati`),
    parole: testo ? optionalCount(r.parole, `${p}.parole`) : null,
    gulpease: testo ? decimal(r.gulpease, `${p}.gulpease`) : null,
    fraseMedia: testo ? decimal(r.frase_media, `${p}.frase_media`) : null,
    clausoleDeroga: testo ? optionalCount(r.clausole_deroga, `${p}.clausole_deroga`) : null,
  };
}

function lines(value: unknown, path: string): string[] {
  if (!Array.isArray(value) || value.length === 0) richiamiFail(`${path} non è un elenco`);
  return value.map((v, i) => text(v, `${path}[${i}]`));
}

function ordered<T extends { posizione: number }>(rows: T[], what: string): T[] {
  const sorted = [...rows].sort((a, b) => a.posizione - b.posizione);
  sorted.forEach((row, i) => {
    if (row.posizione !== i + 1) richiamiFail(`${what}: posizione ${row.posizione} fuori ordine`);
  });
  return sorted;
}

/**
 * I dati dei grafici sono facoltativi: se mancano o non tornano, la sezione resta
 * senza quel grafico invece di sparire.
 */
function parseConcentrazione(value: unknown): ConcentrazioneRinvii | null {
  try {
    const c = record(value);
    if (!c || !Array.isArray(c.gruppi) || c.gruppi.length === 0) return null;
    const articoliCitati = count(c.articoli_citati, "concentrazione.articoli_citati");
    const rinviiContati = count(c.rinvii_contati_ad_articolo, "concentrazione.rinvii_contati_ad_articolo");
    const gruppi = c.gruppi.map((g, i) => {
      const r = record(g);
      if (!r) richiamiFail(`concentrazione.gruppi[${i}] assente`);
      const articoli = count(r.articoli, `concentrazione.gruppi[${i}].articoli`);
      const rinvii = count(r.rinvii, `concentrazione.gruppi[${i}].rinvii`);
      if (articoli > articoliCitati || rinvii > rinviiContati) richiamiFail(`concentrazione.gruppi[${i}] oltre il totale`);
      return { gruppo: text(r.gruppo, `concentrazione.gruppi[${i}].gruppo`), articoli, rinvii };
    });
    const curva = (Array.isArray(c.curva) ? c.curva : []).map((v, i) => {
      const r = record(v);
      const path = "concentrazione.curva[" + i + "]";
      if (!r) richiamiFail(path + " assente");
      const percentoArticoli = numero(r.percento_articoli, path + ".percento_articoli");
      const percentoRinvii = numero(r.percento_rinvii, path + ".percento_rinvii");
      if (percentoArticoli < 0 || percentoArticoli > 100 || percentoRinvii < 0 || percentoRinvii > 100) richiamiFail("curva fuori scala");
      return { percentoArticoli, articoli: count(r.articoli, path + ".articoli"), rinvii: count(r.rinvii, path + ".rinvii"), percentoRinvii };
    });
    const una = record(c.citati_da_una_sola_legge);
    return {
      articoliCitati,
      rinviiContati,
      gruppi,
      curva: curva.length >= 3 ? curva : [],
      citatiDaUnaSolaLegge: una ? count(una.articoli, "concentrazione.citati_da_una_sola_legge") : null,
    };
  } catch {
    return null;
  }
}

function numero(value: unknown, path: string): number {
  const n = decimal(value, path);
  if (n === null) richiamiFail(path + " assente");
  return n;
}

function parseMisureTesto(value: unknown, path: string): MisureTesto {
  const r = record(value);
  if (!r) richiamiFail(path + " assente");
  return {
    articoli: count(r.articoli, path + ".articoli"),
    conTesto: optionalCount(r.con_testo, path + ".con_testo"),
    gulpeaseMediana: numero(r.gulpease_mediana, path + ".gulpease_mediana"),
    fraseMediaMediana: numero(r.frase_media_mediana, path + ".frase_media_mediana"),
  };
}

function parseLeggibilita(value: unknown): Leggibilita | null {
  try {
    const l = record(value);
    if (!l) return null;
    const vigore = record(l.articoli_in_vigore_corpo);
    return {
      classifica: parseMisureTesto(l.classifica, "leggibilita.classifica"),
      tuttiArticoliCitati: parseMisureTesto(l.tutti_articoli_citati, "leggibilita.tutti_articoli_citati"),
      articoliInVigoreCorpo: vigore ? parseMisureTesto(vigore, "leggibilita.articoli_in_vigore_corpo") : null,
    };
  } catch {
    return null;
  }
}

function parseCorrelazione(value: unknown, path: string): Correlazione {
  const r = record(value);
  if (!r) richiamiFail(path + " assente");
  const rho = numero(r.rho, path + ".rho");
  const p = numero(r.p, path + ".p");
  if (Math.abs(rho) > 1 || p < 0 || p > 1) richiamiFail(path + " fuori intervallo");
  return { n: count(r.n, path + ".n"), rho, p };
}

function parseCitazioniLeggibilita(value: unknown): CitazioniLeggibilita | null {
  try {
    const c = record(value);
    if (!c || !Array.isArray(c.classi_leggi_citanti) || c.classi_leggi_citanti.length < 2) return null;
    const classi = c.classi_leggi_citanti.map((v, i) => {
      const r = record(v);
      const path = "classi[" + i + "]";
      if (!r) richiamiFail(path + " assente");
      const q1 = numero(r.gulpease_q1, path + ".gulpease_q1");
      const mediana = numero(r.gulpease_mediana, path + ".gulpease_mediana");
      const q3 = numero(r.gulpease_q3, path + ".gulpease_q3");
      if (!(q1 <= mediana && mediana <= q3)) richiamiFail(path + ": quartili fuori ordine");
      return {
        da: count(r.da, path + ".da"),
        a: optionalCount(r.a, path + ".a"),
        articoli: count(r.articoli, path + ".articoli"),
        gulpeaseQ1: q1,
        gulpeaseMediana: mediana,
        gulpeaseQ3: q3,
        fraseMediaMediana: decimal(r.frase_media_mediana, path + ".frase_media_mediana"),
      };
    });
    return {
      gulpease: parseCorrelazione(c.gulpease, "correlazione.gulpease"),
      fraseMedia: c.frase_media ? parseCorrelazione(c.frase_media, "correlazione.frase_media") : null,
      classi,
    };
  } catch {
    return null;
  }
}

/**
 * Legge le tre viste del report v2. Restituisce null quando non ci sono dati,
 * così la pagina salta la sezione invece di mostrare numeri a metà.
 */
export function parseNormeRichiamate(articoliRows: unknown, attiRows: unknown, riepilogoRows: unknown): NormeRichiamate | null {
  if (!Array.isArray(articoliRows) || !Array.isArray(attiRows) || !Array.isArray(riepilogoRows)) richiamiFail("dati non in elenco");
  if (articoliRows.length === 0 || attiRows.length === 0 || riepilogoRows.length === 0) return null;
  const riepilogo = new Map<string, unknown>();
  let dataRiferimento: string | null = null;
  for (const [i, row] of riepilogoRows.entries()) {
    const r = record(row);
    if (!r) richiamiFail(`riepilogo ${i} assente`);
    riepilogo.set(text(r.chiave, `riepilogo[${i}].chiave`), r.valore);
    const day = isoDay(r.data_riferimento);
    if (typeof day === "string" && ISO_DATE.test(day)) dataRiferimento ??= day;
  }
  if (!dataRiferimento) richiamiFail("data di riferimento assente");
  const t = record(riepilogo.get("totali"));
  if (!t) richiamiFail("totali assenti");
  const soglie = record(record(riepilogo.get("soglie"))?.articoli_citati_da_almeno_n_leggi);
  const dist = record(riepilogo.get("distribuzioni_classifica"));
  const g = record(dist?.gulpease);
  const f = record(dist?.frase_media);
  const articoli = ordered(articoliRows.slice(0, RICHIAMI_ARTICOLI_MAX).map(parseArticoloRichiamato), "articoli");
  const atti = ordered(attiRows.slice(0, RICHIAMI_ATTI_MAX).map(parseAttoRichiamato), "atti");
  return {
    dataRiferimento,
    totali: {
      attiStataliVigenti: count(t.atti_statali_vigenti, "totali.atti_statali_vigenti"),
      attiCitanti: count(t.atti_citanti, "totali.atti_citanti"),
      rinviiContati: count(t.rinvii_contati_ad_articolo, "totali.rinvii_contati_ad_articolo"),
      articoliCitati: count(t.articoli_citati, "totali.articoli_citati"),
      articoliInClassifica: count(t.articoli_in_classifica, "totali.articoli_in_classifica"),
      articoliDaAlmenoDieciLeggi: count(soglie?.["10"], "soglie.10"),
      rinviiLetti: optionalCount(t.rinvii_letti, "totali.rinvii_letti"),
      rinviiContatiAdAtto: optionalCount(t.rinvii_contati_ad_atto, "totali.rinvii_contati_ad_atto"),
    },
    mediane:
      g && f ? { gulpease: decimal(g.mediana, "gulpease.mediana") ?? 0, fraseMedia: decimal(f.mediana, "frase_media.mediana") ?? 0 } : null,
    articoli,
    atti,
    metodo: lines(riepilogo.get("metodo"), "metodo"),
    limiti: lines(riepilogo.get("limiti"), "limiti"),
    concentrazione: parseConcentrazione(riepilogo.get("concentrazione_rinvii")),
    leggibilita: parseLeggibilita(riepilogo.get("leggibilita")),
    citazioniLeggibilita: parseCitazioniLeggibilita(riepilogo.get("citazioni_e_leggibilita")),
  };
}
