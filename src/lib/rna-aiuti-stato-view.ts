import { isRnaGuarantee, type RnaAiutiStatoData, type RnaCompany, type RnaForm, type RnaFramework, type RnaItem, type RnaRow } from "@/lib/data/rna-aiuti-stato-contract";
import { displayCompanyName } from "@/lib/entity-display-name";
import { billions, longDate, percent } from "@/lib/format";

/**
 * What /imprese/aiuti-di-stato shows, computed from the State aid register snapshot.
 *
 * - the measure is always the aid element; the nominal amount appears only with guarantees;
 * - guarantees never enter a total outside `guarantees`;
 * - NACE 2 and NACE 2.1 sections are two separate lists: the same letter means different activities.
 */

type PlainForm = Exclude<RnaForm, `garanzia-${string}`>;

/** Drawing order of the years chart. */
export const RNA_PLAIN_FORMS = ["sovvenzione", "agevolazione-fiscale", "finanziamento-rischio", "prestito"] as const satisfies readonly PlainForm[];

export const RNA_FORM_NAMES: Record<PlainForm, string> = {
  sovvenzione: "Contributi e sovvenzioni",
  "agevolazione-fiscale": "Sconti su tasse e contributi",
  // The Register's own category: the source files grants under it too, so it is not described as an investment.
  "finanziamento-rischio": "Misure per il finanziamento del rischio",
  prestito: "Prestiti e anticipi rimborsabili",
};

/** «Sviluppo del biometano», PNRR M2C2 investment 1.4: the measure behind the 2026 rise. */
export const RNA_BIOMETHANE_ID = "24991";

const SHOWN_ROWS = 12;
const GUARANTEE_BODIES = 2;

/** Names as the Register writes them have uneven capitals and long suffixes. */
const BODY_NAMES: Record<string, string> = {
  "gse-gestore-servizi-energetici-s-p-a": "GSE (Gestore Servizi Energetici)",
  "agenzia-delle-entrate": "Agenzia delle Entrate",
  inps: "INPS",
  "invitalia-agenzia-nazionale-per-l-attrazione-degli-investimenti-e-lo-sviluppo-d-33628403": "Invitalia",
  "terna-s-p-a": "Terna",
  "cassa-per-i-servizi-energetici-e-ambientali-csea": "CSEA (Cassa per i servizi energetici e ambientali)",
  "ministero-delle-imprese-e-del-made-in-italy-dipartimento-per-le-politiche-per-le-9d0c130f":
    "Ministero delle Imprese e del Made in Italy (incentivi alle imprese)",
  "infratel-italia-s-p-a": "Infratel Italia",
  "ministero-della-cultura": "Ministero della Cultura",
  "regione-puglia-dipartimento-sviluppo-economico": "Regione Puglia (Sviluppo economico)",
  "simest-s-p-a": "Simest",
  "ministero-del-turismo": "Ministero del Turismo",
  "banca-del-mezzogiorno-mediocredito-centrale-s-p-a": "Mediocredito Centrale (MCC)",
  "sace-s-p-a": "SACE",
};

/** Short titles by measure code (CAR). They shorten the official title and add nothing to it. */
const MEASURE_NAMES: Record<string, string> = {
  "24991": "Sviluppo del biometano (PNRR)",
  "12527": "Mercato della capacità elettrica",
  "20177": "Misure fiscali automatiche e sovvenzioni a fondo perduto",
  "2172": "Agevolazioni alle imprese con forti consumi di elettricità",
  "19754": "Esenzioni fiscali e crediti d'imposta per la crisi COVID-19",
  "15959": "Contributo a fondo perduto",
  "29698": "Credito d'imposta per investimenti nel Mezzogiorno e nelle ZES",
  "9587": "Incentivi all'elettricità da eolico, solare, idroelettrico e gas da depurazione",
  "24418": "Decontribuzione Sud, luglio-dicembre 2022",
  "203": "Nuova Sabatini: macchinari e impianti per piccole e medie imprese",
  "5711": "Biometano e biocarburanti avanzati per i trasporti (decreto 2018)",
  "33108": "Agevolazioni alle imprese con forti consumi di elettricità",
  // Main measures of the largest companies.
  "2324": "Strategia italiana per la banda ultralarga",
  "3168": "Aiuti al trasporto marittimo, registro internazionale",
  "14687": "Compensazione dei danni da COVID-19",
  "15915": "Manutenzione programmata delle Aler",
  "16293": "Regime d'imposta sul tonnellaggio",
  "17348": "Internet a banda ultralarga nelle scuole",
  "21965": "Compensazione dei costi indiretti delle emissioni",
  "22938": "Piano Italia a 1 Giga",
  "24499": "Progetto Polis, sportello unico",
  "32040": "Contratti di sviluppo (adeguamento STEP)",
  "32379": "STMicroelectronics: campus per il carburo di silicio a Catania",
  "35626": "Capacità di produzione delle tecnologie pulite",
  "35957": "Nuova capacità di stoccaggio elettrico (MACSE)",
  "36018": "Silicon Box, progetto Vulcan",
};

