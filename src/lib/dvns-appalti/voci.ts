/** Nomi e spiegazioni in italiano semplice per i codici dei dati. */

export type Settore = "LAVORI" | "SERVIZI" | "FORNITURE";
export const SETTORI: Readonly<Record<Settore, Readonly<{ nome: string; uno: string; spiega: string }>>> = {
  FORNITURE: { nome: "Forniture", uno: "una fornitura", spiega: "Acquisto o noleggio di beni: farmaci, energia, arredi, veicoli." },
  SERVIZI: { nome: "Servizi", uno: "un servizio", spiega: "Attività svolte per l'ente: pulizie, mense, trasporti, consulenze." },
  LAVORI: { nome: "Lavori", uno: "dei lavori", spiega: "Costruzione, ristrutturazione o manutenzione di edifici, strade e impianti." },
};
export const isSettore = (v: unknown): v is Settore => typeof v === "string" && Object.hasOwn(SETTORI, v);
export const nomeSettore = (v: string | null) => (isSettore(v) ? SETTORI[v].nome : "Tipo non indicato");

export type Procedura = Readonly<{ nome: string; breve: string; come: string; spiega: string }>;
export const PROCEDURE: Readonly<Record<string, Procedura>> = {
  affidamento_diretto: {
    nome: "Affidamento diretto", breve: "Affidamento diretto", come: "con affidamento diretto",
    spiega: "L'ente sceglie l'impresa senza fare una gara. La legge lo consente per gli importi più bassi e in alcuni casi particolari.",
  },
  adesione_aq: {
    nome: "Acquisto da accordo quadro o convenzione", breve: "Da accordo quadro", come: "aderendo a un accordo quadro o a una convenzione",
    spiega: "L'ente compra alle condizioni già fissate da una gara precedente, spesso fatta da una centrale acquisti come Consip.",
  },
  procedura_aperta: {
    nome: "Gara aperta", breve: "Gara aperta", come: "con una gara aperta",
    spiega: "Procedura aperta: l'ente pubblica un bando e ogni impresa con i requisiti può presentare un'offerta.",
  },
  procedura_negoziata: {
    nome: "Procedura negoziata", breve: "Negoziata", come: "con una procedura negoziata",
    spiega: "L'ente invita alcune imprese e tratta con loro. Di solito non c'è un bando pubblico.",
  },
  procedura_ristretta: {
    nome: "Gara ristretta", breve: "Gara ristretta", come: "con una gara ristretta",
    spiega: "Procedura ristretta: le imprese chiedono di partecipare e solo quelle invitate presentano un'offerta.",
  },
  affidamento_diretto_in_house: {
    nome: "Affidamento a una società pubblica", breve: "Società in house", come: "con affidamento diretto a una società controllata",
    spiega: "Affidamento in house: l'ente si rivolge senza gara a una società che controlla e che lavora soprattutto per enti pubblici.",
  },
  altra_procedura: {
    nome: "Altre procedure", breve: "Altra procedura", come: "",
    spiega: "Procedure meno frequenti, come il dialogo competitivo, oppure registrate da ANAC in modo generico.",
  },
  non_disponibile: {
    nome: "Procedura non disponibile", breve: "Non disponibile", come: "",
    spiega: "Per questo contratto non abbiamo trovato la procedura nei dati collegati. Si può cercare sulla scheda ANAC.",
  },
};
export const isProcedura = (v: unknown): v is string => typeof v === "string" && Object.hasOwn(PROCEDURE, v);
export const procedura = (v: string): Procedura => (isProcedura(v) ? PROCEDURE[v] : PROCEDURE.altra_procedura);

export const GLOSSARIO = {
  cig: { nome: "CIG", spiega: "Codice identificativo di gara. Dieci caratteri che l'Autorità anticorruzione assegna a ogni contratto pubblico o a ogni lotto di una gara." },
  accordoQuadro: { nome: "Accordo quadro", spiega: "Un accordo che fissa prezzi e condizioni per più anni. L'importo è un tetto massimo: i soldi si impegnano davvero con i singoli ordini successivi." },
  cpv: { nome: "Categoria CPV", spiega: "Il vocabolario comune europeo degli appalti. Le prime due cifre del codice indicano la grande categoria di ciò che si compra." },
  importo: { nome: "Importo aggiudicato", spiega: "Il valore del contratto dichiarato dall'ente quando sceglie il vincitore. Non dice quanto è stato pagato." },
  raggruppamento: { nome: "Più vincitori", spiega: "Il contratto è stato vinto da più imprese insieme, per esempio un raggruppamento temporaneo. I dati non dicono quanto spetta a ciascuna, quindi l'importo non è attribuito a nessuna." },
  hhi: { nome: "Indice di concentrazione", spiega: "Indice di Herfindahl-Hirschman (HHI). Va da 0, quando i contratti sono divisi tra moltissime imprese, a 10.000, quando vanno tutti a una sola. Sopra 2.500 la concentrazione è considerata alta." },
  pnrr: { nome: "PNRR", spiega: "La descrizione del contratto cita il Piano nazionale di ripresa e resilienza. Altri contratti finanziati dal PNRR possono non citarlo." },
} as const;

