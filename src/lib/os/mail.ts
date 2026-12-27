import "server-only";
import { plainText } from "@/lib/os/github-text";
import { osOrigin, outsideOrigin } from "@/lib/os/outside";
import { SUPPORT_EMAIL } from "@/lib/site";

type Mail = Readonly<{ to: string; subject: string; paragraphs: readonly string[]; key: string; replyTo?: string | null }>;

const configuration = () => {
  const apiKey = (process.env.DVNS_OS_RESEND_API_KEY ?? "").trim();
  const from = (process.env.DVNS_OS_FROM_EMAIL ?? "").trim().toLowerCase();
  return apiKey.length >= 10 && /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/u.test(from) ? { apiKey, from } : null;
};
export const mailReady = () => configuration() !== null;

/** Who receives feedback and requests to approve, and becomes administrator when signing up. */
export const adminEmail = () => (process.env.DVNS_OS_ADMIN_EMAIL ?? "").trim().toLowerCase() || SUPPORT_EMAIL;

async function send(mail: Mail): Promise<void> {
  const config = configuration();
  if (!config) throw new Error("Email non configurata");
  const response = await fetch(`${outsideOrigin("https://api.resend.com")}/emails`, {
    method: "POST",
    headers: { authorization: `Bearer ${config.apiKey}`, "content-type": "application/json", "idempotency-key": `dvns-os-${mail.key}` },
    body: JSON.stringify({
      from: `DVNS Forum <${config.from}>`,
      to: [mail.to],
      ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
      subject: mail.subject,
      text: [...mail.paragraphs, "DVNS Forum non chiede mai soldi, password o documenti."].join("\n\n"),
    }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8_000),
  });
  await response.body?.cancel().catch(() => undefined);
  if (!response.ok) throw new Error("Invio non riuscito");
}

/** Nothing typed in the form goes in: this email can reach someone who never asked for it. */
export const sendCode = (to: string, code: string, id: string) => send({
  to, key: `codice-${id}`, subject: `${code} è il tuo codice per DVNS Forum`,
  paragraphs: [`Il tuo codice è ${code}`, "Scrivilo nella pagina che hai aperto. Vale 15 minuti.", "Se non l'hai chiesto tu, ignora questa email."],
});

export const sendNoAccount = (to: string, id: string) => send({
  to, key: `codice-${id}`, subject: "Non c'è ancora un account con questa email",
  paragraphs: [
    "Qualcuno ha provato a entrare in DVNS Forum con questo indirizzo, ma non c'è nessun account.",
    `Se eri tu, puoi iscriverti qui: ${osOrigin()}/forum/iscriviti`,
    "Se non eri tu, ignora questa email.",
  ],
});

export const sendMemberDecision = (to: string, id: string, accepted: boolean) => send({
  to, key: `iscrizione-${id}`, subject: accepted ? "Puoi entrare in DVNS Forum" : "La tua richiesta per DVNS Forum",
  paragraphs: accepted
    ? ["La tua iscrizione è stata accettata.", `Ora puoi votare, commentare e proporre discussioni: ${osOrigin()}/forum/entra`]
    : ["La tua richiesta di iscrizione non è stata accettata.", "Puoi continuare a leggere tutte le discussioni. Cancelliamo i tuoi dati entro 30 giorni.",
      "Se pensi che sia un errore, rispondi a questa email."],
  replyTo: accepted ? null : adminEmail(),
});

/** Says only that something is waiting: names and texts stay on the site. */
export const sendWaiting = (what: "approvazioni" | "segnalazioni") => send({
  to: adminEmail(), key: `${what}-${Math.floor(Date.now() / 3_600_000)}`,
  subject: what === "approvazioni" ? "DVNS Forum: c'è qualcosa da approvare" : "DVNS Forum: è arrivata una segnalazione",
  paragraphs: [`La trovi qui: ${osOrigin()}/forum/amministrazione`, "Questo avviso arriva al massimo una volta ogni tre ore."],
});

export const sendFeedback = (entry: Readonly<{ id: string; text: string; name: string | null; email: string | null }>) => send({
  to: adminEmail(), key: `feedback-${entry.id}`, subject: `Feedback DVNS Forum: ${plainText(entry.text).slice(0, 60)}`, replyTo: entry.email,
  paragraphs: [entry.text, `Da: ${entry.name ?? "una persona senza account"}${entry.email ? ` (${entry.email})` : ""}`],
});
