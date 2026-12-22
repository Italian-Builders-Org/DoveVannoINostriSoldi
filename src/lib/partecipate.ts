import { createHash } from "node:crypto";

/**
 * Società partecipate (issue #1072): tipi, controlli e ricerca.
 * I due file sono generati da scripts/etl/partecipate_1072_sito.py; lo studio porta
 * l'impronta dell'elenco, così le due pagine non possono mostrare estrazioni diverse.
 */

export const ANNI = [2019, 2020, 2021, 2022, 2023] as const;
export const ANNI_ANAC = [2019, 2020, 2021, 2022, 2023, 2024, 2025] as const;
export const CATEGORIE = ["legale", "gestionale", "fiscale_contabile", "revisione_audit"] as const;
export type Categoria = (typeof CATEGORIE)[number];
export const CATEGORIA_LABEL: Record<Categoria, string> = {
  legale: "Servizi legali",
  gestionale: "Consulenza gestionale",
  fiscale_contabile: "Fisco e contabilità",
  revisione_audit: "Revisione dei conti",
};
export const REGIONI = [
  "Abruzzo", "Basilicata", "Calabria", "Campania", "Emilia-Romagna", "Friuli-Venezia Giulia", "Lazio", "Liguria", "Lombardia", "Marche",
  "Molise", "Piemonte", "Puglia", "Sardegna", "Sicilia", "Toscana", "Trentino-Alto Adige", "Umbria", "Valle d'Aosta", "Veneto",
] as const;

export type Totale = { n: number; eur: number };
export type Fascia = { da: number; legale: number; altro: number };
export type Consulenze = Totale & {
  /** Contratti trovati ma non sommati: importo mancante, sospetto o servizio diverso. */
  fuori: number;
  anni?: [number, number][];
  categorie?: Partial<Record<Categoria, [number, number]>>;
  diretti?: [number, number];
  fornitori?: ({ cf: string; nome: string } & Totale)[];
  altriFornitori?: number;
  contratti?: { cig: string; data: string; cat: Categoria; eur: number; diretto: boolean; fornitore: string | null }[];
};
export type Societa = {
  cf: string;
  nome: string;
  denominazione?: string;
  regione: string | null;
  comune: string | null;
  stato: string | null;
  settore: string | null;
  controllo: boolean;
  quotata: boolean;
  addetti: number | null;
  /** 2019-2023; null = non dichiarato, diverso da 0. */
  risultati: (number | null)[];
  produzione: number | null;
  patrimonio: number | null;
  soci: [string, number][];
  nSoci: number;
  pagamenti: (number | null)[];
  /** Posizioni di `pagamenti` incompatibili con gli altri anni. */
  anomali: number[];
  perditeRicorrenti?: number;
  consulenze?: Consulenze;
  fuoriCensimento?: boolean;
};
export type SocietaConsulenze = Societa & { consulenze: Required<Consulenze> };

export type Studio = {
  schemaVersion: 1;
  elenco: { sha256: string; societa: number; controllate: number };
  totali: Totale & { societa: number; perimetro: number; diretti: Totale };
  categorie: Record<Categoria, Totale>;
  anni: (Totale & { anno: number; sotto40: Totale })[];
  procedure: Record<"diretto" | "adesione_in_house" | "negoziata" | "gara" | "altro", Totale>;
  tipiFornitore: Record<string, Totale>;
  societa: ({ cf: string; nome: string; categorie: Record<Categoria, number> } & Totale)[];
  fornitori: ({ cf: string; nome: string; clienti: number } & Totale)[];
  primi10Eur: number;
  soglia: {
    eur: number; diretti: number; fasce: Fascia[]; altreProcedure: Fascia[]; prima: Fascia[];
    vicini: Totale; vicineSocieta: number; peso: { nome: string; n: number }[];
  };
  ripetuti: {
    minimo: number; n: number; eur: number; soloLegali: number;
    coppie: { cf: string; societa: string; cfFornitore: string; fornitore: string; legale: boolean; contratti: { cig: string; data: string; eur: number }[] }[];
  };
  perdite: {
    anniInPerdita: { anni: number; n: number }[]; n: number; perditeLordeEur: number; nettoEur: number;
    prime: { cf: string; nome: string; regione: string | null; stato: string; controllo: boolean; lordeEur: number; risultati: number[] }[];
    regioni: { nome: string; osservate: number; ricorrenti: number }[];
    consulenze: Totale;
  };
  crediti: { cf: string; nome: string; anno: number; eur: number; nota: string }[];
  contenzioso: { cf: string; nome: string; anno: number; tipo: string; voce: string; eur: number; pagina: number }[];
  corteConti: { societa: string; cf: string | null; ente: string; sezione: string; delibera: string; deposito: string; citazione: string; permalink: string }[];
  bilanci: { id: string; cf: string; nome: string; titolo: string; url: string }[];
};

const somma = (valori: Iterable<number>) => [...valori].reduce((a, b) => a + b, 0);

/** Un numero che non torna tra le viste dello studio blocca la pagina. */
export function validaStudio(input: unknown): Studio {
  const s = input as Studio;
  if (s?.schemaVersion !== 1) throw new Error("Studio partecipate: versione inattesa.");
  const viste: [string, Totale[]][] = [
    ["categorie", Object.values(s.categorie)], ["anni", s.anni], ["procedure", Object.values(s.procedure)], ["tipi di fornitore", Object.values(s.tipiFornitore)],
  ];
  for (const [nome, righe] of viste) {
    if (somma(righe.map((r) => r.n)) !== s.totali.n || Math.abs(somma(righe.map((r) => r.eur)) - s.totali.eur) > righe.length) {
      throw new Error(`Studio partecipate: la vista ${nome} non torna con il totale.`);
    }
  }
  const ricorrenti = somma(s.perdite.anniInPerdita.filter((r) => r.anni >= 4).map((r) => r.n));
  if (ricorrenti !== s.perdite.n || somma(s.perdite.regioni.map((r) => r.ricorrenti)) !== s.perdite.n) {
    throw new Error("Studio partecipate: le perdite ricorrenti non tornano.");
  }
  return s;
}

