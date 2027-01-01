// The ten budget laws 2017-2026 comma by comma: contract of the snapshot written by
// scripts/etl/leggi_di_bilancio.py and the few views the study page needs.
// Every total shown is counted here again from the single recalls: a snapshot whose rows and
// totals disagree never reaches the page.

export const AZIONI = ["modifica", "abroga", "aumenta", "riduce", "proroga", "deroga"] as const;
export type Azione = (typeof AZIONI)[number];
export type Bersaglio = readonly [art: string, comma: string];

export type Legge = Readonly<{
  anno: number; legge: string; data: string; gazzetta: string; codice: string;
  articoli: number; commi: number; commiArt1: number; parole: number; paroleArt1: number; medianaArt1: number;
  commaPiuLungo: readonly [comma: number, parole: number];
}>;
export type LeggePrecedente = Readonly<{ anno: number; legge: string; data: string }>;
export type Richiamo = Readonly<{ da: number; art: number; comma: number; verso: number; azioni: readonly Azione[]; bersagli: readonly Bersaglio[]; virgolette?: true }>;
export type CommaRicorrente = Readonly<{ anno: number; art: string; comma: string; leggi: number; commi: number; perAnno: Readonly<Record<string, number>>; misura: boolean }>;
export type LeggiDiBilancio = Readonly<{
  schemaVersion: 1; version: string; controllato: string;
  precedenti: readonly LeggePrecedente[]; leggi: readonly Legge[]; richiami: readonly Richiamo[];
  riscontro: Readonly<{ soloLink: number; soloTesto: number }>;
  bersagli: readonly CommaRicorrente[];
}>;

export class LeggiDiBilancioError extends Error {}
const fail = (message: string): never => { throw new LeggiDiBilancioError(`Leggi di bilancio: ${message}`); };

const LEGGE = /^\d{2,3}\/\d{4}$/u;
const GIORNO = /^\d{4}-\d{2}-\d{2}$/u;
const NUMERO = /^\d+(?:-[a-z]+)?$/u;
const count = (value: unknown) => Number.isInteger(value) && (value as number) > 0;

/** Fail closed: identity of the laws, every recall inside them, and the ranking counted again. */
export function parseLeggiDiBilancio(raw: unknown): LeggiDiBilancio {
  const data = raw as LeggiDiBilancio;
  if (!data || data.schemaVersion !== 1 || !GIORNO.test(data.version) || !GIORNO.test(data.controllato)) fail("schema non riconosciuto");
  if (![data.precedenti, data.leggi, data.richiami, data.bersagli].every(Array.isArray)) fail("liste mancanti");
  if (data.leggi.length !== 10) fail(`${data.leggi.length} leggi invece di dieci`);
  const all = [...data.precedenti, ...data.leggi];
  all.forEach((row, i) => {
    if (row.anno !== all[0].anno + i || !LEGGE.test(row.legge) || !GIORNO.test(row.data)) fail(`legge fuori ordine: ${row.legge}`);
  });
  for (const row of data.leggi) {
    if (![row.articoli, row.commi, row.commiArt1, row.parole, row.paroleArt1, row.medianaArt1, ...row.commaPiuLungo].every(count)
      || row.commiArt1 > row.commi || row.paroleArt1 > row.parole || row.commaPiuLungo[0] > row.commiArt1) fail(`conteggi della legge ${row.legge}`);
  }
  const laws = new Map(data.leggi.map((row) => [row.anno, row]));
  const seen = new Set<string>();
  const ranking = new Map<string, { perAnno: Map<number, number>; misura: boolean }>();
  for (const row of data.richiami) {
    const law = laws.get(row.da) ?? fail(`richiamo di una legge sconosciuta: ${row.da}`);
    const key = `${row.da}.${row.art}.${row.comma}.${row.verso}`;
    if (seen.has(key)) fail(`richiamo ripetuto: ${key}`);
    seen.add(key);
    if (row.verso >= row.da || row.verso < all[0].anno) fail(`richiamo impossibile: ${key}`);
    if (!count(row.art) || !count(row.comma) || row.art > law.articoli || row.comma > (row.art === 1 ? law.commiArt1 : law.commi - law.commiArt1)) fail(`comma inesistente: ${key}`);
    if (row.azioni.some((a) => !AZIONI.includes(a)) || (row.virgolette && row.azioni.length)) fail(`azioni non riconosciute: ${key}`);
    for (const [art, comma] of row.bersagli) {
      if (!NUMERO.test(art) || !NUMERO.test(comma)) fail(`comma richiamato non valido: ${key}`);
      const id = commaId(row.verso, art, comma);
      const entry = ranking.get(id) ?? { perAnno: new Map(), misura: false };
      entry.perAnno.set(row.da, (entry.perAnno.get(row.da) ?? 0) + 1);
      entry.misura ||= row.art === 1;
      ranking.set(id, entry);
    }
  }
  const expected = [...ranking].filter(([, entry]) => entry.perAnno.size >= RICORRENTE_DA);
  if (expected.length !== data.bersagli.length) fail("elenco dei commi ricorrenti incompleto");
  for (const row of data.bersagli) {
    const entry = ranking.get(commaId(row.anno, row.art, row.comma)) ?? fail("comma ricorrente senza richiami");
    const total = [...entry.perAnno.values()].reduce((a, n) => a + n, 0);
    if (entry.perAnno.size !== row.leggi || total !== row.commi || entry.misura !== row.misura
      || Object.entries(row.perAnno).some(([year, n]) => entry.perAnno.get(Number(year)) !== n)) fail(`conteggio del comma ${commaId(row.anno, row.art, row.comma)}`);
  }
  return data;
}

