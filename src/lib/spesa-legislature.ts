import { BILANCIO_STATO } from "@/lib/bilancio-stato-data";
import type { BilancioStato } from "@/lib/bilancio-stato";
import { getGdpView } from "@/lib/gdp";
import { LEGISLATURES, fullYearsWithinLegislature, type Legislature } from "@/lib/state-spending-legislature";

/** Payments in billions of euro, as the General Accounting Office prints them. `primaria` leaves out interest and repaid loans. */
export type AnnoSpesa = Readonly<{ anno: number; totale: number; primaria: number | null; pil: number; legislatura: string | null; elezioni: boolean }>;
export type CicloLegislatura = Readonly<{
  legislatura: Legislature;
  anni: readonly AnnoSpesa[];
  /** Last full year before the vote; null while the legislature is running. */
  ultimo: AnnoSpesa | null;
  mediaAltri: number | null;
  differenza: number | null;
}>;

const decimo = (n: number) => Math.round(n * 10) / 10;

/** Yearly payments of the State from the stored accounts, grouped by legislature. No request leaves the site. */
export function spesaPerLegislatura(bilancio: BilancioStato = BILANCIO_STATO, pilAnnuo = getGdpView().annual) {
  const { series, totals } = bilancio.spesa;
  const pagato = (blocco: "complessiva" | "primaria", i: number) => decimo(series[blocco].pagamentiCompetenza[i] + series[blocco].pagamentiResidui[i]);
  const pil = new Map(pilAnnuo.map((r) => [Number(r.period), r.nominalMillionEuro / 1000]));
  const elezioni = new Set(LEGISLATURES.map((l) => Number(l.electionDate.slice(0, 4))));
  const prima = totals.filter((t) => t.year < series.years[0]).map((t) => ({ anno: t.year, totale: decimo(t.pagamenti / 1000), primaria: null as number | null }));
  const righe = [...prima, ...series.years.map((anno, i) => ({ anno, totale: pagato("complessiva", i), primaria: pagato("primaria", i) }))];
  const ultimoAnno = righe.at(-1)!.anno;
  const anniPieni = LEGISLATURES.map((l, i) => fullYearsWithinLegislature(l, LEGISLATURES[i + 1] ? Number(LEGISLATURES[i + 1].electionDate.slice(0, 4)) : null, ultimoAnno));
  const anni: AnnoSpesa[] = righe.map((r) => {
    const valorePil = pil.get(r.anno);
    if (!valorePil) throw new Error(`Manca il PIL del ${r.anno}`);
    const i = anniPieni.findIndex((a) => a.includes(r.anno));
    return { ...r, pil: valorePil, legislatura: i < 0 ? null : LEGISLATURES[i].number, elezioni: elezioni.has(r.anno) };
  });
  const cicli: CicloLegislatura[] = LEGISLATURES.map((legislatura) => {
    const suoi = anni.filter((a) => a.legislatura === legislatura.number);
    if (legislatura.endDate === null) return { legislatura, anni: suoi, ultimo: null, mediaAltri: null, differenza: null };
    const ultimo = suoi.at(-1)!;
    const altri = suoi.slice(0, -1);
    const mediaAltri = altri.reduce((s, a) => s + a.totale, 0) / altri.length;
    return { legislatura, anni: suoi, ultimo, mediaAltri, differenza: ultimo.totale - mediaAltri };
  });
  return { anni, cicli };
}
