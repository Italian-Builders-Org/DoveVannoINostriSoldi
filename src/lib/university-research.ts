import {
  getCommittedBudgetLawMissionSeries,
  selectBudgetLawMission,
} from "@/lib/bdap-legge-bilancio";

// RGS mission taxonomy. The committed AMPMA aggregate uses the exact labels,
// not codes; keep this mapping explicit instead of matching words or ministries.
export const UNIVERSITY_RESEARCH_MISSIONS = [
  {
    code: "023",
    label: "Istruzione universitaria e formazione post-universitaria",
    title: "Università",
    note: "Atenei, borse e servizi per chi studia, accademie e conservatori.",
  },
  {
    code: "017",
    label: "Ricerca e innovazione",
    title: "Ricerca",
    note: "Comprende anche enti di ricerca e attività non universitari.",
  },
] as const;

// Services read next to the two missions: labels as published, names as people call them.
const COMPARED_MISSIONS = [
  ["Istruzione scolastica", "Scuola"],
  ["Difesa e sicurezza del territorio", "Difesa"],
  ["Ordine pubblico e sicurezza", "Polizia e sicurezza"],
  ["Giustizia", "Giustizia"],
  [UNIVERSITY_RESEARCH_MISSIONS[0].label, UNIVERSITY_RESEARCH_MISSIONS[0].title],
  [UNIVERSITY_RESEARCH_MISSIONS[1].label, UNIVERSITY_RESEARCH_MISSIONS[1].title],
  ["Tutela e valorizzazione dei beni e attivita' culturali e paesaggistici", "Cultura"],
  ["Sviluppo sostenibile e tutela del territorio e dell'ambiente", "Ambiente"],
] as const;

export function getUniversityResearchView() {
  const series = getCommittedBudgetLawMissionSeries(10);
  const lastYear = series.years.at(-1)!;
  return {
    comparison: COMPARED_MISSIONS.map(([label, name]) => ({
      label,
      name,
      amountEur: selectBudgetLawMission(series, label).allocations.find((point) => point.year === lastYear)!.amountEur,
    })).toSorted((a, b) => b.amountEur - a.amountEur),
    years: series.years,
    dataset: series.dataset,
    observedAt: series.observedAt,
    missions: UNIVERSITY_RESEARCH_MISSIONS.map((mission) => ({
      ...mission,
      allocations: selectBudgetLawMission(series, mission.label).allocations.toSorted((a, b) => a.year - b.year),
    })),
  };
}
