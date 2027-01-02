import "server-only";
import { osSecret } from "@/lib/os/github";
import { outsideAddress } from "@/lib/os/outside";
import { pushKeys, pushMessage, type Message } from "@/lib/os/push-text";
import { osEnabled, store, type Phone } from "@/lib/os/store";
import { pushAddress } from "@/lib/os/validation";
import { PUBLIC_OS_URL } from "@/lib/site";

export const pushPublicKey = () => {
  const secret = osSecret();
  return secret ? pushKeys(secret).publicKey : null;
};

async function send(phone: Phone, message: Message, secret: string): Promise<void> {
  const address = pushAddress(phone.indirizzo);
  if (!address) return;
  // Loaded only when there is something to send: every page of a member needs the public key, not this.
  const { generateRequestDetails } = await import("web-push");
  const { headers, body } = generateRequestDetails(
    { endpoint: phone.indirizzo, keys: { p256dh: phone.p256dh, auth: phone.auth } }, JSON.stringify(message),
    { vapidDetails: { subject: PUBLIC_OS_URL, ...pushKeys(secret) }, TTL: 86_400, contentEncoding: "aes128gcm" },
  );
  const response = await fetch(outsideAddress(address), {
    method: "POST", headers: headers as Record<string, string>, body: new Uint8Array(body!), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8_000),
  });
  await response.body?.cancel().catch(() => undefined);
  // The browser removed it, or it belongs to an older key.
  if ([403, 404, 410].includes(response.status)) await store.forgetPhone(phone.indirizzo);
  // The address identifies a device: it never goes to the logs.
  if (!response.ok && ![404, 410].includes(response.status)) console.error(`[dvns-os] notifica sul telefono: HTTP ${response.status}`);
}

/** Sends the notices written by the database since the last time. What does not arrive is still in the forum. */
export async function pushNotices(): Promise<void> {
  const secret = osSecret();
  if (!osEnabled() || !secret) return;
  const waiting = await store.noticesToPush();
  await Promise.allSettled(waiting.map(({ telefono, daLeggere, ...notice }) => send(telefono, pushMessage(notice, daLeggere), secret)));
}

/** Goes with the email to whoever decides. */
export async function pushWaiting(what: "approvazioni" | "segnalazioni"): Promise<void> {
  const secret = osSecret();
  if (!osEnabled() || !secret) return;
  const message = { title: what === "approvazioni" ? "Nuova richiesta da approvare" : "Nuova segnalazione", body: "Apri la pagina Amministrazione.", url: "/forum/amministrazione", tag: what };
  await Promise.allSettled((await store.adminPhones()).map((phone) => send(phone, message, secret)));
}

export async function pushWelcome(phone: Phone): Promise<void> {
  const secret = osSecret();
  if (secret) await send(phone, { title: "Notifiche attive", body: "Riceverai qui le notifiche di DVNS Forum.", url: "/forum/notifiche", tag: "attive" }, secret);
}
