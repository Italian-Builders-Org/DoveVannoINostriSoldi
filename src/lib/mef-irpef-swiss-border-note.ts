/**
 * Copy condivisa per #869. Fase 1: avvertenza generale. Fase 2: il flag per Comune
 * (`swissBorderZone`) dall'Allegato B dell'accordo amichevole del 22 dicembre 2023,
 * così l'avvertenza specifica compare solo nei Comuni dell'elenco ufficiale.
 * Nessuna dipendenza dai dati: si usa anche nei Client Component.
 */

export const MEF_IRPEF_SWISS_BORDER_AGREEMENT_URL =
  "https://www.gazzettaufficiale.it/eli/id/2023/06/30/23G00087/SG";

export const MEF_IRPEF_SWISS_BORDER_AGREEMENT_LABEL =
  "legge 13 giugno 2023, n. 83 (ratifica dell'accordo Italia-Svizzera del 23 dicembre 2020)";

/** Il PDF firmato pubblicato dal MEF; deve coincidere con lo snapshot (test). */
export const MEF_IRPEF_SWISS_BORDER_LIST_URL =
  "https://www.finanze.gov.it/export/sites/finanze/.galleries/Documenti/Varie/20231222-procedura-amichevole-elenco-comuni-frontiera-firmata.pdf";

export const MEF_IRPEF_SWISS_BORDER_LIST_LABEL =
  "elenco dei Comuni entro 20 km dal confine (Allegato B, accordo amichevole del 22 dicembre 2023)";

export const MEF_IRPEF_SWISS_BORDER_ANCHOR = "fascia-svizzera";

export const MEF_IRPEF_SWISS_BORDER_NOTE_TITLE = "Fascia di confine con la Svizzera";

export const MEF_IRPEF_SWISS_BORDER_NOTE_BODY =
  "Nei Comuni entro 20 km dal confine con la Svizzera molti residenti lavorano oltreconfine. " +
  "Per i lavoratori frontalieri previsti dall'accordo del 23 dicembre 2020 il reddito da lavoro dipendente " +
  "svolto in Svizzera non entra nelle dichiarazioni IRPEF che il MEF aggrega per Comune, oppure ne copre " +
  "solo una parte. Contribuenti e redditi dichiarati possono quindi risultare più bassi rispetto ai residenti: " +
  "è un limite legale della fonte, non un errore di pubblicazione.";

/** Testo per un Comune dell'elenco: dice che cosa vale per quel Comune, non per tutti. */
export const MEF_IRPEF_SWISS_BORDER_MUNICIPALITY_BODY =
  "Questo Comune è nell'elenco ufficiale dei Comuni entro 20 km dal confine con la Svizzera. " +
  "Il reddito da lavoro svolto in Svizzera dai frontalieri non entra, o entra solo in parte, nelle dichiarazioni IRPEF: " +
  "contribuenti e redditi qui sotto possono quindi risultare più bassi rispetto ai residenti. " +
  "È un limite legale della fonte, non un errore; DVNS non stima il reddito mancante.";

export const MEF_IRPEF_SWISS_BORDER_FLAG_LABEL = "Confine svizzero";

export const MEF_IRPEF_SWISS_BORDER_FLAG_TITLE =
  "Comune entro 20 km dal confine con la Svizzera: il reddito dei frontalieri può mancare dai dati IRPEF";
