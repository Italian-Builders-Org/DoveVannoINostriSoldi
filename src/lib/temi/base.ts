import { importo, numero } from "@/components/dossier/formato";
import { readableName, readableTitle } from "@/lib/readable-case";

/** What a topic page draws. Every figure is computed from the published rows, never typed by hand. */
export type Voce = Readonly<{ nome: string; valore: number; cifra: string; nota?: string; href?: string; parziale?: boolean }>;
export type Blocco =
  | Readonly<{ tipo: "barre"; titolo?: string; voci: readonly Voce[] }>
  | Readonly<{ tipo: "colonne"; serie: readonly Readonly<{ titolo: string; voci: readonly Voce[] }>[] }>
  | Readonly<{ tipo: "tabella"; titolo: string; colonne: readonly Readonly<{ nome: string; num?: boolean }>[]; righe: readonly (readonly string[])[] }>;
export type SezioneTema = Readonly<{ id: string; titolo: string; breve: string; testo?: readonly string[]; blocchi: readonly Blocco[]; nota?: string; vedi?: Readonly<{ href: string; nome: string }> }>;
export type Sintesi = Readonly<{ cifre: readonly Readonly<{ nome: string; valore: string; nota?: string }>[]; sezioni: readonly SezioneTema[] }>;

export type Celle = Readonly<Record<string, string | null>>;
export type Righe = (datasetId: string) => Promise<readonly Celle[]>;

const MANCANTE = /^(?:n[.\/]?\s?d\.?|n\/a|nan|-|)$/iu;
export const presente = (value: string | null | undefined): value is string => !MANCANTE.test((value ?? "").trim());

/** Decimal text with a dot, as the corpus stores it, in cents. Missing or unreadable is null, never zero. */
export function centesimi(value: string | null | undefined): number | null {
  const testo = (value ?? "").trim();
  return /^-?\d+(?:\.\d+)?$/u.test(testo) ? Math.round(Number(testo) * 100) : null;
}

const UTF8_LETTO_MALE = /[\u00c2\u00c3\u00e2][\u0080-\u00bf\u0152-\u2122]/u;
const WINDOWS_1252 = new Map([..."€‚ƒ„…†‡ˆ‰Š‹Œ‘’“”•–—˜™š›œ"].map((c, i) => [c, [0x80, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a, 0x8b, 0x8c, 0x91, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0x9b, 0x9c][i]]));

const DA_WINDOWS_1252 = new Map([...WINDOWS_1252].map(([c, byte]) => [String.fromCodePoint(byte), c]));

/** Text some sources publish with a broken encoding ("universitÃ ", "dell\u0092art."). The stored row is unchanged. */
export function testoPulito(value: string | null | undefined): string {
  let testo = (value ?? "").trim();
  if (UTF8_LETTO_MALE.test(testo)) {
    const bytes = [...testo].map((c) => WINDOWS_1252.get(c) ?? c.codePointAt(0)!);
    if (bytes.every((b) => b < 256)) {
      const letto = new TextDecoder().decode(Uint8Array.from(bytes));
      if (!letto.includes("\ufffd")) testo = letto;
    }
  }
  // A final "à" can lose its second byte, which is a no-break space.
  testo = testo.replace(/\u00c3(?=$|[\s,.;:)])/gu, "à");
  return testo.replace(/(?<=[Ss]ociet|[Uu]niversit|[Aa]ttivit)\ufffd(?=\s|$)/gu, "à").replace(/(?<=SOCIET|UNIVERSIT|ATTIVIT)\ufffd(?=\s|$)/gu, "À").replace(/[\u0080-\u009f]/gu, (c) => DA_WINDOWS_1252.get(c) ?? " ").replace(/‘|’/gu, "’").replace(/(\p{L})\ufffd(\p{L})/gu, "$1’$2").replace(/\ufffd/gu, "\"").replace(/[•–—]/gu, "-").replace(/\s+/gu, " ");
}

const taglia = (testo: string, max: number) => (testo.length <= max ? testo : `${testo.slice(0, testo.lastIndexOf(" ", max)).replace(/[\s,;:(-]+$/u, "")}…`);
export const oggetto = (value: string | null | undefined, max = 170) => {
  const pulito = testoPulito(value).replace(/_+/gu, " ");
  // Some lists give the address of the notice as its title: "adesione-accordo-quadro-buoni-pasto".
  const testo = readableTitle(/^\S+-\S+-\S+-\S+$/u.test(pulito) ? pulito.replace(/-/gu, " ") : pulito);
  return presente(testo) ? taglia(testo.charAt(0).toLocaleUpperCase("it-IT") + testo.slice(1), max) : "Non indicato";
};

