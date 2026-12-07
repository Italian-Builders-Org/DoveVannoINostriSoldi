/**
 * Studentati PNRR (issue #971): contract of the snapshot written by
 * scripts/etl/studentati_pnrr.py. The reader refuses anything that does not
 * match: a page with a wrong total is worse than a page with no total.
 */

export const STATES = ["posti-disponibili", "ultimazione-lavori", "atto-obbligo"] as const;
export type State = (typeof STATES)[number];
export const STATE_LABEL: Record<State, string> = {
  "posti-disponibili": "Posti già disponibili",
  "ultimazione-lavori": "Lavori in corso",
  "atto-obbligo": "Solo atto d'obbligo firmato",
};

export const L338_STATES = ["completato", "in-realizzazione", "da-avviare"] as const;
export type L338State = (typeof L338_STATES)[number];

export type Measure = "DM481" | "AV026";

/** Regions of the Mezzogiorno as in D.M. 481/2024 and the CDP notice (the 40% reserve). */
export const SOUTH = new Set(["Abruzzo", "Molise", "Campania", "Puglia", "Basilicata", "Calabria", "Sicilia", "Sardegna"]);

/** Column order of the stored interventions; `mezzogiorno` is derived from the region. */
export const INTERVENTION_COLUMNS = [
  "codice", "misura", "nome", "comune", "proCom", "provincia", "regione", "posti", "stato", "ente", "entePubblico",
  "capoluogo", "kmCapoluogo", "capoluogoVicino", "contributo", "finanziamentoPnrr", "pagatoPnrr", "inRegis",
] as const;

export type Source = { id: string; url: string; sha256: string; bytes: number; owner: string; title: string; date: string; license: string };
export type Rule = { id: string; label: string; artefact: string; page: number; quote: string };
export type Intervention = {
  codice: string;
  misura: Measure;
  nome: string;
  comune: string;
  proCom: string;
  provincia: string;
  regione: string;
  mezzogiorno: boolean;
  posti: number;
  stato: State;
  ente: string | null;
  entePubblico: boolean;
  capoluogo: boolean;
  kmCapoluogo: number;
  capoluogoVicino: string;
  contributo: number | null;
  finanziamentoPnrr: number | null;
  pagatoPnrr: number | null;
  inRegis: boolean;
};
export type DistanceBand = { da: number; a: number | null; interventi: number; posti: number; comuni: number };
export type FarComune = { comune: string; provincia: string; km: number; capoluogo: string; posti: number; interventi: number; stati: Partial<Record<State, number>> };
export type Territory = {
  territorio: string;
  parti: string[];
  fuoriSede: number;
  offerta: number;
  fabbisogno: number | null;
  fabbisognoFormula: number | null;
  postiPnrr: number;
  coperturaPrima: number | null;
  coperturaDopo: number | null;
  oltre20: number;
};
export type Owner = { nome: string; posti: number; interventi: number; pubblico: boolean };

export type StudentatiSnapshot = {
  schemaVersion: 1;
  version: string;
  observedAt: string;
  portalDates: { pnrr: string; l338: string };
  regisReferenceDate: string;
  sources: Source[];
  rules: Rule[];
  summary: {
    interventi: number;
    posti: number;
    stati: Record<State, number>;
    statiInterventi: Record<State, number>;
    misure: Record<Measure, { interventi: number; posti: number; stati: Record<State, number> }>;
    mezzogiorno: number;
    regioni: Record<string, number>;
    comuni: number;
    sottoSoglia: { interventi: number; posti: number };
    dimensione: { mediana: number; almeno200: number; postiAlmeno200: number };
  };
  distance: {
    fasce: DistanceBand[];
    nelCapoluogo: { interventi: number; posti: number };
    lontani: { interventi: number; posti: number };
    comuniLontani: FarComune[];
  };
  territories: Territory[];
  allegatoB: {
    fuoriSede: number;
    offerta: number;
    fabbisogno: number;
    fabbisognoFormula: number;
    incoerenti: { territorio: string; fuoriSede: number; offerta: number; fabbisogno: number; fabbisognoFormula: number }[];
  };
  managers: { enti: number; top10: number; top20: number; unIntervento: number; postiPubblici: number; primi: Owner[] };
  money: {
    cdp: { interventi: number; posti: number; importo: number; perPosto: Record<string, number> };
    regisR107: {
      righe: number;
      conClpDm481: number;
      senzaClp: number;
      finanziamentoPnrr: number;
      pagatoPnrr: number;
      conPagamento: number;
      conclusi: number;
      clpNelPortale: number;
      clpNonNelPortale: number;
      portaleDm481NonInRegis: number;
      dataEstrazione: string;
    };
    regisI5: { righe: number; finanziamentoPnrr: number; pagatoPnrr: number; conPagamento: number };
  };
  l338: {
    interventi: number;
    senzaPosti: number;
    posti: number;
    stati: Record<L338State, number>;
    bandi: Record<string, number>;
    mezzogiorno: number;
    postiPubblici: number;
    capoluogo: number;
    lontani: number;
  };
  interventions: Intervention[];
  method: Record<string, string>;
};

