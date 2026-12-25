import type {
  ConsuntivoBdapDataset,
  SpendingAggregate,
  StateAdministrationSpending,
  StateSpendingSnapshot,
} from "@/lib/bdap-payments";
import { administrationCodeKey, getStateAdministrationIdentity } from "@/lib/data/state-administration-identities";

/**
 * Annual State payments by administration and mission, summed from the chapters
 * of the RGS account (scripts/etl/rgs_state_payments_annual.mjs). They measure
 * the same thing as the live payments series (cash: current year plus
 * residuals) and match its total to the cent, but have no economic category
 * nor payment channel: those stay unavailable, never zero.
 */
export type StateAnnualAccount = {
  schemaVersion: 1;
  year: number;
  releaseKind: "consuntivo";
  valueEncoding: "integer_cents";
  source: { owner: string; productCode: string; landingUrl: string; csvUrl: string; updatedAt: string; acquiredAt: string };
  totalPaidCents: number;
  administrations: { code: string; label: string; paidCents: number; missions: { code: string; label: string; paidCents: number }[] }[];
};

const PRODUCT_CODE = "2025_RND_SPE_ELB_CAP_001";
const OPENBDAP_ORIGIN = "https://bdap-opendata.rgs.mef.gov.it/";
const ADMINISTRATIONS = 15;

function invariant(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Consuntivo dello Stato non valido: ${message}`);
}

const cents = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const total = (rows: { paidCents: number }[]) => rows.reduce((sum, row) => sum + row.paidCents, 0);
const unique = (rows: { code: string; label: string }[]) =>
  rows.every((row) => /^[1-9]\d*$/u.test(row.code) && row.label.trim()) && new Set(rows.map((row) => row.code)).size === rows.length;

export function assertStateAnnualAccount(value: unknown): StateAnnualAccount {
  const account = value as StateAnnualAccount;
  invariant(
    account?.schemaVersion === 1 && account.year === 2025 && account.releaseKind === "consuntivo" && account.valueEncoding === "integer_cents",
    "versione, periodo o unità inattesi",
  );
  invariant(
    account.source?.productCode === PRODUCT_CODE &&
      account.source.csvUrl?.startsWith(OPENBDAP_ORIGIN) && account.source.landingUrl?.startsWith(OPENBDAP_ORIGIN) &&
      !Number.isNaN(Date.parse(account.source.acquiredAt)),
    "fonte inattesa",
  );
  invariant(account.administrations?.length === ADMINISTRATIONS && unique(account.administrations), "amministrazioni inattese");
  for (const item of account.administrations) {
    invariant(item.missions.length > 0 && unique(item.missions) && item.missions.every((row) => cents(row.paidCents)), `missioni di ${item.label}`);
    invariant(total(item.missions) === item.paidCents, `totale di ${item.label} non riconciliato`);
  }
  invariant(cents(account.totalPaidCents) && total(account.administrations) === account.totalPaidCents, "totale non riconciliato");
  return account;
}

/** True when a view comes from the stored account instead of the payments series. */
export function isStateAnnualAccount(dataset: { productCode: string } | null): boolean {
  return dataset?.productCode === PRODUCT_CODE;
}

const euro = ({ code, label, paidCents }: { code: string; label: string; paidCents: number }): SpendingAggregate => ({ code, label, value: paidCents / 100 });
const byValue = (left: SpendingAggregate, right: SpendingAggregate) => right.value - left.value;

const period = ({ year }: StateAnnualAccount): StateSpendingSnapshot["period"] => ({
  year,
  month: null,
  monthName: "CONSUNTIVO",
  label: `CONSUNTIVO ${year}`,
  releaseKind: "consuntivo",
});

function dataset({ year, source }: StateAnnualAccount, dimension: ConsuntivoBdapDataset["dimension"]): ConsuntivoBdapDataset {
  const name = `${year}-rendiconto-pubblicato-elaborabile-spese-capitolo`;
  return {
    dimension,
    productCode: source.productCode,
    packageId: name,
    name,
    title: `${year} - Rendiconto Pubblicato Elaborabile Spese Capitolo`,
    notes: "Pagato CS: pagamenti in conto competenza più pagamenti in conto residui.",
    referenceYear: year,
    referenceMonth: null,
    releaseKind: "consuntivo",
    metadataModified: source.updatedAt,
    csvUrl: source.csvUrl,
    apiUrl: source.landingUrl,
  };
}

const warnings = ({ year }: StateAnnualAccount) => [
  `OpenBDAP non risponde: i valori vengono dal consuntivo ${year} per capitolo, già acquisito. Non è l'ultimo rilascio mensile.`,
  "Categorie economiche e canali di pagamento non sono disponibili in questa copia.",
];

export function stateSnapshotFromAccount(account: StateAnnualAccount): StateSpendingSnapshot {
  const missions = new Map<string, { code: string; label: string; paidCents: number }>();
  for (const mission of account.administrations.flatMap((item) => item.missions)) {
    const previous = missions.get(mission.code);
    missions.set(mission.code, { ...mission, paidCents: (previous?.paidCents ?? 0) + mission.paidCents });
  }
  const totalPaid = account.totalPaidCents / 100;
  return {
    period: period(account),
    totalPaid,
    counts: { missions: missions.size, administrations: account.administrations.length, economicCategories: 0 },
    missions: [...missions.values()].map(euro).sort(byValue),
    administrations: account.administrations
      .map((item) => ({ ...euro(item), identity: getStateAdministrationIdentity(item.code, item.label) }))
      .sort(byValue),
    economicCategories: [],
    paymentMethods: [],
    availability: { missions: "available", administrations: "available", economicCategories: "unavailable" },
    warnings: warnings(account),
    consistency: {
      missionTotal: totalPaid,
      administrationTotal: totalPaid,
      economicTotal: null,
      administrationDifferencePct: 0,
      economicDifferencePct: null,
    },
    sources: {
      mission: dataset(account, "mission"),
      missionAdministration: dataset(account, "missionAdministration"),
      administrationEconomic: null,
    },
    observedAt: account.source.acquiredAt,
  };
}

export function stateAdministrationFromAccount(account: StateAnnualAccount, code: string): StateAdministrationSpending | null {
  const item = account.administrations.find((row) => row.code === administrationCodeKey(code));
  if (!item) return null;
  const totalPaid = item.paidCents / 100;
  return {
    period: period(account),
    administration: { code: item.code, name: item.label, totalPaid, identity: getStateAdministrationIdentity(item.code, item.label) },
    counts: { missions: item.missions.length, economicCategories: 0, economicDetails: 0 },
    missions: item.missions.map(euro).sort(byValue),
    economicCategories: [],
    economicDetails: [],
    paymentMethods: [],
    availability: { missions: "available", economicBreakdown: "unavailable" },
    warnings: warnings(account),
    consistency: { missionTotal: totalPaid, economicTotal: null, economicDifferencePct: null },
    sources: { missionAdministration: dataset(account, "missionAdministration"), administrationEconomic: null },
    observedAt: account.source.acquiredAt,
  };
}
