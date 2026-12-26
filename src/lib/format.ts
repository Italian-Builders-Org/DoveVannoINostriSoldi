/**
 * Number and date formatting shared by every page.
 *
 * The site shows the same figure in two registers: a compact headline people
 * can hold in their head ("70,94 mld €") and the exact value underneath, so a
 * reader can always reconcile what we print with the source file.
 */

/*
 * Italian CLDR sets minimumGroupingDigits to 2, so four-digit numbers come out
 * as "7893" and "1203,55". Public-finance documents always group thousands and
 * so does the design, so grouping is forced on everywhere.
 */
const euroFormatter = new Intl.NumberFormat("it-IT", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 2,
  useGrouping: "always",
});

const integerFormatter = new Intl.NumberFormat("it-IT", {
  maximumFractionDigits: 0,
  useGrouping: "always",
});

const billionsFormatter = new Intl.NumberFormat("it-IT", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: "always",
});
const millionsFormatter = new Intl.NumberFormat("it-IT", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  useGrouping: "always",
});
const percentFormatter = new Intl.NumberFormat("it-IT", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const longDateFormatter = new Intl.DateTimeFormat("it-IT", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Rome",
});
const shortDateFormatter = new Intl.DateTimeFormat("it-IT", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/Rome",
});

const decimalFormatters = new Map<number, Intl.NumberFormat>([
  [0, integerFormatter],
  [1, millionsFormatter],
  [2, billionsFormatter],
]);
const percentFormatters = new Map<number, Intl.NumberFormat>([
  [1, percentFormatter],
]);

const PAD2: readonly string[] = Array.from({ length: 100 }, (_, i) => (i < 10 ? `0${i}` : `${i}`));
const PAD3: readonly string[] = Array.from({ length: 1000 }, (_, i) =>
  i < 10 ? `00${i}` : i < 100 ? `0${i}` : `${i}`,
);

const LONG_MONTHS: readonly string[] = [
  "",
  "gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno",
  "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre",
];
const SHORT_MONTHS: readonly string[] = [
  "",
  "gen", "feb", "mar", "apr", "mag", "giu",
  "lug", "ago", "set", "ott", "nov", "dic",
];
const DAYS_IN_MONTH = new Uint8Array([0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);
const SAKAMOTO_T = new Uint8Array([0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4]);

function getDecimalFormatter(digits: number): Intl.NumberFormat {
  let formatter = decimalFormatters.get(digits);
  if (formatter) return formatter;
  formatter = new Intl.NumberFormat("it-IT", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: "always",
  });
  if (Number.isInteger(digits) && digits >= 0 && digits <= 20) {
    decimalFormatters.set(digits, formatter);
  }
  return formatter;
}