/** Short names people use: the full one stays in the data table. */
const ENTI: readonly (readonly [RegExp, string])[] = [
  [/economia e delle finanze/iu, "Ministero dell’Economia"], [/infrastrutture e dei trasporti/iu, "Ministero delle Infrastrutture"],
  [/ambiente e della sicurezza/iu, "Ministero dell’Ambiente"], [/ministero dell'agricoltura/iu, "Ministero dell’Agricoltura"],
  [/lavoro e delle politiche/iu, "Ministero del Lavoro"], [/made in italy/iu, "Ministero delle Imprese"], [/istruzione e del merito/iu, "Ministero dell’Istruzione"],
  [/ministero dell'universit/iu, "Ministero dell’Università"], [/affari esteri/iu, "Ministero degli Esteri"], [/ministero della cultura/iu, "Ministero della Cultura"],
  [/polizia di stato/iu, "Polizia di Stato"], [/ministero del turismo/iu, "Ministero del Turismo"], [/ministero dell'interno/iu, "Ministero dell’Interno"], [/ministero della difesa/iu, "Ministero della Difesa"],
  [/entrate\s*-\s*riscossione/iu, "Agenzia delle Entrate-Riscossione"], [/promozione all'estero/iu, "ICE, commercio con l’estero"], [/cooperazione allo sviluppo/iu, "AICS, cooperazione allo sviluppo"],
  [/agenas/iu, "AGENAS"], [/previdenza sociale/iu, "INPS"], [/infortuni sul lavoro/iu, "INAIL"], [/consiglio nazionale delle ricerche|^cnr$/iu, "CNR"],
  [/valutazione del sistema universitario/iu, "ANVUR"], [/analisi delle politiche pubbliche/iu, "INAPP"], [/indire|innovazione e ricerca educativa/iu, "INDIRE"], [/enea$/iu, "ENEA"], [/ispra$|protezione e la ricerca ambientale/iu, "ISPRA"], [/invalsi/iu, "INVALSI"],
  [/agenzia italiana del farmaco/iu, "AIFA, l’agenzia del farmaco"], [/garante della concorrenza/iu, "Antitrust (AGCM)"], [/garanzie nelle comunicazioni/iu, "AGCOM"], [/^autorit.*regolazione dei trasporti/iu, "Autorità dei trasporti (ART)"],
  [/private della libert/iu, "Garante dei detenuti"], [/persone con disabilit/iu, "Garante della disabilità"], [/protezione dei dati/iu, "Garante privacy"], [/infanzia/iu, "Garante dell’infanzia"],
  [/sport\w* professionistiche/iu, "Commissione sulle società sportive"], [/economia e del lavoro/iu, "CNEL"], [/cybersicurezza/iu, "Agenzia per la cybersicurezza"], [/italia digitale/iu, "AgID"],
  [/anticorruzione/iu, "ANAC"], [/oceanografia e/iu, "OGS"], [/geofisica e vulcanologia/iu, "INGV"], [/zecca/iu, "Poligrafico e Zecca"], [/^banca d.italia$/iu, "Banca d’Italia"], [/societa. e la borsa/iu, "Consob"], [/fondi pensione|^covip$/iu, "COVIP"], [/^ivass/iu, "IVASS"], [/^(aics|aran|cnel|enac|ingv|isin|istat|ansfisa|enea|inapp)$/iu, "$MAIUSCOLO"], [/rappresentanza negoziale/iu, "ARAN"], [/^cassa depositi|^cdp$/iu, "Cassa Depositi e Prestiti"], [/istituto superiore di sanit/iu, "ISS"],
  [/presidenza del consiglio/iu, "Presidenza del Consiglio"], [/arcipelago toscano/iu, "Parco Arcipelago Toscano"], [/parco nazionale del circeo/iu, "Parco del Circeo"], [/parco nazionale d'abruzzo/iu, "Parco d’Abruzzo"],
];
export function nomeEnte(value: string | null | undefined): string {
  const testo = testoPulito(value).replace(/’/gu, "'");
  if (!presente(testo)) return "Ente non indicato";
  return ENTI.find(([forma]) => forma.test(testo))?.[1].replace("$MAIUSCOLO", testo.toLocaleUpperCase("it-IT")) ?? readableName(testo).replace(/'/gu, "’");
}

export type Gruppo = Readonly<{ nome: string; righe: number; conImporto: number; cents: number }>;
/** Rows, rows with a readable amount and their sum, by a key. A null key leaves the row out. */
export function raggruppa(righe: readonly Celle[], chiave: (riga: Celle) => string | null, valore?: string): Gruppo[] {
  const gruppi = new Map<string, { nome: string; righe: number; conImporto: number; cents: number }>();
  for (const riga of righe) {
    const nome = chiave(riga);
    if (nome === null) continue;
    const gruppo = gruppi.get(nome) ?? { nome, righe: 0, conImporto: 0, cents: 0 };
    const cents = valore ? centesimi(riga[valore]) : null;
    gruppo.righe += 1;
    if (cents !== null) { gruppo.conImporto += 1; gruppo.cents += cents; }
    gruppi.set(nome, gruppo);
  }
  return [...gruppi.values()];
}
const nome = (a: Gruppo, b: Gruppo) => a.nome.localeCompare(b.nome, "it");
export const perRighe = (gruppi: readonly Gruppo[]) => [...gruppi].sort((a, b) => b.righe - a.righe || nome(a, b));
export const perImporto = (gruppi: readonly Gruppo[]) => gruppi.filter((g) => g.conImporto > 0).sort((a, b) => b.cents - a.cents || nome(a, b));
export const totale = (righe: readonly Celle[], colonna: string) => raggruppa(righe, () => "tutto", colonna)[0] ?? { nome: "tutto", righe: 0, conImporto: 0, cents: 0 };

const plurale = (n: number, uno: string, molti: string) => `${numero(n)} ${n === 1 ? uno : molti}`;
export const conta = plurale;

/** Bars with the largest groups. What is left is said in words, not squeezed into an "altri" bar taller than the rest. */
export function barreConteggio(gruppi: readonly Gruppo[], max = 14): Blocco {
  return { tipo: "barre", voci: perRighe(gruppi).slice(0, max).map((g) => ({ nome: g.nome, valore: g.righe, cifra: numero(g.righe) })) };
}
export function barreImporto(gruppi: readonly Gruppo[], unita: readonly [string, string], max = 14): Blocco {
  return {
    tipo: "barre",
    voci: perImporto(gruppi).slice(0, max).map((g) => ({
      nome: g.nome, valore: g.cents, cifra: importo(g.cents),
      nota: g.conImporto === g.righe ? plurale(g.righe, ...unita) : `${numero(g.conImporto)} su ${numero(g.righe)} con importo`,
    })),
  };
}

export const FASCE: readonly (readonly [string, number])[] = [["0-5", 5e5], ["5-20", 2e6], ["20-40", 4e6], ["40-140", 14e6], ["oltre", Infinity]];
/** Bands in thousands of euro. How many amounts fall in each band. Zero is its own band: it is a free assignment, not a small one. */
export function fasce(righe: readonly Celle[], colonna: string, zero?: string): Voce[] {
  const valori = righe.map((r) => centesimi(r[colonna])).filter((v): v is number => v !== null);
  const voci = FASCE.map(([nomeFascia, fino], i) => {
    const n = valori.filter((v) => v > (i ? FASCE[i - 1][1] : 0) && v <= fino).length;
    return { nome: nomeFascia, valore: n, cifra: numero(n) };
  });
  const gratis = valori.filter((v) => v === 0).length;
  return zero && gratis ? [{ nome: zero, valore: gratis, cifra: numero(gratis) }, ...voci] : voci;
}

export const anno = (value: string | null | undefined) => /^(20\d{2})/u.exec(value ?? "")?.[1] ?? null;
export function perAnno(righe: readonly Celle[], chiave: (riga: Celle) => string | null, parziale: string, valore?: string): Voce[] {
  return raggruppa(righe, chiave, valore).sort(nome).map((g) => ({
    nome: g.nome, valore: valore ? g.cents : g.righe, cifra: valore ? importo(g.cents).replace(" milioni", " mln").replace(" mila €", " mila") : numero(g.righe), parziale: g.nome === parziale,
  }));
}
/** The highest amounts of a list, one row each. */
export const maggiori = (righe: readonly Celle[], colonna: string, n: number) =>
  righe.filter((r) => (centesimi(r[colonna]) ?? 0) > 0).sort((a, b) => centesimi(b[colonna])! - centesimi(a[colonna])!).slice(0, n);
