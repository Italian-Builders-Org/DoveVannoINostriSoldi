import type { BudgetLawMissionSeries } from "@/lib/bdap-legge-bilancio";
import { selectBudgetLawMission } from "@/lib/bdap-legge-bilancio";
import type { DatasetQuery } from "@/lib/mcp/catalog";

const TOP_MISSION_TREND_COUNT = 8;

function normalized(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("it-IT")
    .replace(/[\u2019’']/gu, " ")
    .replace(/[^\p{Letter}\p{Number}\s]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

/** Map informal themes in Italian questions to an exact OpenBDAP mission label. */
export function inferBudgetLawMission(prompt: string, missions: readonly string[]): string | undefined {
  const text = normalized(prompt);
  if (!text) return undefined;

  if (/\buniversit\w*\b/u.test(text) || /\b(atenei|ffo)\b/u.test(text)) {
    return missions.find((mission) => mission.startsWith("Istruzione universitaria"));
  }
  if (/\b(ricerca e innovazione|pnrr ricerca|prin)\b/u.test(text)) {
    return missions.find((mission) => mission === "Ricerca e innovazione");
  }

  const labelHits = missions
    .filter((mission) => text.includes(normalized(mission)))
    .sort((left, right) => right.length - left.length);
  if (labelHits.length === 1) return labelHits[0];

  const topicRules: readonly { pattern: RegExp; mission: string }[] = [
    { pattern: /\b(sanita|salute|ssn|servizio sanitario)\b/u, mission: "Tutela della salute" },
    { pattern: /\b(scuol|istruzione)\b/u, mission: "Istruzione scolastica" },
    { pattern: /\b(difesa|esercito|marina|aeronautica)\b/u, mission: "Difesa e sicurezza del territorio" },
    { pattern: /\b(giustizia|tribunal|magistrat)\b/u, mission: "Giustizia" },
    { pattern: /\b(pension|previden)\b/u, mission: "Politiche previdenziali" },
    { pattern: /\b(debito pubblico|interessi sul debito)\b/u, mission: "Debito pubblico" },
    { pattern: /\b(cultur|patrimonio|musei|bibliotec)\b/u, mission: "Tutela e valorizzazione dei beni e attivita' culturali e paesaggistici" },
    { pattern: /\b(sport|gioventu|giovani)\b/u, mission: "Giovani e sport" },
    { pattern: /\b(lavoro|occupazion|disoccup)\b/u, mission: "Politiche per il lavoro" },
    { pattern: /\b(ambiente|clima|biodivers)\b/u, mission: "Sviluppo sostenibile e tutela del territorio e dell'ambiente" },
    { pattern: /\b(infrastruttur|autostrad|ferrovie)\b/u, mission: "Infrastrutture pubbliche e logistica" },
    { pattern: /\b(trasporti|mobilita|treni)\b/u, mission: "Diritto alla mobilita' e sviluppo dei sistemi di trasporto" },
    { pattern: /\b(agricoltur|agroaliment|pesca)\b/u, mission: "Agricoltura, politiche agroalimentari e pesca" },
    { pattern: /\b(ordine pubblico|polizi|carabinier|sicurezza nazionale)\b/u, mission: "Ordine pubblico e sicurezza" },
    { pattern: /\b(regioni|autonomie territoriali)\b/u, mission: "Relazioni finanziarie con le autonomie territoriali" },
    { pattern: /\b(energia|gas|rinnovabil)\b/u, mission: "Energia e diversificazione delle fonti energetiche" },
    { pattern: /\b(immigrazion|migranti|accoglienza)\b/u, mission: "Immigrazione, accoglienza e garanzia dei diritti" },
    { pattern: /\b(turismo|visitatori)\b/u, mission: "Turismo" },
    { pattern: /\b(ricerca)\b/u, mission: "Ricerca e innovazione" },
  ];

  const topicHits = topicRules
    .filter((rule) => rule.pattern.test(text) && missions.includes(rule.mission))
    .map((rule) => rule.mission);
  if (topicHits.length === 1) return topicHits[0];
  return undefined;
}

function wantsMissionTrend(prompt: string): boolean {
  return /\b(serie|storico|storica|trend|andamento|evoluzion|cambiato|cambiata|variato|variata|nel tempo|nel quinquennio|ultimi anni)\b/iu.test(prompt);
}

function singleBudgetYearFromPrompt(prompt: string, years: readonly number[]): number | undefined {
  const mentioned = [...prompt.matchAll(/\b(20\d{2})\b/gu)].map((match) => Number(match[1]));
  const unique = [...new Set(mentioned)].filter((year) => years.includes(year));
  if (unique.length !== 1) return undefined;
  if (wantsMissionTrend(prompt)) return undefined;
  return unique[0];
}

function filterBudgetLawToYears(series: BudgetLawMissionSeries, keepYears: readonly number[]): BudgetLawMissionSeries {
  const years = [...keepYears];
  return {
    ...series,
    years,
    allocations: series.allocations.filter((row) => years.includes(row.year)),
    yearOverYearDeltas: series.yearOverYearDeltas.filter((row) => years.includes(row.fromYear) && years.includes(row.toYear)),
  };
}

function latestYearAllocations(series: BudgetLawMissionSeries) {
  const latestYear = series.years.at(-1);
  if (latestYear === undefined) return series.allocations;
  return series.allocations.filter((row) => row.year === latestYear);
}

function topMissionsByLatestYear(series: BudgetLawMissionSeries, count: number): string[] {
  const latestYear = series.years.at(-1);
  if (latestYear === undefined) return series.missions.slice(0, count);
  return [...latestYearAllocations(series)]
    .sort((left, right) => right.amountEur - left.amountEur)
    .slice(0, count)
    .map((row) => row.mission);
}

function slimBudgetLawDatasetField(series: BudgetLawMissionSeries): BudgetLawMissionSeries {
  const { dataset, ...rest } = series;
  return {
    ...rest,
    dataset: {
      packageId: dataset.packageId,
      title: dataset.title,
      resourceId: dataset.resourceId,
    },
  } as BudgetLawMissionSeries;
}

/** Narrow committed series before chat projection: mission from query or prompt, years from prompt. */
export function refineBudgetLawSeries(query: DatasetQuery, series: BudgetLawMissionSeries, prompt: string): BudgetLawMissionSeries {
  let refined = series;
  const mission = query.mission ?? inferBudgetLawMission(prompt, series.missions);
  if (mission) refined = selectBudgetLawMission(refined, mission);

  const singleYear = singleBudgetYearFromPrompt(prompt, refined.years);
  if (singleYear !== undefined) refined = filterBudgetLawToYears(refined, [singleYear]);

  return refined;
}

/** Bound multi-mission payloads while preserving accounting semantics on the retained rows. */
export function projectBudgetLawEvidence(
  query: DatasetQuery,
  series: BudgetLawMissionSeries,
  prompt: string,
): unknown {
  let refined = refineBudgetLawSeries(query, series, prompt);
  refined = slimBudgetLawDatasetField(refined);

  if (refined.missions.length === 1) {
    return {
      ...refined,
      chatProjection: {
        monetaryUnit: "EUR",
        measure: "Stanziamento di competenza CP A1 (euro correnti, non pagamenti di cassa).",
        caveat: "Serve una missione per volta: Ricerca e innovazione e Istruzione universitaria sono distinte dall'istruzione scolastica.",
      },
    };
  }

  const latestYear = refined.years.at(-1);
  if (latestYear === undefined) return refined;

  if (wantsMissionTrend(prompt)) {
    const missions = topMissionsByLatestYear(refined, TOP_MISSION_TREND_COUNT);
    return {
      ...refined,
      missions,
      allocations: refined.allocations.filter((row) => missions.includes(row.mission)),
      yearOverYearDeltas: refined.yearOverYearDeltas.filter((row) => missions.includes(row.mission)),
      chatProjection: {
        monetaryUnit: "EUR",
        mode: "top_mission_trends",
        missionsShown: missions.length,
        missionsTotal: series.missions.length,
        caveat: `Panoramica compatta: solo le ${missions.length} missioni con stanziamento più alto nell'ultimo anno disponibile (${latestYear}); le altre missioni sono omesse.`,
      },
    };
  }

  const latestAllocations = latestYearAllocations(refined);
  return {
    ...refined,
    years: [latestYear],
    allocations: latestAllocations,
    yearOverYearDeltas: refined.yearOverYearDeltas.filter((row) => row.toYear === latestYear),
    chatProjection: {
      monetaryUnit: "EUR",
      mode: "latest_year_all_missions",
      missionsTotal: series.missions.length,
      caveat: `Panoramica compatta: stanziamenti CP A1 solo per l'anno ${latestYear}; la serie storica completa è omessa.`,
    },
  };
}