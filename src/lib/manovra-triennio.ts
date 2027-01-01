/**
 * Contract of the 2027-2029 budget law pages, `/manovra/2027` and `/studi/manovra-2027-2029`
 * (scripts/etl/manovra_triennio.py).
 *
 * Budget amounts are euro, whole; beneficiaries are cents; the general
 * government account is in millions. The reader adds every table again and
 * refuses a payload that does not reach its own totals. A year that an act does
 * not state is null, never zero.
 */

export type Triple = [number, number, number];
export type Azione = { label: string; v: Triple; governo: Triple; ministero?: string };
/** `v` and `governo` include the repaid loans (title III), `rimborso` says how much they are: the same in both texts. */
export type Programma = { code: string; label: string; v: Triple; governo: Triple; rimborso: Triple; rimborsoPagina: number | null; page: number; azioni: Azione[] };
export type Missione = { code: number; label: string; v: Triple; governo: Triple; page: number; programmi: Programma[] };
export type Totali = { entrateFinali: Triple; speseFinali: Triple; totale: Triple; rimborsoDebito: Triple };
export type Tema = "entrate" | "sanita" | "pensioni" | "scuola" | "difesa" | "investimenti" | "territori";
export type Misura = { tema: Tema; label: string; comma: string; pagina: number; anni: [number | null, number | null, number | null]; quota: boolean | null; entrata: boolean | null; nota: string | null; quote: string };
export type TipoBeneficiario = "comune" | "associazione" | "religioso" | "sport" | "stato" | "sanita" | "scuola" | "impresa";
export type Categoria = "feste" | "chiese" | "sport" | "strade" | "verde" | "edifici" | "scuola" | "sociale" | "salute" | "cultura" | "sicurezza" | "generica" | "altro";
export type Beneficiario = {
  id: number; odg: number; pagina: number; nome: string; tipo: TipoBeneficiario; categoria: Categoria; provincia: string | null; regione: string | null;
  /** The Comune that receives the money, or the one where the beneficiary has its seat. */
  istat: string | null; ministero: string; finalita: string; generica: boolean; cent: [number | null, number | null];
};
/** Position on the drawing of `italy-regions.ts`. */
export type Punto = { nome: string; provincia: string; regione: string; x: number; y: number };
export type Bonus = { gruppo: "persone" | "imprese"; nome: string; chi: string; valore: string | null; spesa: string | null; nota: string | null; comma: string; commi: string[]; pagina: number };
/** `tolte`: proposed by the Government and removed by the Chamber, so without a paragraph. `effetto` is the revenue estimate, null when no source gives one. */
export type GruppoFisco = "meno" | "piu" | "regole" | "tolte";
export type Fisco = { gruppo: GruppoFisco; nome: string; testo: string; effetto: string | null; comma: string | null; commi: string[]; pagina: number | null; paginaDossier: number | null };
/** A scheme the act leaves out. `segnalato`: chosen by its group for the vote. `votato`: rejected by its own vote; `chiusura`: rejected with all the rest when the committee ended. `commissione`: pages of the bulletins. */
export type OpzioneDonna = {
  norma: { url: string; testo: string; osservata: string }; comma: string; pagina: number; testo: string;
  ordine: { numero: number; firma: string; gruppo: string; pagina: number };
  voto: { numero: number; presenti: number; favorevoli: number; contrari: number; astenuti: number; esito: "respinto" | "approvato"; pagina: number; paginaElenco: number };
  commissione: { segnalati: number; parere: number; voto: number; chiusura: number };
  emendamenti: { id: string; gruppo: string; url: string; segnalato: boolean; esito: "votato" | "chiusura" }[];
};
export type Nominato = { nome: string; scopo: string; spesa: string; comma: string; commi: string[]; pagina: number };
export type Ordine = { numero: number; firma: string; gruppo: string; scheda: string; fondo: string; righe: number; cent: [number, number] };
/** 2026, and 2027 as last year's law foresaw it. */
export type Coppia = [number, number];
export type Anno2026 = {
  entrateFinali: Coppia; speseFinali: Coppia; rimborsoDebito: Coppia;
  /** By mission code, without repaid loans: compare with `spesaFinale`. */
  missioni: Record<string, Coppia>;
  /** Same order as `categorieSpese`; null on the total lines. */
  categorieSpese: (Coppia | null)[];
  imposte: Record<string, Coppia>;
};
export type ManovraTriennio = {
  schemaVersion: 1; datasetId: "manovra-2027-2029"; version: string; observedAt: string;
  act: { id: string; title: string; url: string; commi: number; senato: string; legge: { id: string; gazzetta: string; pubblicata: string; inVigore: string; url: string } };
  iter: { date: string | null; label: string }[];
  totali: { camera: Totali; governo: Totali };
  missioni: Missione[];
  categorieEntrate: { titolo: string; label: string; v: Triple; governo: Triple }[];
  categorieSpese: { titolo: string; label: string; v: Triple; governo: Triple }[];
  imposte: { id: string; label: string; governo: Triple; camera: Triple }[];
  contoPa: { anni: number[]; mln: Record<string, number[]> };
  anno2026: Anno2026;
  misure: Misura[];
  sanitaRegioni: { label: string; regione: string; medici: number; comparto: number }[];
  curiosita: { id: string; titolo: string; testo: string; importo: string; comma: string; commi: string[]; pagina: number }[];
  bonus: Bonus[];
  nominati: Nominato[];
  fisco: Fisco[];
  opzioneDonna: OpzioneDonna;
  evidenza: { gruppo: string; righe: number[] }[];
  fondi: { comma: string; pagina: number; dotazioneCent: [number, number]; assegnatoCent: [number, number] }[];
  ordini: Ordine[];
  beneficiari: Beneficiario[];
  punti: Record<string, Punto>;
  /** ISTAT residents by region code. */
  popolazione: Record<string, number>;
  sources: { id: string; label: string; url: string; sha256: string }[];
};

