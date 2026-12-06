/**
 * Contract of the 8 and 2 per mille snapshot (scripts/etl/per_mille.py, issue #569).
 *
 * The reader refuses a payload whose numbers do not hold together, with the
 * same rules as the ETL: beneficiaries add up to the published choices
 * exactly and to the published euro within the MEF rounding, a provisional
 * year has no amounts, the State's quotas add up to the State. A missing
 * amount stays missing: it is never shown as zero.
 */

export type OttoGroup = "stato" | "stato-quota" | "cei" | "confessione";
export type OttoRow = {
  id: string;
  name: string;
  group: OttoGroup;
  choices: number | null;
  amount: number | null;
  expressedAmount: number | null;
  nonExpressedAmount: number | null;
};
export type OttoYear = {
  taxYear: number;
  payoutYear: number;
  provisional: boolean;
  contributors: number;
  validChoices: number;
  notExpressed: number;
  anomalies: number;
  amount: number | null;
  rows: OttoRow[];
};
export type Discrepancy = { taxYear: number; beneficiariesChoices: number; contributorsValidChoices: number; note: string };
export type Party = { name: string; choices: number; amount: number; paidSameYear?: number; paidFollowingYear?: number };
export type DueYear = {
  declarationYear: number;
  incomeYear: number;
  amountLabel: "spettante" | "erogato" | "teorico";
  contributors: number;
  contributorsNote: string | null;
  total: { choices: number; amount: number };
  paid?: { sameYear: number; followingYear: number };
  parties: Party[];
};
export type Source = { id: string; label: string; owner: string; url: string; license: string };
export type PerMilleSnapshot = {
  version: string;
  observedAt: string;
  license: { id: string; url: string; attribution: string };
  otto: { years: OttoYear[]; notes: string[]; discrepancies: Discrepancy[] };
  due: { years: DueYear[] };
  sources: Source[];
};

/** The MEF rounds every amount to the euro and warns that totals may differ from the sum. */
const ROUNDING_EURO = 5;
const GROUPS = new Set<OttoGroup>(["stato", "stato-quota", "cei", "confessione"]);