class ContractError extends Error {}

type Obj = Record<string, unknown>;
const fail = (path: string, what: string): never => {
  throw new ContractError(`studentati-pnrr: ${path} ${what}`);
};
const obj = (v: unknown, path: string): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : fail(path, "non è un oggetto"));
const arr = (v: unknown, path: string): unknown[] => (Array.isArray(v) ? v : fail(path, "non è un elenco"));
const str = (v: unknown, path: string): string => (typeof v === "string" && v.length > 0 ? v : fail(path, "non è un testo"));
const int = (v: unknown, path: string): number => (Number.isSafeInteger(v) && (v as number) >= 0 ? (v as number) : fail(path, "non è un intero non negativo"));
const num = (v: unknown, path: string): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fail(path, "non è un numero non negativo"));
const nullable = <T>(v: unknown, path: string, check: (v: unknown, path: string) => T): T | null => (v === null ? null : check(v, path));
const bool = (v: unknown, path: string): boolean => (typeof v === "boolean" ? v : fail(path, "non è vero/falso"));
const share = (v: unknown, path: string): number => {
  const n = num(v, path);
  return n <= 1 ? n : fail(path, "non è una quota");
};
const ints = <K extends string>(v: unknown, path: string, keys: readonly K[]): Record<K, number> => {
  const o = obj(v, path);
  return Object.fromEntries(keys.map((k) => [k, int(o[k], `${path}.${k}`)])) as Record<K, number>;
};
const intMap = (v: unknown, path: string): Record<string, number> => {
  const o = obj(v, path);
  return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, int(x, `${path}.${k}`)]));
};
const sum = (values: Iterable<number>) => {
  let total = 0;
  for (const v of values) total += v;
  return total;
};

function intervention(v: unknown, path: string): Intervention {
  const cells = arr(v, path);
  if (cells.length !== INTERVENTION_COLUMNS.length) fail(path, "ha un numero di colonne diverso");
  const o: Obj = Object.fromEntries(INTERVENTION_COLUMNS.map((c, i) => [c, cells[i]]));
  const misura = o.misura === "DM481" || o.misura === "AV026" ? o.misura : fail(`${path}.misura`, "sconosciuta");
  const stato = STATES.includes(o.stato as State) ? (o.stato as State) : fail(`${path}.stato`, "sconosciuto");
  const codice = str(o.codice, `${path}.codice`);
  if (!new RegExp(`^${misura}/\\d{6}$`, "u").test(codice)) fail(`${path}.codice`, "non coerente con la misura");
  const posti = int(o.posti, `${path}.posti`);
  if (posti === 0) fail(`${path}.posti`, "è zero");
  const kmCapoluogo = num(o.kmCapoluogo, `${path}.kmCapoluogo`);
  const capoluogo = bool(o.capoluogo, `${path}.capoluogo`);
  if (capoluogo !== (kmCapoluogo === 0)) fail(path, "capoluogo e distanza non coerenti");
  const contributo = nullable(o.contributo, `${path}.contributo`, num);
  if ((misura === "AV026") !== (contributo !== null)) fail(`${path}.contributo`, "presente solo per AV026");
  return {
    codice,
    misura,
    nome: str(o.nome, `${path}.nome`),
    comune: str(o.comune, `${path}.comune`),
    proCom: str(o.proCom, `${path}.proCom`),
    provincia: str(o.provincia, `${path}.provincia`),
    regione: str(o.regione, `${path}.regione`),
    mezzogiorno: SOUTH.has(o.regione as string),
    posti,
    stato,
    ente: nullable(o.ente, `${path}.ente`, str),
    entePubblico: bool(o.entePubblico, `${path}.entePubblico`),
    capoluogo,
    kmCapoluogo,
    capoluogoVicino: str(o.capoluogoVicino, `${path}.capoluogoVicino`),
    contributo,
    finanziamentoPnrr: nullable(o.finanziamentoPnrr, `${path}.finanziamentoPnrr`, num),
    pagatoPnrr: nullable(o.pagatoPnrr, `${path}.pagatoPnrr`, num),
    inRegis: bool(o.inRegis, `${path}.inRegis`),
  };
}