export const TIPO_LABELS: Record<TipoBeneficiario, string> = {
  comune: "Comuni ed enti locali", associazione: "Associazioni e fondazioni", religioso: "Parrocchie ed enti religiosi", sport: "Società sportive",
  stato: "Ministeri ed enti pubblici", sanita: "Ospedali e sanità", scuola: "Scuole", impresa: "Imprese e consorzi",
};

export const CATEGORIA_LABELS: Record<Categoria, string> = {
  feste: "Feste, sagre ed eventi", chiese: "Chiese e parrocchie", sport: "Sport e impianti", strade: "Strade, piazze e parcheggi",
  edifici: "Edifici pubblici e cimiteri", verde: "Parchi, acqua, ambiente e animali", scuola: "Scuole, nidi e formazione", sociale: "Assistenza e volontariato",
  salute: "Salute", cultura: "Cultura e turismo", sicurezza: "Polizia locale e soccorso", generica: "Nessun progetto indicato", altro: "Altro",
};

/** Fixed order of the filters. */
export const CATEGORIE = (Object.entries(CATEGORIA_LABELS) as [Categoria, string][]).map(([id, label]) => ({ id, label }));

const sum = (rows: readonly (readonly number[])[]): Triple => [0, 1, 2].map((i) => rows.reduce((a, r) => a + r[i], 0)) as Triple;
const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

function fail(reason: string): never {
  throw new Error(`manovra 2027-2029: ${reason}`);
}

/** Repaid loans inside a mission. Most are in mission 34, but Regions, Comuni and universities repay loans too. */
export const rimborso = (m: Missione): Triple => sum(m.programmi.map((p) => p.rimborso));
/** Final spending of a mission: without repaid loans, like the totals and the 2026 law. */
export const spesaFinale = (m: Missione): Triple => { const r = rimborso(m); return m.v.map((x, i) => x - r[i]) as Triple; };
export const spesaFinaleGoverno = (m: Missione): Triple => { const r = rimborso(m); return m.governo.map((x, i) => x - r[i]) as Triple; };

