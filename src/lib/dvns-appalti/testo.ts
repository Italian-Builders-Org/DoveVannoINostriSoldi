import type { Contratto } from "@/lib/dvns-appalti/modello";
import { CATEGORIE, isSettore, procedura, SETTORI } from "@/lib/dvns-appalti/voci";

const nf = (min: number, max = min) => new Intl.NumberFormat("it-IT", { minimumFractionDigits: min, maximumFractionDigits: max, useGrouping: "always" });
const N0 = nf(0), N1 = nf(1), N2 = nf(2), F1 = nf(0, 1);

export const intero = (n: number) => N0.format(n);
export const pct = (n: number | null, cifre = 1) => (n === null ? "non disponibile" : `${(cifre === 0 ? N0 : cifre === 2 ? N2 : N1).format(n)}%`);
export const euroEsatto = (n: number) => `${N2.format(n)}\u00a0€`;
export const euroTondo = (n: number) => `${N0.format(n)}\u00a0€`;
export const hhi = (n: number) => N0.format(n * 10_000);

/** Importo compatto per cifre e tabelle. */
export function euro(n: number | null, rif = n ?? 0): string {
  if (n === null) return "Non disponibile";
  const a = Math.abs(rif);
  if (a >= 1e9) return `${N2.format(n / 1e9)} mld\u00a0€`;
  if (a >= 1e6) return `${N1.format(n / 1e6)} mln\u00a0€`;
  return euroTondo(n);
}
/** Importo per esteso, dentro una frase. */
export function euroBreve(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) { const v = F1.format(n / 1e9); return `${v} ${v === "1" ? "miliardo" : "miliardi"} di euro`; }
  if (a >= 1e6) { const v = F1.format(n / 1e6); return `${v} ${v === "1" ? "milione" : "milioni"} di euro`; }
  return `${N0.format(n)} euro`;
}
export const plurale = (n: number, uno: string, molti: string) => `${intero(n)} ${n === 1 ? uno : molti}`;

/** «il 58,1%», «l'11,0%», «l'8,0%». */
function vocale(n: number) {
  const i = Math.floor(Math.abs(Number(n.toFixed(1))));
  return i === 1 || i === 11 || String(i).startsWith("8");
}
export const ilQuanto = (n: number | null) => (n === null ? "una quota non disponibile" : `${vocale(n) ? "l'" : "il "}${pct(n)}`);

export const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
export function dataLunga(iso: string | null): string {
  if (!iso) return "Non disponibile";
  const [a, m, g] = iso.split("-").map(Number);
  return `${g === 1 ? "1°" : g} ${MESI[m - 1]} ${a}`;
}
export function dataBreve(iso: string | null): string {
  if (!iso) return "Data non disponibile";
  const [a, m, g] = iso.split("-").map(Number);
  return `${g} ${MESI[m - 1].slice(0, 3)} ${a}`;
}
const nelMese = (m: number, a: number | string) => `${MESI[m - 1].startsWith("a") ? "ad" : "a"} ${MESI[m - 1]} ${a}`;

// ── Maiuscole e accenti ─────────────────────────────────────────────

