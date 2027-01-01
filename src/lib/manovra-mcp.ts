/**
 * The 2027 budget law for MCP and the chat: the same verified snapshots as `/manovra/2027`, one table at a time.
 *
 * Amounts are whole euro by year, or millions where the act writes millions (`unita` says which).
 * A year an act does not state is null, never zero. A filter that a table does not use is an error:
 * ignoring it would pass the whole table off as the answer.
 */
import { REGION_NAME_BY_ISTAT_CODE } from "@/lib/italy-regions";
import type { Manovra2027Snapshot } from "@/lib/manovra-2027";
import {
  CATEGORIA_LABELS, MISSIONI_PAROLE, TIPO_LABELS, biennio, cento, filtraBeneficiari, nomeImposta, rimborso, spesaFinale, spesaFinaleGoverno,
  type ManovraTriennio, type Triple,
} from "@/lib/manovra-triennio";
import { formatRegionNotFoundError, resolveCanonicalRegionName } from "@/lib/region-query";

type Filter = "code" | "family" | "region" | "query" | "limit" | "offset";
export type ManovraQuery = { table?: string } & { [K in Filter]?: K extends "limit" | "offset" ? number : string };

const SITE = "https://www.dovevannoinostrisoldi.com";
const EURO = "euro, per anno";
/** Rows are long: thirty fit in what the chat can read. */
const DEFAULT_LIMIT = 30;
const TABLES = {
  riepilogo: { filters: [], page: "/manovra/2027", unit: EURO, sources: ["nota", "governo", "bilancio2026"] },
  missioni: { filters: ["code"], page: "/manovra/2027/spesa", unit: EURO, sources: ["nota", "governo", "bilancio2026"] },
  categorie: { filters: [], page: "/manovra/2027/spesa", unit: EURO, sources: ["nota", "governo", "bilancio2026"] },
  entrate: { filters: [], page: "/manovra/2027/entrate", unit: EURO, sources: ["nota", "governo", "bilancio2026"] },
  misure: { filters: ["family", "query"], page: "/studi/manovra-2027-2029", unit: "milioni di euro, per anno", sources: ["testo"] },
  tasse: { filters: ["family", "query"], page: "/manovra/2027/entrate", unit: "importi nel testo, con la loro unità", sources: ["testo", "dossier"] },
  bonus: { filters: ["family", "query"], page: "/manovra/2027/bonus", unit: "importi nel testo, con la loro unità", sources: ["testo"] },
  voci: { filters: ["family", "query"], page: "/manovra/2027/finanziamenti", unit: "importi nel testo, con la loro unità", sources: ["testo"] },
  previsioni: { filters: [], page: "/manovra/2027/previsioni", unit: "righe in milioni di euro; quadro nell'unità di ogni voce", sources: ["dpfp"] },
  straordinari: { filters: [], page: "/studi/manovra-2027-2029", unit: "euro", sources: ["testo"] },
  contributi: { filters: ["code", "family", "region", "query", "limit", "offset"], page: "/manovra/2027/contributi", unit: EURO, sources: ["ordini"] },
  ordini: { filters: [], page: "/manovra/2027/finanziamenti", unit: EURO, sources: ["ordini", "testo"] },
  "opzione-donna": { filters: [], page: "/studi/manovra-2027-2029", unit: "voti", sources: ["testo", "ordini", "stenografico", "bollettino18"] },
} as const satisfies Record<string, { filters: readonly Filter[]; page: `/${string}`; unit: string; sources: readonly string[] }>;
export type ManovraTable = keyof typeof TABLES;
export const MANOVRA_TABLES = Object.keys(TABLES) as ManovraTable[];

const CONTO_PA: Record<string, string> = {
  tributarie: "Tasse e imposte", contributi: "Contributi sociali", entrate: "Tutte le entrate", pensioni: "Pensioni", altrePrestazioni: "Altri aiuti alle persone", personale: "Stipendi pubblici",
  consumi: "Acquisti di beni e servizi", sanita: "Sanità (compresa nelle altre voci)", interessi: "Interessi sul debito", investimenti: "Investimenti", spese: "Tutte le spese", saldo: "Differenza tra entrate e spese", pil: "PIL",
};
const UNIT = { pct: "percentuale", mld: "miliardi di euro", mln: "milioni di euro" } as const;

