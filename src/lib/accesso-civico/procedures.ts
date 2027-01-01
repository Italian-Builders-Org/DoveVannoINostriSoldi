import raw from "@/data/generated/accesso-civico-procedure.json";
import { isEmailAddress } from "@/lib/accesso-civico/request";
import { IPA_CODE } from "@/lib/snapshot-routing";

export type ChannelType = "PEC" | "Email" | "Online";
export type Channel = Readonly<{ tipo: ChannelType; valore: string; ufficio: string }>;
export type Procedure = Readonly<{
  codiceIpa: string;
  ente: string;
  fonte: string;
  verificatoIl: string;
  documento: string | null;
  destinatario: string | null;
  recapiti: readonly Channel[];
}>;
export type ProcedureFile = Readonly<{ schemaVersion: 1; verificatoIl: string; procedure: readonly Procedure[] }>;

const DATE = /^\d{4}-\d{2}-\d{2}$/u;

const isHttps = (value: unknown): boolean => typeof value === "string" && URL.canParse(value) && new URL(value).protocol === "https:";
const isDate = (value: unknown): boolean => typeof value === "string" && DATE.test(value) && !Number.isNaN(Date.parse(value));

function validChannel({ tipo, valore, ufficio }: Channel): boolean {
  if (!ufficio?.trim()) return false;
  if (tipo === "Online") return isHttps(valore);
  return (tipo === "PEC" || tipo === "Email") && isEmailAddress(valore);
}

export function parseProcedures(input: unknown): ProcedureFile {
  const file = input as ProcedureFile;
  if (file?.schemaVersion !== 1 || !isDate(file.verificatoIl) || !Array.isArray(file.procedure)) throw new Error("Procedure di accesso civico: intestazione non valida");
  const seen = new Set<string>();
  for (const row of file.procedure) {
    const fail = (field: string) => { throw new Error(`Procedura ${row.codiceIpa}: ${field}`); };
    if (!IPA_CODE.test(row.codiceIpa ?? "")) fail("codiceIpa non valido");
    if (seen.has(row.codiceIpa)) fail("codiceIpa ripetuto");
    seen.add(row.codiceIpa);
    if (!row.ente?.trim()) fail("ente mancante");
    if (!isHttps(row.fonte)) fail("fonte non https");
    if (!isDate(row.verificatoIl)) fail("verificatoIl non valido");
    if (row.documento !== null && !row.documento?.trim()) fail("documento vuoto");
    if (!Array.isArray(row.recapiti) || !row.recapiti.every(validChannel)) fail("recapito non valido");
    if (row.destinatario !== null && !row.destinatario?.trim()) fail("destinatario vuoto");
    if (row.recapiti.length === 0 && !row.destinatario) fail("destinatario mancante");
  }
  return file;
}

const procedures = new Map(parseProcedures(raw).procedure.map((row) => [row.codiceIpa, row]));

export function listProcedures(): readonly Procedure[] {
  return [...procedures.values()];
}

export function getProcedure(codiceIpa: string): Procedure | null {
  return procedures.get(codiceIpa) ?? null;
}
