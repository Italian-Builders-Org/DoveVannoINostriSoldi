"use server";

import type { z } from "zod";
import { randomInt, randomUUID, createHash } from "node:crypto";
import { updateTag } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { safePlace } from "@/lib/os/access";
import { sendOut, tellWaiting } from "@/lib/os/dopo";
import { addIssue, GitHubError, pushToGitHub } from "@/lib/os/github";
import { cleanJpeg } from "@/lib/os/jpeg";
import { adminEmail, mailReady, sendCode, sendFeedback, sendMemberDecision, sendNoAccount } from "@/lib/os/mail";
import { rankSimilar, searchWords } from "@/lib/os/links";
import { discussionPath, PRIVACY_NOTICE, type Target } from "@/lib/os/model";
import { OS_TAG } from "@/lib/os/public";
import { pushWelcome } from "@/lib/os/push";
import { currentSession, endSession, fingerprint, newSessionToken, startSession } from "@/lib/os/session";
import { OsRefusal, osEnabled, store, type NewPicture } from "@/lib/os/store";
import {
  check, codeSchema, commentSchema, discussionFields, discussionSchema, feedbackSchema, fields, issueNumber, issueRequestSchema, optionalReason, phoneAddress, phoneSchema, pictureNote, profileSchema, reason, reportSchema,
  signInSchema, signUpSchema, targetSchema, topicSchema, voteSchema,
} from "@/lib/os/validation";
import { clientAddress, SlidingWindowLimiter } from "@/lib/report/rate-limit";

/**
 * Every action is a public address: identity comes only from the session
 * cookie, and the database checks it again together with limits and ownership.
 */
export type FormState = Readonly<{ error?: string; field?: string | null; done?: string; request?: string; email?: string }>;

const BROKEN = "Si è verificato un errore. Riprova tra qualche minuto.";
// Per warm instance; the database also limits emails and texts across instances.
const TEN_MINUTES = 600_000;
const codes = new SlidingWindowLimiter({ windowMs: TEN_MINUTES, max: 8 });
const attempts = new SlidingWindowLimiter({ windowMs: TEN_MINUTES, max: 30 });
const searches = new SlidingWindowLimiter({ windowMs: TEN_MINUTES, max: 60 });
const messages = new SlidingWindowLimiter({ windowMs: TEN_MINUTES, max: 5 });

async function allowed(limiter: SlidingWindowLimiter): Promise<boolean> {
  const address = clientAddress(new Request("http://localhost", { headers: { "x-forwarded-for": (await headers()).get("x-forwarded-for") ?? "" } }));
  return !address || limiter.consume(address);
}

function failed(where: string, error: unknown): FormState {
  if (error instanceof OsRefusal) return { error: error.message };
  if (error instanceof GitHubError) {
    console.error(`[dvns-os] ${where}: ${error.message}`);
    return { error: `${error.message}. Riprova tra qualche minuto.` };
  }
  // The step only: these errors must not carry emails or texts to the logs.
  console.error(`[dvns-os] ${where}: ${error instanceof Error && error.message.startsWith("Database DVNS Forum") ? error.message : "non riuscito"}`);
  return { error: BROKEN };
}

const quietly = (work: () => Promise<unknown>) => after(() => work().catch(() => console.error("[dvns-os] lavoro in secondo piano non riuscito")));

async function readPicture(form: FormData): Promise<{ picture: NewPicture | null } | { error: string }> {
  const file = form.get("immagine");
  if (!(file instanceof File) || file.size === 0) return { picture: null };
  const clean = file.size <= 800_000 ? cleanJpeg(new Uint8Array(await file.arrayBuffer())) : null;
  if (!clean) return { error: "Questa immagine non può essere caricata. Prova con un'altra." };
  const note = check(pictureNote, form.get("descrizione") ?? "");
  if (!note.ok) return { error: note.message };
  return { picture: { bytes: clean.bytes, width: clean.width, height: clean.height, note: note.value } };
}

// Access ---------------------------------------------------------------------

