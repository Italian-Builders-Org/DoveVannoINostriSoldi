// Totali dell'assegno unico (tabella "nuclei" INPS) per anno e per regione.
// Funzioni pure: ricevono le osservazioni già validate dal contratto, così la
// pagina statica e i test leggono lo stesso calcolo. Importi in millesimi di
// euro come nella fonte; l'arrotondamento avviene solo in visualizzazione.

export type AuuNucleiRow = Readonly<{
  table: string;
  year: number;
  region: string;
  amountMilli: number;
  monthSum: number;
  householdCount?: number;
  childrenDisabilityFlag: number;
}>;

export type AuuYear = {
  year: number;
  amountMilli: number;
  households: number;
  months: number;
  /** Mesi pagati in media per nucleo: misura la completezza dell'anno. */
  monthsPerHousehold: number;
  /** Importo medio per mensilità pagata a un nucleo, in euro. */
  euroPerMonth: number;
  householdsWithDisability: number;
};

export type AuuRegion = { region: string; amountMilli: number; households: number; months: number; euroPerMonth: number };

function nuclei(rows: readonly AuuNucleiRow[]): AuuNucleiRow[] {
  const out = rows.filter((row) => row.table === "nuclei");
  for (const row of out) {
    if (!Number.isSafeInteger(row.amountMilli) || !Number.isSafeInteger(row.monthSum) || row.monthSum <= 0) {
      throw new Error(`Assegno unico: riga nuclei non valida (${row.year}, ${row.region})`);
    }
    if (!Number.isSafeInteger(row.householdCount)) {
      throw new Error(`Assegno unico: nuclei mancanti (${row.year}, ${row.region})`);
    }
  }
  if (out.length === 0) throw new Error("Assegno unico: nessuna riga nuclei");
  return out;
}

export function auuByYear(rows: readonly AuuNucleiRow[]): AuuYear[] {
  const byYear = new Map<number, AuuYear>();
  for (const row of nuclei(rows)) {
    const acc = byYear.get(row.year) ?? {
      year: row.year, amountMilli: 0, households: 0, months: 0, monthsPerHousehold: 0, euroPerMonth: 0, householdsWithDisability: 0,
    };
    acc.amountMilli += row.amountMilli;
    // Le righe con e senza figli disabili sono nuclei distinti nella fonte: si sommano.
    acc.households += row.householdCount!;
    acc.months += row.monthSum;
    if (row.childrenDisabilityFlag === 1) acc.householdsWithDisability += row.householdCount!;
    byYear.set(row.year, acc);
  }
  return [...byYear.values()]
    .sort((a, b) => a.year - b.year)
    .map((acc) => ({ ...acc, monthsPerHousehold: acc.months / acc.households, euroPerMonth: acc.amountMilli / 1000 / acc.months }));
}

export function auuByRegion(rows: readonly AuuNucleiRow[], year: number): AuuRegion[] {
  const byRegion = new Map<string, AuuRegion>();
  for (const row of nuclei(rows).filter((r) => r.year === year)) {
    const acc = byRegion.get(row.region) ?? { region: row.region, amountMilli: 0, households: 0, months: 0, euroPerMonth: 0 };
    acc.amountMilli += row.amountMilli;
    acc.households += row.householdCount!;
    acc.months += row.monthSum;
    byRegion.set(row.region, acc);
  }
  if (byRegion.size === 0) throw new Error(`Assegno unico: nessuna riga per il ${year}`);
  return [...byRegion.values()]
    .map((acc) => ({ ...acc, euroPerMonth: acc.amountMilli / 1000 / acc.months }))
    .sort((a, b) => b.euroPerMonth - a.euroPerMonth);
}