export function validaElenco(bytes: Uint8Array, atteso: Studio["elenco"]): Societa[] {
  if (createHash("sha256").update(bytes).digest("hex") !== atteso.sha256) {
    throw new Error("Elenco partecipate: il file non corrisponde allo studio.");
  }
  const { societa } = JSON.parse(Buffer.from(bytes).toString("utf8")) as { societa: Societa[] };
  if (societa.length !== atteso.societa) throw new Error("Elenco partecipate: numero di società inatteso.");
  return societa;
}

export const PER_PAGINA = 25;
export const RICERCA_MAX = 80;
export const FILTRI = { tutte: "Tutte", consulenze: "Con consulenze", perdita: "In perdita 4 o 5 anni su 5", controllo: "A controllo pubblico" } as const;
export const ORDINI = { consulenze: "Consulenze", risultato: "Perdita nel 2023", nome: "Nome" } as const;
export type Ricerca = { q: string; regione: string; filtro: keyof typeof FILTRI; ordina: keyof typeof ORDINI; pagina: number };

const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
export const normalizza = (testo: string) =>
  testo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[.']/g, (c) => (c === "." ? "" : " ")).replace(/[^a-z0-9]+/g, " ").trim();

export function leggiRicerca(params: Record<string, string | string[] | undefined>): Ricerca {
  const regione = uno(params.regione);
  const filtro = uno(params.filtro);
  const ordina = uno(params.ordina);
  const pagina = Number(uno(params.pagina));
  return {
    q: uno(params.q).trim().slice(0, RICERCA_MAX),
    regione: (REGIONI as readonly string[]).includes(regione) ? regione : "",
    filtro: Object.hasOwn(FILTRI, filtro) ? (filtro as Ricerca["filtro"]) : "tutte",
    ordina: Object.hasOwn(ORDINI, ordina) ? (ordina as Ricerca["ordina"]) : "consulenze",
    pagina: Number.isInteger(pagina) && pagina > 0 && pagina < 10_000 ? pagina : 1,
  };
}

export function urlRicerca(r: Ricerca, cambia: Partial<Ricerca> = {}): string {
  const v = { ...r, pagina: 1, ...cambia };
  const p = new URLSearchParams();
  if (v.q) p.set("q", v.q);
  if (v.regione) p.set("regione", v.regione);
  if (v.filtro !== "tutte") p.set("filtro", v.filtro);
  if (v.ordina !== "consulenze") p.set("ordina", v.ordina);
  if (v.pagina > 1) p.set("pagina", String(v.pagina));
  return `/partecipazioni/societa${p.size ? `?${p}` : ""}`;
}

type Indice = { nome: string; testo: string }[];
const indici = new WeakMap<readonly Societa[], Indice>();
function indice(societa: readonly Societa[]): Indice {
  let i = indici.get(societa);
  if (!i) {
    i = societa.map((s) => ({ nome: normalizza(s.nome), testo: ` ${normalizza(`${s.nome} ${s.denominazione ?? ""} ${s.comune ?? ""}`)} ${s.cf}` }));
    indici.set(societa, i);
  }
  return i;
}

/** Filtro in memoria: una passata sull'elenco, al massimo sei parole. */
export function cercaSocieta(societa: readonly Societa[], r: Ricerca) {
  const testi = indice(societa);
  const q = normalizza(r.q);
  const parole = q.split(" ").filter(Boolean).slice(0, 6);
  const trovate: { s: Societa; punti: number }[] = [];
  societa.forEach((s, i) => {
    if (r.regione && s.regione !== r.regione) return;
    if (r.filtro === "perdita" && !s.perditeRicorrenti) return;
    if (r.filtro === "controllo" && !s.controllo) return;
    if (r.filtro === "consulenze" && !s.consulenze?.n) return;
    if (r.ordina === "risultato" && s.risultati[4] === null) return;
    const { nome, testo } = testi[i];
    // Ogni parola cercata deve essere l'inizio di una parola del nome, del Comune o del codice.
    if (!parole.every((p) => testo.includes(` ${p}`))) return;
    trovate.push({ s, punti: !q ? 0 : nome === q ? 3 : nome.startsWith(q) ? 2 : ` ${nome} `.includes(` ${q} `) ? 1 : 0 });
  });
  const valore = (s: Societa) => (r.ordina === "risultato" ? -(s.risultati[4] as number) : r.ordina === "consulenze" ? (s.consulenze?.eur ?? -1) : 0);
  trovate.sort((a, b) => b.punti - a.punti || valore(b.s) - valore(a.s) || a.s.nome.localeCompare(b.s.nome, "it"));
  const pagine = Math.max(1, Math.ceil(trovate.length / PER_PAGINA));
  const pagina = Math.min(r.pagina, pagine);
  return { totale: trovate.length, pagine, pagina, righe: trovate.slice((pagina - 1) * PER_PAGINA, pagina * PER_PAGINA).map((t) => t.s) };
}

export const cigUrl = (cig: string) => `https://dati.anticorruzione.it/superset/dashboard/dettaglio_cig/?cig=${encodeURIComponent(cig)}`;
