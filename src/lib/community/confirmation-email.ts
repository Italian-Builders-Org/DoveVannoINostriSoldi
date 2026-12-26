import "server-only";

export type CommunityMailConfig = Readonly<{ apiKey: string; from: string }>;

export function readCommunityMailConfig(): CommunityMailConfig | null {
  const apiKey = (process.env.RESEND_API_KEY ?? "").trim();
  const from = (process.env.COLLABORA_FROM_EMAIL ?? "").trim().toLowerCase();
  if (apiKey.length < 10 || !/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/u.test(from)) return null;
  return { apiKey, from };
}

/**
 * Sends the code only. The message carries nothing typed in the form: it can
 * reach someone who never applied, and must not become a way to send them text.
 */
export async function sendConfirmationCode(config: CommunityMailConfig, to: string, code: string, id: string): Promise<void> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.apiKey}`,
      "content-type": "application/json",
      "idempotency-key": `collabora-${id}`,
    },
    body: JSON.stringify({
      from: `Dove Vanno I Nostri Soldi <${config.from}>`,
      to: [to],
      subject: "Il codice per confermare la tua candidatura",
      text: [
        `Il tuo codice è ${code}`,
        "Inseriscilo nella pagina in cui hai compilato la candidatura. Vale 15 minuti.",
        "Se non ti sei candidato a DVNS ignora questa email: senza il codice cancelliamo i dati entro 48 ore circa.",
        "DVNS non chiede mai denaro, password o documenti.",
      ].join("\n\n"),
    }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8_000),
  });
  await response.body?.cancel().catch(() => undefined);
  if (!response.ok) throw new Error("Invio non riuscito");
}
