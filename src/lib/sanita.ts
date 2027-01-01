export type Serie = readonly number[];
type Dotazione = readonly (number | null)[];
export type VoceRegionale = "spesa" | "risultato" | "finanziamento" | "personale" | "farmaci" | "beniServizi" | "farmacie" | "medicinaBase" | "privati" | "cittadini";
export type Regione = Readonly<Record<VoceRegionale, Serie> & { id: string; nome: string; mappa: string; popolazione: Serie; letti: Dotazione; medici: Dotazione; vita: Dotazione; rinunce: Dotazione }>;
export type Componente = "personale" | "beniServizi" | "privati" | "farmacie" | "medicinaBase" | "altro";
export type Intervento = Readonly<{ id: string; nome: string; mediana: Dotazione; media: Dotazione; oltre3mesi: Dotazione }>;
export type Paese = Readonly<{ id: string; nome: string; pil: number; pps: number; famiglie: number; provvisorio: boolean }>;
export type Sanita = Readonly<{
  aggiornato: string;
  fonti: readonly Readonly<{ id: string; nome: string; ente: string; url: string; periodo: string }>[];
  anni: Serie;
  nazionale: Readonly<Record<"finanziamento" | "spesa" | "pil" | "popolazione", Serie>>;
  componenti: Readonly<Record<Componente, Serie>>;
  italia: Readonly<Record<Exclude<VoceRegionale, "cittadini">, Serie>>;
  anniDotazione: Serie; dotazione: Readonly<{ letti: Serie; medici: Serie }>;
  anniVita: Serie; vita: Serie; anniRinunceRegioni: Serie;
  regioni: readonly Regione[];
  cittadini: Readonly<{ totale: Serie; voci: Readonly<Record<string, Serie>> }>;
  ticket: Readonly<Record<"farmaciTicket" | "farmaciDifferenza" | "specialisticaTicket" | "specialisticaQuota", Serie>>;
  ricette: Readonly<{ farmaci: Serie; specialistica: Serie }>;
  rinunce: Readonly<{ anni: Serie } & Record<"italiaTutti" | "italiaPoveri" | "italiaRicchi" | "ueTutti" | "uePoveri" | "ueRicchi" | "costo" | "attesa", Serie>>;
  europa: Readonly<{ anno: number; paesi: readonly Paese[] }>;
  organico: readonly Readonly<{ id: string; nome: string; medici: number; mediciAnno: number; infermieri: number; infermieriAnno: number }>[];
  attese: Readonly<{ anni: Serie; interventi: readonly Intervento[] }>;
}>;

const somma = (righe: readonly Serie[], i: number) => righe.reduce((s, r) => s + r[i], 0);

/** Refuses a snapshot whose regions or components do not add up to the published national figures. */
export function parseSanita(value: unknown): Sanita {
  const d = value as Sanita;
  const esigi = (ok: boolean, che: string) => { if (!ok) throw new Error(`Sanità: ${che}`); };
  esigi(Array.isArray(d?.anni) && d.anni.length === 10 && d.anni.every((y, i) => y === d.anni[0] + i), "anni incompleti");
  esigi(d.regioni?.length === 21 && new Set(d.regioni.map((r) => r.id)).size === 21, "territori incompleti");
  d.anni.forEach((anno, i) => {
    for (const [voce, italia] of Object.entries(d.italia) as [keyof Sanita["italia"], Serie][]) {
      esigi(Math.abs(somma(d.regioni.map((r) => r[voce]), i) - italia[i]) <= 21, `${voce} ${anno}: le Regioni non sommano al totale`);
    }
    esigi(somma(d.regioni.map((r) => r.popolazione), i) === d.nazionale.popolazione[i], `popolazione ${anno}`);
    // The source publishes components in whole millions.
    esigi(Math.abs(somma(Object.values(d.componenti), i) - d.nazionale.spesa[i]) <= 2e8, `componenti ${anno}`);
    esigi(somma(Object.values(d.cittadini.voci), i) === d.cittadini.totale[i], `spesa dei cittadini ${anno}`);
    esigi(Math.abs(somma(d.regioni.map((r) => r.cittadini), i) - d.cittadini.totale[i]) <= 2e6, `spesa dei cittadini per regione ${anno}`);
  });
  return d;
}

/** Euros per inhabitant from an amount in cents. */
export const perAbitante = (cents: number, abitanti: number) => cents / 100 / abitanti;
