/**
 * Contract of the SIOPE regional payment centres of the health service
 * (scripts/etl/siope_ssn_centrali.py).
 *
 * In Lazio LAZIOcrea pays most suppliers of each ASL from a SIOPE entity of
 * its own; in Campania SO.RE.SA. pays the health authorities, salaries
 * included, from one regional management that SIOPE does not split. The reader
 * recomputes every total from the monthly rows and the yearly reconciliation
 * from the centres, and refuses a payload where they differ. A year without
 * movements stays null, never zero. Pooled management is never assigned to
 * one ASL.
 */

export type CentralYear = { year: number; amountCents: number | null; monthsObserved: number[]; monthly: { month: number; amountCents: number }[] };
export type CentralRole = "attributed" | "pooled" | "excluded";
export type Central = {
  centralCode: string;
  centralName: string;
  payerTaxCode: string;
  role: CentralRole;
  codiceIpa: string | null;
  appliesTo: string[];
  region: string | null;
  basis: string;
  years: CentralYear[];
};
export type SsnCentraliSnapshot = {
  schemaVersion: 1;
  datasetId: "siope-ssn-centrali";
  version: string;
  observedAt: string;
  unit: "EUR-cent";
  sources: Record<string, { url: string; sha256: string; bytes: number; lastModified: string }>;
  centrals: Central[];
  reconciliation: Record<string, { allCents: number; attributedCents: number; pooledCents: number; excludedCents: number }>;
};

function fail(message: string): never {
  throw new Error(`centrali pagamenti SSN: ${message}`);
}
const cents = (value: unknown, label: string): number => (Number.isSafeInteger(value) ? (value as number) : fail(`${label} non è un intero in centesimi`));

export function assertSsnCentraliSnapshot(value: unknown): SsnCentraliSnapshot {
  const data = (value && typeof value === "object" ? value : {}) as SsnCentraliSnapshot;
  if (data.schemaVersion !== 1 || data.datasetId !== "siope-ssn-centrali" || data.unit !== "EUR-cent") fail("dataset o schema non riconosciuto");
  if (!Array.isArray(data.centrals) || data.centrals.length === 0) fail("nessuna centrale");
  for (const source of Object.values(data.sources ?? {})) if (!source.url.startsWith("https://www.siope.it/")) fail("fonte non SIOPE");
  const seen = new Set<string>();
  const totals = new Map<number, { attributedCents: number; pooledCents: number; excludedCents: number }>();
  for (const central of data.centrals) {
    if (seen.has(central.centralCode)) fail(`${central.centralCode} ripetuta`);
    seen.add(central.centralCode);
    if (!["attributed", "pooled", "excluded"].includes(central.role)) fail(`${central.centralCode}: ruolo non ammesso`);
    if (central.role === "attributed" && !central.codiceIpa) fail(`${central.centralCode}: attribuzione senza Codice IPA`);
    if (central.role === "pooled" && central.appliesTo.length === 0) fail(`${central.centralCode}: gestione unica senza aziende`);
    for (const year of central.years) {
      const monthly = year.monthly.reduce((sum, point) => sum + cents(point.amountCents, `${central.centralCode} ${year.year}`), 0);
      if (year.monthly.map((point) => point.month).join() !== year.monthsObserved.join()) fail(`${central.centralCode} ${year.year}: mesi divergenti`);
      // No observed month means no movement: null, never a zero total.
      if (year.amountCents === null ? year.monthly.length > 0 : year.monthly.length === 0 || cents(year.amountCents, central.centralCode) !== monthly) fail(`${central.centralCode} ${year.year}: totale non ricostruito dai mesi`);
      const bucket = totals.get(year.year) ?? { attributedCents: 0, pooledCents: 0, excludedCents: 0 };
      bucket[`${central.role}Cents`] += year.amountCents ?? 0;
      totals.set(year.year, bucket);
    }
  }
  for (const [year, bucket] of totals) {
    const published = data.reconciliation?.[String(year)];
    if (!published || published.attributedCents !== bucket.attributedCents || published.pooledCents !== bucket.pooledCents || published.excludedCents !== bucket.excludedCents ||
      published.allCents !== bucket.attributedCents + bucket.pooledCents + bucket.excludedCents) fail(`${year}: riconciliazione non coerente`);
  }
  return data;
}

