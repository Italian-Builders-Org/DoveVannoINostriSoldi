/**
 * Contract of the cost-of-the-judiciary snapshot (scripts/etl/costo_magistratura.py).
 *
 * The reader refuses a payload whose numbers do not hold together: staff by
 * type must add up to the comparto total, average pay must be base plus
 * accessory, labour cost by type must add up to the comparto cost, nobody can
 * be in service beyond the posts by law. A refused snapshot is never shown.
 */

export type PayRow = { year: number; base: number; accessory: number; total: number };
export type CostRow = { year: number; gross: number; social: number; other: number; total: number };
export type MagistrateType = {
  code: string;
  label: string;
  staff: { men: number; women: number; total: number };
  pay: { base: number; accessory: number; total: number };
  costMn: number;
  costPerHeadEuro: number;
  series: { year: number; staff: number; total: number }[];
};
export type PostsRow = { id: string; label: string; posts: number; inService: number | null; reference: string; note: string; source: string };
export type Source = { id: string; label: string; owner: string; url: string; license: string };

export type MagistraturaSnapshot = {
  version: string;
  observedAt: string;
  latestYear: number;
  comparto: { staff: { year: number; total: number }[]; pay: PayRow[]; cost: CostRow[] };
  types: MagistrateType[];
  posts: PostsRow[];
  ordinary: { inService2024: number; inService2025: number; trainees: number; vacancies: number; expected2028: number; postsByLaw: number; honoraryPosts: number; honoraryInService: number };
  claims: {
    ordinaryClaim: number;
    ordinaryOfficial: { year: number; total: number };
    ordinaryLatest: { year: number; total: number };
    compartoClaim: number;
    compartoClosest: PayRow;
    compartoLatest: PayRow;
    staffClaim: number;
    fundClaimMn: number;
  };
  adjustment: { dpcm2021Pct: number; dpcm2024Pct: number; advancePct: number; tarDays: number };
  fund: { dpbPctGdp: number; litigationFundMn: number };
  budget: { year: number; magistratesProgramme: number; chapter1400: number; chapter1400Salaries: number; corteContiTransfer: number; consiglioStatoTransfer: number; justiceMissionMn: number };
  sources: Source[];
};

function fail(message: string): never {
  throw new Error(`Snapshot costo della magistratura non valido: ${message}`);
}
function record(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${path} non è un oggetto`);
  return value as Record<string, unknown>;
}
function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value) || value.length === 0) fail(`${path} non è un elenco non vuoto`);
  return value;
}
function num(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(`${path} non è un numero valido`);
  return value;
}
function nums(value: unknown, path: string, keys: string[]): Record<string, number> {
  const row = record(value, path);
  for (const key of keys) num(row[key], `${path}.${key}`);
  return row as Record<string, number>;
}
const close = (a: number, b: number, tolerance: number) => Math.abs(a - b) <= tolerance;

export function assertMagistraturaSnapshot(value: unknown): MagistraturaSnapshot {
  const root = record(value, "snapshot");
  if (root.schemaVersion !== 1 || root.datasetId !== "costo-magistratura") fail("schema o dataset inattesi");
  const latest = num(root.latestYear, "latestYear");
  const comparto = record(root.comparto, "comparto");
  const staff = list(comparto.staff, "comparto.staff").map((item, i) => nums(item, `comparto.staff[${i}]`, ["year", "total"]));
  const pay = list(comparto.pay, "comparto.pay").map((item, i) => {
    const row = nums(item, `comparto.pay[${i}]`, ["year", "base", "accessory", "total"]);
    if (!close(row.base + row.accessory, row.total, 1.5)) fail(`comparto.pay[${i}]: voci stipendiali e accessorie non sommano alla retribuzione`);
    return row;
  });
  const cost = list(comparto.cost, "comparto.cost").map((item, i) => {
    const row = nums(item, `comparto.cost[${i}]`, ["year", "gross", "social", "other", "total"]);
    if (!close(row.gross + row.social + row.other, row.total, 8)) fail(`comparto.cost[${i}]: le voci di costo non sommano al totale`);
    return row;
  });
  const types = list(root.types, "types").map((item, i) => {
    const row = record(item, `types[${i}]`);
    const head = nums(row.staff, `types[${i}].staff`, ["men", "women", "total"]);
    if (head.men + head.women !== head.total) fail(`types[${i}]: uomini e donne non sommano al personale`);
    const p = nums(row.pay, `types[${i}].pay`, ["base", "accessory", "total"]);
    if (!close(p.base + p.accessory, p.total, 0.05)) fail(`types[${i}]: la retribuzione non è la somma delle sue voci`);
    num(row.costMn, `types[${i}].costMn`);
    list(row.series, `types[${i}].series`);
    return { total: head.total, costMn: row.costMn as number };
  });
  const latestStaff = staff.find((row) => row.year === latest) ?? fail("personale dell'ultimo anno assente");
  const latestCost = cost.find((row) => row.year === latest) ?? fail("costo dell'ultimo anno assente");
  if (types.reduce((sum, t) => sum + t.total, 0) !== latestStaff.total) fail("il personale per tipo non somma al totale del comparto");
  if (!close(types.reduce((sum, t) => sum + t.costMn, 0), latestCost.total, 0.5)) fail("il costo per tipo non somma al costo del comparto");
  if (!pay.some((row) => row.year === latest)) fail("retribuzione dell'ultimo anno assente");

  list(root.posts, "posts").forEach((item, i) => {
    const row = record(item, `posts[${i}]`);
    const posts = num(row.posts, `posts[${i}].posts`);
    if (row.inService !== null && num(row.inService, `posts[${i}].inService`) > posts) fail(`posts[${i}]: più presenti in servizio che posti in organico`);
  });
  nums(root.ordinary, "ordinary", ["inService2024", "inService2025", "trainees", "vacancies", "expected2028", "postsByLaw", "honoraryPosts", "honoraryInService"]);
  const claims = record(root.claims, "claims");
  nums(claims.ordinaryOfficial, "claims.ordinaryOfficial", ["year", "total"]);
  nums(claims.compartoClosest, "claims.compartoClosest", ["year", "total"]);
  nums(root.adjustment, "adjustment", ["dpcm2021Pct", "dpcm2024Pct", "advancePct", "tarDays"]);
  nums(root.fund, "fund", ["dpbPctGdp", "litigationFundMn"]);
  nums(root.budget, "budget", ["year", "magistratesProgramme", "chapter1400", "chapter1400Salaries", "corteContiTransfer", "consiglioStatoTransfer", "justiceMissionMn"]);
  list(root.sources, "sources").forEach((item, i) => {
    const url = record(item, `sources[${i}]`).url;
    if (typeof url !== "string" || !url.startsWith("https://")) fail(`sources[${i}]: la fonte deve essere https`);
  });
  return root as unknown as MagistraturaSnapshot;
}

/** Share of women among the staff of a type, one decimal. */
export function womenShare(staff: { women: number; total: number }): number {
  return Math.round((1000 * staff.women) / staff.total) / 10;
}

/** Posts not covered, as a share of the posts by law; null when the staff in service is not published. */
export function vacancyShare(row: { posts: number; inService: number | null }): number | null {
  return row.inService === null ? null : Math.round((1000 * (row.posts - row.inService)) / row.posts) / 10;
}
