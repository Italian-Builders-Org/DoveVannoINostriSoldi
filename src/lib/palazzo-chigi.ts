/** Accounts of the Presidency of the Council: types, reconciliations and reading helpers. Amounts are euro cents. */

export type Serie = readonly (number | null)[];
export type Gruppo<Id = string> = Readonly<{ id: Id; nome: string; pagato: Serie; stanziato: Serie; impegnato: Serie }>;
export type Totale = Readonly<{
  anno: number; iniziale: number; definitivo: number; pagatoCompetenza: number; rimastoCompetenza: number; economie: number;
  residuiIniziali: number; pagatoResidui: number; rimastoResidui: number; economieResidui: number;
}>;
export type Entrate = Readonly<{ anno: number; stato: number; restituzioni: number; avanzo: number }>;
export type Fonte = Readonly<{ id: string; nome: string; ente: string; url: string; periodo: string; licenza: string }>;
export type Affitto = Readonly<{ anno: number; tipo: string; comune: string; indirizzo: string; importo: number | null; mq: number | null }>;
export type PalazzoChigi = Readonly<{
  id: "palazzo-chigi"; aggiornato: string; fonti: readonly Fonte[]; anni: readonly number[]; totali: readonly Totale[]; entrate: readonly Entrate[];
  avanzo: Readonly<{ anno: number; competenza: number; residui: number; riporti: number; perenti: number; libero: number; fonte: string }>;
  strutture: readonly Gruppo[]; missioni: readonly Gruppo<number | null>[]; categorie: readonly Gruppo[];
  voci: readonly Readonly<{ id: string; nome: string; capitoli: readonly number[]; pagato: readonly number[] }>[];
  previsione: Readonly<{ anni: readonly number[]; totale: readonly number[]; strutture: readonly Readonly<{ id: string; nome: string; stanziato: readonly number[] }>[] }>;
  personale: readonly Readonly<{ anno: number; ruolo: number; presenti: number; costo: number }>[];
  affitti: readonly Affitto[];
  incarichi: Readonly<{ totale: number; gratuiti: number; nonIndicati: number; strutture: readonly Readonly<{ nome: string; incarichi: number; gratuiti: number }>[] }>;
  pagamenti: Readonly<{ anno: number; giorni: number; oltreScadenza: number; fonte: string }>;
  righe: Readonly<{ capitoliAnno: number; capitoli: number; entrate: number; previsione: number }>;
}>;

/** Amounts of one item in one year, in the order of IMPORTI. */
export const IMPORTI = ["iniziale", "definitivo", "pagatoCompetenza", "rimastoCompetenza", "economie", "residuiIniziali", "pagatoResidui", "rimastoResidui", "economieResidui"] as const;
export type Capitolo = Readonly<{
  /** Office, item number, name, mission, category. */
  s: string; c: number; n: string; m: number | null; k: string;
  /** Earlier names, with the first year they were used. */
  prima?: readonly (readonly [number, string])[];
  v: Readonly<Record<string, readonly number[]>>;
  /** Mission and category of the years in which the source gave a different one. */
  mv?: Readonly<Record<string, number | null>>; kv?: Readonly<Record<string, string>>;
  /** Forecast 2026-2028. */
  p?: readonly number[];
}>;
export type Capitoli = Readonly<{
  id: "palazzo-chigi-capitoli"; anni: readonly number[]; previsione: readonly number[]; importi: readonly string[];
  missioni: Readonly<Record<string, string>>; strutture: Readonly<Record<string, string>>; capitoli: readonly Capitolo[];
}>;

export const missioneAnno = (c: Capitolo, anno: number) => (c.mv && anno in c.mv ? c.mv[anno] : c.m);
export const categoriaAnno = (c: Capitolo, anno: number) => c.kv?.[anno] ?? c.k;
export const pagato = (v: readonly number[]) => v[2] + v[6];
export const pagatoAnno = (t: Totale) => t.pagatoCompetenza + t.pagatoResidui;
export const impegnatoAnno = (t: Totale) => t.pagatoCompetenza + t.rimastoCompetenza;

function fail(message: string): never { throw new Error(`Palazzo Chigi: ${message}`); }
const somma = (values: Serie) => values.reduce<number>((a, b) => a + (b ?? 0), 0);

