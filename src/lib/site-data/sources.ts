/**
 * Data that is not one readable file: archives split by key, and tables read
 * from the database by their own page. A module that reads the database and is
 * neither here nor behind a receipt fails tests/site-data-catalog.test.mjs.
 */
export type SiteSource = Readonly<{ code: string; title: string; usage?: string }>;

export const ARCHIVES = [
  { code: "appalti-ente", title: "Appalti di un ente: procedure, categorie, aggiudicazioni e fornitori (ANAC)",
    usage: "query = codice IPA dell'ente, da ipa_enti; table = fornitori, procedure o aggiudicazioni" },
  { code: "fornitore-storico", title: "Tutte le aggiudicazioni di un fornitore, con anno, ente e procedura (ANAC)",
    usage: "query = codice op-######## da anac_operatori" },
  { code: "incarichi-nominativi", title: "Incarichi e consulenze nominativi: persone, enti, ruoli e importi",
    usage: "query = nome della persona o dell'ente" },
  { code: "mappa-comuni", title: "Mappa dei Comuni: valori di ogni indicatore per Comune, provincia, Regione e Italia",
    usage: "table = id dell'indicatore, territori o flussi; query = nome o codice ISTAT del Comune; table=flussi mostra incassi e pagamenti per controparte" },
  { code: "ritardi-treni", title: "Ritardi dei treni: arrivi in ritardo, minuti e fermate soppresse per stazione e per tratta, dal 2020",
    usage: "query = nome di una stazione o di una Regione; table = anni, mesi o classifica; per la classifica query = anno, per esempio 2025; table = tratte con query = partenza > arrivo, per esempio Milano Centrale > Roma Termini, o solo la partenza per le destinazioni del 2025" },
  { code: "trasporto-pubblico-citta", title: "Trasporto pubblico: velocità e corse previste nelle reti cittadine e regionali",
    usage: "query = rete, per esempio bologna o milano-metro; table = tratte o fermate" },
] as const satisfies readonly SiteSource[];

export const STORES = [
  { code: "corte-dei-conti", title: "Corte dei conti: statistiche delle delibere per anno, Regione, ente e criticità" },
  { code: "corte-dei-conti-delibere", title: "Corte dei conti: ricerca nelle delibere delle Sezioni regionali di controllo",
    usage: "query = parole da cercare nel testo" },
  { code: "parlamentari-redditi", title: "Redditi dichiarati dai parlamentari e dai membri del Governo" },
  { code: "personale-pa-nazionale", title: "Dipendenti pubblici (/personale-pa/conto-annuale): personale della PA in totale, per anno dal 2010 e per tipo di istituzione, dal Conto Annuale RGS" },
  { code: "appalti-concorrenza", title: "Concorrenza negli appalti: indicatori, fonti e domande di ricerca" },
  { code: "dvns-law", title: "DVNS Law: possibili errori nelle leggi e norme più richiamate" },
  { code: "ex-ilva-morti-sul-lavoro", title: "Ex Ilva: morti sul lavoro nello stabilimento, con fonti" },
  { code: "ex-ilva-cronologia", title: "Ex Ilva: proprietà, interventi dello Stato, sentenze e modifiche dell'impianto" },
  { code: "documenti-di-bilancio-calendario", title: "Calendario dei documenti di finanza pubblica: date attese e pubblicazioni" },
] as const satisfies readonly SiteSource[];

export type ArchiveCode = (typeof ARCHIVES)[number]["code"];
export type StoreCode = (typeof STORES)[number]["code"];
export const isArchive = (code: string): code is ArchiveCode => ARCHIVES.some((entry) => entry.code === code);
export const isStore = (code: string): code is StoreCode => STORES.some((entry) => entry.code === code);