/** Le 45 divisioni del vocabolario CPV, con nomi d'uso comune. */
export const CATEGORIE: Readonly<Record<string, string>> = {
  "03": "Prodotti agricoli, pesca e boschi",
  "09": "Carburanti, gas ed elettricità",
  "14": "Minerali e metalli",
  "15": "Alimenti e bevande",
  "16": "Macchine agricole",
  "18": "Abbigliamento, divise e calzature",
  "19": "Tessuti, plastica e gomma",
  "22": "Libri e stampati",
  "24": "Prodotti chimici",
  "30": "Computer e macchine per ufficio",
  "31": "Apparecchi elettrici e illuminazione",
  "32": "Apparecchi per radio, TV e telecomunicazioni",
  "33": "Farmaci e apparecchiature mediche",
  "34": "Veicoli e mezzi di trasporto",
  "35": "Attrezzature per sicurezza, difesa e vigili del fuoco",
  "37": "Strumenti musicali, sport e giochi",
  "38": "Strumenti di laboratorio e di misura",
  "39": "Arredi, elettrodomestici e prodotti per la pulizia",
  "41": "Acqua potabile",
  "42": "Macchinari industriali",
  "43": "Macchine da cantiere",
  "44": "Materiali da costruzione",
  "45": "Lavori edili e stradali",
  "48": "Software",
  "50": "Riparazioni e manutenzione",
  "51": "Installazione di impianti",
  "55": "Mense, ristorazione e alberghi",
  "60": "Trasporti",
  "63": "Servizi per i trasporti e viaggi",
  "64": "Poste e telecomunicazioni",
  "65": "Servizi di acqua, luce e gas",
  "66": "Banche e assicurazioni",
  "70": "Servizi immobiliari",
  "71": "Progettazione, ingegneria e collaudi",
  "72": "Servizi informatici",
  "73": "Ricerca e sviluppo",
  "75": "Servizi amministrativi e di difesa",
  "76": "Servizi per petrolio e gas",
  "77": "Cura del verde e servizi agricoli",
  "79": "Consulenze, servizi legali e alle imprese",
  "80": "Istruzione e formazione",
  "85": "Sanità e assistenza sociale",
  "90": "Rifiuti, pulizie e ambiente",
  "92": "Cultura, sport e tempo libero",
  "98": "Altri servizi alla comunità e alla persona",
  "99": "Categoria non specificata",
};
export const nomeCategoria = (codice: string | null, riserva?: string | null) =>
  (codice && CATEGORIE[codice]) || (codice && /^\d{2}$/.test(codice) ? riserva || `Categoria ${codice}` : "Categoria non indicata");

export const REGIONE_ASSENTE = "Non attribuita / Nazionale";
export const nomeRegione = (r: string | null) => (!r || r === REGIONE_ASSENTE ? "Senza una Regione" : r);

