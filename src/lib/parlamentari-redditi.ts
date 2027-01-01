/**
 * Contratto pubblico dello studio sui redditi dichiarati dai parlamentari.
 * I valori arrivano dal database (parlamentari-redditi-store.ts) e sono
 * validati qui, fail-closed.
 */

/** Banca dati interattiva consultabile. */
export const DATA_PATH = "/parlamentari" as const;
/** Studio editoriale nell'archivio /studi. */
export const STUDY_PATH = "/studi/redditi-parlamentari" as const;
/** @deprecated Preferire STUDY_PATH o DATA_PATH. */
export const PATH = STUDY_PATH;

export const DECLARATION_YEARS = [2022, 2023, 2024, 2025, 2026] as const;
export type DeclarationYear = (typeof DECLARATION_YEARS)[number];

export type Chamber = "camera" | "senato" | "governo";

export const CHAMBER_LABEL: Record<Chamber, string> = {
  camera: "Camera",
  senato: "Senato",
  governo: "Governo",
};

export type RedditiDeclaration = {
  declarationYear: DeclarationYear;
  taxYear: number;
  redditoComplessivo: number | null;
  redditoImponibile: number | null;
  redditoRiferimento: number | null;
  impostaLorda: number | null;
  modello: string | null;
  pdfUrl: string | null;
  officialPageUrl: string;
  notes: string | null;
};

export type RedditiMember = {
  sourceId: string;
  chamber: Chamber;
  isGoverno: boolean;
  governoRole: string | null;
  fullName: string;
  gruppo: string | null;
  gruppoAbbr: string | null;
  coalizione: string | null;
  regioneCircoscrizione: string | null;
  professione: string | null;
  cessato: boolean;
  photoUrl: string | null;
  profileUrl: string | null;
  governoProfileUrl: string | null;
  declarations: RedditiDeclaration[];
};

export type ParliamentChamber = "camera" | "senato";

export type YearKpi = {
  declarationYear: DeclarationYear;
  /** Declarations filed for the year, whatever figures they carry. */
  declarations: number;
  /** People with a taxable income (RN4): the only figure compared across people. */
  people: number;
  /** Declarations with the total income (RN1) only: shown, never compared. */
  rn1Only: number;
  median: number | null;
  average: number | null;
  byChamber: Record<ParliamentChamber, { profiles: number; declarations: number }>;
};

/** 2025 and 2026 medians over the same people, so a partial 2026 does not skew the change. */
export type PairedMedians = {
  people: number;
  median2025: number | null;
  median2026: number | null;
};

export type IncomeRankRow = {
  sourceId: string;
  fullName: string;
  amount: number;
  chamber: Chamber;
  gruppo: string | null;
};

export type GovernoRow = {
  sourceId: string;
  fullName: string;
  role: string;
  income2025: number | null;
  income2026: number | null;
};

export type GroupIncomeStats = {
  gruppo: string;
  count: number;
  median: number | null;
  average: number | null;
};

export type ChamberIncomeStats = {
  chamber: ParliamentChamber;
  count: number;
  median: number | null;
  average: number | null;
};

export type YoyVariation = {
  sourceId: string;
  fullName: string;
  chamber: Chamber;
  gruppo: string | null;
  from: number;
  to: number;
  delta: number;
  deltaPct: number | null;
};

export type ParlamentariRedditiSnapshot = {
  totals: {
    parlamentari: number;
    dichiarazioni: number;
    governo: number;
  };
  yearKpis: YearKpi[];
  members: RedditiMember[];
  topEarners: Record<"2025" | "2026", IncomeRankRow[]>;
  governo: GovernoRow[];
  groupByYear: Record<DeclarationYear, GroupIncomeStats[]>;
  chamberByYear: Record<DeclarationYear, ChamberIncomeStats[]>;
  yoyVariations: YoyVariation[];
  paired: PairedMedians;
  distribution: Record<DeclarationYear, IncomeBin[]>;
  gruppi: string[];
};

export type IncomeBin = {
  /** Lower bound, inclusive, in euro. */
  from: number;
  /** Upper bound, exclusive; null for the open top bin. */
  to: number | null;
  count: number;
};

/**
 * Bin edges in euro. The parliamentary allowance puts most taxable incomes
 * just around 100,000 euro, so the bins are finer there and wider at the top.
 */
const BIN_EDGES = [0, 50_000, 80_000, 95_000, 105_000, 120_000, 150_000, 250_000, 500_000] as const;

