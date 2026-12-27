import { createECDH, hkdfSync } from "node:crypto";
import { discussionPath, type Notice } from "@/lib/os/model";

/**
 * The pair that signs our notices. It comes from DVNS_OS_SECRET, so there is nothing else to keep:
 * changing that secret makes every phone subscribe again at its next visit.
 */
export function pushKeys(secret: string) {
  const pair = createECDH("prime256v1");
  pair.setPrivateKey(Buffer.from(hkdfSync("sha256", secret, "", "dvns-os:push", 32)));
  // A leading zero would make the key shorter than the 32 bytes the signature needs.
  return { publicKey: pair.getPublicKey("base64url"), privateKey: Buffer.from(pair.getPrivateKey("hex").padStart(64, "0"), "hex").toString("base64url") };
}

export type Message = Readonly<{ title: string; body: string; url: string; tag: string; count?: number }>;
type Spinta = Pick<Notice, "tipo" | "da" | "titolo" | "discussione" | "commento">;

const TITLES: Readonly<Record<Notice["tipo"], (who: string) => string>> = {
  commento: (who) => `${who} ha commentato`,
  risposta: (who) => `${who} ti ha risposto`,
  approvata: () => "La tua discussione è stata approvata",
  non_approvata: () => "La tua discussione non è stata approvata",
  issue_approvata: () => "La tua richiesta di issue è stata approvata",
  issue_non_approvata: () => "La tua richiesta di issue non è stata approvata",
  rimossa: () => "Un tuo contenuto è stato rimosso",
};
/** Shown on a locked screen: who and where, never the reason of a decision. */
export const pushMessage = (notice: Spinta, count: number): Message => ({
  title: TITLES[notice.tipo](notice.da ?? "Qualcuno"),
  body: notice.titolo,
  url: notice.tipo === "rimossa" ? "/forum/notifiche" : discussionPath(notice.discussione, notice.commento ?? undefined),
  // One line for each discussion: the last notice takes the place of the one before.
  tag: `d${notice.discussione}`,
  count,
});