/** Only the names that title case gets wrong, by tax code. */
const COMPANY_NAMES: Record<string, string> = {
  "11459900962": "FiberCop S.p.A.",
  "09291380153": "STMicroelectronics S.r.l.",
  "11957540153": "A2A S.p.A.",
  "16234051007": "TTEP Ostiglia S.p.A.",
  "01553030337": "BYS Società agricola impianti S.r.l.",
  "02489380309": "EniBioCh4in Quadruvium S.r.l. Società agricola",
  "02599280282": "Società Estense Servizi Ambientali S.p.A. (S.E.S.A.)",
  "00488410010": "Telecom Italia S.p.A. (TIM)",
  "16160691008": "EP Centrale Tavazzano Montanaso S.p.A.",
  "11390170964": "Algae & Algae Società agricola a r.l.",
  "12999530962": "ACL SPV 4 S.r.l.",
};

const LIMITED_COMPANY = /\s*(?:-\s*)?SOCIETA' A RESPONSABILITA' LIM ?ITATA$/u;

/** One spelling per legal form; the name as registered stays beside it. */
function companyName({ taxCode, name }: RnaCompany): string {
  return COMPANY_NAMES[taxCode] ?? displayCompanyName(name.replace(LIMITED_COMPANY, " S.R.L.")).replace("Società Agricola", "Società agricola");
}

/** Codes with a name written here: the tests check that each one still exists in the data. */
export const RNA_CURATED_IDS = { body: Object.keys(BODY_NAMES), measure: Object.keys(MEASURE_NAMES), company: Object.keys(COMPANY_NAMES) };

const REGIONS: Record<string, readonly [code: string, name: string]> = {
  piemonte: ["01", "Piemonte"],
  "valle-d-aosta": ["02", "Valle d'Aosta"],
  lombardia: ["03", "Lombardia"],
  bolzano: ["04", "Trentino-Alto Adige"],
  trento: ["04", "Trentino-Alto Adige"],
  veneto: ["05", "Veneto"],
  "friuli-venezia-giulia": ["06", "Friuli-Venezia Giulia"],
  liguria: ["07", "Liguria"],
  "emilia-romagna": ["08", "Emilia-Romagna"],
  toscana: ["09", "Toscana"],
  umbria: ["10", "Umbria"],
  marche: ["11", "Marche"],
  lazio: ["12", "Lazio"],
  abruzzo: ["13", "Abruzzo"],
  molise: ["14", "Molise"],
  campania: ["15", "Campania"],
  puglia: ["16", "Puglia"],
  basilicata: ["17", "Basilicata"],
  calabria: ["18", "Calabria"],
  sicilia: ["19", "Sicilia"],
  sardegna: ["20", "Sardegna"],
};
const PROVINCES: Record<string, string> = { bolzano: "Bolzano", trento: "Trento" };
const OTHER_PLACES: Record<string, string> = { "piu-regioni": "Più regioni insieme", estero: "Estero", "extra-regio": "Extra-regio" };