export function assertManovraTriennio(value: unknown): ManovraTriennio {
  const data = value as ManovraTriennio;
  if (!data || data.schemaVersion !== 1 || data.datasetId !== "manovra-2027-2029") fail("schema non riconosciuto");
  if (data.missioni.length !== 34) fail("le missioni non sono 34");
  for (const mission of data.missioni) {
    if (!same(sum(mission.programmi.map((p) => p.v)), mission.v)) fail(`missione ${mission.code}: programmi e totale diversi`);
    if (!same(sum(mission.programmi.map((p) => p.governo)), mission.governo)) fail(`missione ${mission.code}: confronto con il Governo incompleto`);
    if (mission.programmi.some((p) => p.rimborso?.length !== 3 || p.rimborso.some((r, i) => !(r >= 0 && r <= p.v[i])))) fail(`missione ${mission.code}: rimborso dei prestiti non valido`);
  }
  for (const side of ["camera", "governo"] as const) {
    const totals = data.totali[side];
    if (!same(sum(data.missioni.map((m) => (side === "camera" ? m.v : m.governo))), totals.totale)) fail(`totale ${side} diverso dalle missioni`);
    if (!same(sum([totals.speseFinali, totals.rimborsoDebito]), totals.totale)) fail(`spese finali e rimborso ${side} non danno il totale`);
    if (!same(sum(data.missioni.map(rimborso)), totals.rimborsoDebito)) fail(`rimborso dei prestiti ${side} diverso dai programmi`);
  }
  const taxes = data.categorieEntrate.find((r) => r.titolo === "TITOLO I" && r.label === "TOTALE");
  if (!taxes || !same(sum(data.imposte.map((r) => r.camera)), taxes.v)) fail("imposte e totale diversi");
  const last = data.anno2026;
  const pairs = (rows: (Coppia | null | undefined)[]) => [0, 1].map((i) => rows.reduce((a, r) => a + (r ? r[i] : 0), 0));
  if (data.missioni.some((m) => !last.missioni[m.code]) || !same(pairs(Object.values(last.missioni)), last.speseFinali)) fail("missioni del 2026 e totale diversi");
  if (last.categorieSpese.length !== data.categorieSpese.length || !same(pairs(last.categorieSpese), last.speseFinali)) fail("categorie del 2026 e totale diversi");
  if (data.imposte.some((t) => !last.imposte[t.id])) fail("imposta del 2026 assente");
  if (!data.fisco?.length) fail("modifiche alle tasse assenti");
  for (const f of data.fisco) {
    if (!["meno", "piu", "regole", "tolte"].includes(f.gruppo)) fail(`${f.nome}: gruppo sconosciuto`);
    if (f.gruppo === "tolte" ? f.paginaDossier === null : !f.comma || !f.pagina) fail(`${f.nome}: fonte assente`);
  }
  const vote = data.opzioneDonna?.voto;
  if (!vote || vote.presenti !== vote.favorevoli + vote.contrari + vote.astenuti || (vote.esito === "approvato") !== (vote.favorevoli > vote.contrari)) fail("voto su Opzione donna non valido");
  if (!data.opzioneDonna.emendamenti.length || data.opzioneDonna.emendamenti.some((a) => !["votato", "chiusura"].includes(a.esito) || (a.esito === "votato" && !a.segnalato))) fail("emendamenti su Opzione donna senza esito");
  for (const order of data.ordini) {
    const rows = data.beneficiari.filter((b) => b.odg === order.numero);
    if (rows.length !== order.righe || order.cent.some((c, i) => c !== rows.reduce((a, r) => a + (r.cent[i] ?? 0), 0))) fail(`ordine del giorno ${order.numero}: righe e totale diversi`);
  }
  if (data.ordini.reduce((a, o) => a + o.righe, 0) !== data.beneficiari.length) fail("beneficiari senza ordine del giorno");
  for (const b of data.beneficiari) {
    if (!Object.hasOwn(CATEGORIA_LABELS, b.categoria)) fail(`contributo ${b.id}: categoria sconosciuta`);
    if (b.istat && (!Object.hasOwn(data.punti, b.istat) || data.punti[b.istat].regione !== b.regione)) fail(`contributo ${b.id}: Comune senza un punto nella sua Regione`);
  }
  for (const fund of data.fondi) {
    const orders = data.ordini.filter((o) => o.fondo === fund.comma);
    if (fund.assegnatoCent.some((c, i) => c !== orders.reduce((a, o) => a + o.cent[i], 0) || c > fund.dotazioneCent[i])) fail(`comma ${fund.comma}: assegnato non coerente`);
  }
  return data;
}

export const programma = (data: ManovraTriennio, code: string): Programma =>
  data.missioni.flatMap((m) => m.programmi).find((p) => p.code === code) ?? fail(`programma ${code} assente`);
