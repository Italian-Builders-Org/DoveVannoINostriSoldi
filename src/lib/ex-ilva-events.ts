export type PlantEvent = { year: number; date: string; title: string; text: string; source: { label: string; url: string } };

const LINKIESTA = { label: "Linkiesta, 2012", url: "https://www.linkiesta.it/2012/08/la-barbarica-industrializzazione-dellilva-secondo-cederna/" };
const CAMERA = { label: "Servizio studi della Camera", url: "https://temi.camera.it/leg19/temi/la-vicenda-di-ilva-s-p-a.html" };
const ISPRA = {
  label: "ISPRA, attuazione del DPCM 29/09/2017, primo semestre 2022",
  url: "https://www.isprambiente.gov.it/files2022/controlli-ambientali/stato-attuazione_interventi_dpcm29092017_aggiornamento_i-semestre2022.pdf",
};

/** Ownership, State measures, rulings and changes of the plant: what helps to read the money. In order of time. */
export const PLANT_EVENTS: PlantEvent[] = [
  { year: 1960, date: "9 luglio 1960", title: "La prima pietra", text: "Comincia il cantiere del centro siderurgico dell'IRI a Taranto.", source: LINKIESTA },
  { year: 1964, date: "21 ottobre 1964", title: "Si accende il primo altoforno", text: "Il secondo entra in funzione il 29 gennaio 1965.", source: LINKIESTA },
  { year: 1965, date: "10 aprile 1965", title: "L'inaugurazione", text: "Il presidente della Repubblica Giuseppe Saragat inaugura il centro siderurgico, di proprietà pubblica.", source: LINKIESTA },
  {
    year: 1975, date: "1975", title: "Finisce il raddoppio",
    text: "Con un quarto e un quinto altoforno lo stabilimento punta a 10 milioni di tonnellate di acciaio l'anno.",
    source: { label: "Il Post, 18/10/2026", url: "https://www.ilpost.it/2026/10/18/ex-ilva-storia/" },
  },
  {
    year: 1995, date: "marzo 1995", title: "La privatizzazione",
    text: "L'IRI cede il 100% di Ilva Laminati Piani: il Tesoro registra un incasso di 2.514 miliardi di lire.",
    source: {
      label: "Ministero del Tesoro, Libro bianco sulle privatizzazioni, 2001",
      url: "https://www.de.mef.gov.it/export/sites/sitode/modules/documenti_it/finanza_privatizzazioni/finanza_privatizzazioni/Libro_bianco_privatizzazioni_4603028-1-136.pdf",
    },
  },
  {
    year: 2012, date: "luglio 2012", title: "Sequestrata l'area a caldo",
    text: "Il giudice per le indagini preliminari di Taranto sequestra senza facoltà d'uso parchi minerali, cokerie, agglomerato, altoforni e acciaierie.",
    source: { label: "Il Post, 27/07/2012", url: "https://www.ilpost.it/2012/07/27/sei-impianti-dellilva-sotto-sequestro/" },
  },
  {
    year: 2012, date: "3 dicembre 2012", title: "Il primo decreto «salva-Ilva»",
    text: "Negli stabilimenti di interesse strategico nazionale la produzione può proseguire per un periodo limitato; per l'Ilva il decreto parla di priorità strategica.",
    source: { label: "D.L. 207/2012", url: "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legge:2012-12-03;207" },
  },
  {
    year: 2013, date: "4 giugno 2013", title: "Il commissariamento",
    text: "Un decreto introduce il commissariamento straordinario, con disposizioni specifiche per l'Ilva.",
    source: { label: "D.L. 61/2013", url: "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legge:2013-06-04;61" },
  },
  { year: 2015, date: "21 gennaio 2015", title: "Amministrazione straordinaria", text: "L'Ilva è ammessa alla procedura con decreto del ministro dello Sviluppo economico.", source: CAMERA },
  {
    year: 2018, date: "1° novembre 2018", title: "Arriva ArcelorMittal",
    text: "Ilva è trasferita ad ArcelorMittal.",
    source: { label: "Corte dei conti, rendiconto 2018, p. 88", url: "https://documenti.camera.it/_dati/leg18/lavori/documentiparlamentari/indiceetesti/014/002v02_RS/00000006.pdf" },
  },
  {
    year: 2019, date: "4 novembre 2019", title: "ArcelorMittal vuole andarsene",
    text: "Dopo la revoca dell'immunità penale il gruppo annuncia di voler rescindere il contratto entro 30 giorni.",
    source: { label: "Il Post, 04/11/2019", url: "https://www.ilpost.it/2019/11/04/ilva-arcelormittal-affitto-rescissione/" },
  },
  { year: 2020, date: "febbraio 2020", title: "Coperto il parco minerale", text: "L'ISPRA verifica la copertura completa del parco minerale e al 50% di quello fossile.", source: ISPRA },
  { year: 2021, date: "14 aprile 2021", title: "Lo Stato rientra con Invitalia", text: "Su incarico del governo Invitalia entra nel capitale della società che gestisce lo stabilimento.", source: CAMERA },
  {
    year: 2021, date: "31 maggio 2021", title: "«Ambiente svenduto», primo grado",
    text: "La Corte d'assise di Taranto pronuncia le condanne e dispone la confisca dell'area a caldo. La sentenza sarà annullata nel 2024.",
    source: { label: "Il Post, 31/05/2021", url: "https://www.ilpost.it/2021/05/31/ex-ilva-taranto-condanne-ambiente-svenduto/" },
  },
  { year: 2022, date: "gennaio 2022", title: "Coperto il parco fossile", text: "Con il rapporto del 26 gennaio 2022 risulta attuata anche la copertura del parco del carbone.", source: ISPRA },
  {
    year: 2024, date: "20 febbraio 2024", title: "Di nuovo in amministrazione straordinaria",
    text: "Acciaierie d'Italia è ammessa alla procedura con decreto del ministro delle Imprese.",
    source: { label: "Ministero delle Imprese", url: "https://www.mimit.gov.it/it/notizie-stampa/mimit-acciaierie-di-italia-s-p-a-ammessa-alla-procedura-di-amministrazione-straordinaria" },
  },
  {
    year: 2024, date: "25 giugno 2024", title: "La Corte di giustizia UE",
    text: "Se l'attività presenta pericoli gravi e rilevanti per l'ambiente e la salute, deve essere sospesa. Valutarlo spetta al Tribunale di Milano.",
    source: { label: "Corte di giustizia UE, C-626/22", url: "https://curia.europa.eu/jcms/jcms/p1_4443799" },
  },
  {
    year: 2024, date: "13 settembre 2024", title: "Annullata la sentenza di primo grado",
    text: "I giudici d'appello annullano «Ambiente svenduto»: gli atti vanno a Potenza e il processo ricomincia.",
    source: { label: "Il Post, 13/09/2024", url: "https://www.ilpost.it/2024/09/13/annullata-sentenza-primo-grado-ex-ilva/" },
  },
  {
    year: 2026, date: "27 luglio 2026", title: "Stop all'area a caldo entro 90 giorni",
    text: "Lo ordina la Corte d'appello di Milano, accogliendo la richiesta di un gruppo di cittadini.",
    source: { label: "AGI, 27/07/2026", url: "https://www.agi.it/cronaca/news/2026-07-27/ex-ilva-chiusura-90-giorni-38252573/" },
  },
  {
    year: 2026, date: "ottobre 2026", title: "La Cassazione conferma lo stop",
    text: "Le Sezioni Unite rigettano il ricorso contro il decreto della Corte d'appello.",
    source: { label: "AGI, 29/10/2026", url: "https://www.agi.it/economia/news/2026-10-29/ex-ilva-taranto-cassazione-39767804/" },
  },
  {
    year: 2026, date: "3 novembre 2026", title: "Comincia lo spegnimento degli altoforni",
    text: "L'azienda avvia le operazioni; la cassa integrazione richiesta riguarda fino a 8.622 lavoratori.",
    source: { label: "Avvenire, 03/11/2026", url: "https://www.avvenire.it/ex-ilva-al-via-le-operazioni-di-spegnimento-degli-altoforni_115212" },
  },
];
