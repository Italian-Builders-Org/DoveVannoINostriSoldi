import raw from "@/data/generated/eurostat-hicp-annuale.json";
import { parseEurostatHicpAnnualSnapshot } from "@/lib/data/annual-price-wage-indices-contract";

/** Yearly averages of the consumer price index, with the rate Eurostat publishes for each year. */
export function getInflationHistory() {
  const snapshot = parseEurostatHicpAnnualSnapshot(raw);
  const anni = snapshot.observations.map(({ year, indexTenths }, i) => {
    const row = raw.observations[i] as { year: number; annualAverageRateTenths?: number };
    const tasso = row.annualAverageRateTenths;
    // Only the first year of the series has no rate.
    if (row.year !== year || (i > 0 && !Number.isSafeInteger(tasso))) throw new Error(`Prezzi annuali: tasso ${year} assente`);
    return { anno: year, indice: indexTenths / 10, tasso: tasso === undefined ? null : tasso / 10 };
  });
  const ultimo = anni.at(-1)!;
  const cento = anni
    .filter((r, i) => r !== ultimo && (i === 0 || r.anno % 5 === 0))
    .map((r) => ({ anno: r.anno, euro: (100 * ultimo.indice) / r.indice }));
  return { anni, cento, ultimo, fonte: snapshot.semantics.provenance };
}
