"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { backTo, fingerprint, newSecret, readAuthorization } from "@/lib/os/agent-oauth";
import { osSecret, pushToGitHub } from "@/lib/os/github";
import { sendWaiting } from "@/lib/os/mail";
import { discussionPath } from "@/lib/os/model";
import { osOrigin } from "@/lib/os/outside";
import { OS_TAG } from "@/lib/os/public";
import { currentSession } from "@/lib/os/session";
import { OsRefusal, store } from "@/lib/os/store";
import { check, commentSchema, discussionSchema, fields, issueRequestSchema, targetSchema } from "@/lib/os/validation";
import type { FormState } from "../azioni";

const BROKEN = "Qualcosa non ha funzionato da parte nostra. Riprova tra qualche minuto.";
function failed(where: string, error: unknown): FormState {
  if (error instanceof OsRefusal) return { error: error.message };
  console.error(`[dvns-os] ${where}: ${error instanceof Error && error.message.startsWith("Database DVNS Forum") ? error.message : "non riuscito"}`);
  return { error: BROKEN };
}
const quietly = (work: () => Promise<unknown>) => after(() => work().catch(() => console.error("[dvns-os] lavoro in secondo piano non riuscito")));

/** The answer of the member to an agent. `done` is where the browser goes next, always an address from the closed list. */
export async function rispondiAgente(_state: FormState, form: FormData): Promise<FormState> {
  const secret = osSecret();
  // Read again from the request itself: what the page showed could have been changed.
  const request = secret && readAuthorization(secret, osOrigin(), new URLSearchParams(String(form.get("richiesta") ?? "")));
  if (!request) return { error: "Questa richiesta non è valida. Ricomincia dal tuo agente." };
  if (form.get("scelta") !== "si") return { done: backTo(request, osOrigin(), { error: "access_denied" }) };
  const code = newSecret();
  try {
    await store.authorizeAgent(await currentSession(), {
      name: request.name, client: fingerprint(request.clientId), code: fingerprint(code), challenge: request.challenge, redirect: request.redirect,
    });
  } catch (error) {
    return failed("collegamento agente", error);
  }
  return { done: backTo(request, osOrigin(), { code }) };
}

export async function scollega(_state: FormState, form: FormData): Promise<FormState> {
  const id = String(form.get("id"));
  if (!/^[0-9a-f-]{36}$/u.test(id)) return { error: BROKEN };
  try {
    await store.disconnectAgent(await currentSession(), id);
  } catch (error) {
    return failed("agente scollegato", error);
  }
  redirect("/forum/agente");
}

export async function decidiBozza(_state: FormState, form: FormData): Promise<FormState> {
  const input = fields(form);
  const target = check(targetSchema, { tipo: "discussione", id: input.id });
  if (!target.ok) return { error: target.message };
  const id = target.value.id;
  let to = "/forum/agente";
  try {
    if (input.scelta !== "si") {
      await store.discardDraft(await currentSession(), id);
    } else {
      // The kind only picks which rules to check: the database uses the one it kept.
      const entry = input.tipo === "discussione" ? check(discussionSchema, input)
        : input.tipo === "commento" ? check(commentSchema, { discussione: 1, padre: "", testo: input.testo })
        : check(issueRequestSchema, { id: 1, cosa: input.testo });
      if (!entry.ok) return { error: entry.message, field: entry.field === "cosa" ? "testo" : entry.field };
      const text = "cosa" in entry.value ? { testo: entry.value.cosa } : entry.value;
      const reply = await store.publishDraft(await currentSession(), id, text);
      if (reply.avvisa) quietly(() => sendWaiting("approvazioni"));
      updateTag(OS_TAG);
      quietly(pushToGitHub);
      to = discussionPath(reply.discussione, reply.commento ?? undefined);
    }
  } catch (error) {
    return failed("bozza", error);
  }
  redirect(to);
}