export class ParlamentariRedditiContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ParlamentariRedditiContractError";
  }
}

const CHAMBERS = new Set<Chamber>(["camera", "senato", "governo"]);

function require(check: boolean, message: string): asserts check {
  if (!check) throw new ParlamentariRedditiContractError(message);
}

function parseMoney(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === "number" ? value : Number(value);
  require(Number.isFinite(n) && Number.isSafeInteger(n) && n >= 0, "importo reddito non valido");
  return n;
}

function parseYear(value: unknown, label: string): number {
  const n = typeof value === "number" ? value : Number(value);
  require(Number.isFinite(n) && Number.isSafeInteger(n), `${label} non valido`);
  return n;
}

function parseText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  require(typeof value === "string" && value.trim().length > 0, "testo obbligatorio mancante");
  return value.trim();
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? null;
  const a = sorted[mid - 1];
  const b = sorted[mid];
  if (a === undefined || b === undefined) return null;
  return Math.round((a + b) / 2);
}

function average(values: number[]): number | null {
  if (!values.length) return null;
  return Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);
}

/**
 * Short names of the Camera groups. The source keeps the abbreviation of the
 * group a deputy was elected with; the full label is the current one.
 */
const CAMERA_GROUP_ABBR: ReadonlyArray<readonly [prefix: string, abbr: string]> = [
  ["ALLEANZA VERDI E SINISTRA", "AVS"],
  ["AZIONE-", "AZ"],
  ["FORZA ITALIA", "FI"],
  ["FRATELLI D'ITALIA", "FdI"],
  ["ITALIA VIVA", "IV"],
  ["LEGA ", "Lega"],
  ["MISTO", "Misto"],
  ["MOVIMENTO 5 STELLE", "M5S"],
  ["NOI MODERATI", "NM"],
  ["PARTITO DEMOCRATICO", "PD"],
];

/** Both chambers have a Misto group: the label says which one. */
function groupLabel(value: string | null, chamber: Chamber): string | null {
  if (value === null) return null;
  const label = value.replace(/^MISTO-/, "Misto - ").replace(/^MISTO$/, "Misto");
  return label === "Misto" && chamber !== "governo" ? `Misto (${CHAMBER_LABEL[chamber]})` : label;
}

function groupAbbr(group: string | null, stored: string | null, chamber: Chamber): string | null {
  if (chamber !== "camera" || group === null) return stored;
  const upper = group.toUpperCase();
  return CAMERA_GROUP_ABBR.find(([prefix]) => upper.startsWith(prefix))?.[1] ?? stored;
}

export function parseParlamentareRow(row: Record<string, unknown>): Omit<RedditiMember, "declarations"> {
  const chamber = parseText(row.chamber) as Chamber;
  require(CHAMBERS.has(chamber), "camera non valida");
  const sourceId = parseText(row.source_id);
  require(sourceId !== null, "source_id mancante");
  const fullName = parseText(row.full_name);
  require(fullName !== null, "nome mancante");
  require(typeof row.is_governo === "boolean", "is_governo mancante");
  require(typeof row.cessato === "boolean", "cessato mancante");
  const gruppo = parseText(row.gruppo);
  return {
    sourceId,
    chamber,
    isGoverno: row.is_governo,
    governoRole: parseText(row.governo_role),
    fullName,
    gruppo: groupLabel(gruppo, chamber),
    gruppoAbbr: groupAbbr(gruppo, parseText(row.gruppo_abbr), chamber),
    coalizione: parseText(row.coalizione),
    regioneCircoscrizione: parseText(row.regione_circoscrizione),
    professione: parseText(row.professione),
    cessato: row.cessato,
    photoUrl: parseText(row.photo_url),
    profileUrl: parseText(row.profile_url),
    governoProfileUrl: parseText(row.governo_profile_url),
  };
}

/**
 * A positive taxable income below 1% of the total income in the same document
 * is a misread figure (for instance 5 euro against 144,754): it is dropped, and
 * the total income stays visible. Zero is a legitimate value.
 */
function isMisreadTaxable(taxable: number | null, total: number | null): boolean {
  return taxable !== null && total !== null && taxable > 0 && taxable < total / 100;
}

