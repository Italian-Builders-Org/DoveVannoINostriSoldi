/** CSV pubblicati dalla dashboard GPLv3, aggiornati quotidianamente. */
export const TRAINSTATS_DASHBOARD_DATA_BASE =
  "https://drelegantia.github.io/trainstats-dashboard/data";

export const TRAINSTATS_SOURCE_URL = "https://trainstats.altervista.org/";

export const TRAINSTATS_DASHBOARD_REPO =
  "https://github.com/DrElegantia/trainstats-dashboard";

/** Sotto questa soglia le percentuali per stazione vanno lette con cautela (metodologia TrainStats). */
export const TRAINSTATS_MIN_MEASURED_RUNS = 30;

export const TRAINSTATS_CATEGORY_LABELS: Readonly<Record<string, string>> = {
  DIR: "DIR – Diretto",
  EC: "EC – EuroCity",
  ECFR: "ECFR – EuroCity FrecciaRossa",
  EN: "EN – EuroNight",
  EXP: "EXP – Espresso",
  FA: "FA – Freccia Argento",
  FB: "FB – Freccia Bianca",
  FR: "FR – Freccia Rossa",
  IC: "IC – InterCity",
  ICN: "ICN – InterCity Notte",
  IR: "IR – InterRegionale",
  MET: "MET – Metropolitano",
  NCL: "NCL – Notte cuccette",
  REG: "REG – Regionale",
};

export function trainstatsCategoryLabel(code: string | null | undefined): string {
  const key = String(code ?? "").trim();
  if (!key) return "Tutte le categorie";
  return TRAINSTATS_CATEGORY_LABELS[key] ?? key;
}