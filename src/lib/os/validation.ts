/** Checks what people write in DVNS Forum. Every message is shown as it is. */
import { z } from "zod";
import { normalizeUserText } from "@/lib/report/contract";
import { isAvatar } from "@/lib/os/avatar";
import { TOPIC_COLORS, TOPIC_ICONS } from "@/lib/os/icons";
import { MAX_TOPICS, REPORT_REASONS, TOPIC_GROUPS } from "@/lib/os/model";
import { REPO_URL } from "@/lib/site";

const text = (min: number, max: number, message: string) =>
  z.string({ error: message }).max(max * 4, message).transform(normalizeUserText)
    .pipe(z.string().min(min, message).max(max, message));
const line = (min: number, max: number, message: string) =>
  text(min, max, message).refine((value) => !/[\n\t]/u.test(value), { message });
const keys = <T extends object>(value: T) => Object.keys(value) as [keyof T & string, ...(keyof T & string)[]];

/** A union would hide which rule was broken: the message has to reach the person. */
const orEmpty = <T>(schema: z.ZodType<T>) => z.unknown().transform((value, context): T | null => {
  if (value === "") return null;
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  for (const { message } of result.error.issues) context.addIssue({ code: "custom", message });
  return z.NEVER;
});

const EMAIL = /^[^\s@<>()[\],;:"\\]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u;
const EMAIL_MESSAGE = "Controlla l'email, sembra sbagliata.";
const email = z.string({ error: EMAIL_MESSAGE }).max(320, EMAIL_MESSAGE)
  .transform((value) => value.trim().toLowerCase())
  .refine((value) => value.length <= 254 && EMAIL.test(value), { message: EMAIL_MESSAGE });

// One alphabet: a Cyrillic "о" would let someone sign up with a name that looks like another.
const NAME_MESSAGE = "Il nome può avere da 2 a 30 lettere, numeri, spazi, punti e trattini.";

const LINK_MESSAGE = "Incolla il link di un tuo profilo o sito, per esempio x.com/nome.";
/** On these sites the address alone is nobody's page. */
const SOCIAL = /^(?:www\.|m\.|it\.)?(?:x|twitter|linkedin|instagram|facebook|threads|tiktok|youtube|github|gitlab|medium|reddit|t)\.(?:com|net|me)$/u;
/** Only an address to open in a browser. A name written with look-alike letters comes out as "xn--…". */
function webPage(value: string): string | null {
  const typed = value.trim();
  const full = /^[a-z][a-z0-9+.-]*:/iu.test(typed) && !/^[^/:]+\.[a-z]+:\d/iu.test(typed) ? typed : `https://${typed}`;
  if (/\s/u.test(typed) || !URL.canParse(full)) return null;
  const url = new URL(full);
  if (!/^https?:$/u.test(url.protocol) || url.username || url.password || url.port || url.href.length > 200) return null;
  if (!/^(?:[a-z0-9-]+\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/u.test(url.hostname)) return null;
  return SOCIAL.test(url.hostname) && url.pathname === "/" ? null : url.href;
}
const link = z.string({ error: LINK_MESSAGE }).max(1_000, LINK_MESSAGE).transform((value, context) => {
  const page = webPage(value);
  if (page) return page;
  context.addIssue({ code: "custom", message: LINK_MESSAGE });
  return z.NEVER;
});

const avatarChoice = z.string().max(40).transform((value) => value.split(",").map(Number)).refine(isAvatar, { message: "Scegli di nuovo l'avatar." });

export const signUpSchema = z.object({
  nome: line(2, 30, NAME_MESSAGE).refine((value) => /^[\p{Script=Latin}\d][\p{Script=Latin}\d ._'-]*[\p{Script=Latin}\d.]$/u.test(value) && !/ {2}/u.test(value), { message: NAME_MESSAGE }),
  email,
  motivo: text(15, 500, "Scrivi due righe su perché vuoi partecipare (al massimo 500 caratteri)."),
  link,
  mostra: z.literal("si").optional().transform((value) => value === "si"),
  consenso: z.literal("si", { error: "Serve la tua conferma su età, privacy e regole." }),
  avatar: avatarChoice,
});
export const signInSchema = z.object({ email });
export const codeSchema = z.object({
  richiesta: z.uuid("Chiedi un codice nuovo."),
  codice: z.string({ error: "Il codice ha sei cifre." }).transform((value) => value.replace(/\s/gu, ""))
    .pipe(z.string().regex(/^\d{6}$/u, "Il codice ha sei cifre.")),
});

const ONE_TOPIC = "Scegli almeno una categoria o un argomento.";
const MANY_TOPICS = `Puoi scegliere al massimo ${MAX_TOPICS} tra categorie e argomenti.`;
export const discussionSchema = z.object({
  titolo: line(10, 140, "Il titolo deve avere da 10 a 140 caratteri."),
  // Whether it still exists is up to the database.
  argomenti: z.array(z.string().regex(/^[a-z0-9-]{1,40}$/u, ONE_TOPIC), { error: ONE_TOPIC }).max(60, MANY_TOPICS).transform((ids) => [...new Set(ids)])
    .pipe(z.array(z.string()).min(1, ONE_TOPIC).max(MAX_TOPICS, MANY_TOPICS)),
  testo: text(20, 5_000, "Spiega di cosa vuoi parlare, da 20 a 5000 caratteri."),
});
export const commentSchema = z.object({
  discussione: z.coerce.number().int().positive(),
  padre: z.union([z.literal("").transform(() => null), z.coerce.number().int().positive()]),
  testo: text(2, 3_000, "Il commento deve avere da 2 a 3000 caratteri."),
});
export const pictureNote = line(0, 200, "La descrizione dell'immagine può avere al massimo 200 caratteri.");

export const targetSchema = z.object({ tipo: z.enum(["discussione", "commento"]), id: z.coerce.number().int().positive() });
export const voteSchema = targetSchema.extend({ valore: z.union([z.literal(-1), z.literal(0), z.literal(1)]) });
export const reportSchema = targetSchema.extend({ motivo: z.enum(keys(REPORT_REASONS), { error: "Scegli un motivo." }) });

export const issueRequestSchema = z.object({
  id: z.coerce.number().int().positive(),
  cosa: text(5, 500, "Scrivi in due righe cosa bisogna fare."),
});

export const profileSchema = z.object({
  bio: line(0, 160, "Le righe su di te possono avere al massimo 160 caratteri, senza andare a capo."),
  link: orEmpty(link),
  avatar: avatarChoice,
});
export const feedbackSchema = z.object({
  testo: text(10, 2_000, "Il messaggio deve avere da 10 a 2000 caratteri."),
  email: orEmpty(email),
});
const TOPIC_NAME = "Il nome può avere da 2 a 30 lettere, numeri e spazi.";
/** The id ends up in the address of the topic. */
export const topicSchema = z.object({
  nome: line(2, 30, TOPIC_NAME),
  icona: z.enum(keys(TOPIC_ICONS), { error: "Scegli un'icona." }),
  colore: z.enum(keys(TOPIC_COLORS), { error: "Scegli un colore." }),
  gruppo: z.enum(keys(TOPIC_GROUPS), { error: "Scegli se è una categoria o un argomento." }),
  descrizione: orEmpty(line(5, 120, "La descrizione può avere da 5 a 120 caratteri.")),
}).transform((topic) => ({ ...topic, id: topic.nome.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "") }))
  .refine((topic) => /^[a-z0-9-]{2,30}$/u.test(topic.id), { message: TOPIC_NAME, path: ["nome"] });
/** The services of Chrome and Edge, Firefox, Safari and Windows. The site calls this address, so no other host is allowed. */
const PUSH_SERVICES = ["https://fcm.googleapis.com", "https://jmt17.google.com", "https://updates.push.services.mozilla.com"];
/** Apple and Microsoft have many servers: the first part of the name changes. */
const PUSH_SERVER = /^([a-z0-9-]+)\.(push\.apple|notify\.windows)\.com$/u;
function pushService(hostname: string): string | null {
  const service = PUSH_SERVICES.find((known) => known === `https://${hostname}`);
  if (service) return service;
  const [, server, owner] = PUSH_SERVER.exec(hostname) ?? [];
  return server ? `https://${encodeURIComponent(server)}.${owner === "push.apple" ? "push.apple.com" : "notify.windows.com"}` : null;
}
const PHONE = "Questo browser non supporta le notifiche.";
export const phoneAddress = z.string({ error: PHONE }).max(1_000, PHONE).refine((value) => {
  const url = URL.canParse(value) ? new URL(value) : null;
  return url?.protocol === "https:" && !url.port && !url.username && !url.password && pushService(url.hostname) !== null && url.href === value;
}, { message: PHONE });
/** Where to send a notice: the service comes from the list above, only what follows it from the saved address. */
export function pushAddress(saved: string): URL | null {
  if (!phoneAddress.safeParse(saved).success) return null;
  const { hostname, pathname, search } = new URL(saved);
  const service = pushService(hostname);
  if (!service) return null;
  const url = new URL(service);
  url.pathname = pathname;
  url.search = search;
  return url;
}
export const phoneSchema = z.object({
  indirizzo: phoneAddress,
  p256dh: z.string({ error: PHONE }).regex(/^[\w-]{87}$/u, PHONE),
  auth: z.string({ error: PHONE }).regex(/^[\w-]{22}$/u, PHONE),
});
export const reason = text(5, 500, "Scrivi il motivo della decisione.");
const ISSUE = "Scrivi il numero della issue, per esempio 104.";
/** The number, or the address copied from the browser. */
export const issueNumber = z.string({ error: ISSUE }).trim().transform((value, context) => {
  const address = `${REPO_URL}/issues/`.toLowerCase();
  const number = (value.toLowerCase().startsWith(address) ? value.slice(address.length).replace(/[/?#].*$/u, "") : value).replace(/^#/u, "");
  if (/^[1-9]\d{0,8}$/u.test(number)) return Number(number);
  context.addIssue({ code: "custom", message: ISSUE });
  return z.NEVER;
});
/** Only for accepting a sign-up. */
export const optionalReason = text(0, 500, "Scrivi al massimo 500 caratteri.").transform((value) => value || null);

export type Checked<T> = Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; message: string; field: string | null }>;

export function check<T>(schema: z.ZodType<T>, input: unknown): Checked<T> {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, value: result.data };
  const issue = result.error.issues[0];
  const known = issue && /[a-zà-ú]/u.test(issue.message) && !/^(?:Invalid|Too|Unrecognized)/u.test(issue.message);
  return { ok: false, message: known ? issue.message : "Si è verificato un errore. Ricarica la pagina e riprova.", field: issue ? String(issue.path[0] ?? "") || null : null };
}

/** Every form arrives as FormData: files are read apart. */
export function fields(form: FormData): Record<string, string> {
  return Object.fromEntries([...form].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}
/** Categories and topics are the only field with more than one value. */
export const discussionFields = (form: FormData) => ({ ...fields(form), argomenti: form.getAll("argomenti") });
