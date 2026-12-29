/** Plain names for the headings of municipal receipts. The official name stays beside them. */
const NOMI: Readonly<Record<string, string>> = {
  "0": "Incassi ancora da classificare",
  "1": "Tasse, imposte e fondi di riequilibrio",
  "2": "Contributi da Stato, Regioni e altri enti",
  "3": "Tariffe, multe, affitti e altri proventi",
  "4": "Contributi e vendite per gli investimenti",
  "5": "Vendita di quote e altre operazioni finanziarie",
  "6": "Prestiti ricevuti",
  "7": "Anticipi di cassa della banca tesoriera",
  "9": "Somme incassate per conto di altri",
};

export const nomeVoce = (codice: string, ufficiale: string) => NOMI[codice] ?? ufficiale;
