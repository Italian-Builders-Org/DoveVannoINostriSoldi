import type { BdapDataset, SpendingAggregate, StateSpendingSnapshot } from "@/lib/bdap-payments";

/**
 * Verified copy of the /stato views, read only when OpenBDAP is unreachable.
 * The views are the output of getStateSpendingSnapshot on live OpenBDAP data
 * (scripts/etl/openbdap_state_payments_snapshot.mjs), so the dashboard renders
 * the same shape it renders live. The contract is fail-closed: a view whose
 * totals do not reconcile, whose sources are not OpenBDAP, or whose key does
 * not match its period is never shown.
 */
export type StateSpendingSnapshotArtifact = {
  schemaVersion: 1;
  acquiredAt: string;
  source: { owner: string; platform: string; host: string };
  views: Record<string, StateSpendingSnapshot>;
  sourceFiles: { url: string; sha256: string; bytes: number }[];
};

const OPENBDAP_HOST = "bdap-opendata.rgs.mef.gov.it";
// Each aggregate is a float sum of OpenBDAP euro amounts with two decimals:
// rounding stays far below one cent, a real mismatch is at least a cent.
const RECONCILIATION_TOLERANCE_EURO = 0.01;

/** Key of a /stato view: the latest release or the consuntivo of a year. */
export function stateSnapshotViewKey(selection: { year?: number }): string {
  return selection.year === undefined ? "ultimo" : `anno:${selection.year}`;
}

function fail(message: string): never {
  throw new Error(`Snapshot spese dello Stato: ${message}`);
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${label} non valido`);
  return value as Record<string, unknown>;
}

function isoTimestamp(value: unknown, label: string): number {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value)) || new Date(value).toISOString() !== value) {
    fail(`data ${label} non valida`);
  }
  return Date.parse(value);
}

function openBdapUrl(value: unknown): boolean {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === OPENBDAP_HOST;
  } catch {
    return false;
  }
}

function aggregates(value: unknown, label: string): SpendingAggregate[] {
  if (!Array.isArray(value)) fail(`${label} non valido`);
  for (const item of value) {
    const row = record(item, label);
    if (typeof row.label !== "string" || !row.label.trim()) fail(`${label}: etichetta mancante`);
    if (typeof row.value !== "number" || !Number.isFinite(row.value)) fail(`${label}: importo non valido`);
    if (row.code !== null && typeof row.code !== "string") fail(`${label}: codice non valido`);
  }
  return value as SpendingAggregate[];
}

function total(rows: SpendingAggregate[]): number {
  return rows.reduce((sum, row) => sum + row.value, 0);
}

function reconciles(left: number, right: number): boolean {
  return Math.abs(left - right) <= RECONCILIATION_TOLERANCE_EURO;
}

function dataset(value: unknown, label: string, year: number): BdapDataset {
  const row = record(value, `fonte ${label}`);
  if (!openBdapUrl(row.csvUrl) || !openBdapUrl(row.apiUrl)) fail(`fonte ${label} esterna a OpenBDAP`);
  if (row.referenceYear !== year) fail(`fonte ${label} di un periodo diverso`);
  return row as unknown as BdapDataset;
}

function assertView(key: string, value: unknown, acquiredAt: number): StateSpendingSnapshot {
  const view = record(value, `vista ${key}`);
  const period = record(view.period, "periodo");
  const year = period.year;
  if (!Number.isSafeInteger(year) || (year as number) < 2000) fail(`periodo della vista ${key} non valido`);
  const consuntivo = period.releaseKind === "consuntivo";
  if (consuntivo ? period.month !== null : !(Number.isSafeInteger(period.month) && (period.month as number) >= 1 && (period.month as number) <= 12)) {
    fail(`periodo della vista ${key} non coerente con il rilascio`);
  }
  if (key !== "ultimo" && (key !== `anno:${year}` || !consuntivo)) fail(`periodo della vista ${key} diverso dalla chiave`);

  const missions = aggregates(view.missions, "missioni");
  const administrations = aggregates(view.administrations, "amministrazioni");
  const economic = aggregates(view.economicCategories, "categorie economiche");
  const methods = aggregates(view.paymentMethods, "modalità di pagamento");
  if (missions.length === 0) fail(`vista ${key} senza missioni`);
  if (typeof view.totalPaid !== "number" || !(view.totalPaid > 0)) fail(`totale della vista ${key} non valido`);
  const totalPaid = view.totalPaid;
  if (!reconciles(total(missions), totalPaid)) fail(`missioni non riconciliate con il totale (${key})`);
  if (methods.length > 0 && !reconciles(total(methods), totalPaid)) fail(`modalità di pagamento non riconciliate (${key})`);

  const counts = record(view.counts, "conteggi");
  if (counts.missions !== missions.length || counts.administrations !== administrations.length || counts.economicCategories !== economic.length) {
    fail(`conteggi non riconciliati (${key})`);
  }
  const availability = record(view.availability, "disponibilità");
  if (availability.missions !== "available") fail(`disponibilità non valida (${key})`);
  if ((availability.administrations === "available") !== (administrations.length > 0)) fail(`amministrazioni non riconciliate (${key})`);
  if ((availability.economicCategories === "available") !== (economic.length > 0)) fail(`categorie economiche non riconciliate (${key})`);

  const consistency = record(view.consistency, "coerenza");
  if (consistency.missionTotal !== totalPaid) fail(`totale missioni non riconciliato (${key})`);
  if (administrations.length > 0 && !(typeof consistency.administrationTotal === "number" && reconciles(total(administrations), consistency.administrationTotal))) {
    fail(`totale amministrazioni non riconciliato (${key})`);
  }
  if (economic.length > 0 && !(typeof consistency.economicTotal === "number" && reconciles(total(economic), consistency.economicTotal))) {
    fail(`totale categorie economiche non riconciliato (${key})`);
  }

  const sources = record(view.sources, "fonti");
  dataset(sources.mission, "missione", year as number);
  for (const name of ["missionAdministration", "administrationEconomic"] as const) {
    if (sources[name] !== null) dataset(sources[name], name, year as number);
  }
  if (!Array.isArray(view.warnings) || view.warnings.some((item) => typeof item !== "string")) fail(`avvisi non validi (${key})`);
  if (isoTimestamp(view.observedAt, `osservazione ${key}`) > acquiredAt) fail(`data di osservazione successiva all'acquisizione (${key})`);
  return view as unknown as StateSpendingSnapshot;
}