async function requestCode(email: string, signUp: { nome: string; motivo: string; link: string; mostra: boolean; avatar: readonly number[] } | null): Promise<FormState> {
  if (!await allowed(codes)) return { error: "Troppe richieste in poco tempo. Riprova tra dieci minuti." };
  const id = randomUUID();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  try {
    if (!osEnabled() || !mailReady()) return { error: "Le iscrizioni non sono ancora aperte." };
    const outcome = await store.requestCode(id, codeHash(id, code), email, signUp && { ...signUp, notice: PRIVACY_NOTICE });
    if (outcome === "limite") return { error: "Abbiamo già mandato diversi codici. Riprova tra un'ora." };
    if (outcome === "nome_occupato") return { error: "Questo nome è già usato. Se è il tuo, entra con la tua email. Altrimenti scegline un altro.", field: "nome" };
    // The page answers the same way whether the account exists or not: only the email says it.
    await (outcome === "codice" ? sendCode(email, code, id) : sendNoAccount(email, id));
    return { request: id, email };
  } catch (error) {
    return failed("codice", error);
  }
}
const codeHash = (id: string, code: string) => createHash("sha256").update(`${id}:${code}`).digest("hex");

export async function iscriviti(_state: FormState, form: FormData): Promise<FormState> {
  const input = fields(form);
  const entry = check(signUpSchema, input);
  if (!entry.ok) return { error: entry.message, field: entry.field };
  // A field people cannot see, and a form filled in under three seconds: same answer, no email.
  const opened = Number(input.aperto);
  if (input.sito || !Number.isFinite(opened) || Date.now() - opened < 3_000) return { request: randomUUID(), email: entry.value.email };
  const { email, nome, motivo, link, mostra, avatar } = entry.value;
  return requestCode(email, { nome, motivo, link, mostra, avatar });
}

export async function entra(_state: FormState, form: FormData): Promise<FormState> {
  const entry = check(signInSchema, fields(form));
  return entry.ok ? requestCode(entry.value.email, null) : { error: entry.message, field: entry.field };
}

export async function conferma(_state: FormState, form: FormData): Promise<FormState> {
  const entry = check(codeSchema, fields(form));
  if (!entry.ok) return { error: entry.message, field: entry.field };
  if (!await allowed(attempts)) return { error: "Troppi tentativi. Riprova tra dieci minuti." };
  const token = newSessionToken();
  let waiting = false;
  try {
    const { richiesta, codice } = entry.value;
    const reply = await store.confirmCode(richiesta, codeHash(richiesta, codice), fingerprint(token), adminEmail());
    if (reply.esito === "codice_errato") return { error: "Il codice non è corretto. Controlla l'email e riprova.", field: "codice" };
    if (reply.esito === "scaduto") return { error: "Il codice è scaduto. Chiedine uno nuovo.", field: "codice" };
    if (reply.esito === "nome_occupato") return { error: "Nel frattempo qualcuno ha scelto lo stesso nome. Ricomincia con un altro." };
    if (reply.avvisa) tellWaiting("approvazioni");
    await startSession(token);
    waiting = reply.stato === "in_attesa";
  } catch (error) {
    return failed("conferma", error);
  }
  // Whoever is waiting for approval sees where the request is; everyone else goes back to where they were.
  redirect(waiting ? "/forum/iscriviti" : safePlace(form.get("poi")) ?? "/forum");
}

export async function esci(): Promise<void> {
  const session = await currentSession();
  if (session) await store.signOut(session).catch(() => undefined);
  await endSession();
  redirect("/forum");
}

export async function cancellaAccount(_state: FormState, form: FormData): Promise<FormState> {
  if (form.get("conferma") !== "si") return { error: "Conferma che vuoi cancellare tutto." };
  try {
    await store.deleteAccount(await currentSession());
  } catch (error) {
    return failed("cancellazione account", error);
  }
  await endSession();
  updateTag(OS_TAG);
  sendOut();
  redirect("/forum");
}

export async function salvaProfilo(_state: FormState, form: FormData): Promise<FormState> {
  const entry = check(profileSchema, fields(form));
  if (!entry.ok) return { error: entry.message, field: entry.field };
  try {
    await store.updateProfile(await currentSession(), entry.value.bio, entry.value.avatar, entry.value.link);
  } catch (error) {
    return failed("profilo", error);
  }
  updateTag(OS_TAG);
  redirect("/forum/profilo");
}

