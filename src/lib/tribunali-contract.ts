/**
 * Contract of the "Tempi dei tribunali" snapshot, built by scripts/etl/tribunali.py.
 * The reader is fail-closed: days, totals and coverage must be the ones that the office rows give.
 */

export type Tipo = "tribunale" | "appello" | "cassazione";
export type Materia = "civile" | "penale";
export const PERIODI = ["2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026-S1"] as const;
export type Periodo = (typeof PERIODI)[number];
export const AREE = ["Nord-ovest", "Nord-est", "Centro", "Sud e Isole"] as const;

/** One office in one period. `giorni` is null when nothing was closed; the rest is null where the source has no figure. */
export type Misura = Readonly<{
  definiti: number; pendenti: number; giorni: number | null;
  arretrato: number | null; obiettivo2024: number | null; residui2024: number | null; obiettivo2026: number | null; residui2026: number | null;
}>;
export type Ufficio = Readonly<{
  id: string; nome: string; tipo: Tipo; distretto: string | null; area: string | null; x: number | null; y: number | null;
  /** In the order of PERIODI. */
  civile: readonly Misura[]; penale: readonly Misura[];
}>;
export type Durata = Readonly<{ livello: "Italia" | "distretto" | "ufficio"; territorio: string; tipo: Tipo; materia: string; definiti: readonly number[]; giorni: readonly number[] }>;
export type Flusso = Readonly<{ ufficio: string; materia: string; arrivate: readonly number[]; chiuse: readonly number[]; mancanti: readonly number[] }>;
export type FonteDati = Readonly<{ id: string; nome: string; ente: string; url: string; periodo: string }>;
export type Tribunali = Readonly<{
  version: string; observedAt: string; condizioni: string;
  uffici: readonly Ufficio[];
  totale: (tipo: Tipo, materia: Materia, ambito?: string) => readonly Misura[];
  anniDurata: readonly number[]; durate: readonly Durata[];
  anniFlussi: readonly number[]; flussi: readonly Flusso[];
  fonti: readonly FonteDati[];
}>;

const TIPI: readonly Tipo[] = ["tribunale", "appello", "cassazione"];
const COUNTS = ["definiti", "pendenti", "arretrato", "obiettivo2024", "residui2024", "obiettivo2026", "residui2026"] as const;

