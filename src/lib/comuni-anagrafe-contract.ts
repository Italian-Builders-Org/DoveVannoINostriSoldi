export const SPENDING_COLUMNS = [
  "codiceIstat", "anno", "abitanti", "stato", "correnti", "personale", "imposte", "beniServizi", "trasferimenti", "rimborsi",
  "altreCorrenti", "previsioniCorrenti", "fpvCorrenti", "pagamentiCorrenti", "residuiCorrenti", "capitale",
  "previsioniCapitale", "fpvCapitale", "pagamentiCapitale", "residuiCapitale", "altriTitoli",
] as const;
const COMUNE_COLUMNS = ["codiceIstat", "codiceFiscale", "comune", "regione", "abitanti", "fascia", "gestioneAssociata", "esito"] as const;
const MEDIAN_COLUMNS = ["anno", "fascia", "comuni", "stipendiPerAbitante"] as const;
const TOTAL_COLUMNS = ["anno", "conRendiconto", "conVoce", "senzaStipendi", "correnti", "personale", "beniServizi", "capitale"] as const;
const MACRO_COLUMNS = ["personale", "imposte", "beniServizi", "trasferimenti", "rimborsi", "altreCorrenti"] as const;
const STATES = ["Presente", "Rendiconto mancante", "Voce assente", "Ripartizione incoerente"] as const;
export const MINIMUM_PEERS = 5;

export type StatoAnno = (typeof STATES)[number];

export type SpesaAnno = Readonly<{
  anno: number;
  abitanti: number | null;
  stato: StatoAnno;
  correnti: number | null;
  personale: number | null;
  beniServizi: number | null;
  capitale: number | null;
  perAbitante: number | null;
  stipendiPerAbitante: number | null;
}>;

export type ComuneAnagrafe = Readonly<{
  codiceIstat: string;
  codiceFiscale: string | null;
  comune: string;
  regione: string;
  abitanti: number;
  fascia: string;
  gestioneAssociata: boolean | null;
  esito: string;
  confrontabile: boolean;
  anni: readonly SpesaAnno[];
}>;

export type MedianaAnagrafe = Readonly<{ anno: number; fascia: string; comuni: number; stipendiPerAbitante: number | null }>;

export type TotaleAnagrafe = Readonly<Record<(typeof TOTAL_COLUMNS)[number], number>>;

export type ComuniAnagrafeSnapshot = Readonly<{
  observedAt: string;
  years: readonly number[];
  voteYears: readonly number[];
  voteSource: string;
  latestYear: number;
  baseYear: number;
  comuni: ReadonlyMap<string, ComuneAnagrafe>;
  medians: readonly MedianaAnagrafe[];
  totals: readonly TotaleAnagrafe[];
  sources: readonly Readonly<{ id: string; label: string; owner: string; url: string; license: string }>[];
}>;