export const missione = (data: ManovraTriennio, code: number): Missione => data.missioni.find((m) => m.code === code) ?? fail(`missione ${code} assente`);
export const categoria = (data: ManovraTriennio, label: string) =>
  [...data.categorieSpese, ...data.categorieEntrate].find((r) => r.label.toLowerCase() === label.toLowerCase()) ?? fail(`categoria ${label} assente`);

export type Fetta = { id: string; label: string; detail: string; euro: number; su100: number };

/** Final spending of 2027 on a base of 100 euro: debt repayment is a loan paid back with a new loan, not spending. */
export function cento(data: ManovraTriennio): Fetta[] {
  const m = (code: number) => spesaFinale(missione(data, code))[0];
  const health = programma(data, "3.6").v[0];
  const { speseFinali } = data.totali.camera;
  const rows: [string, string, string, number][] = [
    ["fisco", "Fisco: rimborsi, vincite e riscossione", "Rimborsi d’imposta, vincite dei giochi, Agenzie fiscali", m(29)],
    ["pensioni", "Pensioni e previdenza", "Quello che lo Stato versa all’INPS, oltre ai contributi", m(25)],
    ["interessi", "Interessi e gestione del debito", "Il costo del debito, senza la restituzione dei prestiti", m(34)],
    ["sanita", "Sanità", "La parte del Servizio sanitario pagata dallo Stato, più il Ministero", health + m(20)],
    ["sociale", "Famiglia, disabilità e sociale", "Assegno unico, invalidità civile, assegno sociale", m(24)],
    ["territori", "Regioni, Province e Comuni", "Trasferimenti e quote di tasse, sanità esclusa", m(3) - health],
    ["scuola", "Scuola, università e ricerca", "Dall’infanzia al dottorato", m(22) + m(23) + m(17)],
    ["imprese", "Imprese ed energia", "Quasi metà paga i bonus edilizi, superbonus compreso", m(11) + m(10)],
    ["sicurezza", "Sicurezza, giustizia e soccorso", "Polizia, tribunali, carceri, vigili del fuoco, protezione civile", m(7) + m(6) + m(8)],
    ["europa", "Europa ed esteri", "Il contributo all’Unione europea e la rete diplomatica", m(4)],
    ["difesa", "Difesa", "Forze armate, Carabinieri e armamenti", m(5)],
    ["trasporti", "Trasporti e infrastrutture", "Ferrovie, strade, porti, trasporto locale", m(13) + m(14)],
    ["lavoro", "Lavoro", "Cassa integrazione, disoccupazione, politiche attive", m(26)],
  ];
  const listed = rows.reduce((a, r) => a + r[3], 0);
  rows.sort((a, b) => b[3] - a[3]);
  rows.push(["altro", "Tutto il resto", "Cultura, ambiente, agricoltura, sport, organi costituzionali, fondi di riserva", speseFinali[0] - listed]);
  return rows.map(([id, label, detail, euro]) => ({ id, label, detail, euro, su100: (100 * euro) / speseFinali[0] }));
}