/** A comma enters the ranking when at least this many of the ten laws recall it. */
export const RICORRENTE_DA = 6;
export const commaId = (anno: number, art: string, comma: string) => `${anno}.${art}.${comma}`;

/**
 * Normattiva address of an article. `originale` is the text published on the day; without it
 * the site shows the text in force today, which may have changed or been repealed.
 * There is no address for one comma: long articles are split in groups of one hundred, and a
 * link to a comma opens the first group whatever its number.
 */
export function normattiva(law: Pick<LeggePrecedente, "legge" | "data">, art: string | number, originale: boolean): string {
  return `https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:${law.data};${law.legge.split("/")[0]}${originale ? "@originale" : ""}~art${String(art).replace("-", "")}`;
}

export type RigaLegge = Legge & Readonly<{ richiamanti: number; richiamantiArt1: number; articoliRichiamanti: number; leggiRichiamate: number; versoPrecedente: number }>;

/** One row per law: how many commi, and how many articles, recall at least one earlier budget law. */
export function righeLeggi(data: LeggiDiBilancio): RigaLegge[] {
  return data.leggi.map((law) => {
    const rows = data.richiami.filter((r) => r.da === law.anno);
    const commi = new Set(rows.map((r) => `${r.art}.${r.comma}`));
    return {
      ...law,
      richiamanti: commi.size,
      richiamantiArt1: [...commi].filter((c) => c.startsWith("1.")).length,
      articoliRichiamanti: new Set(rows.map((r) => r.art)).size,
      leggiRichiamate: new Set(rows.map((r) => r.verso)).size,
      versoPrecedente: rows.filter((r) => r.verso === law.anno - 1).length,
    };
  });
}

/** Recalls that do each thing, law by law. One comma can do more than one. */
export function azioniPerAnno(data: LeggiDiBilancio): { id: Azione | "rinvio"; totale: number; anni: number[] }[] {
  const has = (r: Richiamo, id: Azione | "rinvio") => (id === "rinvio" ? r.azioni.length === 0 : r.azioni.includes(id));
  return ([...AZIONI, "rinvio"] as const).map((id) => {
    const anni = data.leggi.map((law) => data.richiami.filter((r) => r.da === law.anno && has(r, id)).length);
    return { id, anni, totale: anni.reduce((a, n) => a + n, 0) };
  });
}

/** What the map in the browser receives: one short tuple per recall, grouped by citing and recalled law. */
export type RichiamoCompatto = readonly [art: number, comma: number, azioni: number, bersagli: string];
export type DatiMatrice = Readonly<{
  leggi: readonly LeggePrecedente[];
  /** Budget years of the ten citing laws. */
  anni: readonly number[];
  celle: Readonly<Record<string, readonly RichiamoCompatto[]>>;
}>;
export const cella = (da: number, verso: number) => `${da}-${verso}`;

/** «11-15, 29» for article 1, «art. 2: 197» for the others. */
export function elencoCommi(bersagli: readonly Bersaglio[]): string {
  const byArt = new Map<string, string[]>();
  for (const [art, comma] of bersagli) byArt.set(art, [...(byArt.get(art) ?? []), comma]);
  return [...byArt].map(([art, commi]) => {
    const parts: string[] = [];
    for (let i = 0; i < commi.length; i += 1) {
      let end = i;
      while (/^\d+$/u.test(commi[end]) && commi[end + 1] === String(Number(commi[end]) + 1)) end += 1;
      parts.push(end - i >= 2 ? `${commi[i]}-${commi[end]}` : commi[i]);
      if (end - i >= 2) i = end;
    }
    return `${art === "1" ? "" : `art. ${art}: `}${parts.join(", ")}`;
  }).join("; ");
}