function fail(message: string): never {
  throw new Error(`Snapshot 8 e 2 per mille non valido: ${message}`);
}
function record(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${path} non è un oggetto`);
  return value as Record<string, unknown>;
}
function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value) || value.length === 0) fail(`${path} non è un elenco non vuoto`);
  return value;
}
function int(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) fail(`${path} non è un intero`);
  return value;
}
function nullableInt(value: unknown, path: string): number | null {
  return value === null ? null : int(value, path);
}
function text(value: unknown, path: string): string {
  if (typeof value !== "string" || value.trim() === "") fail(`${path} non è un testo`);
  return value;
}
function https(value: unknown, path: string): string {
  const url = text(value, path);
  if (!url.startsWith("https://")) fail(`${path} deve essere un indirizzo https`);
  return url;
}
const sum = (values: (number | null)[]) => values.reduce<number>((acc, v) => acc + (v ?? 0), 0);

function assertOttoYear(value: unknown, path: string, discrepancies: Discrepancy[]): OttoYear {
  const y = record(value, path);
  const year: OttoYear = {
    taxYear: int(y.taxYear, `${path}.taxYear`),
    payoutYear: int(y.payoutYear, `${path}.payoutYear`),
    provisional: y.provisional === true,
    contributors: int(y.contributors, `${path}.contributors`),
    validChoices: int(y.validChoices, `${path}.validChoices`),
    notExpressed: int(y.notExpressed, `${path}.notExpressed`),
    anomalies: int(y.anomalies, `${path}.anomalies`),
    amount: nullableInt(y.amount, `${path}.amount`),
    rows: list(y.rows, `${path}.rows`).map((item, i) => {
      const r = record(item, `${path}.rows[${i}]`);
      const group = r.group as OttoGroup;
      if (!GROUPS.has(group)) fail(`${path}.rows[${i}].group inatteso`);
      return {
        id: text(r.id, `${path}.rows[${i}].id`),
        name: text(r.name, `${path}.rows[${i}].name`),
        group,
        choices: nullableInt(r.choices, `${path}.rows[${i}].choices`),
        amount: nullableInt(r.amount, `${path}.rows[${i}].amount`),
        expressedAmount: nullableInt(r.expressedAmount, `${path}.rows[${i}].expressedAmount`),
        nonExpressedAmount: nullableInt(r.nonExpressedAmount, `${path}.rows[${i}].nonExpressedAmount`),
      };
    }),
  };
  const label = `8 per mille, redditi ${year.taxYear}`;
  if (year.payoutYear !== year.taxYear + 4) fail(`${label}: anno di ripartizione inatteso`);
  if (year.validChoices + year.notExpressed + year.anomalies !== year.contributors) fail(`${label}: le scelte non sommano ai contribuenti`);
  const main = year.rows.filter((r) => r.group !== "stato-quota");
  const choices = sum(main.map((r) => r.choices));
  const gap = discrepancies.find((d) => d.taxYear === year.taxYear);
  if (gap ? gap.beneficiariesChoices !== choices || gap.contributorsValidChoices !== year.validChoices : choices !== year.validChoices) {
    fail(`${label}: le scelte dei beneficiari non sommano alle scelte valide`);
  }
  const quotas = year.rows.filter((r) => r.group === "stato-quota");
  const state = year.rows.filter((r) => r.group === "stato");
  if (state.length !== 1) fail(`${label}: attesa una sola riga Stato`);
  if (quotas.length && sum(quotas.map((r) => r.choices)) !== state[0].choices) fail(`${label}: le quote dello Stato non sommano allo Stato`);
  if (year.provisional) {
    if (year.amount !== null || year.rows.some((r) => r.amount !== null)) fail(`${label}: anno provvisorio con importi`);
    return year;
  }
  if (year.amount === null) fail(`${label}: importo totale mancante`);
  if (Math.abs(sum(year.rows.map((r) => r.amount)) - year.amount) > ROUNDING_EURO) fail(`${label}: gli importi non sommano al totale`);
  for (const r of year.rows) {
    if ((r.expressedAmount === null) !== (r.nonExpressedAmount === null)) fail(`${label}: ${r.name} con quote parziali`);
    if (r.expressedAmount !== null && Math.abs(r.expressedAmount + (r.nonExpressedAmount ?? 0) - (r.amount ?? 0)) > 1) {
      fail(`${label}: per ${r.name} quote da scelte espresse e non espresse non sommano al totale`);
    }
  }
  return year;
}

function assertDueYear(value: unknown, path: string): DueYear {
  const y = record(value, path);
  const label = `2 per mille ${String(y.declarationYear)}`;
  const amountLabel = y.amountLabel;
  if (amountLabel !== "spettante" && amountLabel !== "erogato" && amountLabel !== "teorico") fail(`${label}: tipo di importo inatteso`);
  const total = record(y.total, `${path}.total`);
  const year: DueYear = {
    declarationYear: int(y.declarationYear, `${path}.declarationYear`),
    incomeYear: int(y.incomeYear, `${path}.incomeYear`),
    amountLabel,
    contributors: int(y.contributors, `${path}.contributors`),
    contributorsNote: y.contributorsNote === null ? null : text(y.contributorsNote, `${path}.contributorsNote`),
    total: { choices: int(total.choices, `${path}.total.choices`), amount: int(total.amount, `${path}.total.amount`) },
    parties: list(y.parties, `${path}.parties`).map((item, i) => {
      const p = record(item, `${path}.parties[${i}]`);
      const party: Party = { name: text(p.name, `${path}.parties[${i}].name`), choices: int(p.choices, `${path}.parties[${i}].choices`), amount: int(p.amount, `${path}.parties[${i}].amount`) };
      if (amountLabel === "teorico") {
        party.paidSameYear = int(p.paidSameYear, `${path}.parties[${i}].paidSameYear`);
        party.paidFollowingYear = int(p.paidFollowingYear, `${path}.parties[${i}].paidFollowingYear`);
      }
      return party;
    }),
  };
  if (year.incomeYear !== year.declarationYear - 1) fail(`${label}: anno dei redditi inatteso`);
  if (sum(year.parties.map((p) => p.choices)) !== year.total.choices) fail(`${label}: le scelte non sommano al totale`);
  if (Math.abs(sum(year.parties.map((p) => p.amount)) - year.total.amount) > ROUNDING_EURO) fail(`${label}: gli importi non sommano al totale`);
  if (amountLabel === "teorico") {
    const paid = record(y.paid, `${path}.paid`);
    year.paid = { sameYear: int(paid.sameYear, `${path}.paid.sameYear`), followingYear: int(paid.followingYear, `${path}.paid.followingYear`) };
    if (Math.abs(year.paid.sameYear + year.paid.followingYear - year.total.amount) > ROUNDING_EURO) fail(`${label}: gli importi erogati non sommano al teorico`);
  }
  return year;
}

export function assertPerMilleSnapshot(value: unknown): PerMilleSnapshot {
  const root = record(value, "snapshot");
  if (root.schemaVersion !== 1 || root.datasetId !== "otto-e-due-per-mille") fail("schema o dataset inattesi");
  const license = record(root.license, "license");
  if (license.id !== "CC-BY-3.0-IT") fail("licenza inattesa");
  const otto = record(root.otto, "otto");
  const discrepancies = (Array.isArray(otto.discrepancies) ? otto.discrepancies : []).map((item, i) => {
    const d = record(item, `otto.discrepancies[${i}]`);
    return {
      taxYear: int(d.taxYear, `otto.discrepancies[${i}].taxYear`),
      beneficiariesChoices: int(d.beneficiariesChoices, `otto.discrepancies[${i}].beneficiariesChoices`),
      contributorsValidChoices: int(d.contributorsValidChoices, `otto.discrepancies[${i}].contributorsValidChoices`),
      note: text(d.note, `otto.discrepancies[${i}].note`),
    };
  });
  const ottoYears = list(otto.years, "otto.years").map((item, i) => assertOttoYear(item, `otto.years[${i}]`, discrepancies));
  ottoYears.forEach((year, i) => {
    if (i > 0 && year.taxYear !== ottoYears[i - 1].taxYear + 1) fail("8 per mille: serie non consecutiva");
  });
  const dueYears = list(record(root.due, "due").years, "due.years").map((item, i) => assertDueYear(item, `due.years[${i}]`));
  const sources = list(root.sources, "sources").map((item, i) => {
    const s = record(item, `sources[${i}]`);
    return { id: text(s.id, `sources[${i}].id`), label: text(s.label, `sources[${i}].label`), owner: text(s.owner, `sources[${i}].owner`), url: https(s.url, `sources[${i}].url`), license: text(s.license, `sources[${i}].license`) };
  });
  return {
    version: text(root.version, "version"),
    observedAt: text(root.observedAt, "observedAt"),
    license: { id: "CC-BY-3.0-IT", url: https(license.url, "license.url"), attribution: text(license.attribution, "license.attribution") },
    otto: { years: ottoYears, notes: (Array.isArray(otto.notes) ? otto.notes : []).map((n, i) => text(n, `otto.notes[${i}]`)), discrepancies },
    due: { years: dueYears },
    sources,
  };
}

// ── Views ─────────────────────────────────────────────────────────────────

export type OttoViewRow = {
  id: string;
  name: string;
  group: OttoGroup;
  choices: number | null;
  shareOfChoices: number | null;
  amount: number | null;
  shareOfAmount: number | null;
  expressedAmount: number | null;
  nonExpressedAmount: number | null;
  /** Amount of the CEI balance for a past year, already inside `amount`. */
  adjustment: number | null;
};

/**
 * One row per beneficiary: the CEI advance and its balance for the third year
 * before are summed (the balance carries no choices). The State's quotas are
 * kept apart: they split the State's choices, they are not extra beneficiaries.
 */
export function ottoBreakdown(year: OttoYear) {
  const choicesTotal = sum(year.rows.filter((r) => r.group !== "stato-quota").map((r) => r.choices));
  const share = (value: number | null, total: number | null) => (value === null || !total ? null : (value / total) * 100);
  const merged: OttoViewRow[] = [];
  for (const r of year.rows) {
    if (r.group === "stato-quota") continue;
    if (r.id === "cei-conguaglio") continue;
    const adjustment = r.id === "cei-anticipo" ? (year.rows.find((x) => x.id === "cei-conguaglio")?.amount ?? null) : null;
    const amount = r.amount === null ? null : r.amount + (adjustment ?? 0);
    merged.push({
      id: r.id === "cei-anticipo" ? "cei" : r.id,
      name: r.id === "cei-anticipo" ? "Chiesa Cattolica (CEI)" : r.name,
      group: r.group,
      choices: r.choices,
      shareOfChoices: share(r.choices, choicesTotal),
      amount,
      shareOfAmount: share(amount, year.amount),
      expressedAmount: r.expressedAmount,
      nonExpressedAmount: r.nonExpressedAmount,
      adjustment,
    });
  }
  merged.sort((a, b) => (b.amount ?? -1) - (a.amount ?? -1) || (b.choices ?? 0) - (a.choices ?? 0) || a.name.localeCompare(b.name, "it"));
  const quotas = year.rows
    .filter((r) => r.group === "stato-quota")
    .map((r) => ({ id: r.id, name: r.name.replace(/^Stato - /u, ""), choices: r.choices, shareOfChoices: share(r.choices, choicesTotal) }))
    .sort((a, b) => (b.choices ?? 0) - (a.choices ?? 0));
  return { rows: merged, quotas, participation: (year.validChoices / year.contributors) * 100, choicesTotal };
}

export function dueBreakdown(year: DueYear) {
  return {
    parties: year.parties.map((p) => ({ ...p, shareOfChoices: (p.choices / year.total.choices) * 100, shareOfAmount: (p.amount / year.total.amount) * 100 })),
    participation: (year.total.choices / year.contributors) * 100,
  };
}