/** The 34 missions in everyday words. Where the official name misleads, ours says what is inside. */
export const MISSIONI_PAROLE: Record<number, string> = {
  1: "Parlamento, Quirinale e Palazzo Chigi", 2: "Prefetture e uffici dello Stato sul territorio", 3: "Regioni, Province e Comuni, sanità compresa",
  4: "Unione europea ed esteri", 5: "Difesa", 6: "Giustizia", 7: "Polizia e sicurezza", 8: "Vigili del fuoco e protezione civile", 9: "Agricoltura e pesca",
  10: "Energia", 11: "Imprese, bonus edilizi compresi", 12: "Concorrenza e consumatori", 13: "Trasporti", 14: "Strade e opere pubbliche", 15: "Comunicazioni, poste ed editoria",
  16: "Commercio con l’estero", 17: "Ricerca", 18: "Ambiente", 19: "Casa", 20: "Ministero della Salute e prevenzione", 21: "Cultura", 22: "Scuola", 23: "Università",
  24: "Famiglia, disabilità e sociale", 25: "Pensioni", 26: "Lavoro", 27: "Immigrazione e rapporti con le religioni", 28: "Fondi per il Mezzogiorno e i territori", 29: "Fisco: rimborsi, vincite e riscossione",
  30: "Giovani e sport", 31: "Turismo", 32: "Uffici e servizi comuni dei ministeri", 33: "Riserve da assegnare durante l’anno", 34: "Interessi e gestione del debito",
};
/** The best known taxes, by the name people use. */
const IMPOSTE_PAROLE: Record<string, string> = {
  "Imposta sul reddito delle persone fisiche": "IRPEF, l’imposta sui redditi delle persone", "Imposta sul reddito delle societa'": "IRES, l’imposta sugli utili delle società", "Imposta sul valore aggiunto": "IVA",
  "Imposte sostitutive di imposte sui redditi": "Imposte sostitutive, come quelle sui risparmi", "Accise sui prodotti energetici, sull'energia elettrica e sul gas naturale": "Accise su carburanti, luce e gas",
  "Entrate da vendita di generi di monopolio": "Tabacchi", "Tasse e imposte da attività di gioco": "Giochi",
};
export const nomeImposta = (t: { id: string; label: string }) => `${IMPOSTE_PAROLE[t.label] ?? t.label.replace(/a'(?=\s|,|$)/gu, "à")}${t.id.startsWith("1.2") ? ", una tantum" : ""}`;

export type Confronto = { id: string; label: string; ufficiale: string; prima: number; previsto: number; ora: number; delta: number; nuovo: number; page: number };

/** Missions, 2026 law against the new 2027: `previsto` is what the 2026 law already wrote for 2027. Largest change first. */
export function confronto2026(data: ManovraTriennio): Confronto[] {
  return data.missioni.map((m) => {
    const [prima, previsto] = data.anno2026.missioni[m.code];
    const ora = spesaFinale(m)[0];
    return { id: String(m.code), label: MISSIONI_PAROLE[m.code], ufficiale: m.label, prima, previsto, ora, delta: ora - prima, nuovo: ora - previsto, page: m.page };
  }).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}

export type Cambio = { id: string; label: string; contesto: string; delta: Triple; v: Triple; page: number };

/** What the Chamber changed, programme by programme. Health research only moved from one programme to a new one. */
const SPOSTAMENTI = new Set(["17.20", "17.24"]);
export function cambiamenti(data: ManovraTriennio, limit: number): Cambio[] {
  const rows: Cambio[] = [];
  for (const mission of data.missioni) for (const p of mission.programmi) {
    if (SPOSTAMENTI.has(p.code)) continue;
    const delta = p.v.map((x, i) => x - p.governo[i]) as Triple;
    if (delta[0] !== 0) rows.push({ id: p.code, label: p.label, contesto: mission.label, delta, v: p.v.map((x, i) => x - p.rimborso[i]) as Triple, page: p.page });
  }
  return rows.sort((a, b) => Math.abs(b.delta[0]) - Math.abs(a.delta[0])).slice(0, limit);
}

export const biennio = (b: Pick<Beneficiario, "cent">): number => (b.cent[0] ?? 0) + (b.cent[1] ?? 0);

export type Gruppo = { key: string; cent: number; righe: number };
export function raggruppa(rows: readonly Beneficiario[], key: (b: Beneficiario) => string | null): Gruppo[] {
  const map = new Map<string, Gruppo>();
  for (const row of rows) {
    const k = key(row);
    if (k === null) continue;
    const g = map.get(k) ?? { key: k, cent: 0, righe: 0 };
    g.cent += biennio(row);
    g.righe += 1;
    map.set(k, g);
  }
  return [...map.values()].sort((a, b) => b.cent - a.cent || a.key.localeCompare(b.key, "it"));
}

/** What the map needs, and nothing else: rows are tuples to keep the page light. */
export type RigaMappa = readonly [punto: number, categoria: Categoria, euro: number, nome: string, scopo: string, pagina: number];
export type DatiMappa = { luoghi: { istat: string; nome: string; provincia: string; regione: string; x: number; y: number; abitanti: number }[]; righe: RigaMappa[]; fuori: { righe: number; euro: number } };