export function datiMatrice(data: LeggiDiBilancio): DatiMatrice {
  const celle: Record<string, RichiamoCompatto[]> = {};
  for (const row of data.richiami) {
    const mask = row.azioni.reduce((sum, a) => sum | (1 << AZIONI.indexOf(a)), 0);
    (celle[cella(row.da, row.verso)] ??= []).push([row.art, row.comma, mask, elencoCommi(row.bersagli)]);
  }
  const recalled = new Set(data.richiami.map((r) => r.verso));
  const first = Math.min(...recalled);
  return {
    leggi: [...data.precedenti, ...data.leggi].filter((l) => l.anno >= first).map(({ anno, legge, data: day }) => ({ anno, legge, data: day })),
    anni: data.leggi.map((l) => l.anno),
    celle,
  };
}

/** What each recurring comma of the ranking is about, read in its text and in those that recall it. */
export const TITOLI: Readonly<Record<string, readonly [titolo: string, spiegazione: string]>> = {
  "2015.1.200": ["Fondo per esigenze indifferibili", "La riserva del Ministero dell'economia per le spese impreviste: molte misure prendono i soldi da qui."],
  "2017.1.449": ["Riparto del Fondo di solidarietà comunale", "Come si dividono i soldi tra i Comuni, con le quote per asili nido e servizi sociali."],
  "2008.1.53": ["Tetto annuo ai crediti d'imposta", "Il limite di 250.000 euro l'anno. Molti dei crediti d'imposta nuovi ne sono esclusi."],
  "2013.1.129": ["Recupero delle somme dai Comuni: se i fondi non bastano", "L'Agenzia delle Entrate trattiene il resto dall'IMU o dall'imposta sulle assicurazioni auto."],
  "2017.1.179": ["APE sociale", "L'indennità che accompagna alla pensione chi è in difficoltà, nata come misura sperimentale."],
  "2002.5.2": ["Imposta per rivalutare quote e terreni", "L'aliquota ridotta con cui si aggiorna il valore fiscale di partecipazioni e terreni."],
  "2014.1.48": ["Garanzie pubbliche sui mutui prima casa", "Il fondo che garantisce i mutui, rifinanziato più volte."],
  "2013.1.128": ["Recupero delle somme dai Comuni", "Il Ministero dell'interno trattiene dai trasferimenti quello che un ente deve restituire."],
  "2016.1.29": ["Commissione per i fabbisogni standard", "Il gruppo tecnico che stima quanto serve a ogni Comune per i suoi servizi."],
  "2017.1.448": ["Dotazione del Fondo di solidarietà comunale", "Quanti soldi ci sono ogni anno nel fondo."],
  "2018.1.165": ["Lavori gravosi per l'APE sociale", "Una condizione semplificata, estesa di anno in anno a chi matura i requisiti."],
  "2017.1.140": ["Fondo per investimenti e infrastrutture", "Il fondo pluriennale della Presidenza del Consiglio diviso tra i Ministeri."],
  "2007.1.557": ["Spesa di personale dei Comuni", "L'obbligo di ridurre la spesa per i dipendenti, con le sue eccezioni."],
  "2007.1.562": ["Spesa di personale dei Comuni più piccoli", "Lo stesso limite per gli enti che non erano soggetti al patto di stabilità."],
  "2007.1.601": ["Fondo per il funzionamento delle scuole", "I soldi per le spese correnti degli istituti."],
  "2015.1.418": ["Contributo di Province e Città metropolitane", "Quanto questi enti devono versare allo Stato per i conti pubblici."],
  "2017.1.398": ["Tetto alla spesa farmaceutica degli ospedali", "La quota del Fondo sanitario oltre la quale scatta il rimborso delle aziende."],
  "2018.1.110": ["Formazione professionale e apprendistato", "Le risorse annuali per i percorsi di istruzione e lavoro."],
  "2016.1.98": ["Credito d'imposta per il Mezzogiorno", "Lo sconto fiscale a chi compra macchinari e impianti nelle regioni del Sud."],
  "2016.1.121": ["Immobili fuori dall'impresa", "La finestra agevolata per togliere un immobile dal patrimonio della ditta individuale."],
  "2017.1.186": ["Tetto di spesa dell'APE sociale", "Il limite annuo di spesa, alzato a ogni proroga."],
  "2020.1.831": ["Canone per cavi e condutture", "Quanto pagano ai Comuni le reti di luce, gas, acqua e telefono."],
};