/** ATECO 2007, the Italian version of NACE 2. */
const NACE_2_SECTIONS: Record<string, string> = {
  a: "Agricoltura, silvicoltura e pesca",
  b: "Estrazione di minerali da cave e miniere",
  c: "Attività manifatturiere",
  d: "Fornitura di energia elettrica, gas, vapore e aria condizionata",
  e: "Fornitura di acqua; reti fognarie, attività di gestione dei rifiuti e risanamento",
  f: "Costruzioni",
  g: "Commercio all'ingrosso e al dettaglio; riparazione di autoveicoli e motocicli",
  h: "Trasporto e magazzinaggio",
  i: "Attività dei servizi di alloggio e di ristorazione",
  j: "Servizi di informazione e comunicazione",
  k: "Attività finanziarie e assicurative",
  l: "Attività immobiliari",
  m: "Attività professionali, scientifiche e tecniche",
  n: "Noleggio, agenzie di viaggio, servizi di supporto alle imprese",
  o: "Amministrazione pubblica e difesa; assicurazione sociale obbligatoria",
  p: "Istruzione",
  q: "Sanità e assistenza sociale",
  r: "Attività artistiche, sportive, di intrattenimento e divertimento",
  s: "Altre attività di servizi",
  t: "Attività di famiglie e convivenze come datori di lavoro per personale domestico; produzione di beni e servizi indifferenziati per uso proprio da parte di famiglie e convivenze",
  u: "Organizzazioni ed organismi extraterritoriali",
};

/** ATECO 2025, the Italian version of NACE 2.1: same names as the company atlas. */
const NACE_21_SECTIONS: Record<string, string> = {
  a: "Agricoltura, silvicoltura e pesca",
  b: "Attività estrattive",
  c: "Attività manifatturiere",
  d: "Fornitura di energia elettrica, gas, vapore e aria condizionata",
  e: "Fornitura di acqua, gestione di reti fognarie, attività di trattamento dei rifiuti e risanamento",
  f: "Costruzioni",
  g: "Commercio all'ingrosso e al dettaglio",
  h: "Trasporto e magazzinaggio",
  i: "Attività dei servizi di alloggio e ristorazione",
  j: "Attività editoriali, trasmissioni radiofoniche e produzione e distribuzione di contenuti",
  k: "Telecomunicazioni, programmazione e consulenza informatica, infrastrutture informatiche e altre attività dei servizi d'informazione",
  l: "Attività finanziarie e assicurative",
  m: "Attività immobiliari",
  n: "Attività professionali, scientifiche e tecniche",
  o: "Attività amministrative e di servizi di supporto",
  p: "Amministrazione pubblica e difesa, assicurazione sociale obbligatoria",
  q: "Istruzione e formazione",
  r: "Attività per la salute umana e di assistenza sociale",
  s: "Attività artistiche, sportive e di divertimento",
  t: "Altre attività di servizi",
  u: "Attività di famiglie e convivenze come datori di lavoro per personale domestico e produzione di beni e servizi indifferenziati per uso proprio da parte di famiglie e convivenze",
  v: "Attività di organizzazioni e organismi extraterritoriali",
};

const SIZE_NAMES: Record<string, string> = {
  pmi: "Piccole e medie imprese",
  grande: "Grandi imprese",
  "non-indicata": "Dimensione non indicata",
  "non-classificata": "Dimensione non classificata",
};

const monthName = (month: string) => longDate(`${month}-01`).split(" ")[1];
const yearOf = (month: string) => Number(month.slice(0, 4));

/** Billions of euro, always with two decimals. A small amount is not a zero, and must not look like one. */
export function billionsFromCents(cents: number): string {
  if (cents === 0) return "0";
  return cents < 5e8 ? "meno di 0,01" : billions(cents / 100);
}

/** A share that rounds to «0,0%» beside an amount would read as nothing at all. */
export const shareLabel = (share: number) => (share > 0 && share < 0.05 ? "meno di 0,1%" : percent(share));

/** Bodies are counted by the name written in the Register, and some have two spellings: a round figure, not a count of bodies. */
export const moreThanHundreds = (count: number) => Math.floor((count - 1) / 100) * 100;

