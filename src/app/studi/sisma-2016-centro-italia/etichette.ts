import { displayCompanyName, displayEntityName } from "@/lib/entity-display-name";

export const maiuscola = (testo: string) => testo.charAt(0).toUpperCase() + testo.slice(1).toLowerCase();

/** Fasi FA_0-FA_9 del Commissario, in parole comuni. */
export const FASI: Readonly<Record<string, string>> = {
  "Rup non nominato": "Responsabile del progetto non nominato",
  "Rup nominato e cronoprogramma condiviso": "Responsabile nominato, calendario definito",
  "Avvio procedure di affidamento contraente per i servizi": "Scelta dei progettisti avviata",
  "Incarico di progettazione affidato": "Progettazione affidata",
  "Progetto definitivo/PFTE approvato": "Progetto definitivo approvato",
  "Progetto esecutivo approvato": "Progetto esecutivo approvato",
  "Avvio procedure per l'aggiudicazione dei lavori": "Gara per i lavori avviata",
  "Inizio Lavori": "Lavori in corso",
};

export const MOTIVI: Readonly<Record<string, string>> = {
  "ALTRE MODIFICHE DI IMPORTO INFERIORE ALLA SOGLIA COMUNITARIA E AL 10% DEL VALORE CONTRATTUALE PER SERVIZI E FORNITURE O AL 15% PER LAVORI": "Modifiche sotto il 10% o il 15% del contratto",
  "LAVORI, SERVIZI O FORNITURE SUPPLEMENTARI NON INCLUSI NELL’APPALTO INIZIALE": "Lavori o servizi aggiuntivi",
  "REVISIONE DEI PREZZI": "Revisione dei prezzi",
  "LE MODIFICHE NON SONO SOSTANZIALI.": "Modifiche non sostanziali",
  "AVVERSE CONDIZIONI CLIMATICHE": "Maltempo",
  "INTERFERENZE DI NATURA TECNICA": "Interferenze tecniche",
  "REDAZIONE DI VARIANTI IN CORSO DI ESECUZIONE": "Preparazione di una variante",
  "CAUSE DI FORZA MAGGIORE": "Forza maggiore",
};

const MISURE: readonly (readonly [RegExp, string])[] = [
  [/^Commissario ricostruzione sisma 2016/u, "Contributi del Commissario alle imprese"],
  [/^Zona Franca Urbana/u, "Zona franca urbana del sisma"],
  [/^Programma unitario/u, "Programma per le aree dei terremoti 2009 e 2016 (NextAppennino)"],
  [/^Credito d.imposta Investimenti/u, "Credito d'imposta per i beni strumentali"],
  [/^Credito di imposta per le attività di ricerca/u, "Credito d'imposta per la ricerca, compreso il Mezzogiorno"],
  [/^Tax credit for productive investments/u, "Credito d'imposta per gli investimenti produttivi"],
];
export const misura = (nome: string) => MISURE.find(([re]) => re.test(nome))?.[1] ?? nome;

const ENTI: readonly (readonly [RegExp, string])[] = [
  [/^UFFICIO SPECIALE.*MARCHE$/u, "Ufficio speciale ricostruzione Marche"], [/^UFFICIO SPECIALE.*LAZIO$/u, "Ufficio speciale ricostruzione Lazio"], [/^UFFICIO SPECIALE.*UMBRIA$/u, "Ufficio speciale ricostruzione Umbria"],
  [/^UFFICIO SPECIALE.*ABRUZZO$/u, "Ufficio speciale ricostruzione Abruzzo"], [/^COMMISSARIO STRAORDINARIO/u, "Commissario straordinario sisma 2016"], [/^ENTE REGIONE MARCHE$/u, "Regione Marche"], [/^AMMINISTRAZIONE PROVINCIALE DI PERUGIA$/u, "Provincia di Perugia"],
];
export const attuatore = (nome: string) => ENTI.find(([re]) => re.test(nome))?.[1] ?? displayEntityName(nome);

const OPERE: Readonly<Record<string, string>> = {
  "DELOCALIZZAZIONE DEL COMPENDIO EDILIZIO DELLA CASA DI RIPOSO LAZZARELLI": "Trasferimento della casa di riposo Lazzarelli",
  "SCUOLA SECONDARIA \"E. PALADINI\"": "Scuola secondaria E. Paladini",
};
export const opera = (nome: string) => OPERE[nome] ?? nome.charAt(0).toUpperCase() + nome.slice(1).replace(/ciarlantini/u, "Ciarlantini");

export const impresa = (nome: string) => displayCompanyName(nome.replace(/ - (?=SRL$)/u, " "))
  .replace(/\bS\.p\.a\.?|\bSpa\b/giu, "SpA").replace(/\bS\.r\.l\.?(?!\w)|\bSrl\b/giu, "Srl").replace("Edil.co ", "EDIL.CO ");