export function parseDichiarazioneRow(row: Record<string, unknown>): RedditiDeclaration & { sourceId: string } {
  const sourceId = parseText(row.source_id);
  require(sourceId !== null, "source_id dichiarazione mancante");
  const declarationYear = parseYear(row.declaration_year, "anno dichiarazione") as DeclarationYear;
  require((DECLARATION_YEARS as readonly number[]).includes(declarationYear), "anno dichiarazione fuori perimetro");
  const taxYear = parseYear(row.tax_year, "anno reddito");
  require(taxYear >= 2000 && taxYear <= declarationYear, "anno reddito incoerente");
  const officialPageUrl = parseText(row.official_page_url);
  require(officialPageUrl !== null, "pagina ufficiale mancante");
  const redditoComplessivo = parseMoney(row.reddito_complessivo);
  const imponibile = parseMoney(row.reddito_imponibile);
  const riferimento = parseMoney(row.reddito_riferimento);
  const misread = isMisreadTaxable(imponibile, redditoComplessivo);
  return {
    sourceId,
    declarationYear,
    taxYear,
    redditoComplessivo,
    redditoImponibile: misread ? null : imponibile,
    redditoRiferimento: misread && riferimento === imponibile ? null : riferimento,
    impostaLorda: parseMoney(row.imposta_lorda),
    modello: parseText(row.modello),
    pdfUrl: parseText(row.pdf_url),
    officialPageUrl,
    notes: parseText(row.notes),
  };
}

function declarationByYear(member: RedditiMember, year: DeclarationYear): RedditiDeclaration | undefined {
  return member.declarations.find((d) => d.declarationYear === year);
}

/**
 * Taxable income (RN4) is the figure compared across people and years. Some
 * declarations carry the total income (RN1) only; RN1 is never lower than RN4,
 * so mixing the two would inflate medians, rankings and changes.
 */
export function comparableIncome(member: RedditiMember, year: DeclarationYear): number | null {
  return declarationByYear(member, year)?.redditoImponibile ?? null;
}

const incomeForYear = comparableIncome;

export type ChamberFilter = "tutte" | ParliamentChamber | "governo";

/** "Governo" follows the office held: most ministers also sit in Camera or Senato. */
export function matchesChamberFilter(member: RedditiMember, filter: ChamberFilter): boolean {
  if (filter === "tutte") return true;
  if (filter === "governo") return member.isGoverno;
  return member.chamber === filter;
}

export type SortKey = "income_desc" | "income_asc" | "yoy_desc" | "yoy_asc" | "name";

export function yoyDelta(member: RedditiMember): number | null {
  const from = comparableIncome(member, 2025);
  const to = comparableIncome(member, 2026);
  return from === null || to === null ? null : to - from;
}

/** Members without a comparable figure always sort last, in either direction. */
export function sortMembers(members: RedditiMember[], sort: SortKey, year: DeclarationYear): RedditiMember[] {
  const byName = (a: RedditiMember, b: RedditiMember) => a.fullName.localeCompare(b.fullName, "it");
  if (sort === "name") return [...members].sort(byName);
  const value = sort.startsWith("income") ? (m: RedditiMember) => comparableIncome(m, year) : yoyDelta;
  const sign = sort.endsWith("_desc") ? -1 : 1;
  return [...members].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va === null || vb === null) return va === vb ? byName(a, b) : va === null ? 1 : -1;
    return sign * (va - vb) || byName(a, b);
  });
}

function topEarnersForYear(members: RedditiMember[], year: DeclarationYear, limit = 10): IncomeRankRow[] {
  const rows: IncomeRankRow[] = [];
  for (const member of members) {
    const amount = incomeForYear(member, year);
    if (amount === null) continue;
    rows.push({
      sourceId: member.sourceId,
      fullName: member.fullName,
      amount,
      chamber: member.chamber,
      gruppo: member.gruppoAbbr ?? member.gruppo,
    });
  }
  return rows.sort((a, b) => b.amount - a.amount || a.fullName.localeCompare(b.fullName, "it")).slice(0, limit);
}

function groupStats(members: RedditiMember[], year: DeclarationYear): GroupIncomeStats[] {
  const byGroup = new Map<string, number[]>();
  for (const member of members) {
    const income = incomeForYear(member, year);
    if (income === null) continue;
    if (member.gruppo === null) continue;
    const label = member.gruppo;
    const bucket = byGroup.get(label) ?? [];
    bucket.push(income);
    byGroup.set(label, bucket);
  }
  return [...byGroup.entries()]
    .map(([gruppo, incomes]) => ({
      gruppo,
      count: incomes.length,
      median: median(incomes),
      average: average(incomes),
    }))
    .filter((row) => row.count >= 3)
    .sort((a, b) => (b.median ?? 0) - (a.median ?? 0) || a.gruppo.localeCompare(b.gruppo, "it"));
}