export type RnaNamed = Readonly<{ id: string; name: string; originalName: string; curated: boolean }>;
export type RnaShare = Readonly<{ cents: number; share: number }>;
export type RnaBodyRow = RnaNamed & RnaShare;
/** `body` is null when several bodies grant aid under the measure: naming one would credit it with the work of all. */
export type RnaMeasureRow = RnaBodyRow & Readonly<{ body: RnaNamed | null; bodies: number; largestAidCents: number; from: number; to: number }>;
export type RnaCompanyRow = RnaBodyRow & Readonly<{ aids: number; measure: RnaNamed }>;
export type RnaRest = RnaShare & Readonly<{ members: number }>;
export type RnaPlace = Readonly<{ id: string; name: string }> & RnaShare;
export type RnaRegion = RnaPlace & Readonly<{ code: string; parts: readonly Readonly<{ name: string; cents: number }>[] }>;
export type RnaSector = Readonly<{ letter: string; name: string }> & RnaShare;
export type RnaSectorGroup = Readonly<{ from: number; to: number; totalCents: number; rows: readonly RnaSector[] }>;
export type RnaYear = Readonly<{
  year: number;
  note: string | null;
  totalCents: number;
  biomethaneCents: number;
  /** Aid under the COVID and Ukraine crisis rules. It never overlaps with biomethane. */
  covidCents: number;
  ukraineCents: number;
  otherCents: number;
  forms: Readonly<Record<PlainForm, number>>;
}>;

const byAmount = (a: { cents: number }, b: { cents: number }) => b.cents - a.cents;
const total = <Row,>(rows: readonly Row[], value: (row: Row) => number) => rows.reduce((sum, row) => sum + value(row), 0);
const element = (row: { elementCents: number }) => row.elementCents;
const nominal = (row: { nominalCents: number }) => row.nominalCents;
const isPlain = (row: { form: RnaForm }) => !isRnaGuarantee(row.form);

function sumByKey(rows: readonly RnaRow[]): Map<string, number> {
  const sums = new Map<string, number>();
  for (const row of rows) sums.set(row.key, (sums.get(row.key) ?? 0) + row.elementCents);
  return sums;
}

function named(names: Record<string, string>, item: RnaItem): RnaNamed {
  return { id: item.id, name: names[item.id] ?? item.label, originalName: item.label, curated: item.id in names };
}

function known<Value>(values: Record<string, Value>, key: string, what: string): Value {
  const value = values[key];
  if (value === undefined) throw new Error(`Pagina aiuti di Stato: ${what} senza nome: ${key}.`);
  return value;
}

/** The largest published entries, then everything else in one row, so that the list adds up. */
function largest(items: readonly RnaItem[], sums: Map<string, number>, restId: string, all: number) {
  const ranked = items.filter((item) => item.id !== restId).map((item) => ({ item, cents: sums.get(item.id) ?? 0 })).sort(byAmount);
  const shown = ranked.slice(0, SHOWN_ROWS);
  const cents = all - total(shown, (row) => row.cents);
  const members = ranked.length - shown.length + (items.find((item) => item.id === restId)?.members ?? 0);
  return { shown, rest: { cents, share: (cents / all) * 100, members } satisfies RnaRest };
}

function sectorGroup(rows: readonly RnaRow[], prefix: string, names: Record<string, string>): RnaSectorGroup {
  const own = rows.filter((row) => row.key.startsWith(prefix));
  const totalCents = total(own, element);
  const years = own.map((row) => row.year);
  return {
    from: Math.min(...years),
    to: Math.max(...years),
    totalCents,
    rows: [...sumByKey(own)]
      .map(([key, cents]) => {
        const letter = key.slice(prefix.length);
        return { letter: letter.toUpperCase(), name: known(names, letter, `sezione ${prefix}`), cents, share: (cents / totalCents) * 100 };
      })
      .sort(byAmount),
  };
}

function yearNote(year: number, { from, to, partialMonth, lastGrantDate }: RnaAiutiStatoData["period"]): string | null {
  if (year === yearOf(from) && !from.endsWith("-01")) return from.endsWith("-12") ? "solo dicembre" : `da ${monthName(from)}`;
  if (year !== yearOf(to)) return null;
  if (partialMonth === to) return `fino al ${longDate(lastGrantDate).replace(/ \d+$/u, "")}`;
  return to.endsWith("-12") ? null : `fino a ${monthName(to)}`;
}

