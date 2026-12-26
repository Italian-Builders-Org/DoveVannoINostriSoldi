import { join } from "node:path";
import {
  basisPointsToEuroPerHundred,
  parsePublicDebtSnapshot,
  shareBasisPoints,
  type PublicDebtSnapshot,
} from "@/lib/data/public-debt-contract";
import { readJsonSnapshot } from "@/lib/data/read-json-snapshot";

const DAY = 86_400_000;
const SNAPSHOT_PATH = join(process.cwd(), "src/data/generated/public-debt.json");
let cachedSnapshot: PublicDebtSnapshot | undefined;

export class PublicDebtContractError extends Error {
  constructor(cause: unknown) {
    super("Lo snapshot del debito pubblico non supera il contratto dati", { cause });
    this.name = "PublicDebtContractError";
  }
}

export function getPublicDebtSnapshot(): PublicDebtSnapshot {
  if (cachedSnapshot) return cachedSnapshot;
  try {
    cachedSnapshot = parsePublicDebtSnapshot(readJsonSnapshot(SNAPSHOT_PATH, 256 * 1024));
    return cachedSnapshot;
  } catch (error) {
    throw new PublicDebtContractError(error);
  }
}

function freshness(referenceDate: string, staleDays: number, now: Date) {
  const ageDays = Math.floor((now.getTime() - Date.parse(`${referenceDate}T00:00:00Z`)) / DAY);
  return { state: ageDays > staleDays ? "stale" as const : "fresh" as const, ageDays, staleAfterDays: staleDays };
}

let cachedViewDay: number | null = null;
let cachedView: ReturnType<typeof computePublicDebtView> | null = null;

function computePublicDebtView(now: Date) {
  const snapshot = getPublicDebtSnapshot();
  const annualEnd = `${snapshot.annualInterest.referenceYear}-12-31`;
  const instrumentShares = {
    currencyAndDepositsBasisPoints: shareBasisPoints(snapshot.stock.instruments.currencyAndDepositsCents, snapshot.stock.totalCents),
    securitiesBasisPoints: shareBasisPoints(snapshot.stock.instruments.securitiesCents, snapshot.stock.totalCents),
    loansAndOtherLiabilitiesBasisPoints: shareBasisPoints(snapshot.stock.instruments.loansAndOtherLiabilitiesCents, snapshot.stock.totalCents),
  };
  const maturityShares = {
    upToOneYearBasisPoints: shareBasisPoints(snapshot.residualMaturity.upToOneYearCents, snapshot.residualMaturity.totalCents),
    oneToFiveYearsBasisPoints: shareBasisPoints(snapshot.residualMaturity.oneToFiveYearsCents, snapshot.residualMaturity.totalCents),
    overFiveYearsBasisPoints: shareBasisPoints(snapshot.residualMaturity.overFiveYearsCents, snapshot.residualMaturity.totalCents),
  };
  return {
    ok: true as const,
    sources: {
      bancaditalia: {
        owner: snapshot.sources.bancaditalia.owner,
        title: snapshot.sources.bancaditalia.title,
        cadence: snapshot.sources.bancaditalia.cadence,
        landingUrl: snapshot.sources.bancaditalia.landingUrl,
        bdsUrl: snapshot.sources.bancaditalia.bdsUrl,
        termsUrl: snapshot.sources.bancaditalia.termsUrl,
        licenseUrl: snapshot.sources.bancaditalia.termsUrl,
        attribution: "Banca d'Italia, Finanza pubblica: fabbisogno e debito. Serie selezionate adattate da DoveVannoINostriSoldi secondo le condizioni della fonte.",
        retrievedAt: snapshot.sources.bancaditalia.retrievedAt,
        accessedAt: snapshot.sources.bancaditalia.retrievedAt,
      },
      eurostat: {
        owner: snapshot.sources.eurostat.owner,
        title: snapshot.sources.eurostat.title,
        cadence: snapshot.sources.eurostat.cadence,
        datasetUrl: snapshot.sources.eurostat.datasetUrl,
        termsUrl: snapshot.sources.eurostat.termsUrl,
        licenseUrl: snapshot.sources.eurostat.termsUrl,
        attribution: "Eurostat, Government revenue, expenditure and main aggregates. Dati adattati da DoveVannoINostriSoldi.",
        retrievedAt: snapshot.sources.eurostat.retrievedAt,
        accessedAt: snapshot.sources.eurostat.retrievedAt,
        upstreamUpdatedAt: snapshot.sources.eurostat.upstreamUpdatedAt,
      },
    },
    measurement: {
      storedUnit: "centesimi di euro interi" as const,
      bancaditaliaSourceUnit: "milioni di euro" as const,
      eurostatSourceUnit: "milioni di euro" as const,
      transformation: "I valori pubblicati in milioni di euro sono convertiti aritmeticamente in centesimi interi; la conversione non aggiunge precisione alla misura originaria.",
      precisionNote: "Gli importi in euro esposti sono equivalenti convertiti, non misure osservate con precisione al centesimo.",
    },
    stock: { ...snapshot.stock, instrumentShares, freshness: freshness(snapshot.stock.referenceDate, 75, now) },
    change: snapshot.change,
    holders: snapshot.holders,
    residualMaturity: { ...snapshot.residualMaturity, shares: maturityShares },
    citizenImpact: {
      annualInterest: {
        ...snapshot.annualInterest,
        interestChangeCents: snapshot.annualInterest.interestExpenseCents - snapshot.annualInterest.previousInterestExpenseCents,
        interestShareChangeBasisPoints: snapshot.annualInterest.interestShareBasisPoints - snapshot.annualInterest.previousInterestShareBasisPoints,
        euroPerHundredEuro: basisPointsToEuroPerHundred(
          shareBasisPoints(
            snapshot.annualInterest.interestExpenseCents,
            snapshot.annualInterest.totalGovernmentExpenditureCents,
          ),
        ),
        freshness: freshness(annualEnd, 540, now),
      },
      refinancingExposure: {
        referenceDate: snapshot.residualMaturity.referenceDate,
        upToOneYearCents: snapshot.residualMaturity.upToOneYearCents,
        totalCents: snapshot.residualMaturity.totalCents,
        upToOneYearShareBasisPoints: maturityShares.upToOneYearBasisPoints,
        averageYears: snapshot.residualMaturity.averageYears,
      },
    },
    caveats: snapshot.caveats,
  };
}

export function getPublicDebtView(now = new Date()) {
  const day = Math.floor(now.getTime() / DAY);
  if (Number.isFinite(day) && cachedView !== null && cachedViewDay === day) {
    return cachedView;
  }
  const view = computePublicDebtView(now);
  if (Number.isFinite(day)) {
    cachedViewDay = day;
    cachedView = view;
  }
  return view;
}

export type PublicDebtView = ReturnType<typeof getPublicDebtView>;
