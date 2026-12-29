// Display-only case for registry text published in capitals (ReGiS titles and bodies).
// The original string stays in the record and in downloads; only the page reads softer.

const PARTICLES = new Set(["di", "del", "dello", "della", "dei", "degli", "delle", "e", "ed", "a", "al", "allo", "alla", "ai", "agli", "alle", "da", "dal", "dalla", "in", "nel", "nella", "per", "con", "su", "sul", "sulla", "tra", "fra"]);
const ROMAN = /^(?=[IVXLC]+$)C{0,3}(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;

function isAllCaps(text: string): boolean {
  const letters = text.replace(/[^\p{L}]/gu, "");
  return letters.length > 3 && letters === letters.toLocaleUpperCase("it-IT") && letters !== letters.toLocaleLowerCase("it-IT");
}

const keepsCapitals = (word: string) => /\d/.test(word) || ROMAN.test(word);
const capitalize = (word: string) => word.charAt(0).toLocaleUpperCase("it-IT") + word.slice(1);

/** "SHIFTING TO ELECTRIC MOBILITY IN M2C2" → "Shifting to electric mobility in M2C2". */
export function readableTitle(text: string): string {
  if (!isAllCaps(text)) return text;
  const lower = text.split(/(\s+)/).map((word) => (keepsCapitals(word) ? word : word.toLocaleLowerCase("it-IT"))).join("");
  return capitalize(lower);
}

/** "COMUNE DI PIANO DI SORRENTO" → "Comune di Piano di Sorrento". */
export function readableName(text: string): string {
  if (!isAllCaps(text)) return text;
  return text.split(/(\s+)/).map((word, index) => {
    if (!word.trim() || keepsCapitals(word)) return word;
    const lower = word.toLocaleLowerCase("it-IT");
    // Elided particles ("dell'asilo") keep the particle lowercase and capitalise the noun.
    const elided = lower.match(/^(d|dell|dall|nell|sull|all)'(.+)$/u);
    if (elided) return `${elided[1]}'${capitalize(elided[2])}`;
    if (index > 0 && PARTICLES.has(lower)) return lower;
    // "L'AQUILA", "SANT'AGATA": the noun after the apostrophe keeps its capital.
    return capitalize(lower).replace(/'(\p{L})/gu, (_, letter: string) => `'${letter.toLocaleUpperCase("it-IT")}`);
  }).join("");
}