const ACCENTI: Record<string, string> = { a: "à", e: "è", i: "ì", o: "ò", u: "ù" };
const accenta = (s: string) => s
  .replace(/([a-zà-ù]{1,}ch)e['’](?=[\s,.;:)]|$)/gi, "$1é")
  .replace(/([a-zà-ù]{2,})([aiou])['’](?=[\s,.;:)]|$)/gi, (t, pre: string, v: string) =>
    /^(dell|nell|all|dall|sull|coll|quell|quest|sant|senz|anch|mezz|nessun|alcun|ciascun|qualcun|nient|poc|bell)$/i.test(pre) ? t : pre + ACCENTI[v.toLowerCase()]);

const SIGLE = new Set([
  "PNRR", "PNC", "ANAC", "ASL", "ASST", "ATS", "AUSL", "ULSS", "USL", "ASP", "AOU", "IRCCS", "INPS", "INAIL", "ACI",
  "ANAS", "RFI", "ATM", "ATAC", "AMA", "ENI", "TIM", "IBM", "SAP", "ICT", "LED", "DPI", "CUP", "CIG", "IVA", "SDAPA",
  "UE", "FESR", "FSE", "PON", "POR", "PSR", "TPL", "RSA", "CPI", "VVF", "CNR", "ENEA", "INFN", "ISTAT", "ARPA", "ATO",
  "CUC", "SUA", "SUAP", "RTI", "ATI", "PEC", "GPS", "TV", "PC", "HVAC", "TAC", "PET", "MEF", "MIT", "MIM", "MUR",
  "GSE", "CDP", "RAI", "FS", "A2A", "MSD", "GSK", "AGSM", "AIM", "AEG", "CNH", "BCC", "BNL", "UBI", "ISP",
  "SDA", "BRT", "GLS", "DHL", "UPS", "TNT", "Q8", "IP", "ABB", "GE", "HP", "LG", "3M", "KPMG", "EY", "PWC", "BCG",
  "DXC", "NTT", "LTA", "CTE", "CEI", "ISO", "ONU", "NATO", "FAO", "II", "III", "IV", "VII", "VIII", "IX", "XI", "XII",
  "XIII", "XIV", "XV", "XX", "XXI", "XXV", "SS", "SP", "SR", "P.O.", "P.A.", "ERP", "ATER", "ALER", "ACER", "IACP",
  "CET", "COVID-19", "SARS-COV-2", "HIV", "DNA", "RNA", "PCR", "RMN", "ECG", "UTIC", "DEA", "SERD", "CSM",
  "TPER", "AMAT", "SEA", "ESTAR", "SCR",  "MM", "NPI", "BES", "DSA", "CPIA", "IIS", "ISIS", "ITIS", "IPSIA",
]);

const FORME: Record<string, string> = {
  "S.P.A.": "S.p.A.", "S.P.A": "S.p.A.", SPA: "Spa", "S.R.L.": "S.r.l.", "S.R.L": "S.r.l.", SRL: "Srl", "S.R.L.S.": "S.r.l.s.", SRLS: "Srls",
  "S.N.C.": "S.n.c.", SNC: "Snc", "S.A.S.": "S.a.s.", SAS: "Sas", "S.C.A.R.L.": "S.c.a.r.l.", "S.C.AR.L.": "S.c.ar.l.", SCARL: "Scarl",
  "S.C.P.A.": "S.c.p.A.", SCRL: "Scrl", "S.C.R.L.": "S.c.r.l.", "SOC.": "Soc.", "COOP.": "Coop.", ONLUS: "Onlus", ETS: "ETS", GMBH: "GmbH", LTD: "Ltd",
  "S.A.": "S.A.", "B.V.": "B.V.", "N.V.": "N.V.", AG: "AG", INC: "Inc", "INC.": "Inc.", LLC: "LLC", PLC: "Plc",
};
const MINORI = new Set(["di", "del", "dello", "della", "dei", "degli", "delle", "e", "ed", "a", "al", "alla", "ai", "da", "dal", "dalla", "in", "con", "su", "per", "tra", "fra", "il", "lo", "la", "i", "gli", "le", "un", "una", "o"]);

const maiuscolo = (s: string) => {
  const lettere = s.match(/\p{L}/gu) ?? [];
  return lettere.length > 3 && lettere.filter((l) => l !== l.toLowerCase()).length / lettere.length > 0.8;
};
const pulisci = (s: string) => s.replace(/\s+/g, " ").replace(/\s*[\u2013\u2014]\s*/g, " - ").trim();
const cap = (w: string) => w.replace(/^([^\p{L}]*)(\p{L})/u, (_, a: string, b: string) => a + b.toUpperCase());
const nudo = (w: string) => w.replace(/^[("'«]+|[,;:)"'»]+$/g, "");

function parola(w: string, titolo: boolean, prima: boolean): string {
  const core = nudo(w);
  if (!core) return w;
  const su = core.toUpperCase();
  const metti = (x: string) => w.replace(core, x);
  if (titolo && FORME[su]) return metti(FORME[su]);
  if (SIGLE.has(su) || /\d/.test(core) || /^(\p{L}\.){2,}\p{L}?\.?$/u.test(core)) return w;
  const giu = core.toLowerCase();
  if (!titolo) return metti(giu);
  if (!prima && MINORI.has(giu)) return metti(giu);
  const el = /^((?:d|l|dell|nell|all|dall|sull|un|sant|de)['’])(.+)$/u.exec(giu);
  if (el) return metti((prima ? cap(el[1]) : el[1]) + cap(el[2]));
  return metti(giu.split("-").map(cap).join("-"));
}

const LUOGHI = /\b(comune|città|provincia|regione|università|ospedale|azienda sanitaria(?: locale| provinciale)?|prefettura|questura|tribunale|procura|asl|ausl|usl|ulss|asp|camera di commercio|politecnico|porto|aeroporto)( (?:di|del|della|dello|dei|delle))? ((?:d['’])?)([a-zà-ù]{3,})/gi;
const NOMI_PROPRI = /\b(italia|roma|milano|napoli|torino|firenze|bologna|genova|palermo|bari|venezia|catania|verona|padova|trieste|brescia|parma|modena|cagliari|consip|microsoft|lombardia|lazio|campania|sicilia|sardegna|puglia|toscana|piemonte|veneto|liguria|calabria|umbria|abruzzo|basilicata|molise|marche|emilia-romagna|europa)\b/g;

/** ANAC scrive quasi tutto in maiuscolo: lo riportiamo a una frase normale. */
export function leggibile(s: string | null | undefined): string {
  if (!s) return "";
  const t = pulisci(s);
  if (!maiuscolo(t)) return accenta(t);
  const giu = accenta(t.split(" ").map((w, i) => parola(w, false, i === 0)).join(" "));
  return cap(giu
    .replace(NOMI_PROPRI, (m) => cap(m))
    .replace(LUOGHI, (tutto, ente: string, prep: string | undefined, el: string, luogo: string) =>
      prep || el || /^(asl|ausl|usl|ulss|asp)$/i.test(ente) ? `${ente}${prep ?? ""} ${el}${MINORI.has(luogo) ? luogo : cap(luogo)}` : tutto));
}

export function nomeLeggibile(s: string | null | undefined): string {
  if (!s) return "";
  const grezzo = pulisci(s).replace(/[\s,]+(?:o|od|oppure|ovvero)?[\s,]*(?:in|nella)\s+forma\s+(?:abbreviata|estesa)\b.*$/i, "") || pulisci(s);
  const t = grezzo.startsWith("'") ? grezzo.replace(/^'+|'+$/g, "") : grezzo;
  if (!maiuscolo(t)) return accenta(t.replace(/^azienda\b/, "Azienda"));
  return accenta(t.replace(/\b([dD])['’] (?=\p{L})/gu, "$1'").split(" ").map((w, i) => parola(w, true, i === 0)).join(" "));
}

export function accorcia(s: string, max: number): string {
  if (s.length <= max) return s;
  const taglio = s.slice(0, max), spazio = taglio.lastIndexOf(" ");
  return `${(spazio > max * 0.6 ? taglio.slice(0, spazio) : taglio).replace(/[\s,;:.\-/]+$/, "")}…`;
}

// Stessa cautela degli altri studi sugli appalti: nelle analisi un nome compare solo se è di una società o di un ente.
const TITOLO = /^(ing|dott|dott\.?ssa|dr|avv|arch|geom|rag|per\.?\s?ind|prof|sig|sig\.?ra)\b\.?\s/i;
const COLLETTIVA = /\b(s\.?\s?r\.?\s?l|s\.?\s?p\.?\s?a|s\.?\s?n\.?\s?c|s\.?\s?a\.?\s?s|s\.?\s?c\.?\s?(a\.?\s?)?r\.?\s?l|s\.?c\.?p\.?a|s\.?c\.?a\.?\s?r\.?l|soc|societ[aà]|coop\w*|consorzi\w*|consortile|onlus|fondazione|associazione|associati|associato|studio|gmbh|ltd|limited|inc|llc|plc|s\.a|b\.v|n\.v|a\/s|aps|ets|ente|azienda|istituto|universit[aà]|comitato|croce rossa|gruppo|group|holding|banca|poste|impresa sociale|srls|s\.r\.l\.s|kg|oy|ab|bv|nv|sa|corp\w*|company|italia|italy|international|europe|pharma\w*|services|solutions|systems|technologies|healthcare|medical|diagnostics)\b\.?/i;
export const PERSONA = "Professionista o ditta individuale";
export function eCollettiva(nome: string): boolean {
  const forte = /\b(s\.?\s?r\.?\s?l|s\.?\s?p\.?\s?a|s\.?\s?n\.?\s?c|s\.?\s?a\.?\s?s|societ[aà]|coop\w*|consorzi\w*)\b/i.test(nome);
  if (forte) return true;
  if (TITOLO.test(nome) || /\sdi\s+[a-z'’]+\s+[a-z'’]+\s*$/i.test(nome)) return false;
  return COLLETTIVA.test(nome);
}
/** Descrizioni che nominano un professionista: restano fuori dagli esempi in evidenza. */
export const citaPersona = (t: string | null) => !!t && /\b(avv|dott|dr|ing|arch|geom|prof|sig)\.?\s+[a-z]/i.test(t);
export const nomePerAnalisi = (nome: string) => (eCollettiva(nome) ? nomeLeggibile(nome) : PERSONA);

// ── Il contratto in una frase ───────────────────────────────────────

export function titoloContratto(c: Pick<Contratto, "oggetto" | "cpvNome" | "categoria">): string {
  return leggibile(c.oggetto) || leggibile(c.cpvNome) || (c.categoria && CATEGORIE[c.categoria]) || "Contratto senza descrizione";
}

const MASCHILI = /^(comune|ministero|dipartimento|consorzio|consiglio|comando|centro|politecnico|liceo|tribunale|provveditorato|parco|libero consorzio|collegio|convitto|museo|teatro|fondo|servizio|segretariato|commissariato|polo|municipio|conservatorio)\b/i;
const FEMMINILI = /^(regione|provincia|città|citta|prefettura|questura|camera|corte|direzione|fondazione|scuola|soprintendenza|sovrintendenza|casa|centrale|guardia|marina|polizia|banca|presidenza|procura|stazione|comunità|struttura|conferenza|società|croce)\b/i;
const VOCALI = /^(azienda|agenzia|autorità|università|unione|arma|accademia|assemblea|amministrazione|area|avvocatura|ordine|ente|istituto|ufficio|ospedale|ambito|esercito|aeronautica|ispettorato|osservatorio|archivio)\b/i;
export function conArticolo(nome: string): string {
  if (MASCHILI.test(nome)) return `Il ${nome}`;
  if (FEMMINILI.test(nome)) return `La ${nome}`;
  if (VOCALI.test(nome)) return `L'${nome}`;
  return nome;
}
const a_ = (nome: string) => (/^a/i.test(nome) ? `ad ${nome}` : `a ${nome}`);

export function vincitoreBreve(c: Contratto): string {
  if (!c.aggiudicato) return "Non ancora aggiudicato";
  if (!c.impresa) return c.attribuzione === "ambiguous" ? "Vincitore non identificabile" : "Vincitore non pubblicato";
  const nome = nomeLeggibile(c.impresa.nome) || "Impresa senza nome";
  return c.vincitori > 1 ? `${nome} e ${c.vincitori === 2 ? "un'altra impresa" : `altre ${c.vincitori - 1}`}` : nome;
}

export function fraseContratto(c: Contratto, anno: number): string {
  const chi = conArticolo(nomeLeggibile(c.ente.nome) || "Un ente pubblico");
  const cosa = c.accordoQuadro ? "un accordo quadro" : isSettore(c.settore) ? SETTORI[c.settore].uno : "un contratto";
  // Una descrizione lunga sta già nel titolo: nella frase basta la categoria.
  const titolo = c.oggetto || c.cpvNome ? titoloContratto(c) : "";
  const breve = titolo.length <= 70 ? titolo : (c.categoria && c.categoria !== "99" && CATEGORIE[c.categoria]) || accorcia(titolo, 70);
  const oggetto = breve ? ` («${breve.replace(/\.$/, "")}»)` : "";
  const giorno = c.aggiudicatoIl ?? c.pubblicato;
  const quando = giorno ? nelMese(Number(giorno.slice(5, 7)), giorno.slice(0, 4)) : `nel ${anno}`;
  const come = procedura(c.procedura).come;
  const coda = [come, quando].filter(Boolean).join(", ");

  if (!c.aggiudicato) {
    const base = c.base ? ` con una base di gara di ${euroBreve(c.base)}` : "";
    return `${chi} ha avviato una procedura per ${cosa}${oggetto}${base}, ${coda}. Nei dati non risulta ancora un'aggiudicazione.`;
  }
  let aChi = "";
  if (c.impresa?.nome) {
    aChi = ` ${a_(nomeLeggibile(c.impresa.nome))}`;
    if (c.vincitori > 1) aChi += c.vincitori === 2 ? " e a un'altra impresa" : ` e ad altre ${c.vincitori - 1} imprese`;
    else if (c.condiviso) aChi += " insieme ad altre imprese";
  }
  const quanto = c.escluso && c.dichiarato !== null
    ? `, con un importo dichiarato di ${euroBreve(c.dichiarato)} che non consideriamo attendibile`
    : c.importo === null ? ", senza un importo indicato"
    : c.accordoQuadro ? `, fino a un massimo di ${euroBreve(c.importo)}` : ` per ${euroBreve(c.importo)}`;
  const verbo = c.accordoQuadro ? "ha concluso" : "ha affidato";
  const frase = c.accordoQuadro && aChi
    ? `${chi} ${verbo} con${aChi.replace(/^ ad? /, " ")} ${cosa}${oggetto}${quanto}, ${coda}.`
    : `${chi} ${verbo}${aChi} ${cosa}${oggetto}${quanto}, ${coda}.`;
  return aChi ? frase : `${frase} Il vincitore non è indicato nei dati.`;
}

export function formaContratto(c: Contratto): string {
  const f = (c.formaFonte ?? "").toUpperCase();
  if (c.accordoQuadro) return "Accordo quadro";
  if (c.daAccordoQuadro) return /CON SUCCESSIVO/.test(f) ? "Ordine da accordo quadro, con un nuovo confronto tra imprese" : "Ordine da accordo quadro o convenzione";
  if (f.includes("CONCESSIONE")) return "Concessione";
  if (f.includes("FINANZA DI PROGETTO")) return "Finanza di progetto";
  if (f.includes("APPALTO")) return "Contratto d'appalto";
  if (c.procedura === "affidamento_diretto_in_house") return "Affidamento a una società controllata";
  return "Non indicata";
}

export function proceduraFonte(raw: string | null): string {
  if (!raw) return "Non disponibile";
  if (/^ND\b/.test(raw)) return raw === "ND" ? "Non indicata" : `Codice ANAC ${raw.slice(3)} senza descrizione`;
  return leggibile(raw).replace("/convenzione", " o convenzione");
}

export function motivoAnomalia(c: Pick<Contratto, "anomalia" | "dichiarato" | "baseDichiarata">): string | null {
  if (!c.anomalia?.startsWith("award_lot_ratio") || !c.dichiarato || !c.baseDichiarata) return null;
  const volte = c.dichiarato / c.baseDichiarata;
  return `L'importo aggiudicato è ${volte >= 100 ? intero(volte) : F1.format(volte)} volte la base di gara (${euroTondo(c.baseDichiarata)}).`;
}