const anni = (v: Triple) => ({ 2027: v[0], 2028: v[1], 2029: v[2] });
const conPrima = (prima: number | null, v: Triple) => ({ 2026: prima, ...anni(v) });
const cents = (v: readonly [number | null, number | null]) => ({ 2027: v[0] === null ? null : v[0] / 100, 2028: v[1] === null ? null : v[1] / 100 });
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[’']/gu, " ").toLowerCase();
const regionName = (code: string | null) => (code === null ? null : REGION_NAME_BY_ISTAT_CODE[code as keyof typeof REGION_NAME_BY_ISTAT_CODE] ?? null);

/** `family` picks a group, `query` keeps the rows that contain every word. */
function select<T>(rows: readonly T[], query: ManovraQuery, group: (row: T) => string, text: (row: T) => string): T[] {
  const groups = [...new Set(rows.map(group))];
  if (query.family !== undefined && !groups.includes(query.family)) throw new Error(`Valore di family non trovato: ${query.family}. Valori ammessi: ${groups.join(", ")}.`);
  const words = fold(query.query ?? "").split(/\s+/u).filter(Boolean);
  return rows.filter((row) => (query.family === undefined || group(row) === query.family) && words.every((word) => fold(text(row)).includes(word)));
}

/** Where the act stands, from its own steps: the sentence changes by itself when the law is published. */
function stato(data: ManovraTriennio): string {
  const done = data.iter.filter((step) => step.date !== null).at(-1), next = data.iter.find((step) => step.date === null);
  const last = done ? ` Ultimo passaggio: ${done.label} (${done.date}).` : "";
  if (!next) return `Legge pubblicata: ${data.act.legge.id}, ${data.act.legge.gazzetta}, in vigore dal ${data.act.legge.inVigore}.`;
  // Only the publication is left: both Chambers have voted.
  if (next === data.iter.at(-1)) return `Approvata dal Parlamento, non ancora in Gazzetta Ufficiale.${last}`;
  return `Disegno di legge, non è ancora legge.${last} Prossimo passaggio: ${next.label}.`;
}

function missioni(data: ManovraTriennio, code: string | undefined) {
  if (code === undefined) {
    return data.missioni.map((m) => ({
      codice: String(m.code), nome: MISSIONI_PAROLE[m.code], nomeUfficiale: m.label,
      euro: conPrima(data.anno2026.missioni[m.code][0], spesaFinale(m)), previsto2027NellaLegge2026: data.anno2026.missioni[m.code][1],
      testoGoverno: anni(spesaFinaleGoverno(m)), prestitiRimborsati: anni(rimborso(m)), pagina: m.page,
    }));
  }
  const mission = data.missioni.find((m) => String(m.code) === code);
  if (mission) {
    return mission.programmi.map((p) => ({
      codice: p.code, nomeUfficiale: p.label, euro: anni(p.v.map((x, i) => x - p.rimborso[i]) as Triple),
      testoGoverno: anni(p.governo.map((x, i) => x - p.rimborso[i]) as Triple), prestitiRimborsati: anni(p.rimborso), pagina: p.page,
    }));
  }
  const programme = data.missioni.flatMap((m) => m.programmi).find((p) => p.code === code);
  if (!programme) throw new Error(`Missione o programma non trovato: ${code}. Usa un codice da 1 a 34 oppure il codice di un programma, per esempio 3.6.`);
  return programme.azioni.map((a) => ({ azione: a.label, ministero: a.ministero ?? null, euro: anni(a.v), testoGoverno: anni(a.governo), pagina: programme.page }));
}

function contributi(data: ManovraTriennio, query: ManovraQuery) {
  const { family, code } = query;
  if (family !== undefined && !Object.hasOwn(CATEGORIA_LABELS, family)) throw new Error(`Valore di family non trovato: ${family}. Valori ammessi: ${Object.keys(CATEGORIA_LABELS).join(", ")}.`);
  if (code !== undefined && !Object.hasOwn(data.punti, code)) throw new Error(`Nessun contributo per il Comune con codice ISTAT ${code}. Il codice ha sei cifre, per esempio 058091 per Roma.`);
  let regione = "";
  if (query.region !== undefined) {
    const name = resolveCanonicalRegionName(query.region);
    if (!name) throw new Error(formatRegionNotFoundError(query.region));
    regione = Object.entries(REGION_NAME_BY_ISTAT_CODE).find(([, label]) => label === name)![0];
  }
  const rows = filtraBeneficiari(data, { q: query.query ?? "", regione, tipo: "", odg: "", categoria: family ?? "", comune: code ?? "", ordine: "", pagina: 1 });
  const offset = query.offset ?? 0, end = offset + (query.limit ?? DEFAULT_LIMIT);
  return {
    totale: { righe: rows.length, euro: cents([0, 1].map((i) => rows.reduce((a, r) => a + (r.cent[i] ?? 0), 0)) as [number, number]) },
    offsetSuccessivo: end < rows.length ? end : null,
    righe: rows.slice(offset, end).map((b) => ({
      beneficiario: b.nome, tipo: TIPO_LABELS[b.tipo], categoria: b.categoria, finalita: b.finalita, comune: b.istat ? data.punti[b.istat].nome : null, codiceIstat: b.istat, provincia: b.provincia,
      regione: regionName(b.regione), euro: cents(b.cent), euroDueAnni: biennio(b) / 100, ordineDelGiorno: b.odg, pagina: b.pagina,
    })),
  };
}

function tabella(data: ManovraTriennio, table: ManovraTable, query: ManovraQuery, quadro: Pick<Manovra2027Snapshot, "series"> | undefined): Record<string, unknown> {
  const { camera, governo } = data.totali, last = data.anno2026;
  switch (table) {
    case "riepilogo": {
      const saldo = (t: typeof camera) => t.entrateFinali.map((x, i) => x - t.speseFinali[i]) as Triple;
      const row = (voce: string, prima: readonly [number, number], v: Triple, g: Triple) => ({ voce, euro: conPrima(prima[0], v), previsto2027NellaLegge2026: prima[1], testoGoverno: anni(g) });
      return {
        nota: "Spese finali: tutte le spese dello Stato senza la restituzione dei prestiti, che è una voce a parte.",
        righe: [
          row("Entrate finali", last.entrateFinali, camera.entrateFinali, governo.entrateFinali),
          row("Spese finali", last.speseFinali, camera.speseFinali, governo.speseFinali),
          row("Entrate finali meno spese finali", [0, 1].map((i) => last.entrateFinali[i] - last.speseFinali[i]) as [number, number], saldo(camera), saldo(governo)),
          row("Restituzione dei prestiti", last.rimborsoDebito, camera.rimborsoDebito, governo.rimborsoDebito),
        ],
        ogni100EuroNel2027: cento(data).map((f) => ({ voce: f.label, dettaglio: f.detail, euro: f.euro, su100: Math.round(f.su100 * 100) / 100 })),
        passaggi: data.iter.map((step) => ({ data: step.date, passaggio: step.label })),
        tabelle: MANOVRA_TABLES,
      };
    }
    case "missioni":
      return { nota: "Senza la restituzione dei prestiti, indicata a parte. Solo l'elenco delle 34 missioni ha il 2026.", righe: missioni(data, query.code) };
    case "categorie":
      return {
        nota: "Le stesse spese finali divise per tipo di spesa: non si sommano alle missioni. Le righe TOTALE non hanno il 2026.",
        righe: data.categorieSpese.map((c, i) => ({ titolo: c.titolo, voce: c.label, euro: conPrima(last.categorieSpese[i]?.[0] ?? null, c.v), testoGoverno: anni(c.governo) })),
      };
    case "entrate":
      return {
        nota: "imposte divide per imposta il TITOLO I di righe: i due elenchi non si sommano.",
        imposte: data.imposte.map((x) => ({ codice: x.id, nome: nomeImposta(x), nomeUfficiale: x.label, euro: conPrima(last.imposte[x.id][0], x.camera), previsto2027NellaLegge2026: last.imposte[x.id][1], testoGoverno: anni(x.governo) })),
        righe: data.categorieEntrate.map((c) => ({ titolo: c.titolo, voce: c.label, euro: anni(c.v), testoGoverno: anni(c.governo) })),
      };
    case "misure":
      return {
        nota: "Le misure non si sommano tra loro: alcune sono una quota di un'altra (quotaDiAltraMisura). null: il testo non indica l'importo per quell'anno.",
        righe: select(data.misure, query, (m) => m.tema, (m) => `${m.label} ${m.nota ?? ""}`).map((m) => ({
          tema: m.tema, misura: m.label, comma: m.comma, milioni: { 2027: m.anni[0], 2028: m.anni[1], 2029: m.anni[2] }, entrata: m.entrata === true, quotaDiAltraMisura: m.quota === true, nota: m.nota, pagina: m.pagina,
        })),
      };
    case "tasse":
      return {
        nota: "gruppo: meno, piu, regole, oppure tolte (proposte dal Governo e tolte dalla Camera, quindi assenti dal testo). effetto null: le fonti non danno una stima.",
        righe: select(data.fisco, query, (f) => f.gruppo, (f) => `${f.nome} ${f.testo}`).map((f) => ({ gruppo: f.gruppo, nome: f.nome, testo: f.testo, effetto: f.effetto, commi: f.commi, pagina: f.pagina, paginaDossier: f.paginaDossier })),
      };
    case "bonus":
      return {
        nota: "valore è quanto riceve chi ne ha diritto, spesa quanto costa allo Stato. null: il testo non lo indica.",
        righe: select(data.bonus, query, (b) => b.gruppo, (b) => `${b.nome} ${b.chi} ${b.nota ?? ""}`).map((b) => ({ gruppo: b.gruppo, nome: b.nome, chi: b.chi, valore: b.valore, spesa: b.spesa, nota: b.nota, commi: b.commi, pagina: b.pagina })),
      };
    case "voci": {
      const rows = [
        ...data.nominati.map((n) => ({ gruppo: "nominati", nome: n.nome, testo: n.scopo, importo: n.spesa, commi: n.commi, pagina: n.pagina })),
        ...data.curiosita.map((c) => ({ gruppo: "insolite", nome: c.titolo, testo: c.testo, importo: c.importo, commi: c.commi, pagina: c.pagina })),
      ];
      return { nota: "gruppo nominati: enti, città ed eventi scritti nel testo. gruppo insolite: le voci di /manovra/2027/voci-insolite. Una stessa spesa può stare in tutti e due.", righe: select(rows, query, (r) => r.gruppo, (r) => `${r.nome} ${r.testo}`) };
    }
    case "previsioni": {
      if (!quadro) throw new Error("La tabella previsioni non è disponibile adesso: riprova più tardi.");
      const { anni: years, mln } = data.contoPa;
      return {
        nota: "Previsioni del Governo di ottobre 2026, prima delle modifiche della Camera. righe: tutta la pubblica amministrazione, a leggi invariate, cioè senza la manovra. quadro: economia, deficit e debito.",
        righe: Object.entries(mln).map(([id, values]) => ({ voce: CONTO_PA[id] ?? id, milioni: Object.fromEntries(years.map((year, i) => [year, values[i]])) })),
        quadro: quadro.series.filter((s) => s.group !== "bilancio").map((s) => ({ voce: s.label, unita: UNIT[s.unit], valori: Object.fromEntries(s.points.map((p) => [p.year, p.value])), pagina: s.page })),
      };
    }
    case "straordinari":
      return { nota: "Straordinari del personale sanitario per le liste d'attesa nel 2027, per Regione e Provincia autonoma: comma 345 e allegato 4.", righe: data.sanitaRegioni.map((r) => ({ territorio: r.label, medici: r.medici, altroPersonale: r.comparto })) };
    case "contributi":
      return {
        nota: "Contributi indicati dai deputati in dieci ordini del giorno, accolti alla Camera il 22 dicembre 2026, sui due fondi del testo. comune è chi riceve i soldi o dove ha sede il beneficiario. totale riguarda tutte le righe trovate, non solo quelle restituite.",
        ...contributi(data, query),
      };
    case "ordini":
      return {
        nota: "firma è il primo firmatario dell'ordine del giorno.",
        righe: data.ordini.map((o) => ({ numero: o.numero, firma: o.firma, gruppo: o.gruppo, commaDelFondo: o.fondo, contributi: o.righe, euro: cents(o.cent) })),
        fondi: data.fondi.map((f) => ({ comma: f.comma, dotazione: cents(f.dotazioneCent), assegnato: cents(f.assegnatoCent), pagina: f.pagina })),
      };
    case "opzione-donna":
      return { nota: "Una misura che il testo non contiene, con il voto della Camera che l'ha respinta.", righe: [data.opzioneDonna] };
  }
}

export function queryManovra2027(data: ManovraTriennio, query: ManovraQuery, quadro?: Pick<Manovra2027Snapshot, "series">) {
  const name = query.table ?? "riepilogo";
  if (!Object.hasOwn(TABLES, name)) throw new Error(`Tabella non trovata: ${name}. Tabelle: ${MANOVRA_TABLES.join(", ")}.`);
  const table = name as ManovraTable, spec = TABLES[table];
  const allowed: readonly string[] = spec.filters;
  const refused = (["code", "family", "region", "query", "limit", "offset"] as const).filter((key) => query[key] !== undefined && !allowed.includes(key));
  if (refused.length) throw new Error(`Filtri non usati dalla tabella: ${refused.join(", ")} (tabella ${table}). Filtri ammessi: ${allowed.length ? allowed.join(", ") : "nessuno"}.`);
  const sources: readonly string[] = spec.sources;
  return {
    table, atto: data.act.id, stato: stato(data), osservato: data.observedAt, unita: spec.unit, paginaSito: `${SITE}${spec.page}`,
    ...tabella(data, table, query, quadro),
    fonti: data.sources.filter((s) => sources.includes(s.id)).map(({ label, url }) => ({ nome: label, url })),
  };
}
