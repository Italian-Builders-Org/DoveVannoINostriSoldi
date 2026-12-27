/** Where people go after signing in. Only pages of the forum: any other address could be someone else's. */
const PLACES = /^\/forum\/(?:d\/[1-9]\d{0,8}|nuova|notifiche|app|profilo(?:\/modifica)?|agente|amministrazione|collega\?[\w%.~*+&=-]+)$/u;
export const safePlace = (value: unknown): string | null => typeof value === "string" && PLACES.test(value) ? value : null;

/** A link to one of the two screens that remembers the page people come from. */
export function accessPath(screen: "entra" | "iscriviti", from?: string | null): string {
  const place = safePlace(from);
  return `/forum/${screen}${place ? `?poi=${encodeURIComponent(place)}` : ""}`;
}

/** The request for a code stays in the address: reading the email can make a phone reload the page. It opens nothing without the code. */
export const requestId = (value: unknown): string | null =>
  typeof value === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u.test(value) ? value : null;