function chamberStats(members: RedditiMember[], year: DeclarationYear): ChamberIncomeStats[] {
  // Government members outside Parliament are too few to make an institution.
  const order: ParliamentChamber[] = ["camera", "senato"];
  return order.map((chamber) => {
    const incomes = members
      .filter((m) => m.chamber === chamber)
      .map((m) => incomeForYear(m, year))
      .filter((v): v is number => v !== null);
    return { chamber, count: incomes.length, median: median(incomes), average: average(incomes) };
  });
}

function yearKpis(members: RedditiMember[]): YearKpi[] {
  return DECLARATION_YEARS.map((declarationYear) => {
    const incomes: number[] = [];
    let people = 0;
    for (const member of members) {
      const income = incomeForYear(member, declarationYear);
      if (income === null) continue;
      people += 1;
      incomes.push(income);
    }
    const filed = members.filter((member) => declarationByYear(member, declarationYear));
    const byChamber = Object.fromEntries(
      (["camera", "senato"] as const).map((chamber) => [
        chamber,
        {
          profiles: members.filter((m) => m.chamber === chamber).length,
          declarations: filed.filter((m) => m.chamber === chamber).length,
        },
      ]),
    ) as YearKpi["byChamber"];
    return {
      declarationYear,
      declarations: filed.length,
      people,
      rn1Only: filed.filter((m) => {
        const d = declarationByYear(m, declarationYear);
        return d?.redditoImponibile === null && d.redditoComplessivo !== null;
      }).length,
      median: median(incomes),
      average: average(incomes),
      byChamber,
    };
  });
}

function buildGoverno(members: RedditiMember[]): GovernoRow[] {
  const roleWeight = (role: string) => {
    const r = role.toLowerCase();
    if (r.includes("presidente del consiglio")) return 0;
    if (r.includes("vicepresidente")) return 1;
    if (r.startsWith("ministro")) return 2;
    if (r.includes("sottosegretario")) return 3;
    return 4;
  };
  return members
  .filter((m) => m.isGoverno)
  .map((member) => ({
      sourceId: member.sourceId,
      fullName: member.fullName,
      role: member.governoRole ?? "Membro del Governo",
      income2025: incomeForYear(member, 2025),
      income2026: incomeForYear(member, 2026),
    }))
    .sort((a, b) => roleWeight(a.role) - roleWeight(b.role) || a.fullName.localeCompare(b.fullName, "it"));
}

function buildDistribution(members: RedditiMember[], year: DeclarationYear): IncomeBin[] {
  const bins: IncomeBin[] = BIN_EDGES.map((from, i) => ({ from, to: BIN_EDGES[i + 1] ?? null, count: 0 }));
  for (const member of members) {
    const income = comparableIncome(member, year);
    if (income === null) continue;
    const bin = bins.findLast((b) => income >= b.from);
    if (bin) bin.count += 1;
  }
  return bins;
}

function buildPaired(members: RedditiMember[]): PairedMedians {
  const from: number[] = [];
  const to: number[] = [];
  for (const member of members) {
    const a = comparableIncome(member, 2025);
    const b = comparableIncome(member, 2026);
    if (a === null || b === null) continue;
    from.push(a);
    to.push(b);
  }
  return { people: from.length, median2025: median(from), median2026: median(to) };
}

function buildYoy(members: RedditiMember[]): YoyVariation[] {
  const rows: YoyVariation[] = [];
  for (const member of members) {
    const from = incomeForYear(member, 2025);
    const to = incomeForYear(member, 2026);
    if (from === null || to === null) continue;
    const delta = to - from;
    const deltaPct = from === 0 ? null : Math.round((1000 * delta) / from) / 10;
    rows.push({
      sourceId: member.sourceId,
      fullName: member.fullName,
      chamber: member.chamber,
      gruppo: member.gruppoAbbr ?? member.gruppo,
      from,
      to,
      delta,
      deltaPct,
    });
  }
  return rows
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.delta - a.delta || a.fullName.localeCompare(b.fullName, "it"))
    .slice(0, 12);
}

function nameTokens(name: string): string[] {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[a-z]+/g) ?? [];
}

/**
 * The source table also carries the cards of former senators who now sit in the
 * Camera: no group, no declarations, sometimes a shorter name. Counting them
 * would count the same person twice.
 */