export type Anomalia = Readonly<{ nome: string; spiega: string; esclusa: boolean }>;
export const ANOMALIE: Readonly<Record<string, Anomalia>> = {
  award_lot_ratio_gt_10x: { esclusa: true, nome: "Oltre dieci volte la base di gara", spiega: "L'importo aggiudicato supera di più di dieci volte quello messo a gara. Di solito è un errore di battitura o il valore dell'intera gara ripetuto su un solo lotto." },
  extreme_direct_award_gt_10m: { esclusa: true, nome: "Affidamento diretto oltre 10 milioni", spiega: "Un affidamento diretto vale di norma meno di 150.000 euro. Oltre i 10 milioni l'importo è quasi sempre sbagliato." },
  extreme_derived_aq_gt_500m: { esclusa: true, nome: "Ordine da 500 milioni in su", spiega: "Un singolo ordine tratto da un accordo quadro vale 500 milioni o più. Spesso è stato ricopiato il tetto dell'intera convenzione nazionale." },
  extreme_single_contract_gt_1b: { esclusa: true, nome: "Contratto singolo da un miliardo in su", spiega: "Un contratto ordinario da un miliardo o più, che non è una concessione né un accordo quadro." },
  negative_or_invalid: { esclusa: true, nome: "Importo negativo o non valido", spiega: "Nella fonte l'importo è negativo oppure i dati non concordano." },
  large_in_house_or_concession_gt_1b: { esclusa: false, nome: "Grande affidamento pluriennale", spiega: "Concessione, affidamento in house o accordo quadro da un miliardo in su. L'importo può essere corretto, ma copre molti anni." },
  direct_above_threshold: { esclusa: false, nome: "Affidamento diretto sopra la soglia ordinaria", spiega: "Supera la soglia ordinaria di 140.000 euro per servizi e forniture o di 150.000 per i lavori. La legge prevede eccezioni, per esempio quando il fornitore è uno solo." },
  award_lot_ratio_2x_10x: { esclusa: false, nome: "Oltre il doppio della base di gara", spiega: "L'importo aggiudicato è tra due e dieci volte quello messo a gara. Può dipendere da opzioni e rinnovi conteggiati in modo diverso." },
};
export const isAnomalia = (v: unknown): v is string => typeof v === "string" && Object.hasOwn(ANOMALIE, v);
export const anomalia = (flag: string, esclusa = false): Anomalia =>
  isAnomalia(flag) ? ANOMALIE[flag] : { esclusa, nome: "Importo da verificare", spiega: "L'importo non supera uno dei controlli automatici." };
export const GRANDE_AFFIDAMENTO = "large_in_house_or_concession_gt_1b";

/** Gruppi di enti dalle categorie di IndicePA, gli stessi di /appalti/senza-gara. */
export const TIPI_ENTE: Readonly<Record<string, Readonly<{ nome: string; codici: readonly string[] }>>> = {
  comuni: { nome: "Comuni e unioni di Comuni", codici: ["L6", "L18", "L12"] },
  province: { nome: "Province e Città metropolitane", codici: ["L5", "L45"] },
  regioni: { nome: "Regioni e Province autonome", codici: ["L4"] },
  sanita: { nome: "Aziende sanitarie e ospedali", codici: ["L7", "L8", "L22", "C12"] },
  scuole: { nome: "Scuole", codici: ["L33"] },
  universita: { nome: "Università, conservatori e accademie", codici: ["L17", "L43", "L15", "L28"] },
  centrali: { nome: "Ministeri, agenzie ed enti nazionali", codici: ["C1", "C2", "C3", "C5", "C7", "C8", "C10", "C11", "C16", "C17", "L46", "L47"] },
  societa: { nome: "Società pubbliche e gestori di servizi", codici: ["L37", "SAG", "SA", "S01", "S01G", "C17G"] },
  altri: { nome: "Altri enti locali", codici: ["L1", "L2", "L10", "L11", "L13", "L16", "L19", "L20", "L21", "L24", "L31", "L34", "L35", "L36", "L38", "L39", "L40", "L42", "L44", "C13", "C14"] },
};
export function tipoEnte(codice: string | null): string | null {
  if (!codice) return null;
  return Object.keys(TIPI_ENTE).find((k) => TIPI_ENTE[k].codici.includes(codice)) ?? null;
}

export const FONTI = [
  { id: "anac", nome: "Banca dati nazionale dei contratti pubblici", ente: "ANAC, Autorità nazionale anticorruzione", url: "https://dati.anticorruzione.it/opendata", licenza: "CC BY-SA 4.0", licenzaUrl: "https://creativecommons.org/licenses/by-sa/4.0/deed.it", uso: "Contratti, aggiudicazioni e vincitori" },
  { id: "ipa", nome: "Indice dei domicili digitali della PA", ente: "AgID, Agenzia per l'Italia digitale", url: "https://indicepa.gov.it/ipa-dati/", licenza: "CC BY 4.0", licenzaUrl: "https://creativecommons.org/licenses/by/4.0/deed.it", uso: "Nome, tipo e sede degli enti" },
  { id: "istat", nome: "Codici dei Comuni, delle Province e delle Regioni", ente: "ISTAT", url: "https://www.istat.it/classificazione/codici-dei-comuni-delle-province-e-delle-regioni/", licenza: "CC BY 4.0", licenzaUrl: "https://creativecommons.org/licenses/by/4.0/deed.it", uso: "Comune, Provincia e Regione" },
  { id: "ted", nome: "TED, Gazzetta europea degli appalti", ente: "Ufficio delle pubblicazioni dell'Unione europea", url: "https://ted.europa.eu/it/", licenza: "Riuso con citazione della fonte", licenzaUrl: "https://ted.europa.eu/it/legal-notice", uso: "Gare con una sola offerta" },
] as const;
