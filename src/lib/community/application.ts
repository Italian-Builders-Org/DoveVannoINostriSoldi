/**
 * Contract of the community application form, shared by the browser and the
 * endpoints: no secrets and no `server-only` imports here.
 */
import { z } from "zod";
import { normalizeUserText } from "@/lib/report/contract";

export const COMMUNITY_APPLY_ENDPOINT = "/api/community/apply";
export const COMMUNITY_CONFIRM_ENDPOINT = "/api/community/confirm";

export const COMMUNITY_ROLES = ["ricerca_analisi", "dati_fonti", "codice_ux", "azione_civica_dominio"] as const;
export const COMMUNITY_AVAILABILITY = ["saltuaria", "1_2_ore", "3_5_ore", "oltre_5_ore"] as const;
export const COMMUNITY_TOPICS = [
  "manovra_bilancio", "sanita", "appalti_pnrr", "leggi_norme", "enti_locali", "ux_chiarezza", "foia",
] as const;

export const APPLICATION_LIMITS = Object.freeze({
  requestBytesMax: 8_192,
  minFillMs: 3_000,
  maxFillMs: 24 * 60 * 60 * 1_000,
});

const EMAIL = /^[^\s@<>()[\],;:"\\]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u;

const text = (min: number, max: number, message: string) =>
  z.string({ error: message }).max(max * 4, message).transform(normalizeUserText)
    .pipe(z.string().min(min, message).max(max, message));
const optionalText = (max: number, message: string) =>
  text(0, max, message).transform((value) => value || null).nullish().transform((value) => value ?? null);
const choices = <const T extends readonly [string, ...string[]]>(values: T, min: number, message: string) =>
  z.array(z.enum(values, { error: message }), { error: message }).min(min, message).max(values.length, message)
    .refine((list) => new Set(list).size === list.length, { message });

function isPublicHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !/[\s<>()"'`\\]/u.test(value);
  } catch {
    return false;
  }
}

const applicationSchema = z.strictObject({
  displayName: text(2, 80, "Indica un nome o un nickname tra 2 e 80 caratteri.").refine(
    (value) => !/[\n\t]/u.test(value), { message: "Il nome deve stare su una riga." }),
  email: z.string({ error: "Controlla l'indirizzo email." }).max(320, "Controlla l'indirizzo email.")
    .transform((value) => value.trim().toLowerCase())
    .refine((value) => value.length <= 254 && EMAIL.test(value), { message: "Controlla l'indirizzo email." }),
  contactUrl: optionalText(300, "Il link può avere al massimo 300 caratteri.").refine(
    (value) => value === null || isPublicHttpsUrl(value), { message: "Il link al profilo deve iniziare con https://." }),
  roles: choices(COMMUNITY_ROLES, 1, "Scegli almeno un modo di contribuire."),
  weeklyAvailability: z.enum(COMMUNITY_AVAILABILITY, { error: "Indica quanto tempo hai." }),
  usesAiAgents: z.boolean({ error: "Indica se usi agenti AI." }),
  aiToolsNote: optionalText(300, "La nota sugli strumenti AI può avere al massimo 300 caratteri."),
  topicsOfInterest: choices(COMMUNITY_TOPICS, 0, "Controlla i temi scelti."),
  selectedTaskSlug: z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u, "Task non valido.").nullish()
    .transform((value) => value ?? null),
  pitch: text(20, 1_000, "Racconta come vorresti contribuire, tra 20 e 1000 caratteri."),
  privacyConsent: z.literal(true, { error: "Serve il tuo consenso per poterti ricontattare." }),
  privacyNotice: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "Ricarica la pagina e riprova."),
  openedAt: z.iso.datetime({ error: "Ricarica la pagina e riprova." }),
  /** Hidden field: people leave it empty, automated form fillers do not. */
  website: z.string().max(2_000),
});

export type CommunityApplication = z.infer<typeof applicationSchema>;
export type Parsed<T> = Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; message: string }>;

function parse<T>(schema: z.ZodType<T>, payload: unknown): Parsed<T> {
  const result = schema.safeParse(payload);
  if (result.success) return { ok: true, value: result.data };
  const issue = result.error.issues[0];
  // Zod writes these two in English and may quote what was sent.
  const generic = !issue || issue.code === "unrecognized_keys" || issue.path.length === 0;
  return { ok: false, message: generic ? "Richiesta non valida." : issue.message };
}

export const parseApplication = (payload: unknown) => parse(applicationSchema, payload);

export function applicationTimingRejection(openedAt: string, now = Date.now()): string | null {
  const elapsed = now - Date.parse(openedAt);
  if (elapsed < APPLICATION_LIMITS.minFillMs) return "Invio troppo rapido. Riprova tra qualche secondo.";
  if (elapsed > APPLICATION_LIMITS.maxFillMs) return "Il modulo è aperto da troppo tempo. Ricarica la pagina.";
  return null;
}

const confirmationSchema = z.strictObject({
  applicationId: z.uuid("Richiesta non valida."),
  code: z.string({ error: "Il codice ha sei cifre." }).trim().regex(/^\d{6}$/u, "Il codice ha sei cifre."),
});

export const parseConfirmation = (payload: unknown) => parse(confirmationSchema, payload);