function withoutFormerSenatorCards(members: RedditiMember[]): RedditiMember[] {
  const deputies = members.filter((m) => m.chamber === "camera").map((m) => new Set(nameTokens(m.fullName)));
  return members.filter((m) => {
    if (m.chamber !== "senato" || m.gruppo !== null || m.declarations.length > 0) return true;
    const tokens = nameTokens(m.fullName);
    return tokens.length < 2 || !deputies.some((deputy) => tokens.every((token) => deputy.has(token)));
  });
}

/** Former members carry the group in capitals: same group, one label. */
function withOneLabelPerGroup(members: RedditiMember[]): RedditiMember[] {
  const labels = new Map<string, string>();
  for (const { gruppo } of members) {
    if (gruppo === null) continue;
    const key = gruppo.toUpperCase();
    if (!labels.has(key) || gruppo !== key) labels.set(key, gruppo);
  }
  return members.map((m) => (m.gruppo === null ? m : { ...m, gruppo: labels.get(m.gruppo.toUpperCase()) ?? m.gruppo }));
}

export function buildSnapshot(
  parlamentariRows: Record<string, unknown>[],
  dichiarazioniRows: Record<string, unknown>[],
): ParlamentariRedditiSnapshot {
  require(parlamentariRows.length > 0 && parlamentariRows.length <= 800, "elenco parlamentari fuori perimetro");
  require(dichiarazioniRows.length > 0 && dichiarazioniRows.length <= 5000, "elenco dichiarazioni fuori perimetro");

  const baseMembers = parlamentariRows.map((row) => parseParlamentareRow(row));
  const byId = new Map<string, RedditiMember>();
  for (const member of baseMembers) {
    require(!byId.has(member.sourceId), "parlamentare duplicato");
    byId.set(member.sourceId, { ...member, declarations: [] });
  }

  for (const row of dichiarazioniRows) {
    const parsed = parseDichiarazioneRow(row);
    const member = byId.get(parsed.sourceId);
    require(member !== undefined, "dichiarazione senza parlamentare");
    require(
      !member.declarations.some((d) => d.declarationYear === parsed.declarationYear),
      "dichiarazione doppia per anno",
    );
    member.declarations.push({
      declarationYear: parsed.declarationYear,
      taxYear: parsed.taxYear,
      redditoComplessivo: parsed.redditoComplessivo,
      redditoImponibile: parsed.redditoImponibile,
      redditoRiferimento: parsed.redditoRiferimento,
      impostaLorda: parsed.impostaLorda,
      modello: parsed.modello,
      pdfUrl: parsed.pdfUrl,
      officialPageUrl: parsed.officialPageUrl,
      notes: parsed.notes,
    });
  }

  const members = withOneLabelPerGroup(withoutFormerSenatorCards([...byId.values()])).map((member) => ({
    ...member,
    declarations: [...member.declarations].sort((a, b) => a.declarationYear - b.declarationYear),
  }));

  const gruppi = [...new Set(members.map((m) => m.gruppo).filter((g): g is string => g !== null))].sort((a, b) =>
    a.localeCompare(b, "it"),
  );

  const groupByYear = Object.fromEntries(
    DECLARATION_YEARS.map((year) => [year, groupStats(members, year)]),
  ) as Record<DeclarationYear, GroupIncomeStats[]>;

  const chamberByYear = Object.fromEntries(
    DECLARATION_YEARS.map((year) => [year, chamberStats(members, year)]),
  ) as Record<DeclarationYear, ChamberIncomeStats[]>;

  return {
    totals: {
      parlamentari: members.length,
      dichiarazioni: dichiarazioniRows.length,
      governo: members.filter((m) => m.isGoverno).length,
    },
    yearKpis: yearKpis(members),
    members,
    topEarners: {
      "2025": topEarnersForYear(members, 2025),
      "2026": topEarnersForYear(members, 2026),
    },
    governo: buildGoverno(members),
    groupByYear,
    chamberByYear,
    yoyVariations: buildYoy(members),
    paired: buildPaired(members),
    distribution: Object.fromEntries(
      DECLARATION_YEARS.map((year) => [year, buildDistribution(members, year)]),
    ) as Record<DeclarationYear, IncomeBin[]>,
    gruppi,
  };
}

export function officialProfileUrl(member: RedditiMember): string | null {
  return member.governoProfileUrl ?? member.profileUrl;
}