/** One bar per law, or a mark when the comma of that year carries no number. `nota` replaces the bar text. */
export type TappaStoria = Readonly<{ anno: number; comma: number; valore: number; testo: string }>;
export type Storia = Readonly<{ id: string; titolo: string; testo: string; unita: string; bersaglio: readonly [anno: number, art: string, comma: string]; tappe: readonly TappaStoria[] }>;

/** Four measures followed in the texts. The tests tie every step to a recall of the snapshot. */
export const STORIE: readonly Storia[] = [
  {
    id: "rivalutazione",
    titolo: "L'imposta per rivalutare le quote societarie è passata dall'8 al 21%",
    testo: "Chi possiede quote di società può aggiornarne il valore fiscale pagando un'imposta ridotta. La possibilità era a tempo ed è stata riaperta quasi ogni anno, con un'aliquota sempre più alta. La legge del 2025 l'ha resa stabile. Per i terreni l'aliquota è rimasta al 18%. Nel 2019 l'11% valeva per le quote qualificate, il 10% per le altre.",
    unita: "Aliquota, in percentuale",
    bersaglio: [2002, "5", "2"],
    tappe: [
      { anno: 2017, comma: 555, valore: 8, testo: "8" }, { anno: 2018, comma: 998, valore: 8, testo: "8" },
      { anno: 2019, comma: 1054, valore: 11, testo: "11" }, { anno: 2020, comma: 694, valore: 11, testo: "11" },
      { anno: 2021, comma: 1123, valore: 11, testo: "11" }, { anno: 2023, comma: 109, valore: 16, testo: "16" },
      { anno: 2024, comma: 53, valore: 16, testo: "16" }, { anno: 2025, comma: 30, valore: 18, testo: "18" },
      { anno: 2026, comma: 144, valore: 21, testo: "21" },
    ],
  },
  {
    id: "prima-casa",
    titolo: "Il fondo per i mutui prima casa è stato rifinanziato da cinque leggi",
    testo: "È la garanzia dello Stato sui mutui per la prima casa, istituita nel 2013. Gli importi sono quelli aggiunti da ogni legge per il suo primo anno. La legge del 2025 ne aggiunge altri 270 per il 2026 e altrettanti per il 2027.",
    unita: "Milioni di euro aggiunti",
    bersaglio: [2014, "1", "48"],
    tappe: [
      { anno: 2020, comma: 233, valore: 10, testo: "10" }, { anno: 2022, comma: 152, valore: 242, testo: "242" },
      { anno: 2023, comma: 75, valore: 430, testo: "430" }, { anno: 2024, comma: 8, valore: 282, testo: "282" },
      { anno: 2025, comma: 114, valore: 130, testo: "130" },
    ],
  },
  {
    id: "ape-sociale",
    titolo: "L'APE sociale doveva finire nel 2018: è arrivata al 2026",
    testo: "L'indennità che accompagna alla pensione nasce nel 2017 in via sperimentale. Sette leggi di bilancio di fila ne hanno spostato la fine di un anno. Dal 2024 servono 63 anni e 5 mesi, prima ne bastavano 63.",
    unita: "Le leggi che hanno spostato la scadenza",
    bersaglio: [2017, "1", "179"],
    tappe: [[2020, 473], [2021, 339], [2022, 91], [2023, 288], [2024, 136], [2025, 175], [2026, 162]].map(([anno, comma]) => ({ anno, comma, valore: 1, testo: `c. ${comma}` })),
  },
  {
    id: "estromissione",
    titolo: "Lo stesso comma sugli immobili delle ditte, riscritto sei volte",
    testo: "La legge del 2016 permetteva all'imprenditore individuale di togliere un immobile dall'azienda pagando l'8%, entro il 31 maggio. Sei leggi hanno riaperto la finestra con lo stesso testo, cambiando le date.",
    unita: "Le leggi che hanno riaperto la finestra",
    bersaglio: [2016, "1", "121"],
    tappe: [[2017, 566], [2019, 66], [2020, 690], [2023, 106], [2025, 37], [2026, 41]].map(([anno, comma]) => ({ anno, comma, valore: 1, testo: `c. ${comma}` })),
  },
];