// Forum ------------------------------------------------------------------------

export async function proponi(_state: FormState, form: FormData): Promise<FormState> {
  const entry = check(discussionSchema, discussionFields(form));
  if (!entry.ok) return { error: entry.message, field: entry.field };
  const image = await readPicture(form);
  if ("error" in image) return { error: image.error, field: "immagine" };
  let id: number;
  try {
    const reply = await store.propose(await currentSession(), entry.value, image.picture);
    id = reply.id;
    if (reply.avvisa) tellWaiting("approvazioni");
  } catch (error) {
    return failed("proposta", error);
  }
  redirect(discussionPath(id));
}

export type Similarity = Readonly<{ id: number; titolo: string; voti: number; commenti: number }>;
/** Only a suggestion: whatever goes wrong, the form works as before. */
export async function simili(title: unknown): Promise<readonly Similarity[]> {
  const words = typeof title === "string" && title.length >= 10 ? searchWords(title) : [];
  if (words.length === 0 || !await allowed(searches)) return [];
  try {
    const session = await currentSession();
    const viewer = session ? await store.viewer(session) : null;
    if (viewer?.stato !== "attivo") return [];
    const lists = await Promise.all(words.map((search) => store.list(session, { sort: "votate", search, limit: 20 })));
    return rankSimilar(lists, 3).map(({ id, titolo, voti, commenti }) => ({ id, titolo, voti, commenti }));
  } catch {
    return [];
  }
}

export async function commenta(_state: FormState, form: FormData): Promise<FormState> {
  const entry = check(commentSchema, fields(form));
  if (!entry.ok) return { error: entry.message, field: entry.field };
  const image = await readPicture(form);
  if ("error" in image) return { error: image.error, field: "immagine" };
  try {
    const id = await store.comment(await currentSession(), entry.value, image.picture);
    updateTag(OS_TAG);
    sendOut();
    return { done: String(id) };
  } catch (error) {
    return failed("commento", error);
  }
}

/** Returns the new total, or the reason of the refusal. */
export async function vota(tipo: Target, id: number, valore: number): Promise<{ total: number } | { error: string }> {
  const entry = check(voteSchema, { tipo, id, valore });
  if (!entry.ok) return { error: entry.message };
  try {
    const total = await store.vote(await currentSession(), entry.value.tipo, entry.value.id, entry.value.valore);
    // Visitors see new totals within a minute: a vote does not empty the shared cache.
    return { total };
  } catch (error) {
    return { error: failed("voto", error).error! };
  }
}

export async function salva(id: number, keep: boolean): Promise<{ error?: string }> {
  const entry = check(targetSchema, { tipo: "discussione", id });
  if (!entry.ok) return { error: entry.message };
  try {
    await store.save(await currentSession(), entry.value.id, keep === true);
    return {};
  } catch (error) {
    return failed("salvata", error);
  }
}

export async function segnala(_state: FormState, form: FormData): Promise<FormState> {
  const entry = check(reportSchema, fields(form));
  if (!entry.ok) return { error: entry.message };
  try {
    if (await store.report(await currentSession(), entry.value.tipo, entry.value.id, entry.value.motivo)) tellWaiting("segnalazioni");
    return { done: "Segnalazione inviata. La controllerà un amministratore." };
  } catch (error) {
    return failed("segnalazione", error);
  }
}

export async function chiediIssue(_state: FormState, form: FormData): Promise<FormState> {
  const entry = check(issueRequestSchema, fields(form));
  if (!entry.ok) return { error: entry.message, field: entry.field };
  try {
    const reply = await store.askIssue(await currentSession(), entry.value.id, entry.value.cosa);
    if (reply.avvisa) tellWaiting("approvazioni");
    updateTag(OS_TAG);
    sendOut();
    return { done: reply.esito === "approvata" ? "La issue verrà aperta su GitHub." : "Richiesta inviata. Riceverai una notifica con la risposta." };
  } catch (error) {
    return failed("richiesta issue", error);
  }
}