const accorcia = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, text.lastIndexOf(" ", max))}…`);

/** `residenti` by ISTAT code: a place without them is an error, never a zero denominator. */
export function datiMappa(data: ManovraTriennio, residenti: Readonly<Record<string, number>>): DatiMappa {
  const codes = Object.keys(data.punti).sort();
  const index = new Map(codes.map((code, i) => [code, i]));
  const placed = data.beneficiari.filter((b) => b.istat !== null), rest = data.beneficiari.filter((b) => b.istat === null);
  return {
    luoghi: codes.map((istat) => ({ istat, ...data.punti[istat], abitanti: residenti[istat] ?? fail(`${istat}: residenti assenti`) })),
    righe: placed.sort((a, b) => biennio(b) - biennio(a) || a.id - b.id).map((b) => [index.get(b.istat!)!, b.categoria, biennio(b) / 100, accorcia(b.nome, 70), accorcia(b.finalita, 110), b.pagina]),
    fuori: { righe: rest.length, euro: rest.reduce((a, b) => a + biennio(b), 0) / 100 },
  };
}

export const PAGE_SIZE = 50;
export type Filtri = { q: string; regione: string; tipo: string; odg: string; categoria: string; comune: string; ordine: "" | "abitante"; pagina: number };
type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[’']/gu, " ").toLowerCase();

/** Untrusted query string: unknown values fall back to «no filter», lengths are bounded. */
export function leggiFiltri(params: Params, data: ManovraTriennio): Filtri {
  const regione = one(params.regione), tipo = one(params.tipo), odg = one(params.odg), page = Number.parseInt(one(params.pagina), 10);
  return {
    q: one(params.q).trim().slice(0, 80),
    regione: regione === "nd" || data.beneficiari.some((b) => b.regione === regione) ? regione : "",
    tipo: Object.hasOwn(TIPO_LABELS, tipo) ? tipo : "",
    odg: data.ordini.some((o) => String(o.numero) === odg) ? odg : "",
    categoria: Object.hasOwn(CATEGORIA_LABELS, one(params.categoria)) ? one(params.categoria) : "",
    comune: Object.hasOwn(data.punti, one(params.comune)) ? one(params.comune) : "",
    ordine: one(params.ordine) === "abitante" ? "abitante" : "",
    pagina: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}

/** Ordered by amount, or by amount per resident of the Comune: there the rows without a Comune come last. */
export function filtraBeneficiari(data: ManovraTriennio, f: Filtri, residenti: Readonly<Record<string, number>> = {}): Beneficiario[] {
  const rank = (b: Beneficiario) => (f.ordine !== "abitante" ? biennio(b) : b.istat && residenti[b.istat] ? biennio(b) / residenti[b.istat] : -1);
  const words = fold(f.q).split(/\s+/u).filter(Boolean).slice(0, 6);
  return data.beneficiari
    .filter((b) => (!f.regione || (f.regione === "nd" ? b.regione === null : b.regione === f.regione)) && (!f.tipo || b.tipo === f.tipo) && (!f.odg || String(b.odg) === f.odg) && (!f.categoria || b.categoria === f.categoria) && (!f.comune || b.istat === f.comune))
    .filter((b) => {
      if (!words.length) return true;
      const text = fold(`${b.nome} ${b.finalita} ${b.provincia ?? ""} ${b.istat ? data.punti[b.istat].nome : ""}`);
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => rank(b) - rank(a) || biennio(b) - biennio(a) || a.id - b.id);
}

/** «14 e 18», «694 e 695»: every paragraph an item comes from. */
export const elencoCommi = (commi: readonly string[]) => `${commi.length > 1 ? "Commi" : "Comma"} ${new Intl.ListFormat("it").format(commi)}`;

const N1 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const N0 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const N2 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
export const mld = (euro: number) => N1.format(euro / 1e9);
/** Millions as written in the study: decimals only below 100. */
export const mln = (value: number) => (Math.abs(value) >= 100 || Number.isInteger(value) ? N0.format(value) : N1.format(value));
export const euroCent = (cent: number) => `${cent % 100 === 0 ? N0.format(cent / 100) : N2.format(cent / 100)} €`;
export const segno = (value: number, text: string) => (value > 0 ? `+${text.replace("-", "")}` : value < 0 ? `−${text.replace("-", "")}` : text);
export const pdfPage = (data: ManovraTriennio, id: string, page: number) => `${(data.sources.find((s) => s.id === id) ?? fail(`fonte ${id} assente`)).url}#page=${page}`;
