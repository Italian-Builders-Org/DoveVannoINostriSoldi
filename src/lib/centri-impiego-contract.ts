/** Job centres: funds, hires and GOL results by region (scripts/etl/centri_impiego.py). Money in cents; null = the source gives no figure. */
const COLONNE = [
  "potNazionali", "potPnrr", "personaleD", "personaleE", "golRiparto2021", "golRiparto2023", "golRiparto2025",
  "golAssegnate", "golImpegni", "golSpesa", "presiInCarico", "beneficiari", "formati", "raggiunti", "conPolitica",
  "baseOccupati", "occupati", "nuoviOccupati", "base180", "occupati180", "base60", "occupati60", "posti", "assunti2022",
  "assunti2023", "quota2025", "provinceIndeterminato", "provinceDeterminato", "potPnrrPagato",
] as const;
export type Colonna = (typeof COLONNE)[number];
export type Riga = Readonly<{ regione: string } & Record<Colonna, number | null>>;
export type Fonte = Readonly<{ id: string; nome: string; ente: string; url: string; periodo: string; licenza: string }>;
export type Nazionali = Readonly<{
  golDotazione: readonly Readonly<{ da: string; euro: string }>[];
  golMisureNazionali: string;
  potenziamentoNazionale: Readonly<{ euro: string }>;
  potenziamentoPnrrIniziale: string;
  potenziamentoPnrrInEssere: string;
  potenziamento2019: Readonly<{ stanziato: string; impegnato: string; pagato: string }>;
  potenziamentoSpesaDichiarata: Readonly<{ euro: string; al: string }>;
  golSpesaDichiarata: Readonly<{ euro: string; al: string }>;
  personaleSpesa2024: Readonly<{ quota: number }>;
  piemonteProvince: Readonly<{ ricevuti: string; agenzia: string }>;
  funzionamentoAnnuo: string;
  obiettivi: readonly Readonly<{ id: string; previsto: number; raggiunto: number }>[];
}>;
export type CentriImpiego = Readonly<{
  observedAt: string; pagamentiPnrrAl: string; regioni: readonly Riga[]; italia: Riga; nazionali: Nazionali; fonti: readonly Fonte[];
}>;

const fail = (message: string): never => { throw new Error(`centri-impiego: ${message}`); };
const SENZA_TOTALE = "quota2025";

export function assertCentriImpiego(value: unknown): CentriImpiego {
  const root = value as { schemaVersion?: number; datasetId?: string; observedAt?: string; pagamentiPnrrAl?: string; nazionali?: Nazionali; fonti?: Fonte[]; regioni?: { columns: unknown[]; rows: unknown[][]; totals: unknown[] } };
  const { regioni: tabella, nazionali, fonti } = root ?? {};
  if (root?.schemaVersion !== 1 || root.datasetId !== "centri-impiego" || !tabella || !nazionali || !fonti) return fail("formato non riconosciuto");
  if (tabella.columns.join() !== ["regione", ...COLONNE].join()) fail("colonne diverse da quelle attese");
  const riga = ([nome, ...celle]: unknown[]): Riga => {
    if (typeof nome !== "string" || celle.length !== COLONNE.length) fail("riga incompleta");
    if (celle.some((c) => c !== null && (typeof c !== "number" || !Number.isFinite(c)))) fail(`${String(nome)}: valore non numerico`);
    return { regione: nome, ...Object.fromEntries(COLONNE.map((c, i) => [c, celle[i]])) } as Riga;
  };
  const regioni = tabella.rows.map(riga), italia = riga(tabella.totals);
  if (regioni.length !== 21 || new Set(regioni.map((r) => r.regione)).size !== 21) fail("servono venti Regioni, con Trento e Bolzano al posto del Trentino-Alto Adige");
  for (const colonna of COLONNE) {
    const somma = regioni.reduce((n, r) => n + (r[colonna] ?? 0), 0);
    if (colonna === SENZA_TOTALE ? italia[colonna] !== null : italia[colonna] !== somma) fail(`${colonna}: il totale non è la somma delle Regioni`);
  }
  if (fonti.length === 0 || fonti.some((f) => !f.url.startsWith("https://"))) fail("fonte senza indirizzo");
  return { observedAt: String(root.observedAt), pagamentiPnrrAl: String(root.pagamentiPnrrAl), regioni, italia, nazionali, fonti };
}

export const centesimi = (euro: string): number => Math.round(Number(euro) * 100);

/** Strengthening of the centres before the cut of November 2025, with the 400 million already in the State budget counted once. */
export function potenziamentoSenzaDoppioni(n: Nazionali): number {
  return centesimi(n.potenziamentoNazionale.euro) + centesimi(n.potenziamentoPnrrIniziale) - centesimi(n.potenziamentoPnrrInEssere);
}
