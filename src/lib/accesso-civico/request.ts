export const REQUEST_SUBJECT = "Richiesta di accesso civico generalizzato (art. 5, comma 2, d.lgs. 33/2013)";
export const DEFAULT_OFFICE = "Ufficio relazioni con il pubblico";

export type Identification = "documento" | "firma-digitale" | "pec";

export type FoiaRequest = Readonly<{
  ente: string;
  ufficio: string;
  documenti: string;
  nome: string;
  cognome: string;
  recapito: string;
  natoA?: string;
  natoIl?: string;
  residenza?: string;
  identificazione: Identification;
}>;

const REQUIRED = ["documenti", "nome", "cognome", "recapito"] as const;
export type RequiredField = (typeof REQUIRED)[number];

const EMAIL = /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/u;

export function isEmailAddress(value: string): boolean {
  return EMAIL.test(value);
}

export function missingFields(request: FoiaRequest): RequiredField[] {
  return REQUIRED.filter((field) => !request[field].trim());
}

const SIGNATURE: Record<Identification, string[]> = {
  documento: ["Firma: ______________________", "", "Allegato: copia di un documento di identità"],
  "firma-digitale": ["Firmato digitalmente"],
  pec: ["Inviata dalla PEC personale del richiedente"],
};

export function buildRequestText(request: FoiaRequest): string {
  const value = (text: string | undefined) => text?.trim() ?? "";
  const birth = [value(request.natoA), value(request.natoIl)].filter(Boolean).join(", ");
  return [
    value(request.ente),
    value(request.ufficio),
    "",
    `Oggetto: ${REQUEST_SUBJECT}`,
    "",
    `Richiedente: ${value(request.nome)} ${value(request.cognome)}`,
    ...(birth ? [`Nascita: ${birth}`] : []),
    ...(value(request.residenza) ? [`Residenza: ${value(request.residenza)}`] : []),
    `Email o PEC: ${value(request.recapito)}`,
    "",
    "Chiedo, ai sensi dell'art. 5, comma 2, del decreto legislativo 14 marzo 2013, n. 33, di accedere ai seguenti dati e documenti detenuti dall'amministrazione:",
    "",
    value(request.documenti),
    "",
    "La richiesta non richiede motivazione (art. 5, comma 3).",
    "Chiedo la trasmissione in formato elettronico al recapito indicato, che è gratuita (art. 5, comma 4).",
    "Se i limiti di legge riguardano solo una parte, chiedo l'accesso alle parti restanti (art. 5-bis, comma 4).",
    "Se la competenza è di un altro ufficio, chiedo di trasmettergli la richiesta e di informarmi.",
    "Attendo un provvedimento espresso e motivato entro 30 giorni (art. 5, comma 6).",
    "",
    "Luogo e data: ______________________",
    ...SIGNATURE[request.identificazione],
  ].join("\n");
}

export type Segment = Readonly<{ text: string; blank: boolean }>;

const BLANKS = [
  ["ente", "Ente"],
  ["ufficio", "Ufficio"],
  ["nome", "Nome"],
  ["cognome", "Cognome"],
  ["recapito", "Email o PEC"],
  ["documenti", "Cosa chiedi"],
] as const;

export function previewSegments(request: FoiaRequest): Segment[] {
  const marked = { ...request };
  for (const [field, label] of BLANKS) {
    if (!marked[field].trim()) marked[field] = `\u0002${label}\u0003`;
  }
  return buildRequestText(marked)
    .split(/(\u0002[^\u0003]*\u0003)/u)
    .filter(Boolean)
    .map((part) => part.startsWith("\u0002") ? { text: part.slice(1, -1), blank: true } : { text: part, blank: false });
}

export function mailtoHref(address: string | undefined): string | null {
  if (!address || !isEmailAddress(address)) return null;
  return `mailto:${address}?subject=${encodeURIComponent(REQUEST_SUBJECT)}`;
}