function invariant(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Snapshot anagrafe non valido: ${message}`);
}

export function medianOf(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

type Table = Readonly<{ columns: readonly string[]; rows: readonly (readonly unknown[])[] }>;

function records(value: unknown, columns: readonly string[], label: string): Record<string, unknown>[] {
  const table = value as Table | undefined;
  invariant(table && Array.isArray(table.rows) && JSON.stringify(table.columns) === JSON.stringify(columns), `colonne ${label}`);
  return table.rows.map((row) => {
    invariant(Array.isArray(row) && row.length === columns.length, `riga ${label}`);
    return Object.fromEntries(columns.map((column, index) => [column, row[index]]));
  });
}

const amount = (value: unknown): value is number | null => value === null || (typeof value === "number" && Number.isFinite(value));
const close = (a: number, b: number, tolerance: number) => Math.abs(a - b) <= tolerance;

function assertSpending(row: Record<string, unknown>): void {
  const label = `${row.codiceIstat} ${row.anno}`;
  invariant(STATES.includes(row.stato as StatoAnno), `stato ${label}`);
  invariant(SPENDING_COLUMNS.slice(4).every((column) => amount(row[column])), `importo ${label}`);
  const residents = row.abitanti;
  invariant(
    residents === null ? row.stato === "Rendiconto mancante" : Number.isInteger(residents) && (residents as number) > 0,
    `popolazione ${label}`,
  );
  const broken = row.stato === "Ripartizione incoerente";
  const present = row.stato === "Presente";
  invariant(present || broken ? row.correnti !== null : row.correnti === null, `dato mancante incoerente ${label}`);
  invariant(MACRO_COLUMNS.every((column) => (present ? row[column] !== null : row[column] === null)), `dato mancante incoerente ${label}`);
  if (present) {
    const parts = MACRO_COLUMNS.reduce((sum, column) => sum + (row[column] as number), 0);
    invariant(close(parts, row.correnti as number, 1.001), `macroaggregati ${label}`);
  }
}

function outcomeOf(latest: SpesaAnno, base: SpesaAnno): string {
  if (latest.stato !== "Presente") return latest.stato;
  if (latest.personale! <= 0) return `Senza stipendi ${latest.anno}`;
  if (base.stato === "Rendiconto mancante") return `Rendiconto ${base.anno} mancante`;
  if (base.stato === "Ripartizione incoerente") return `Ripartizione ${base.anno} incoerente`;
  if (base.stato !== "Presente" || base.personale! <= 0) return `Senza stipendi ${base.anno}`;
  return "Confrontabile";
}

export function assertComuniAnagrafeSnapshot(payload: unknown): ComuniAnagrafeSnapshot {
  const data = payload as Record<string, unknown>;
  invariant(data?.schemaVersion === 1 && data.datasetId === "comuni-anagrafe", "identità");
  const years = data.years as number[];
  const latestYear = data.latestYear as number;
  const baseYear = data.baseYear as number;
  invariant(Array.isArray(years) && years.includes(latestYear) && years.includes(baseYear), "anni");

  const spending = new Map<string, SpesaAnno[]>();
  const sums = new Map<number, number>();
  const comuniRows = records(data.comuni, COMUNE_COLUMNS, "comuni");
  const population = new Map(comuniRows.map((row) => [row.codiceIstat as string, row.abitanti as number]));
  invariant(population.size === comuniRows.length, "Comuni ripetuti");

  for (const row of records(data.spese, SPENDING_COLUMNS, "spese")) {
    assertSpending(row);
    const istat = row.codiceIstat as string;
    invariant(population.has(istat), `popolazione ${istat}`);
    const residents = row.abitanti as number | null;
    const list = spending.get(istat) ?? [];
    invariant(row.anno === years[list.length], `anni di ${istat}`);
    const current = row.correnti as number | null;
    const staff = row.personale as number | null;
    list.push({
      anno: row.anno as number,
      abitanti: residents,
      stato: row.stato as StatoAnno,
      correnti: current,
      personale: staff,
      beniServizi: row.beniServizi as number | null,
      capitale: row.capitale as number | null,
      perAbitante: current === null ? null : current / residents!,
      stipendiPerAbitante: staff === null ? null : staff / residents!,
    });
    spending.set(istat, list);
    sums.set(row.anno as number, (sums.get(row.anno as number) ?? 0) + (current ?? 0));
  }

  const comuni = new Map<string, ComuneAnagrafe>();
  const peers = new Map<string, number[]>();
  for (const row of comuniRows) {
    const codiceIstat = row.codiceIstat as string;
    const anni = spending.get(codiceIstat);
    invariant(anni?.length === years.length, `serie di ${codiceIstat}`);
    invariant(row.abitanti === anni[years.indexOf(latestYear)]!.abitanti || anni[years.indexOf(latestYear)]!.abitanti === null,
      `popolazione ${codiceIstat}`);
    const outcome = outcomeOf(anni[years.indexOf(latestYear)]!, anni[years.indexOf(baseYear)]!);
    invariant(row.esito === outcome, `esito di ${codiceIstat}`);
    const comune: ComuneAnagrafe = {
      codiceIstat,
      codiceFiscale: row.codiceFiscale as string | null,
      comune: row.comune as string,
      regione: row.regione as string,
      abitanti: row.abitanti as number,
      fascia: row.fascia as string,
      gestioneAssociata: row.gestioneAssociata as boolean | null,
      esito: outcome,
      confrontabile: outcome === "Confrontabile",
      anni,
    };
    comuni.set(codiceIstat, comune);
    if (!comune.confrontabile) continue;
    for (const item of anni) {
      if (item.stato !== "Presente" || item.personale! <= 0) continue;
      const key = `${item.anno}|${comune.fascia}`;
      const values = peers.get(key) ?? [];
      values.push(item.stipendiPerAbitante!);
      peers.set(key, values);
    }
  }

  const medians = records(data.mediane, MEDIAN_COLUMNS, "mediane") as unknown as MedianaAnagrafe[];
  let counted = 0;
  for (const row of medians) {
    const values = peers.get(`${row.anno}|${row.fascia}`) ?? [];
    counted += values.length;
    invariant(row.comuni === values.length, `Comuni della mediana ${row.anno} ${row.fascia}`);
    invariant(
      values.length < MINIMUM_PEERS
        ? row.stipendiPerAbitante === null
        : row.stipendiPerAbitante !== null && close(row.stipendiPerAbitante, medianOf(values), 0.006),
      `mediana ${row.anno} ${row.fascia}`,
    );
  }
  invariant(counted === [...peers.values()].reduce((sum, values) => sum + values.length, 0), "mediane incomplete");

  const totals = records(data.totali, TOTAL_COLUMNS, "totali") as unknown as TotaleAnagrafe[];
  invariant(totals.length === years.length, "totali");
  for (const total of totals) invariant(close(total.correnti, sums.get(total.anno) ?? NaN, 0.5), `totale ${total.anno}`);

  const sources = data.sources as ComuniAnagrafeSnapshot["sources"];
  invariant(Array.isArray(sources) && sources.length > 0, "fonti");
  for (const source of sources) {
    const license = source.id.startsWith("popolazione-") || source.id === "comuni" ? "CC BY 4.0" : "non dichiarata";
    invariant(source.license === license, `licenza di ${source.id}`);
  }

  return {
    observedAt: data.observedAt as string,
    years,
    voteYears: data.voteYears as number[],
    voteSource: data.voteSource as string,
    latestYear,
    baseYear,
    comuni,
    medians,
    totals,
    sources,
  };
}