export function buildRnaView(data: RnaAiutiStatoData) {
  const { dimensions, tables } = data;
  const totals = data.totals.filter(isPlain);
  const totalCents = total(totals, element);
  const share = (cents: number) => (cents / totalCents) * 100;
  const plain = { body: tables.body.filter(isPlain), measure: tables.measure.filter(isPlain) };

  const biomethaneAids = data.aids.measure.filter((row) => row.key === RNA_BIOMETHANE_ID);
  const forms = RNA_PLAIN_FORMS.map((form) => {
    const own = totals.filter((row) => row.form === form);
    const cents = total(own, element);
    return { form, name: RNA_FORM_NAMES[form], cents, share: share(cents) };
  });

  const biomethaneRows = plain.measure.filter((row) => row.key === RNA_BIOMETHANE_ID);
  const years: RnaYear[] = data.aidsByYear.map(({ year }) => {
    const own = totals.filter((row) => row.year === year);
    const crisis = (framework: RnaFramework) => total(data.frameworks.filter((row) => row.year === year && row.framework === framework), element);
    const biomethaneCents = total(biomethaneRows.filter((row) => row.year === year), element);
    const [covidCents, ukraineCents] = [crisis("covid"), crisis("ucraina")];
    const otherCents = total(own, element) - biomethaneCents - covidCents - ukraineCents;
    if (otherCents < 0) throw new Error(`Pagina aiuti di Stato: parti oltre il totale nel ${year}.`);
    return {
      covidCents,
      ukraineCents,
      otherCents,
      year,
      note: yearNote(year, data.period),
      totalCents: total(own, element),
      biomethaneCents,
      forms: Object.fromEntries(
        RNA_PLAIN_FORMS.map((form) => [form, total(own.filter((row) => row.form === form), element)]),
      ) as Record<PlainForm, number>,
    };
  });

  const bodyItems = largest(dimensions.body, sumByKey(plain.body), "altri-enti", totalCents);
  const bodyRow = ({ item, cents }: { item: RnaItem; cents: number }): RnaBodyRow => ({ ...named(BODY_NAMES, item), cents, share: share(cents) });
  const bodyByLabel = new Map(dimensions.body.map((item) => [item.label, item]));

  const measureItems = largest(dimensions.measure, sumByKey(plain.measure), "altre-misure", totalCents);
  const measures: RnaMeasureRow[] = measureItems.shown.map(({ item, cents }) => {
    const measureYears = plain.measure.filter((row) => row.key === item.id).map((row) => row.year);
    const { body: label, bodies: granting, largestAidCents } = item;
    if (!label || !granting || largestAidCents === undefined) throw new Error(`Pagina aiuti di Stato: misura senza enti: ${item.id}.`);
    return {
      ...named(MEASURE_NAMES, item),
      cents,
      share: share(cents),
      body: granting === 1 ? named(BODY_NAMES, bodyByLabel.get(label) ?? { id: "", label }) : null,
      bodies: granting,
      largestAidCents,
      from: Math.min(...measureYears),
      to: Math.max(...measureYears),
    };
  });

  const companies = data.companies.map((company): RnaCompanyRow => ({
    id: company.taxCode,
    name: companyName(company),
    originalName: company.name,
    curated: company.taxCode in COMPANY_NAMES,
    cents: company.elementCents,
    share: share(company.elementCents),
    aids: company.aids,
    measure: named(MEASURE_NAMES, { id: company.mainMeasure, label: company.mainMeasureTitle }),
  }));
  const listedCents = total(companies, (row) => row.cents);
  const companyRows = companies.slice(0, SHOWN_ROWS);
  const otherCents = totalCents - total(companyRows, (row) => row.cents);

  // One aid that makes up most of a large measure, with the company it was granted to.
  const singleAids = measures.flatMap((measure) => {
    if (measure.largestAidCents <= measure.cents / 2) return [];
    const index = data.companies.findIndex((row) => row.mainMeasure === measure.id && row.largestAidCents === measure.largestAidCents);
    if (index < 0) throw new Error(`Pagina aiuti di Stato: aiuto più grande senza società nella misura ${measure.id}.`);
    const cents = measure.largestAidCents;
    return [{ company: companies[index], measure, cents, measureShare: (cents / measure.cents) * 100, companyShare: (cents / companies[index].cents) * 100 }];
  });

  const regions = new Map<string, { id: string; code: string; name: string; cents: number; parts: { name: string; cents: number }[] }>();
  const otherPlaces: RnaPlace[] = [];
  for (const [key, cents] of sumByKey(tables.region.filter(isPlain))) {
    if (key in OTHER_PLACES) {
      otherPlaces.push({ id: key, name: OTHER_PLACES[key], cents, share: share(cents) });
      continue;
    }
    const [code, name] = known(REGIONS, key, "regione");
    const region = regions.get(code) ?? { id: key, code, name, cents: 0, parts: [] };
    region.cents += cents;
    if (key in PROVINCES) region.parts.push({ name: PROVINCES[key], cents });
    regions.set(code, region);
  }

  const sectorRows = tables.sector.filter(isPlain);
  const guaranteeTotals = data.totals.filter((row) => isRnaGuarantee(row.form));
  const guaranteeKind = (form: RnaForm) => {
    const own = guaranteeTotals.filter((row) => row.form === form);
    return { elementCents: total(own, element), nominalCents: total(own, nominal) };
  };
  const guaranteeCents = total(guaranteeTotals, element);
  const guaranteeBodies = sumByKey(tables.body.filter((row) => isRnaGuarantee(row.form)));
  const guaranteeYear = (year: number, form: RnaForm) => guaranteeTotals.find((row) => row.year === year && row.form === form);

  return {
    totalCents,
    months: data.coverage.months,
    lastGrantDate: data.period.lastGrantDate,
    aids: data.coverage.aids,
    forms,
    years,
    biomethane: {
      totalCents: total(biomethaneRows, element),
      aids: total(biomethaneAids, (row) => row.aids),
      lastYearAids: total(biomethaneAids.filter((row) => row.year === years.at(-1)?.year), (row) => row.aids),
    },
    covidCents: total(years, (row) => row.covidCents),
    ukraineCents: total(years, (row) => row.ukraineCents),
    /** Amount of one measure in one year, for the notes on the years. */
    measureInYear: (id: string, year: number) => total(plain.measure.filter((row) => row.key === id && row.year === year), element),
    nominalOutliers: data.coverage.nominalOutliers,
    bodies: { rows: bodyItems.shown.map(bodyRow), rest: bodyItems.rest },
    measures: { rows: measures, rest: measureItems.rest },
    companies: {
      all: companies,
      rows: companyRows,
      rest: { cents: otherCents, share: share(otherCents) } satisfies RnaShare,
      cents: listedCents,
      share: share(listedCents),
      singleAids,
    },
    regions: [...regions.values()]
      .map((region): RnaRegion => ({ ...region, share: share(region.cents), parts: region.parts.sort((a, b) => a.name.localeCompare(b.name)) }))
      .sort(byAmount),
    otherPlaces: otherPlaces.sort(byAmount),
    sectors: {
      nace2: sectorGroup(sectorRows, "nace2-", NACE_2_SECTIONS),
      nace21: sectorGroup(sectorRows, "nace2.1-", NACE_21_SECTIONS),
      unknownCents: total(sectorRows.filter((row) => row.key === "nd"), element),
    },
    sizes: [...sumByKey(tables.size.filter(isPlain))]
      .map(([id, cents]): RnaPlace => ({ id, name: known(SIZE_NAMES, id, "dimensione"), cents, share: share(cents) }))
      .sort(byAmount),
    guarantees: {
      elementCents: guaranteeCents,
      framework: guaranteeKind("garanzia-quadro-temporaneo"),
      other: guaranteeKind("garanzia-altra"),
      years: data.aidsByYear.map(({ year }) => ({
        year,
        note: yearNote(year, data.period),
        frameworkCents: guaranteeYear(year, "garanzia-quadro-temporaneo")?.elementCents ?? 0,
        otherCents: guaranteeYear(year, "garanzia-altra")?.elementCents ?? 0,
        otherNominalCents: guaranteeYear(year, "garanzia-altra")?.nominalCents ?? 0,
      })),
      bodies: dimensions.body
        .map((item): RnaBodyRow => {
          const cents = guaranteeBodies.get(item.id) ?? 0;
          return { ...named(BODY_NAMES, item), cents, share: (cents / guaranteeCents) * 100 };
        })
        .sort(byAmount)
        .slice(0, GUARANTEE_BODIES),
    },
  };
}

export type RnaView = ReturnType<typeof buildRnaView>;