function fail(message: string): never {
  throw new Error(`tribunali: ${message}`);
}
function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${label}: oggetto mancante`);
  return value as Record<string, unknown>;
}
function table(value: unknown, label: string): Record<string, unknown>[] {
  const { columns, rows } = record(value, label);
  if (!Array.isArray(columns) || !Array.isArray(rows) || rows.length === 0) fail(`${label}: tabella mancante`);
  return rows.map((row: unknown) => {
    if (!Array.isArray(row) || row.length !== columns.length) fail(`${label}: riga incompleta`);
    return Object.fromEntries(columns.map((name, i) => [String(name), row[i]]));
  });
}
function count(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) fail(`${label}: conteggio non valido`);
  return value as number;
}
function text(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) fail(`${label}: testo mancante`);
  return value;
}
const optional = <T>(value: unknown, read: (value: unknown, label: string) => T, label: string): T | null => (value === null ? null : read(value, label));
function number(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) fail(`${label}: numero non valido`);
  return value;
}
function series(value: unknown, length: number, read: (value: unknown, label: string) => number, label: string): number[] {
  if (!Array.isArray(value) || value.length !== length) fail(`${label}: serie incompleta`);
  return value.map((item) => read(item, label));
}
function years(value: unknown, label: string): number[] {
  if (!Array.isArray(value) || value.length < 2 || value.some((year, i) => !Number.isInteger(year) || (i > 0 && year !== value[i - 1] + 1))) fail(`${label}: anni non consecutivi`);
  return value;
}

export function assertTribunali(payload: unknown): Tribunali {
  const root = record(payload, "documento");
  if (root.schemaVersion !== 1 || root.datasetId !== "tribunali") fail("versione o dataset non riconosciuti");
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(String(root.observedAt))) fail("data di acquisizione non valida");
  const periods = (Array.isArray(root.periodi) ? root.periodi : []).map((item) => record(item, "periodi"));
  if (periods.map((p) => p.id).join() !== PERIODI.join()) fail("periodi diversi da quelli attesi");
  const length = new Map(periods.map((p) => [p.id as string, count(p.giorni, "giorni del periodo")]));

  const misura = (row: Record<string, unknown>, label: string): Misura => {
    const out = {
      definiti: count(row.definiti, label), pendenti: count(row.pendenti, label), giorni: optional(row.giorni, number, label),
      arretrato: optional(row.arretrato ?? null, count, label),
      obiettivo2024: optional(row.obiettivo2024 ?? null, count, label), residui2024: optional(row.residui2024 ?? null, count, label),
      obiettivo2026: optional(row.obiettivo2026 ?? null, count, label), residui2026: optional(row.residui2026 ?? null, count, label),
    };
    const days = out.definiti ? (out.pendenti / out.definiti) * length.get(String(row.periodo))! : null;
    if ((days === null) !== (out.giorni === null) || (days !== null && Math.abs(days - out.giorni!) > 0.0501)) fail(`${label}: i giorni non tornano`);
    // The file keeps one decimal: rounding it again to whole days would turn 395.47 into 396.
    return { ...out, giorni: days === null ? null : Math.round(days * 1e4) / 1e4 };
  };
  const perUfficio = (materia: Materia) => {
    const rows = new Map(table(root[materia], materia).map((row) => [`${row.ufficio}|${row.periodo}`, row]));
    return { size: rows.size, read: (id: string) => PERIODI.map((p) => misura(rows.get(`${id}|${p}`) ?? fail(`${materia}: manca ${id} ${p}`), `${materia} ${id} ${p}`)) };
  };
  const figures = { civile: perUfficio("civile"), penale: perUfficio("penale") };
  const uffici = table(root.uffici, "uffici").map((row): Ufficio => {
    const id = text(row.id, "ufficio"), tipo = row.tipo as Tipo;
    if (!TIPI.includes(tipo)) fail(`${id}: tipo di ufficio non riconosciuto`);
    if (tipo !== "cassazione" && !AREE.includes(row.area as never)) fail(`${id}: area non riconosciuta`);
    const place = tipo === "cassazione" ? null : { distretto: text(row.distretto, id), area: text(row.area, id), x: number(row.x, id), y: number(row.y, id) };
    return { id, nome: text(row.nome, id), tipo, distretto: null, area: null, x: null, y: null, ...place, civile: figures.civile.read(id), penale: figures.penale.read(id) };
  });
  const known = new Set(uffici.map((u) => u.id));
  if (known.size !== uffici.length) fail("uffici doppi");
  for (const materia of ["civile", "penale"] as const) if (figures[materia].size !== uffici.length * PERIODI.length) fail(`${materia}: numero di righe diverso dagli uffici`);

  const totals = new Map<string, Misura[]>();
  for (const row of table(root.totali, "totali")) {
    const label = `${row.ambito} ${row.tipo} ${row.materia} ${row.periodo}`;
    const item = misura(row, label), at = PERIODI.indexOf(row.periodo as Periodo), materia = row.materia as Materia;
    if (at < 0 || (materia !== "civile" && materia !== "penale")) fail(`${label}: riga non riconosciuta`);
    const own = uffici.filter((u) => u.tipo === row.tipo && (row.ambito === "Italia" || u.area === row.ambito)).map((u) => u[materia][at]);
    if (own.length === 0) fail(`${label}: nessun ufficio`);
    for (const name of COUNTS) {
      const sum = own.some((m) => m[name] === null) ? null : own.reduce((total, m) => total + m[name]!, 0);
      if (item[name] !== sum) fail(`${label}: ${name} diverso dalla somma degli uffici`);
    }
    const key = `${row.ambito}|${row.tipo}|${materia}`;
    const list = totals.get(key) ?? [];
    if (list.length !== at) fail(`${label}: periodi fuori ordine`);
    totals.set(key, [...list, item]);
  }

  const durata = record(root.durataEffettiva, "durataEffettiva"), anniDurata = years(durata.anni, "durataEffettiva");
  const durate = table(durata, "durataEffettiva").map((row): Durata => {
    const label = `durata ${row.territorio} ${row.materia}`, livello = row.livello as Durata["livello"];
    if (!["Italia", "distretto", "ufficio"].includes(livello) || (livello === "ufficio" && !known.has(String(row.territorio)))) fail(`${label}: territorio non riconosciuto`);
    return { livello, territorio: text(row.territorio, label), tipo: row.tipo as Tipo, materia: text(row.materia, label), definiti: series(row.definiti, anniDurata.length, count, label), giorni: series(row.giorni, anniDurata.length, number, label) };
  });
  const flow = record(root.flussi, "flussi"), anniFlussi = years(flow.anni, "flussi");
  const flussi = table(flow, "flussi").map((row): Flusso => {
    const label = `flussi ${row.ufficio} ${row.materia}`, read = (name: string) => series(row[name], anniFlussi.length, count, label);
    if (!known.has(String(row.ufficio))) fail(`${label}: ufficio non riconosciuto`);
    const [a, b] = [read("mesiSenzaArrivate"), read("mesiSenzaChiuse")];
    return { ufficio: String(row.ufficio), materia: text(row.materia, label), arrivate: read("arrivate"), chiuse: read("chiuse"), mancanti: a.map((n, i) => n + b[i]) };
  });
  const fonti = (Array.isArray(root.fonti) ? root.fonti : []).map((item) => record(item, "fonti")).map((f) => ({
    id: text(f.id, "fonti"), nome: text(f.nome, "fonti"), ente: text(f.ente, "fonti"), url: text(f.url, "fonti"), periodo: text(f.periodo, "fonti"),
  }));
  if (fonti.length === 0) fail("fonti mancanti");
  return {
    version: text(root.version, "versione"), observedAt: String(root.observedAt), condizioni: text(root.condizioni, "condizioni"), uffici,
    totale: (tipo, materia, ambito = "Italia") => {
      const list = totals.get(`${ambito}|${tipo}|${materia}`);
      return list?.length === PERIODI.length ? list : fail(`totale mancante: ${ambito} ${tipo} ${materia}`);
    },
    anniDurata, durate, anniFlussi, flussi, fonti,
  };
}

/** The matters that count as a dispute: they are the closest to the cases behind the days. */
export const CONTENZIOSO = ["Affari contenziosi", "Lavoro", "Previdenza"] as const;

/** One office as the browser needs it: columns by period, no names of fields repeated. */
export type SchedaUfficio = Readonly<{
  id: string;
  civile: Readonly<{ chiusi: readonly number[]; aperti: readonly number[]; giorni: readonly (number | null)[]; vecchie: readonly (number | null)[]; obiettivo: readonly [base: number, restano: number] | null }>;
  penale: Readonly<{ chiusi: readonly number[]; aperti: readonly number[]; giorni: readonly (number | null)[] }>;
  /** Mean days of the ordinary civil cases closed in the year. */
  durata: readonly number[] | null;
  flussi: Readonly<{ arrivate: readonly number[]; chiuse: readonly number[]; mancanti: readonly number[] }> | null;
}>;

export function schede(data: Tribunali): SchedaUfficio[] {
  const sum = (rows: readonly (readonly number[])[]) => rows[0].map((_, i) => rows.reduce((total, row) => total + row[i], 0));
  const last = PERIODI.length - 1;
  return data.uffici.filter((u) => u.tipo !== "cassazione").map((u) => {
    const own = data.flussi.filter((f) => f.ufficio === u.id && CONTENZIOSO.includes(f.materia as never));
    const c = u.civile[last];
    return {
      id: u.id,
      civile: { chiusi: u.civile.map((m) => m.definiti), aperti: u.civile.map((m) => m.pendenti), giorni: u.civile.map((m) => m.giorni), vecchie: u.civile.map((m) => m.arretrato), obiettivo: c.obiettivo2026 ? [c.obiettivo2026, c.residui2026!] : null },
      penale: { chiusi: u.penale.map((m) => m.definiti), aperti: u.penale.map((m) => m.pendenti), giorni: u.penale.map((m) => m.giorni) },
      durata: data.durate.find((d) => d.livello === "ufficio" && d.territorio === u.id && d.materia === "Civile ordinario")?.giorni ?? null,
      flussi: own.length === CONTENZIOSO.length ? { arrivate: sum(own.map((f) => f.arrivate)), chiuse: sum(own.map((f) => f.chiuse)), mancanti: sum(own.map((f) => f.mancanti)) } : null,
    };
  });
}

/** Row of the map and of the list: days in 2019, 2025 and the first half of 2026, open cases in the last two. */
export type RigaUfficio = Readonly<{
  id: string; nome: string; tipo: "tribunale" | "appello"; distretto: string; x: number; y: number;
  civile: RigaMateria; penale: RigaMateria;
}>;
export type RigaMateria = Readonly<{ giorni: readonly [number | null, number | null, number | null]; aperti: readonly [number, number, number] }>;

export function righeUffici(data: Tribunali): RigaUfficio[] {
  const at = [0, PERIODI.indexOf("2025"), PERIODI.indexOf("2026-S1")];
  const materia = (list: readonly Misura[]) => ({ giorni: at.map((i) => list[i].giorni), aperti: at.map((i) => list[i].pendenti) }) as unknown as RigaMateria;
  return data.uffici.flatMap((u) => (u.tipo === "cassazione" ? [] : [{
    id: u.id, nome: u.nome, tipo: u.tipo, distretto: u.distretto!, x: u.x!, y: u.y!, civile: materia(u.civile), penale: materia(u.penale),
  }]));
}

/** Target agreed for the plan: total of the three levels, civil and criminal, first half of 2026 against 2019. */
export function calo(data: Tribunali, materia: Materia, at = PERIODI.length - 1): number {
  const total = (i: number) => TIPI.reduce((sum, tipo) => sum + (data.totale(tipo, materia)[i].giorni ?? fail("giorni nazionali mancanti")), 0);
  return 100 * (1 - total(at) / total(0));
}
export const smaltite = (m: Misura): number | null => (m.obiettivo2026 && m.residui2026 !== null ? 100 * (1 - m.residui2026 / m.obiettivo2026) : null);
