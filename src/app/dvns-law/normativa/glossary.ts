/** Plain-language explanations shown next to legal terms, never hidden behind a hover. */
export const TYPE_NOTES: Readonly<Record<string, string>> = {
  "Regio decreto": "Firmato dal re, fino al 1946.",
  "Decreto del Presidente della Repubblica": "Firmato dal Capo dello Stato. Oggi serve soprattutto per i regolamenti del Governo.",
  Legge: "Approvata dal Parlamento.",
  "Regio decreto-legge": "Misura urgente del Governo ai tempi della monarchia.",
  "Decreto luogotenenziale": "Firmato da chi sostituiva il re, soprattutto durante la Prima guerra mondiale.",
  "Decreto-legge": "Misura urgente del Governo. Vale subito, ma il Parlamento deve convertirla in legge entro 60 giorni.",
  "Decreto legislativo": "Scritto dal Governo su delega del Parlamento.",
  "Tutti gli altri": "Per esempio decreti ministeriali, leggi costituzionali e ordinanze.",
};

/** Keyed by the act code used in the study data. */
export const LAW_NOTES: Readonly<Record<string, string>> = {
  "030U1398": "reati e pene",
  "042U0262": "famiglia, proprietà, contratti",
  "088G0492": "come si svolge il processo penale",
  "072U0633": "l'imposta su beni e servizi",
  "086U0917": "Irpef e Ires",
  "006G0171": "rifiuti, acque, inquinamento",
  "092G0306": "circolazione e sanzioni",
  "040U1443": "come si svolgono le cause civili",
  "098G0348": "ingresso e soggiorno degli stranieri",
  "070U0300": "diritti nei luoghi di lavoro",
  "047U0001": "principi, diritti e organi dello Stato",
};

export const REPEALER_NOTES: Readonly<Record<string, string>> = {
  "010G0236": "Elimina vecchie leggi statali.",
  "25G00056": "Elimina atti precedenti alla Repubblica.",
  "010G0249": "Elimina vecchi regolamenti.",
};
