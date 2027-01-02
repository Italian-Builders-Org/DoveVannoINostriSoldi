/**
 * Text rules of the English version, with no DOM: how an Italian sentence becomes a
 * dictionary key and how the numbers, amounts and dates inside it are rewritten.
 *
 * A key keeps the words and replaces every figure with a placeholder ({0}, {1}…), so one
 * entry covers «Nel 2024 …» and «Nel 2025 …». Inline markup is written as <1>…</1>.
 */

const MONTHS: Readonly<Record<string, string>> = {
  gennaio: "January", febbraio: "February", marzo: "March", aprile: "April", maggio: "May", giugno: "June",
  luglio: "July", agosto: "August", settembre: "September", ottobre: "October", novembre: "November", dicembre: "December",
  gen: "Jan", feb: "Feb", mar: "Mar", apr: "Apr", mag: "May", giu: "Jun",
  lug: "Jul", ago: "Aug", set: "Sep", sett: "Sep", ott: "Oct", nov: "Nov", dic: "Dec",
};

const SCALES: Readonly<Record<string, string>> = {
  miliardo: " billion", miliardi: " billion", mld: "bn", milione: " million", milioni: " million", mln: "m",
};

const MONTH = "gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre";
const SHORT_MONTH = "gen|feb|mar|apr|mag|giu|lug|ago|sett|set|ott|nov|dic";
const NUMBER = "\\d+(?:\\.\\d{3})*(?:,\\d+)?";
const SCALE = "miliard[oi]|mld|milion[ei]|mln";

/** Order matters: a date or an amount wins over the bare number it starts with. */
const TOKEN = new RegExp([
  `(?<date>(?<![\\p{L}\\d])(?:\\d{1,2}[°º]? )?(?:${MONTH})(?: \\d{4})?(?![\\p{L}\\d])|(?<![\\p{L}\\d])(?:\\d{1,2} )?(?:${SHORT_MONTH})\\.? \\d{4}(?!\\d)|(?<![\\p{L}\\d])\\d{1,2} (?:${SHORT_MONTH})(?![\\p{L}\\d]))`,
  `(?<amount>(?<![\\p{L}\\d.,/])[+\\-−]?€ ?${NUMBER}(?: (?:${SCALE})(?!\\p{L}))?|(?<![\\p{L}\\d.,/])[+\\-−]?${NUMBER}(?: (?:${SCALE})\\.?(?: di)?)? ?(?:€|euro(?!\\p{L})))`,
  `(?<scaled>(?<![\\p{L}\\d.,/])[+\\-−]?${NUMBER} (?:${SCALE})(?!\\p{L}))`,
  `(?<number>(?<![\\p{L}\\d])${NUMBER}(?![\\p{L}\\d]))`,
].join("|"), "giu");

export function collapse(text: string): string {
  return text.replace(/[\s\u00a0\u202f]+/g, " ");
}

/** «1.234,5» → «1,234.5». Years and short whole numbers stay as they are. */
export function englishNumber(value: string): string {
  if (!/^\d+(?:\.\d{3})*(?:,\d+)?$/.test(value)) return value;
  const [whole, decimals] = value.split(",");
  const grouped = whole!.replaceAll(".", ",");
  return decimals === undefined ? grouped : `${grouped}.${decimals}`;
}

function englishDate(value: string): string {
  return value.replace(/[°º]/g, "").replace(/(\p{L}+)\.?/gu, (word, name: string) => MONTHS[name.toLowerCase()] ?? word);
}

function englishAmount(value: string, currency: boolean): string {
  const sign = /^[+\-−]/.exec(value)?.[0] ?? "";
  const number = new RegExp(NUMBER).exec(value)?.[0] ?? "";
  const scale = new RegExp(`(?:${SCALE})`, "i").exec(value)?.[0].toLowerCase();
  return `${sign}${currency ? "€" : ""}${englishNumber(number)}${scale ? SCALES[scale] ?? "" : ""}`;
}

export type Normalized = Readonly<{ key: string; values: readonly string[] }>;

/** Replaces the figures with placeholders, numbered from `start`, and returns them already in English. */
export function normalize(text: string, start = 0): Normalized {
  const values: string[] = [];
  const key = collapse(text).replace(TOKEN, (match: string, ...args: unknown[]) => {
    const groups = args.at(-1) as Record<string, string | undefined>;
    if (groups.date !== undefined) {
      // «marzo» or «maggio» alone, capitalised at the start of a label, is still a month.
      values.push(englishDate(match));
    } else if (groups.amount !== undefined) values.push(englishAmount(match, true));
    else if (groups.scaled !== undefined) values.push(englishAmount(match, false));
    else values.push(englishNumber(match));
    return `{${start + values.length - 1}}`;
  });
  return { key, values };
}

export function fill(template: string, values: readonly string[]): string {
  return template.replace(/\{(\d+)\}/g, (match, index: string) => values[Number(index)] ?? match);
}

export function hasWords(key: string): boolean {
  return /\p{L}{2}/u.test(key.replace(/<\/?\d+>|\{\d+\}/g, ""));
}

export type Dictionary = Readonly<Record<string, string>>;

type Pattern = Readonly<{ anchor: string; expression: RegExp; names: readonly string[]; quoted: ReadonlySet<string>; output: string }>;