export type AslCentralYear = {
  year: number;
  /** Paid by the regional centre on behalf of this ASL; null when the centre has no movements that year. */
  attributed: { amountCents: number | null; monthsObserved: number[]; centrals: { code: string; name: string; basis: string }[] } | null;
  /** Regional management that also pays for this ASL but is not split by authority. */
  pooled: { code: string; name: string; region: string | null; note: string; amountCents: number | null }[];
};

/** What regional centres paid for one ASL in one year; null when no centre concerns it. */
export function centralPaymentsForAsl(snapshot: SsnCentraliSnapshot, codiceIpa: string, year: number): AslCentralYear | null {
  const own = snapshot.centrals.filter((central) => central.role === "attributed" && central.codiceIpa === codiceIpa);
  const pooledCentrals = snapshot.centrals.filter((central) => central.role === "pooled" && central.appliesTo.includes(codiceIpa));
  if (own.length === 0 && pooledCentrals.length === 0) return null;
  const at = (central: Central) => central.years.find((item) => item.year === year);
  const ownYears = own.map((central) => at(central)).filter((item): item is CentralYear => item !== undefined && item.amountCents !== null);
  const attributed = own.length === 0 ? null : {
    amountCents: ownYears.length === 0 ? null : ownYears.reduce((sum, item) => sum + (item.amountCents ?? 0), 0),
    monthsObserved: [...new Set(ownYears.flatMap((item) => item.monthsObserved))].sort((a, b) => a - b),
    centrals: own.filter((central) => at(central)?.amountCents !== null && at(central) !== undefined).map((central) => ({ code: central.centralCode, name: central.centralName, basis: central.basis })),
  };
  const pooled = pooledCentrals
    .map((central) => ({ code: central.centralCode, name: central.centralName, region: central.region, note: central.basis, amountCents: at(central)?.amountCents ?? null }))
    .filter((item) => item.amountCents !== null);
  if (attributed?.amountCents == null && pooled.length === 0) return null;
  return { year, attributed, pooled };
}

/** The ASL total and the centre's payments are summed only for closed years, read from releases that both cover the whole year. */
export function isClosedYear(snapshot: SsnCentraliSnapshot, year: number): boolean {
  return year < Number(snapshot.observedAt.slice(0, 4));
}

export type AslCentralSummary = {
  attributedCents: number | null;
  attributedMonths: number[];
  payer: string | null;
  /** ASL own payments plus the centre's, only for closed years with both amounts. */
  knownTotalCents: number | null;
  pooled: { name: string; region: string | null; amountCents: number | null; note: string }[];
};

/** Adds to one ASL year what the regional centres paid; null when no centre concerns it. */
export function aslCentralSummary(snapshot: SsnCentraliSnapshot, codiceIpa: string, year: number, ownCents: number | null): AslCentralSummary | null {
  const found = centralPaymentsForAsl(snapshot, codiceIpa, year);
  if (!found) return null;
  const attributedCents = found.attributed?.amountCents ?? null;
  return {
    attributedCents,
    attributedMonths: found.attributed?.monthsObserved ?? [],
    payer: found.attributed?.centrals[0]?.name ?? null,
    knownTotalCents: isClosedYear(snapshot, year) && ownCents !== null && attributedCents !== null ? ownCents + attributedCents : null,
    pooled: found.pooled.map(({ name, region, amountCents, note }) => ({ name, region, amountCents, note })),
  };
}

export const CENTRAL_PAYMENTS_CAVEAT = "centralPayments: pagamenti della centrale regionale per conto dell'ASL (attributedCents), registrata in SIOPE come ente separato e non compresa in amountCents. knownTotalCents è la somma dei due per gli anni chiusi; nell'anno in corso non si sommano. pooled è una gestione unica regionale non ripartita per ASL: non attribuirla a questa ASL e non sommarla.";

/** Chat evidence: each ASL year gains what the regional centres paid for it. */
export function withAslCentralPayments<T extends { codiceIpa: string; year: number | null; status: string; amountCents: number | null }>(
  totals: { entities: readonly T[]; caveat: string },
  snapshot: SsnCentraliSnapshot,
) {
  const entities = totals.entities.map((entity) => {
    const centralPayments = entity.year === null ? null : aslCentralSummary(snapshot, entity.codiceIpa, entity.year, entity.status === "available" ? entity.amountCents : null);
    return centralPayments ? { ...entity, centralPayments } : entity;
  });
  const touched = entities.some((entity) => "centralPayments" in entity);
  return { ...totals, entities, caveat: touched ? `${totals.caveat} ${CENTRAL_PAYMENTS_CAVEAT}` : totals.caveat };
}