function getPercentFormatter(digits: number): Intl.NumberFormat {
  let formatter = percentFormatters.get(digits);
  if (formatter) return formatter;
  formatter = new Intl.NumberFormat("it-IT", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  if (Number.isInteger(digits) && digits >= 0 && digits <= 20) {
    percentFormatters.set(digits, formatter);
  }
  return formatter;
}

function groupItalianInt(intPart: number, alwaysGroup: boolean): string {
  if (intPart < 1_000 || (!alwaysGroup && intPart < 10_000)) {
    return `${intPart}`;
  }
  if (intPart < 1_000_000) {
    const hi = (intPart / 1_000) | 0;
    return `${hi}.${PAD3[intPart - hi * 1_000]}`;
  }
  if (intPart < 1_000_000_000) {
    const g2 = (intPart / 1_000_000) | 0;
    const rem = intPart - g2 * 1_000_000;
    const g1 = (rem / 1_000) | 0;
    return `${g2}.${PAD3[g1]}.${PAD3[rem - g1 * 1_000]}`;
  }
  let out = "";
  let n = intPart;
  while (n >= 1_000) {
    const next = Math.floor(n / 1_000);
    const group = n - next * 1_000;
    out = out ? `${PAD3[group]}.${out}` : PAD3[group];
    n = next;
  }
  return `${n}.${out}`;
}

/**
 * Exact pure-JS fast path for finite Italian numbers with 0, 1, or 2 fixed fraction digits.
 * Delegates midpoint ties (within 0.01 of .5), non-finite values, and >= 1e15 to Intl.NumberFormat
 * so shortest-decimal half-expand rounding stays 100% identical to ICU.
 */
function formatFixedItalian(
  value: number,
  digits: 0 | 1 | 2,
  alwaysGroup: boolean,
  suffix: string,
  fallback: Intl.NumberFormat,
  fallbackHasSuffix = false,
): string {
  if (!Number.isFinite(value)) {
    return fallbackHasSuffix || !suffix ? fallback.format(value) : `${fallback.format(value)}${suffix}`;
  }
  const negative = value < 0 || Object.is(value, -0);
  const abs = negative ? -value : value;

  let intPart: number;
  let fracPart = 0;

  if (abs < 1e15 && Number.isInteger(abs)) {
    intPart = abs;
  } else if (abs < 1e11) {
    const scale = digits === 0 ? 1 : digits === 1 ? 10 : 100;
    const scaled = abs * scale;
    const floored = Math.floor(scaled);
    const frac = scaled - floored;
    if (frac >= 0.49 && frac <= 0.51) {
      return fallbackHasSuffix || !suffix ? fallback.format(value) : `${fallback.format(value)}${suffix}`;
    }
    const rounded = frac > 0.5 ? floored + 1 : floored;
    if (digits === 0) {
      intPart = rounded;
    } else if (digits === 1) {
      intPart = Math.floor(rounded / 10);
      fracPart = rounded - intPart * 10;
    } else {
      intPart = Math.floor(rounded / 100);
      fracPart = rounded - intPart * 100;
    }
  } else {
    return fallbackHasSuffix || !suffix ? fallback.format(value) : `${fallback.format(value)}${suffix}`;
  }

  const sign = negative ? "-" : "";
  const grouped = groupItalianInt(intPart, alwaysGroup);
  if (digits === 0) return `${sign}${grouped}${suffix}`;
  if (digits === 1) return `${sign}${grouped},${fracPart}${suffix}`;
  return `${sign}${grouped},${PAD2[fracPart]}${suffix}`;
}

function daysInGregorianMonth(year: number, month: number): number {
  if (month === 2 && year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) return 29;
  return DAYS_IN_MONTH[month];
}

function dayOfWeek(year: number, month: number, day: number): number {
  let y = year;
  if (month < 3) y -= 1;
  return (y + ((y / 4) | 0) - ((y / 100) | 0) + ((y / 400) | 0) + SAKAMOTO_T[month - 1] + day) % 7;
}

function parseDigits2(s: string, offset: number): number {
  const a = s.charCodeAt(offset) - 48;
  const b = s.charCodeAt(offset + 1) - 48;
  if ((a | b) < 0 || a > 9 || b > 9) return -1;
  return a * 10 + b;
}

function parseDigits4(s: string, offset: number): number {
  const a = s.charCodeAt(offset) - 48;
  const b = s.charCodeAt(offset + 1) - 48;
  const c = s.charCodeAt(offset + 2) - 48;
  const d = s.charCodeAt(offset + 3) - 48;
  if ((a | b | c | d) < 0 || a > 9 || b > 9 || c > 9 || d > 9) return -1;
  return a * 1000 + b * 100 + c * 10 + d;
}

/**
 * Fast exact Europe/Rome formatter for valid YYYY-MM-DD (1900..2500) and
 * YYYY-MM-DDTHH:MM:SSZ (1996..2099 EU DST rule) strings; returns null for
 * all other inputs so Intl.DateTimeFormat handles arbitrary formats cleanly.
 */
function formatFastRomeDate(value: string, months: readonly string[]): string | null {
  const len = value.length;
  if (len === 10) {
    if (value.charCodeAt(4) !== 45 || value.charCodeAt(7) !== 45) return null;
    const year = parseDigits4(value, 0);
    const month = parseDigits2(value, 5);
    const day = parseDigits2(value, 8);
    if (year < 1900 || year > 2500 || month < 1 || month > 12 || day < 1) return null;
    if (day > daysInGregorianMonth(year, month)) return null;
    return `${day} ${months[month]} ${year}`;
  }
  if (len === 20) {
    if (
      value.charCodeAt(4) !== 45 ||
      value.charCodeAt(7) !== 45 ||
      value.charCodeAt(10) !== 84 ||
      value.charCodeAt(13) !== 58 ||
      value.charCodeAt(16) !== 58 ||
      value.charCodeAt(19) !== 90
    ) {
      return null;
    }
    const year = parseDigits4(value, 0);
    const month = parseDigits2(value, 5);
    const day = parseDigits2(value, 8);
    const hour = parseDigits2(value, 11);
    const minute = parseDigits2(value, 14);
    const second = parseDigits2(value, 17);
    if (
      year < 1996 || year > 2099 ||
      month < 1 || month > 12 ||
      day < 1 || day > daysInGregorianMonth(year, month) ||
      hour < 0 || hour > 23 ||
      minute < 0 || minute > 59 ||
      second < 0 || second > 59
    ) {
      return null;
    }
    let offsetHours: number;
    if (month < 3 || month > 10) {
      offsetHours = 1;
    } else if (month > 3 && month < 10) {
      offsetHours = 2;
    } else {
      const lastSunday = 31 - dayOfWeek(year, month, 31);
      if (month === 3) {
        offsetHours = day > lastSunday || (day === lastSunday && hour >= 1) ? 2 : 1;
      } else {
        offsetHours = day < lastSunday || (day === lastSunday && hour < 1) ? 2 : 1;
      }
    }
    let ry = year;
    let rm = month;
    let rd = day;
    if (hour + offsetHours >= 24) {
      rd += 1;
      if (rd > daysInGregorianMonth(ry, rm)) {
        rd = 1;
        rm += 1;
        if (rm > 12) {
          rm = 1;
          ry += 1;
        }
      }
    }
    return `${rd} ${months[rm]} ${ry}`;
  }
  return null;
}

export function exactEuro(value: number): string {
  return formatFixedItalian(value, 2, true, "\u00a0€", euroFormatter, true);
}

export function integer(value: number): string {
  return formatFixedItalian(value, 0, true, "", integerFormatter);
}

/** A published decimal in a column whose unit is declared separately. */
export function decimal(value: number, digits = 1): string {
  if (digits === 1) return formatFixedItalian(value, 1, true, "", millionsFormatter);
  if (digits === 2) return formatFixedItalian(value, 2, true, "", billionsFormatter);
  if (digits === 0) return formatFixedItalian(value, 0, true, "", integerFormatter);
  return getDecimalFormatter(digits).format(value);
}

export function compactEuro(value: number): string {
  return compactEuroLike(value, value);
}

/** Formats an integer-cent source value without changing its measurement unit. */
export function compactEuroFromCents(cents: number): string {
  if (!Number.isSafeInteger(cents)) {
    throw new Error("L'importo in centesimi deve essere un intero sicuro");
  }
  return compactEuro(cents / 100);
}

/**
 * Formats a value in the unit that suits `reference`.
 *
 * A ranked column that switches from "mld" to "mln" halfway down forces the
 * reader to re-scale every row, so a table picks one unit from its largest
 * figure and keeps it for all of them.
 */
export function compactEuroLike(value: number, reference: number): string {
  const scale = Math.abs(reference);
  if (scale >= 1_000_000_000) {
    return formatFixedItalian(value / 1_000_000_000, 2, true, " mld €", billionsFormatter);
  }
  if (scale >= 1_000_000) {
    return formatFixedItalian(value / 1_000_000, 1, true, " mln €", millionsFormatter);
  }
  return formatFixedItalian(value, 2, true, "\u00a0€", euroFormatter, true);
}

/**
 * "da gennaio ad agosto": Italian period label for cumulative monthly data.
 * Uses the euphonic "ad" before a month starting with "a" (aprile, agosto).
 */
export function fromJanuaryTo(monthLabel: string): string {
  const month = monthLabel.toLocaleLowerCase("it-IT");
  if (month === "gennaio") return "a gennaio";
  return `da gennaio ${month.startsWith("a") ? "ad" : "a"} ${month}`;
}

/** SIOPE can still be collecting payments and receipts in December. */
export function siopePeriod(year: number, endMonth: number, partial: boolean): string {
  const month = LONG_MONTHS[endMonth];
  const period = `${fromJanuaryTo(month)} ${year}.`;
  return partial ? `${period} I dati di ${month} sono parziali.` : period;
}

export function billions(value: number): string {
  return formatFixedItalian(value / 1_000_000_000, 2, true, "", billionsFormatter);
}

export function percent(value: number, digits = 1): string {
  if (digits === 1) return formatFixedItalian(value, 1, false, "%", percentFormatter);
  if (digits === 2) return formatFixedItalian(value, 2, false, "%", getPercentFormatter(2));
  if (digits === 0) return formatFixedItalian(value, 0, false, "%", getPercentFormatter(0));
  return `${getPercentFormatter(digits).format(value)}%`;
}

export function longDate(value: string | null | undefined): string {
  if (!value) return "non disponibile";
  const fast = formatFastRomeDate(value, LONG_MONTHS);
  if (fast !== null) return fast;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "non disponibile";
  return longDateFormatter.format(parsed);
}

export function shortDate(value: string | null | undefined): string {
  if (!value) return "non disponibile";
  const fast = formatFastRomeDate(value, SHORT_MONTHS);
  if (fast !== null) return fast;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "non disponibile";
  return shortDateFormatter.format(parsed);
}

/**
 * Display label for a snapshot period. Some snapshots label a monthly stock
 * with its raw ISO day ("2026-09-30"): show it as an Italian long date and
 * leave every other label (quarters, school years) untouched. Impossible days
 * such as 2026-02-31 are not silently rolled over into the next month.
 */
export function periodDateLabel(label: string): string {
  if (label.length !== 10 || label.charCodeAt(4) !== 45 || label.charCodeAt(7) !== 45) return label;
  const year = parseDigits4(label, 0);
  const month = parseDigits2(label, 5);
  const day = parseDigits2(label, 8);
  if (year < 0 || month < 1 || month > 12 || day < 1 || day > daysInGregorianMonth(year, month)) {
    return label;
  }
  if (year >= 1900 && year <= 2500) {
    return `${day} ${LONG_MONTHS[month]} ${year}`;
  }
  const parsed = new Date(Date.UTC(year, month - 1, day, 12));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return label;
  return longDateFormatter.format(parsed);
}
