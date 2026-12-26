/** Contract shared by the DVNS Law waiting list form and its endpoint. */
export const WAITLIST_ENDPOINT = "/api/dvns-law/lista-attesa";

/** Bump when the consent text next to the form changes: it is stored with each address. */
export const WAITLIST_NOTICE_VERSION = "2026-12-23";

export const WAITLIST_INTEREST_MAX = 500;

export const WAITLIST_PROFILES = [
  ["studio_legale", "Studio legale o professionista"],
  ["legal_tech_ai", "Startup AI o legal tech"],
  ["azienda", "Ufficio legale o azienda"],
  ["pa", "Pubblica amministrazione"],
  ["ricerca_stampa", "Ricerca, università o stampa"],
  ["altro", "Altro"],
] as const;

export type WaitlistEntry = Readonly<{ email: string; profile: string; interest: string | null }>;

const EMAIL = /^[^\s@<>()[\],;:"\\]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u;

export function parseWaitlistRequest(
  value: unknown,
): { ok: true; entry: WaitlistEntry; bot: boolean } | { ok: false; message: string } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { ok: false, message: "Richiesta non valida." };
  const body = value as Record<string, unknown>;
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL.test(email)) return { ok: false, message: "Controlla l'indirizzo email." };
  const profile = body.profile;
  if (typeof profile !== "string" || !WAITLIST_PROFILES.some(([id]) => id === profile)) {
    return { ok: false, message: "Scegli il profilo che ti descrive meglio." };
  }
  if (body.consent !== true) return { ok: false, message: "Serve il tuo consenso per poterti scrivere." };
  const interest = typeof body.interest === "string" ? body.interest.trim() : "";
  if (interest.length > WAITLIST_INTEREST_MAX) return { ok: false, message: `Il messaggio può avere al massimo ${WAITLIST_INTEREST_MAX} caratteri.` };
  // Hidden field: people leave it empty, automated form fillers do not.
  return { ok: true, entry: { email, profile, interest: interest || null }, bot: body.website !== "" };
}