export function assertStateSpendingSnapshotArtifact(value: unknown): StateSpendingSnapshotArtifact {
  const artifact = record(value, "artefatto");
  if (artifact.schemaVersion !== 1) fail("versione non valida");
  const acquiredAt = isoTimestamp(artifact.acquiredAt, "acquisizione");
  const source = record(artifact.source, "fonte");
  if (source.owner !== "Ragioneria Generale dello Stato" || source.platform !== "OpenBDAP" || source.host !== OPENBDAP_HOST) {
    fail("fonte inattesa");
  }
  if (!Array.isArray(artifact.sourceFiles) || artifact.sourceFiles.length === 0) fail("file sorgente mancanti");
  for (const item of artifact.sourceFiles) {
    const file = record(item, "file sorgente");
    if (!openBdapUrl(file.url) || typeof file.sha256 !== "string" || !/^[0-9a-f]{64}$/u.test(file.sha256) ||
      !Number.isSafeInteger(file.bytes) || (file.bytes as number) <= 0) {
      fail("file sorgente non valido");
    }
  }
  const views = record(artifact.views, "viste");
  const keys = Object.keys(views);
  if (keys.length === 0) fail("nessuna vista");
  for (const key of keys) {
    if (key !== "ultimo" && !/^anno:\d{4}$/u.test(key)) fail(`chiave di vista ${key} non valida`);
    assertView(key, views[key], acquiredAt);
  }
  return artifact as unknown as StateSpendingSnapshotArtifact;
}