export function parsePalazzoChigi(value: unknown): PalazzoChigi {
  const d = value as PalazzoChigi;
  if (d?.id !== "palazzo-chigi") fail("file inatteso");
  const n = d.anni.length;
  if (n < 12 || d.totali.length !== n || d.entrate.length !== n || d.anni.some((y, i) => y !== d.anni[0] + i)) fail("anni mancanti");
  d.totali.forEach((t, i) => {
    if (IMPORTI.some((k) => !Number.isSafeInteger(t[k]) || t[k] < 0)) fail(`${t.anno}: importo non valido`);
    if (Math.abs(t.definitivo - t.pagatoCompetenza - t.rimastoCompetenza - t.economie) > 100) fail(`${t.anno}: lo stanziamento non quadra`);
    if (Math.abs(t.residuiIniziali - t.pagatoResidui - t.rimastoResidui - t.economieResidui) > 100) fail(`${t.anno}: i residui non quadrano`);
    const e = d.entrate[i];
    if (e.anno !== t.anno || Math.abs(e.stato + e.restituzioni + e.avanzo - t.definitivo) > 1) fail(`${t.anno}: entrate e stanziamenti non coincidono`);
    for (const [nome, gruppi] of Object.entries({ strutture: d.strutture, missioni: d.missioni, categorie: d.categorie })) {
      if (gruppi.some((g) => g.pagato.length !== n)) fail(`${nome}: serie incompleta`);
      if (somma(gruppi.map((g) => g.pagato[i])) !== pagatoAnno(t)) fail(`${t.anno}: ${nome} non danno il pagato totale`);
      if (somma(gruppi.map((g) => g.stanziato[i])) !== t.definitivo) fail(`${t.anno}: ${nome} non danno lo stanziamento totale`);
      if (somma(gruppi.map((g) => g.impegnato[i])) !== impegnatoAnno(t)) fail(`${t.anno}: ${nome} non danno l'impegnato totale`);
    }
  });
  const a = d.avanzo;
  if (a.competenza + a.residui !== a.riporti + a.perenti + a.libero) fail("avanzo non riconciliato");
  d.previsione.totale.forEach((t, i) => { if (somma(d.previsione.strutture.map((s) => s.stanziato[i])) !== t) fail("previsione non riconciliata"); });
  if (somma(d.incarichi.strutture.map((s) => s.incarichi)) !== d.incarichi.totale) fail("incarichi non riconciliati");
  if (d.voci.some((v) => v.pagato.length !== n)) fail("voci incomplete");
  return d;
}

export function parseCapitoli(value: unknown, totali: readonly Totale[]): Capitoli {
  const d = value as Capitoli;
  if (d?.id !== "palazzo-chigi-capitoli" || d.importi.join() !== IMPORTI.join()) fail("elenco delle voci inatteso");
  for (const t of totali) {
    const sums = IMPORTI.map((_, i) => d.capitoli.reduce((a, c) => a + (c.v[t.anno]?.[i] ?? 0), 0));
    IMPORTI.forEach((k, i) => { if (sums[i] !== t[k]) fail(`${t.anno}: le voci non danno il totale di ${k}`); });
  }
  if (new Set(d.capitoli.map((c) => `${c.s}/${c.c}`)).size !== d.capitoli.length) fail("voce ripetuta");
  return d;
}

/** One year in the shape already served by the public API since 2024. */
export function contoAnno(d: PalazzoChigi, anno: number) {
  const i = d.anni.indexOf(anno);
  if (i < 0) return null;
  const t = d.totali[i];
  const e = d.entrate[i];
  return {
    referenceYear: anno,
    unit: "euro_cents" as const,
    totals: {
      commitmentsCents: impegnatoAnno(t),
      finalCompetenceAppropriationCents: t.definitivo,
      paymentsCurrentCents: t.pagatoCompetenza,
      paymentsResidualCents: t.pagatoResidui,
      paymentsTotalCents: pagatoAnno(t),
      remainingCurrentCents: t.rimastoCompetenza,
      unspentCents: t.economie,
    },
    revenue: { stateTransfersCents: e.stato, refundsCents: e.restituzioni, previousYearsSurplusCents: e.avanzo },
    missions: d.missioni.filter((m) => m.pagato[i] !== null).map((m) => ({ code: m.id === null ? "0" : String(m.id), label: m.nome, paymentsCents: m.pagato[i]!, commitmentsCents: m.impegnato[i]! })),
    offices: d.strutture.filter((s) => s.pagato[i] !== null).map((s) => ({ id: s.id, label: s.nome, paymentsCents: s.pagato[i]!, commitmentsCents: s.impegnato[i]! })),
  };
}
