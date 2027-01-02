/**
 * Gli anni pubblicati da DVNS Appalti. Ogni anno ha il suo schema nel database, costruito
 * con la stessa procedura. Per aggiungerne uno basta una voce in EDIZIONI: pagine, ricerca
 * e selettore dell'anno la leggono da qui.
 *
 * Qui stanno solo scelte editoriali e parametri di metodo, mai cifre lette dai dati.
 */
export type Edizione = Readonly<{
  anno: number;
  /** Schema PostgreSQL dell'anno. Entra nel testo SQL: solo lettere minuscole, cifre e trattino basso. */
  schema: string;
  tabellaOffertaUnica: string;
  /** Contratti da leggere con cautela: avviso visibile ed esclusione dalle classifiche. */
  casiDaVerificare: readonly string[];
  /** Soglie ordinarie dell'affidamento diretto in vigore nell'anno (art. 50 d.lgs. 36/2023). */
  soglie: Readonly<{ serviziForniture: number; lavori: number; bassa: number }>;
}>;

export const EDIZIONI: readonly Edizione[] = [
  {
    anno: 2025,
    schema: "dvns_appalti_2025",
    tabellaOffertaUnica: "agg_single_bid_2025",
    casiDaVerificare: ["B737822CB8"],
    soglie: { serviziForniture: 140_000, lavori: 150_000, bassa: 40_000 },
  },
];

export const ANNO_PREDEFINITO = 2025;

const IDENTIFICATORE = /^[a-z][a-z0-9_]{0,62}$/;

export function edizione(anno: number, edizioni: readonly Edizione[] = EDIZIONI): Edizione | null {
  const trovata = edizioni.find((e) => e.anno === anno);
  if (!trovata) return null;
  if (!IDENTIFICATORE.test(trovata.schema) || !IDENTIFICATORE.test(trovata.tabellaOffertaUnica)) {
    throw new Error(`DVNS Appalti: identificatore non valido per il ${anno}`);
  }
  return trovata;
}

export function anniDisponibili(edizioni: readonly Edizione[] = EDIZIONI): number[] {
  return edizioni.map((e) => e.anno).sort((a, b) => b - a);
}

/** Un anno assente, ripetuto o non pubblicato riporta all'anno predefinito. */
export function leggiAnno(valore: unknown, edizioni: readonly Edizione[] = EDIZIONI): number {
  if (typeof valore !== "string" || !/^\d{4}$/.test(valore)) return ANNO_PREDEFINITO;
  const anno = Number(valore);
  return edizioni.some((e) => e.anno === anno) ? anno : ANNO_PREDEFINITO;
}

/** Per gli indirizzi con l'anno nel percorso: un anno non pubblicato è un 404. */
export function annoPubblicato(valore: string, edizioni: readonly Edizione[] = EDIZIONI): number | null {
  return /^\d{4}$/.test(valore) && edizioni.some((e) => e.anno === Number(valore)) ? Number(valore) : null;
}

export const VISTE = ["affidamenti-ripetuti", "concentrazione", "offerta-unica", "importi-anomali", "metodo"] as const;
export type Vista = (typeof VISTE)[number];

export function isVista(valore: string): valore is Vista {
  return (VISTE as readonly string[]).includes(valore);
}

/**
 * Le pagine in cache non leggono parametri: l'anno predefinito sta negli indirizzi brevi,
 * gli altri sotto /appalti/anni/AAAA.
 */
export function percorso(anno: number, vista?: Vista): `/${string}` {
  const base = anno === ANNO_PREDEFINITO ? "/appalti" : `/appalti/anni/${anno}`;
  return (vista ? `${base}/${vista}` : base) as `/${string}`;
}

export const CIG = /^[0-9A-Z]{10}$/;
export const IMPRESA = /^op-[0-9]{8}$/;
export const ENTE = /^(?:ipa:[A-Za-z0-9_-]{1,100}|authority-(?:[0-9]{8}|unknown))$/;

export function normalizzaCig(valore: string): string | null {
  const cig = valore.trim().toUpperCase();
  return CIG.test(cig) ? cig : null;
}

export function percorsoContratto(cig: string, anno: number = ANNO_PREDEFINITO): `/${string}` {
  return `/appalti/contratti/${encodeURIComponent(cig)}${anno === ANNO_PREDEFINITO ? "" : `?anno=${anno}`}`;
}

// Le schede esistenti mostrano l'anno predefinito: per gli altri si passa dalla ricerca.
export function percorsoImpresa(ref: string | null | undefined, anno: number = ANNO_PREDEFINITO): `/${string}` | null {
  if (!ref || !IMPRESA.test(ref)) return null;
  return anno === ANNO_PREDEFINITO ? `/appalti/operatori/${ref}` : `/appalti/cerca?impresa=${ref}&anno=${anno}`;
}

/** Gli enti di IndicePA hanno già una pagina; per gli altri la scheda è la ricerca filtrata. */
export function percorsoEnte(ente: Readonly<{ id: string; ipa: string | null }>, anno: number = ANNO_PREDEFINITO): `/${string}` {
  if (ente.ipa && anno === ANNO_PREDEFINITO) return `/enti/${encodeURIComponent(ente.ipa)}/appalti`;
  const params = new URLSearchParams({ ente: ente.id });
  if (anno !== ANNO_PREDEFINITO) params.set("anno", String(anno));
  return `/appalti/cerca?${params}`;
}

export const anacCigUrl = (cig: string) =>
  `https://dati.anticorruzione.it/superset/dashboard/dettaglio_cig/?cig=${encodeURIComponent(cig)}`;