export async function elimina(_state: FormState, form: FormData): Promise<FormState> {
  const entry = check(targetSchema, fields(form));
  if (!entry.ok) return { error: entry.message };
  try {
    await store.remove(await currentSession(), entry.value.tipo, entry.value.id);
  } catch (error) {
    return failed("eliminazione", error);
  }
  updateTag(OS_TAG);
  sendOut();
  if (entry.value.tipo === "discussione") redirect("/forum");
  return { done: "Eliminato." };
}

export async function segnaLette(): Promise<void> {
  await store.markRead(await currentSession()).catch(() => undefined);
}

/** `first`: the person has just turned them on, and sees at once that they arrive. Otherwise the browser is only renewing them. */
export async function attivaNotifiche(phone: unknown, first: boolean): Promise<{ error?: string }> {
  const entry = check(phoneSchema, phone);
  if (!entry.ok) return { error: entry.message };
  if (!await allowed(attempts)) return { error: "Troppi tentativi. Riprova tra dieci minuti." };
  try {
    await store.connectPhone(await currentSession(), entry.value);
    if (first === true) quietly(() => pushWelcome(entry.value));
    return {};
  } catch (error) {
    return failed("notifiche attivate", error);
  }
}

export async function spegniNotifiche(address: unknown): Promise<{ error?: string }> {
  const entry = check(phoneAddress, address);
  if (!entry.ok) return { error: entry.message };
  try {
    await store.disconnectPhone(await currentSession(), entry.value);
    return {};
  } catch (error) {
    return failed("notifiche spente", error);
  }
}

export async function mandaFeedback(_state: FormState, form: FormData): Promise<FormState> {
  const input = fields(form);
  const entry = check(feedbackSchema, { ...input, email: input.email ?? "" });
  if (!entry.ok) return { error: entry.message, field: entry.field };
  const thanks = { done: "Il tuo messaggio è arrivato." };
  if (input.sito) return thanks;
  if (!await allowed(messages)) return { error: "Hai mandato diversi messaggi in poco tempo. Riprova tra dieci minuti." };
  try {
    const name = await store.feedback(await currentSession(), entry.value);
    // Already saved: if the email does not leave, the message is still in the administration page.
    quietly(() => sendFeedback({ id: randomUUID(), text: entry.value.testo, name, email: entry.value.email }));
    return thanks;
  } catch (error) {
    return failed("feedback", error);
  }
}

// Administration -----------------------------------------------------------------

async function decide<T>(form: FormData, where: string, schema: z.ZodType<T>, act: (session: string | null, why: T) => Promise<string>): Promise<FormState> {
  const why = check(schema, form.get("motivo"));
  if (!why.ok) return { error: why.message, field: "motivo" };
  try {
    const done = await act(await currentSession(), why.value);
    updateTag(OS_TAG);
    sendOut();
    return { done };
  } catch (error) {
    return failed(where, error);
  }
}

export const decidiIscrizione = async (_state: FormState, form: FormData): Promise<FormState> =>
  decide(form, "decisione iscrizione", form.get("scelta") === "si" ? optionalReason : reason, async (session, why) => {
    const id = String(form.get("id"));
    const accept = form.get("scelta") === "si";
    if (!/^[0-9a-f-]{36}$/u.test(id)) throw new OsRefusal("non_valido");
    const email = await store.decideMember(session, id, accept, why);
    quietly(() => sendMemberDecision(email, id, accept));
    return accept ? "Iscrizione accettata. La persona riceverà un'email." : "Iscrizione rifiutata.";
  });

export const decidiDiscussione = async (_state: FormState, form: FormData): Promise<FormState> =>
  decide(form, "decisione discussione", reason, async (session, why) => {
    const approve = form.get("scelta") === "si";
    const entry = check(targetSchema, { tipo: "discussione", id: form.get("id") });
    if (!entry.ok) throw new OsRefusal("non_valido");
    await store.decideDiscussion(session, entry.value.id, approve, why);
    return approve ? "Approvata: ora la vedono tutti." : "Non approvata. L'autore leggerà il motivo.";
  });

