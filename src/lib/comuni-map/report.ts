import { SUPPORT_EMAIL } from "@/lib/site";

export const REPORT_KINDS = [
  { id: "sbagliato", label: "Un dato è sbagliato" },
  { id: "mancante", label: "Manca un dato" },
  { id: "confini", label: "Nome o confini non corretti" },
  { id: "proposta", label: "Ho una proposta" },
] as const;
export type ReportKind = (typeof REPORT_KINDS)[number]["id"];
export type MapReport = Readonly<{ kind: ReportKind; text: string; source: string; place: string; metric: string; year: string; value: string; link: string }>;
export const REPORT_TEXT_MAX = 1200;

const clean = (text: string) => text.normalize("NFC").replace(/\r\n?/gu, "\n").replace(/[\u0000-\u0009\u000B-\u001F\u007F]/gu, " ").trim();

export function reportMessage(report: MapReport): { subject: string; body: string } {
  const kind = REPORT_KINDS.find((item) => item.id === report.kind)!.label;
  const lines = [`Tipo: ${kind}`, `Luogo: ${report.place}`, `Dato: ${report.metric}, ${report.year}`, `Valore sulla mappa: ${report.value}`, `Pagina: ${report.link}`];
  if (clean(report.source)) lines.push(`Fonte indicata: ${clean(report.source)}`);
  return { subject: `Mappa dei Comuni, ${report.place}: ${kind.toLocaleLowerCase("it-IT")}`.slice(0, 160), body: `${lines.join("\n")}\n\n${clean(report.text).slice(0, REPORT_TEXT_MAX)}\n` };
}
/** Opens the reader's own mail program: the site neither sends nor stores the message. */
export function reportMailto(report: MapReport): string {
  const { subject, body } = reportMessage(report);
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/gu, "\r\n"))}`;
}
