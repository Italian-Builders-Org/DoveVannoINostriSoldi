// Italian region names take an articulated preposition: "del Piemonte", "delle Marche".
const ARTICLE: Record<string, string> = {
  Piemonte: "del", Liguria: "della", Lombardia: "della", Veneto: "del", "Emilia-Romagna": "dell’",
  Toscana: "della", Umbria: "dell’", Marche: "delle", Lazio: "del", Abruzzo: "dell’", Molise: "del",
  Campania: "della", Puglia: "della", Basilicata: "della", Calabria: "della", Sicilia: "della", Sardegna: "della",
  "Valle d'Aosta/Vallée d'Aoste": "della", "Valle d'Aosta": "della", "Trentino-Alto Adige/Südtirol": "del",
  "Trentino-Alto Adige": "del", "Friuli-Venezia Giulia": "del",
};

/** "Piemonte" → "del Piemonte"; autonomous provinces → "della Provincia…"; otherwise "di …". */
export function ofRegion(name: string): string {
  const article = ARTICLE[name] ?? (name.startsWith("Provincia ") ? "della" : null);
  if (!article) return `di ${name}`;
  return article.endsWith("’") ? `${article}${name}` : `${article} ${name}`;
}