function compile(key: string, output: string): Pattern {
  const parts = key.split(/(\{(?:[a-z]|\d+)\})/);
  const names: string[] = [];
  let source = "";
  let anchor = "";
  for (const part of parts) {
    const name = /^\{([a-z]|\d+)\}$/.exec(part)?.[1];
    if (name && /[a-z]/.test(name)) { names.push(name); source += "(.+?)"; }
    // The figures of a sentence are numbered by position, and a wildcard can hold some of them.
    else if (name) { names.push(name); source += "(\\{\\d+\\})"; }
    else {
      source += part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (part.length > anchor.length) anchor = part;
    }
  }
  // What stands in quotes is quoted: a word typed by the reader keeps its spelling.
  const quoted = new Set([...key.matchAll(/[«“]\{([a-z])\}[»”]/gu)].map((match) => match[1]!));
  return { anchor, expression: new RegExp(`^${source}$`, "u"), names, quoted, output };
}

const PARTICLES = /^(di|del|della|dei|delle|degli|dello|dell|d|de|da|dal|dalla|e|ed|la|il|lo|le|gli|l|i|in|nel|nella|nell|al|all|ai|alla|a|sul|sull|sulla|su|dall|per|con|tra|fra|n|s|p|c|and|of|the)$/;
/** «S.r.l.», «S.c.a.r.l.», «S.c.p.A.»: the legal form of a company, whose lowercase letters are not words. */
const LEGAL_FORM = /(?<!\p{L})S\.(?:r\.l\.(?:s\.)?|c\.(?:a\.?r\.l|r\.l|p\.[aA])\.|n\.c\.|a\.s\.)/gu;

/** «Comune di Reggio Emilia», «ISTAT», «2019»: every word but the particles has a capital. */
function isName(text: string): boolean {
  const words = text.replace(/<\/?\d+\/?>|\{\w+\}/g, " ").replace(LEGAL_FORM, "S").match(/\p{L}+/gu) ?? [];
  const nouns = words.filter((word) => !PARTICLES.test(word));
  return nouns.length === 0 ? words.length === 0 : nouns.every((word) => /^\p{Lu}/u.test(word));
}

/** Entries by exact key, then entries with wildcards ({a}, {b}…) for names that change from page to page. */
export class Translator {
  private readonly exact = new Map<string, string>();
  private patterns: Pattern[] = [];
  private readonly cache = new Map<string, string | null>();

  add(dictionary: Dictionary): void {
    const seen = new Set(this.patterns.map((pattern) => pattern.expression.source));
    for (const [key, value] of Object.entries(dictionary)) {
      if (/\{[a-z]\}/.test(key)) {
        const pattern = compile(key, value);
        if (!seen.has(pattern.expression.source)) this.patterns.push(pattern);
      } else this.exact.set(key, value);
    }
    // The longest fixed text is the most specific match.
    this.patterns.sort((left, right) => right.anchor.length - left.anchor.length);
    this.cache.clear();
  }

  /** English template for a key, or null when nothing covers it. Placeholders are left in place. */
  lookup(key: string, depth = 0): string | null {
    const cached = this.cache.get(key);
    if (cached !== undefined) return cached;
    const found = this.exact.get(key) ?? this.byCase(key) ?? (depth < 3 ? this.byPattern(key, depth) : null);
    if (this.cache.size > 20_000) this.cache.clear();
    if (depth === 0) this.cache.set(key, found);
    return found;
  }

  /** «Spesa totale» also covers «spesa totale» inside a longer label. */
  private byCase(key: string): string | null {
    const first = key[0];
    if (!first || !/\p{L}/u.test(first)) return null;
    const upper = first === first.toUpperCase();
    const other = this.exact.get((upper ? first.toLowerCase() : first.toUpperCase()) + key.slice(1));
    if (other === undefined) return null;
    return upper ? other[0]!.toUpperCase() + other.slice(1)
      // Acronyms and proper names keep their capital.
      : /^\p{Lu}\p{Ll}/u.test(other) ? other[0]!.toLowerCase() + other.slice(1) : other;
  }

  private byPattern(key: string, depth: number): string | null {
    for (const { anchor, expression, names, quoted, output } of this.patterns) {
      if (!key.includes(anchor)) continue;
      const match = expression.exec(key);
      if (!match) continue;
      const captures = new Map(names.map((name, index) => {
        const capture = match[index + 1]!;
        return [name, /\d/.test(name) ? capture : this.lookup(capture, depth + 1) ?? this.byItems(capture) ?? (isName(capture) || quoted.has(name) ? capture : null)];
      }));
      // A wildcard stands for a name. Around a piece of an Italian sentence it would give a mixed text.
      if ([...captures.values()].includes(null)) continue;
      return output.replace(/\{([a-z]|\d+)\}/g, (whole, name: string) => captures.get(name) ?? whole);
    }
    return null;
  }

  /** «Lombardia, Veneto e Lazio», «ISPRA e ISTAT»: a list of names, when at least one is known or an acronym. «Rossi e Figli» is not one. */
  private byItems(key: string): string | null {
    const items = key.split(/(, | e (?=\p{Lu}))/u);
    if (items.length < 3 || !items.some((item) => this.exact.has(item) || /^\p{Lu}{3,}$/u.test(item))) return null;
    if (!items.every((item, index) => index % 2 === 1 || (/^\p{Lu}/u.test(item) && isName(item)))) return null;
    return items.map((item, index) => index % 2 === 1 ? item.replace(" e ", " and ") : this.exact.get(item) ?? item).join("");
  }

  /** A plain string: null when it stays in Italian. */
  translate(text: string): string | null {
    const { key, values } = normalize(text);
    const trimmed = key.trim();
    if (!trimmed) return null;
    const template = hasWords(trimmed) ? this.lookup(trimmed) : trimmed;
    if (template === null) return null;
    return `${/^\s/.test(key) ? " " : ""}${fill(template, values)}${/\s$/.test(key) ? " " : ""}`;
  }
}