export const decidiIssue = async (_state: FormState, form: FormData): Promise<FormState> =>
  decide(form, "decisione issue", reason, async (session, why) => {
    const approve = form.get("scelta") === "si";
    const entry = check(targetSchema, { tipo: "discussione", id: form.get("id") });
    if (!entry.ok) throw new OsRefusal("non_valido");
    await store.decideIssue(session, entry.value.id, approve, why);
    return approve ? "Approvata: la issue verrà aperta su GitHub." : "Non aperta. Chi l'ha chiesta leggerà il motivo.";
  });

export async function decidiSegnalazione(_state: FormState, form: FormData): Promise<FormState> {
  const reply = await decide(form, "decisione segnalazione", reason, async (session, why) => {
    if (form.get("scelta") === "si") {
      const entry = check(targetSchema, fields(form));
      if (!entry.ok) throw new OsRefusal("non_valido");
      await store.takeDown(session, entry.value.tipo, entry.value.id, why);
      return "Tolto dal forum.";
    }
    const report = Number(form.get("segnalazione"));
    if (!Number.isSafeInteger(report)) throw new OsRefusal("non_valido");
    await store.closeReport(session, report, why);
    return "Segnalazione chiusa. Il testo resta nel forum.";
  });
  // Taken down from its own page, which no longer exists.
  if (reply.done && form.get("tipo") === "discussione" && !form.has("segnalazione")) redirect("/forum/amministrazione");
  return reply;
}

export const sospendi = async (_state: FormState, form: FormData): Promise<FormState> =>
  decide(form, "sospensione", reason, async (session, why) => {
    const suspend = form.get("scelta") === "si";
    await store.suspend(session, String(form.get("nome")).slice(0, 60), suspend, why);
    return suspend ? "Account sospeso." : "Account riattivato.";
  });

export async function creaArgomento(_state: FormState, form: FormData): Promise<FormState> {
  const entry = check(topicSchema, fields(form));
  if (!entry.ok) return { error: entry.message, field: entry.field };
  try {
    await store.createTopic(await currentSession(), entry.value);
    updateTag(OS_TAG);
    return { done: entry.value.gruppo === "categoria" ? `Categoria «${entry.value.nome}» creata.` : `Argomento «${entry.value.nome}» creato.` };
  } catch (error) {
    return failed("nuovo argomento", error);
  }
}

export async function eliminaArgomento(_state: FormState, form: FormData): Promise<FormState> {
  try {
    await store.deleteTopic(await currentSession(), String(form.get("id")).slice(0, 40));
    updateTag(OS_TAG);
    return { done: "Eliminato." };
  } catch (error) {
    return failed("argomento eliminato", error);
  }
}

async function onlyAdmin(): Promise<void> {
  const session = await currentSession();
  const viewer = session ? await store.viewer(session) : null;
  if (viewer?.stato !== "attivo" || viewer.ruolo !== "admin") throw new OsRefusal("non_admin");
}

export async function aggiungiIssue(_state: FormState, form: FormData): Promise<FormState> {
  const number = check(issueNumber, form.get("numero"));
  if (!number.ok) return { error: number.message, field: "numero" };
  try {
    await onlyAdmin();
    const outcome = await addIssue(number.value);
    if (outcome === "non_trovata") return { error: `Su GitHub non c'è una issue con il numero ${number.value}.`, field: "numero" };
    if (outcome === "tolta") return { error: `La issue ${number.value} è stata tolta dal forum e non si può aggiungere di nuovo.`, field: "numero" };
    updateTag(OS_TAG);
    return { done: `La issue ${number.value} è nel forum.` };
  } catch (error) {
    return failed("lettura issue", error);
  }
}

export async function riprovaGitHub(): Promise<FormState> {
  try {
    await store.retryJobs(await currentSession());
    const count = await pushToGitHub();
    updateTag(OS_TAG);
    return { done: count === 1 ? "Un testo inviato a GitHub." : `${count} testi inviati a GitHub.` };
  } catch (error) {
    return failed("invio a GitHub", error);
  }
}