export function assertStudentatiPnrr(value: unknown): StudentatiSnapshot {
  try {
    const root = obj(value, "snapshot");
    if (root.schemaVersion !== 1) fail("schemaVersion", "non supportata");
    const table = obj(root.interventions, "interventions");
    const columns = arr(table.columns, "interventions.columns");
    if (columns.length !== INTERVENTION_COLUMNS.length || columns.some((c, i) => c !== INTERVENTION_COLUMNS[i])) fail("interventions.columns", "diverse dal contratto");
    const interventions = arr(table.rows, "interventions.rows").map((x, i) => intervention(x, `interventions[${i}]`));
    if (new Set(interventions.map((x) => x.codice)).size !== interventions.length) fail("interventions", "codici duplicati");

    const s = obj(root.summary, "summary");
    const misureRaw = obj(s.misure, "summary.misure");
    const summary: StudentatiSnapshot["summary"] = {
      interventi: int(s.interventi, "summary.interventi"),
      posti: int(s.posti, "summary.posti"),
      stati: ints(s.stati, "summary.stati", STATES),
      statiInterventi: ints(s.statiInterventi, "summary.statiInterventi", STATES),
      misure: Object.fromEntries(
        (["DM481", "AV026"] as const).map((m) => {
          const o = obj(misureRaw[m], `summary.misure.${m}`);
          return [m, { interventi: int(o.interventi, `${m}.interventi`), posti: int(o.posti, `${m}.posti`), stati: ints(o.stati, `${m}.stati`, STATES) }];
        }),
      ) as StudentatiSnapshot["summary"]["misure"],
      mezzogiorno: int(s.mezzogiorno, "summary.mezzogiorno"),
      regioni: intMap(s.regioni, "summary.regioni"),
      comuni: int(s.comuni, "summary.comuni"),
      sottoSoglia: ints(s.sottoSoglia, "summary.sottoSoglia", ["interventi", "posti"] as const),
      dimensione: ints(s.dimensione, "summary.dimensione", ["mediana", "almeno200", "postiAlmeno200"] as const),
    };
    // The headline numbers must be the sum of the rows they summarise.
    if (summary.interventi !== interventions.length) fail("summary.interventi", "diverso dalle righe");
    if (summary.posti !== sum(interventions.map((x) => x.posti))) fail("summary.posti", "diverso dalla somma delle righe");
    if (sum(Object.values(summary.stati)) !== summary.posti) fail("summary.stati", "non sommano al totale");
    for (const st of STATES) {
      if (summary.stati[st] !== sum(interventions.filter((x) => x.stato === st).map((x) => x.posti))) fail(`summary.stati.${st}`, "diverso dalle righe");
    }
    if (summary.misure.DM481.posti + summary.misure.AV026.posti !== summary.posti) fail("summary.misure", "non sommano al totale");
    if (summary.mezzogiorno !== sum(interventions.filter((x) => x.mezzogiorno).map((x) => x.posti))) fail("summary.mezzogiorno", "diverso dalle righe");
    if (sum(Object.values(summary.regioni)) !== summary.posti) fail("summary.regioni", "non sommano al totale");

    const d = obj(root.distance, "distance");
    const fasce = arr(d.fasce, "distance.fasce").map((x, i) => {
      const o = obj(x, `fasce[${i}]`);
      return { da: num(o.da, `fasce[${i}].da`), a: nullable(o.a, `fasce[${i}].a`, num), ...ints(o, `fasce[${i}]`, ["interventi", "posti", "comuni"] as const) };
    });
    if (sum(fasce.map((f) => f.posti)) !== summary.posti) fail("distance.fasce", "non sommano al totale");
    const distance: StudentatiSnapshot["distance"] = {
      fasce,
      nelCapoluogo: ints(d.nelCapoluogo, "distance.nelCapoluogo", ["interventi", "posti"] as const),
      lontani: ints(d.lontani, "distance.lontani", ["interventi", "posti"] as const),
      comuniLontani: arr(d.comuniLontani, "distance.comuniLontani").map((x, i) => {
        const o = obj(x, `comuniLontani[${i}]`);
        return {
          comune: str(o.comune, `comuniLontani[${i}].comune`),
          provincia: str(o.provincia, `comuniLontani[${i}].provincia`),
          km: num(o.km, `comuniLontani[${i}].km`),
          capoluogo: str(o.capoluogo, `comuniLontani[${i}].capoluogo`),
          posti: int(o.posti, `comuniLontani[${i}].posti`),
          interventi: int(o.interventi, `comuniLontani[${i}].interventi`),
          stati: intMap(o.stati, `comuniLontani[${i}].stati`) as FarComune["stati"],
        };
      }),
    };
    if (sum(distance.comuniLontani.map((c) => c.posti)) !== distance.lontani.posti) fail("distance.comuniLontani", "non sommano ai lontani");

    const territories = arr(root.territories, "territories").map((x, i) => {
      const o = obj(x, `territories[${i}]`);
      const p = `territories[${i}]`;
      return {
        territorio: str(o.territorio, `${p}.territorio`),
        parti: arr(o.parti, `${p}.parti`).map((v, j) => str(v, `${p}.parti[${j}]`)),
        fuoriSede: int(o.fuoriSede, `${p}.fuoriSede`),
        offerta: int(o.offerta, `${p}.offerta`),
        fabbisogno: nullable(o.fabbisogno, `${p}.fabbisogno`, int),
        fabbisognoFormula: nullable(o.fabbisognoFormula, `${p}.fabbisognoFormula`, int),
        postiPnrr: int(o.postiPnrr, `${p}.postiPnrr`),
        coperturaPrima: nullable(o.coperturaPrima, `${p}.coperturaPrima`, share),
        coperturaDopo: nullable(o.coperturaDopo, `${p}.coperturaDopo`, num),
        oltre20: int(o.oltre20, `${p}.oltre20`),
      };
    });
    if (sum(territories.map((t) => t.postiPnrr)) !== summary.posti) fail("territories", "non sommano al totale");

    const b = obj(root.allegatoB, "allegatoB");
    const allegatoB: StudentatiSnapshot["allegatoB"] = {
      ...ints(b, "allegatoB", ["fuoriSede", "offerta", "fabbisogno", "fabbisognoFormula"] as const),
      incoerenti: arr(b.incoerenti, "allegatoB.incoerenti").map((x, i) => {
        const o = obj(x, `incoerenti[${i}]`);
        return { territorio: str(o.territorio, `incoerenti[${i}].territorio`), ...ints(o, `incoerenti[${i}]`, ["fuoriSede", "offerta", "fabbisogno", "fabbisognoFormula"] as const) };
      }),
    };

    const m = obj(root.managers, "managers");
    const managers: StudentatiSnapshot["managers"] = {
      ...ints(m, "managers", ["enti", "top10", "top20", "unIntervento", "postiPubblici"] as const),
      primi: arr(m.primi, "managers.primi").map((x, i) => {
        const o = obj(x, `primi[${i}]`);
        return { nome: str(o.nome, `primi[${i}].nome`), posti: int(o.posti, `primi[${i}].posti`), interventi: int(o.interventi, `primi[${i}].interventi`), pubblico: bool(o.pubblico, `primi[${i}].pubblico`) };
      }),
    };

    const mo = obj(root.money, "money");
    const cdp = obj(mo.cdp, "money.cdp");
    const r = obj(mo.regisR107, "money.regisR107");
    const i5 = obj(mo.regisI5, "money.regisI5");
    const money: StudentatiSnapshot["money"] = {
      cdp: { interventi: int(cdp.interventi, "cdp.interventi"), posti: int(cdp.posti, "cdp.posti"), importo: num(cdp.importo, "cdp.importo"), perPosto: intMap(cdp.perPosto, "cdp.perPosto") },
      regisR107: {
        ...ints(r, "regisR107", ["righe", "conClpDm481", "senzaClp", "conPagamento", "conclusi", "clpNelPortale", "clpNonNelPortale", "portaleDm481NonInRegis"] as const),
        finanziamentoPnrr: num(r.finanziamentoPnrr, "regisR107.finanziamentoPnrr"),
        pagatoPnrr: num(r.pagatoPnrr, "regisR107.pagatoPnrr"),
        dataEstrazione: str(r.dataEstrazione, "regisR107.dataEstrazione"),
      },
      regisI5: {
        ...ints(i5, "regisI5", ["righe", "conPagamento"] as const),
        finanziamentoPnrr: num(i5.finanziamentoPnrr, "regisI5.finanziamentoPnrr"),
        pagatoPnrr: num(i5.pagatoPnrr, "regisI5.pagatoPnrr"),
      },
    };
    if (money.regisR107.pagatoPnrr > money.regisR107.finanziamentoPnrr) fail("money.regisR107", "pagato oltre il finanziato");
    if (money.cdp.posti !== summary.misure.AV026.posti) fail("money.cdp.posti", "diverso dai posti AV026 del portale");

    const l = obj(root.l338, "l338");
    const l338: StudentatiSnapshot["l338"] = {
      ...ints(l, "l338", ["interventi", "senzaPosti", "posti", "mezzogiorno", "postiPubblici", "capoluogo", "lontani"] as const),
      stati: ints(l.stati, "l338.stati", L338_STATES),
      bandi: intMap(l.bandi, "l338.bandi"),
    };
    if (sum(Object.values(l338.stati)) !== l338.posti || sum(Object.values(l338.bandi)) !== l338.posti) fail("l338", "stati o bandi non sommano al totale");

    const sources = arr(root.sources, "sources").map((x, i) => {
      const o = obj(x, `sources[${i}]`);
      const url = str(o.url, `sources[${i}].url`);
      if (!url.startsWith("https://")) fail(`sources[${i}].url`, "non è https");
      const sha256 = str(o.sha256, `sources[${i}].sha256`);
      if (!/^[0-9a-f]{64}$/u.test(sha256)) fail(`sources[${i}].sha256`, "non valido");
      return {
        id: str(o.id, `sources[${i}].id`),
        url,
        sha256,
        bytes: int(o.bytes, `sources[${i}].bytes`),
        owner: str(o.owner, `sources[${i}].owner`),
        title: str(o.title, `sources[${i}].title`),
        date: str(o.date, `sources[${i}].date`),
        license: str(o.license, `sources[${i}].license`),
      };
    });
    const ids = new Set(sources.map((x) => x.id));
    const rules = arr(root.rules, "rules").map((x, i) => {
      const o = obj(x, `rules[${i}]`);
      const artefact = str(o.artefact, `rules[${i}].artefact`);
      if (!ids.has(artefact)) fail(`rules[${i}].artefact`, "non è tra le fonti");
      return { id: str(o.id, `rules[${i}].id`), label: str(o.label, `rules[${i}].label`), artefact, page: int(o.page, `rules[${i}].page`), quote: str(o.quote, `rules[${i}].quote`) };
    });

    const pd = obj(root.portalDates, "portalDates");
    const method = obj(root.method, "method");
    return {
      schemaVersion: 1,
      version: str(root.version, "version"),
      observedAt: str(root.observedAt, "observedAt"),
      portalDates: { pnrr: str(pd.pnrr, "portalDates.pnrr"), l338: str(pd.l338, "portalDates.l338") },
      regisReferenceDate: str(root.regisReferenceDate, "regisReferenceDate"),
      sources,
      rules,
      summary,
      distance,
      territories,
      allegatoB,
      managers,
      money,
      l338,
      interventions,
      method: Object.fromEntries(Object.entries(method).map(([k, v]) => [k, str(v, `method.${k}`)])),
    };
  } catch (error) {
    if (error instanceof ContractError) throw error;
    throw new ContractError(`studentati-pnrr: snapshot non valido (${error instanceof Error ? error.message : "errore"})`);
  }
}

/** One row per intervention, the same columns as the downloadable table. */
export const CSV_COLUMNS = [
  "codice", "misura", "nome", "comune", "provincia", "regione", "posti", "stato", "ente",
  "capoluogo", "kmCapoluogo", "capoluogoVicino", "contributo", "finanziamentoPnrr", "pagatoPnrr",
] as const;

export function interventionsCsv(rows: readonly Intervention[]): string {
  const cell = (v: unknown) => {
    if (v === null || v === undefined) return "";
    const text = typeof v === "boolean" ? (v ? "si" : "no") : String(v);
    // Formula injection: a cell that starts with = + - @ is quoted with a leading apostrophe.
    const safe = /^[=+\-@]/u.test(text) ? `'${text}` : text;
    return /[",\n\r]/u.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return [CSV_COLUMNS.join(","), ...rows.map((r) => CSV_COLUMNS.map((c) => cell(r[c])).join(","))].join("\n") + "\n";
}
