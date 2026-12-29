import "server-only";

import { getCommittedBudgetLawMissionSeries, selectBudgetLawMission } from "@/lib/bdap-legge-bilancio";
import type { EurostatCofogDetailParent } from "@/lib/data/eurostat-cofog-contract";
import { DEFENCE_MISSION, defenceMacroaggregatesForYear, INVESTMENT_MACROAGGREGATE } from "@/lib/defence-budget-macroaggregates";
import { eurostatCofogData, eurostatCofogMetadata, queryEurostatCofog, queryEurostatCofogDetail } from "@/lib/eurostat-cofog-snapshot";
import { longDate } from "@/lib/format";

export type Testo = Readonly<{ nome: string; spiega: string }>;
export type Voce = Testo & Readonly<{ id: string; valori: readonly number[] }>;
export type Paese = Readonly<{ id: string; nome: string; pil: readonly number[] }>;
/** One function of public spending, ready for the page: cents, and hundredths of a GDP point. */
export type Funzione = Readonly<{ anni: readonly number[]; spesa: readonly number[]; pil: readonly number[]; totale: readonly number[]; voci: readonly Voce[]; zero: readonly string[]; europa: readonly Paese[] }>;

const nomi = new Intl.DisplayNames("it", { type: "region" });
const nomePaese = (id: string) => (id === "EU27_2020" ? "Media Ue" : id === "CZ" ? "Cechia" : nomi.of(id === "EL" ? "GR" : id)!);

/** The texts must cover exactly the published items: a new or missing item stops the build. */
export function leggiFunzione(codice: EurostatCofogDetailParent, testi: Readonly<Record<string, Testo>>): Funzione {
  const { from, to } = eurostatCofogData.period;
  const anni = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const perAnno = <T extends Readonly<{ year: number }>>(righe: readonly T[], campo: (r: T) => number) => anni.map((y) => {
    const trovate = righe.filter((r) => r.year === y);
    if (trovate.length !== 1) throw new Error(`${codice}: ${trovate.length} valori nel ${y}`);
    return campo(trovate[0]);
  });
  const italia = queryEurostatCofog({ geo: "IT", function: codice }).observations;
  const dettaglio = anni.flatMap((y) => queryEurostatCofogDetail(codice, y).observations);
  const codici = [...new Set(dettaglio.map((r) => r.function as string))];
  if (codici.length !== Object.keys(testi).length || codici.some((c) => !testi[c])) throw new Error(`${codice}: voci senza testo`);
  const voci = codici.map((id) => ({ id, ...testi[id], valori: perAnno(dettaglio.filter((r) => r.function === id), (r) => r.amountCents) }));
  const tutti = queryEurostatCofog({ function: codice }).observations;
  const paesi = eurostatCofogData.geographies.filter((g) => g.code === "EU27_2020" || (g.kind === "country" && !["IS", "NO", "CH"].includes(g.code)));
  return {
    anni,
    spesa: perAnno(italia, (r) => r.amountCents),
    pil: perAnno(italia, (r) => r.shareOfGdpHundredths),
    totale: perAnno(queryEurostatCofog({ geo: "IT", function: "TOTAL" }).observations, (r) => r.amountCents),
    voci: voci.filter((v) => v.valori.some((n) => n > 0)).sort((a, b) => b.valori.at(-1)! - a.valori.at(-1)!),
    zero: voci.filter((v) => v.valori.every((n) => n === 0)).map((v) => v.nome),
    europa: paesi.map((g) => ({ id: g.code, nome: nomePaese(g.code), pil: perAnno(tutti.filter((r) => r.geo === g.code), (r) => r.shareOfGdpHundredths) })),
  };
}

/** The investment part of the defence mission, checked against the mission total of the same year. */
export function leggiDifesa() {
  const { anni, valori } = leggiMissione(DEFENCE_MISSION);
  return anni.map((anno, i) => {
    const { rows, missionTotalEur } = defenceMacroaggregatesForYear(anno);
    const voci: Readonly<Record<string, number>> = Object.fromEntries(rows.map((r) => [r.macroaggregate, Math.round(r.amountEur * 100)]));
    if (Math.round(missionTotalEur * 100) !== valori[i]) throw new Error(`Difesa: voci e missione non coincidono nel ${anno}`);
    return { anno, totale: valori[i], investimenti: voci[INVESTMENT_MACROAGGREGATE], voci };
  });
}

/** Yearly appropriations of one mission of the State budget, in cents. */
export function leggiMissione(missione: string) {
  const serie = selectBudgetLawMission(getCommittedBudgetLawMissionSeries(10), missione);
  const righe = [...serie.allocations].sort((a, b) => a.year - b.year);
  return { anni: righe.map((r) => r.year), valori: righe.map((r) => Math.round(r.amountEur * 100)) };
}

const cofog = eurostatCofogMetadata;
const bilancio = getCommittedBudgetLawMissionSeries(10);
export const FONTI_FUNZIONE = [
  { id: "eurostat", nome: "Spesa delle amministrazioni pubbliche per funzione", ente: "Eurostat", url: cofog.source.landingUrl, periodo: `${cofog.period.from}-${cofog.period.to}, dati scaricati il ${longDate(cofog.semantics.provenance.acquisitionDate)}` },
  { id: "bilancio", nome: "Legge di bilancio, spese per missione", ente: "Ragioneria generale dello Stato", url: bilancio.dataset.csvUrl, periodo: `${bilancio.years[0]}-${bilancio.years.at(-1)}, dati scaricati il ${longDate(bilancio.observedAt)}` },
] as const;
