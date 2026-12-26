import type { SimulatoriSerie } from "@/lib/simulatori/contract";

/**
 * Context series around the superbollo, read from the verified snapshot.
 * ACI publishes power bands only up to "OLTRE 130" kW, so these show the
 * powerful-car market, not exactly the cars above 185 kW that pay the tax.
 */

export type QuotaAnno = { anno: number; oltre: number; totale: number; quota: number; fonteId: string };
export type SegmentiAnno = { anno: number; altaGamma: number; dSuv: number; fonteId: string };

const FASCIA_ALTA = "OLTRE 130";
const ALTA_GAMMA = ["E/F-SUV", "E/F-BERLINE", "SPORTIVE"] as const;

function perAnno(serie: SimulatoriSerie[], metrica: string) {
  const anni = new Map<number, SimulatoriSerie[]>();
  for (const s of serie) {
    if (s.metrica !== metrica) continue;
    anni.set(s.anno, [...(anni.get(s.anno) ?? []), s]);
  }
  return [...anni.entries()].sort(([a], [b]) => a - b);
}

export function quotaOltre130(
  serie: SimulatoriSerie[],
  metrica: "immatricolazioni_autovetture_per_kw" | "parco_autovetture_per_kw",
): QuotaAnno[] {
  return perAnno(serie, metrica).flatMap(([anno, righe]) => {
    const alta = righe.find((r) => r.perimetro === FASCIA_ALTA);
    // A year without the top band is missing data, not zero powerful cars.
    if (!alta) return [];
    const totale = righe.reduce((t, r) => t + r.valore, 0);
    if (totale <= 0) return [];
    return [{ anno, oltre: alta.valore, totale, quota: alta.valore / totale, fonteId: alta.fonteId }];
  });
}

export function quotaSegmenti(serie: SimulatoriSerie[]): SegmentiAnno[] {
  return perAnno(serie, "immatricolazioni_segmento").flatMap(([anno, righe]) => {
    const v = (perimetro: string) => righe.find((r) => r.perimetro === perimetro)?.valore;
    const totale = v("TOTALE MERCATO");
    const alta = ALTA_GAMMA.map(v);
    const dSuv = v("D-SUV");
    if (!totale || dSuv === undefined || alta.some((x) => x === undefined)) return [];
    const somma = alta.reduce<number>((t, x) => t + (x ?? 0), 0);
    return [{ anno, altaGamma: somma / totale, dSuv: dSuv / totale, fonteId: righe[0].fonteId }];
  });
}

export function radiazioniEsportazione(serie: SimulatoriSerie[]) {
  return serie
    .filter((s) => s.metrica === "radiazioni_per_esportazione")
    .sort((a, b) => a.anno - b.anno)
    .map((s) => ({ anno: s.anno, valore: s.valore, fonteId: s.fonteId }));
}
