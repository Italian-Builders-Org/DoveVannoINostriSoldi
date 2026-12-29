import "server-only";

import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";

import mapManifest from "@/data/generated/comuni-map.json";
import flowManifest from "@/data/generated/comuni-map-flows.json";
import trainManifest from "@/data/generated/ritardi-treni.json";
import type { Comune, Listing, MetricData, Unit } from "@/lib/comuni-map/data";
import { normalise } from "@/lib/comuni-map/data";
import { IN_LABELS, OUT_LABELS, type FlowSummary, type PlaceFlows } from "@/lib/comuni-map/flows";
import { MAP_METRICS, STATE_LABELS, metricById, type MapMetric } from "@/lib/comuni-map/metrics";
import { pageOf } from "@/lib/site-data/document";
import { SiteDataQueryError, type SiteDataQuery } from "@/lib/site-data/query-types";
import { ARCHIVES, type ArchiveCode } from "@/lib/site-data/sources";

const unzip = promisify(gunzip);
type Input = SiteDataQuery & { code: ArchiveCode };
const heading = (code: ArchiveCode) => ({ codice: code, titolo: ARCHIVES.find((entry) => entry.code === code)!.title });

function paged(rows: readonly unknown[], { query, limit, offset }: SiteDataQuery, filter = true) {
  const page = pageOf(rows, { query: filter ? query : undefined, limit, offset });
  return { trovate: page.matched, offset, nextOffset: page.nextOffset, dati: page.rows };
}

async function entityProcurement(input: Input) {
  const code = input.query?.trim();
  if (!code) throw new SiteDataQueryError("appalti-ente richiede query con il codice IPA dell'ente, per esempio c_a662. Il codice si trova con il dataset ipa_enti.");
  const [{ loadAnacEntityProcurementPage }, { loadAnacCpvRecord }, { loadAnacEntityNationalRefs }] = await Promise.all([
    import("@/lib/data/anac-entity-procurement-page"), import("@/lib/data/anac-procurement-cpv"), import("@/lib/data/anac-entity-operator-refs"),
  ]);
  let state = await loadAnacEntityProcurementPage({ codiceIpa: code, currentEntityCf: null, verifyLiveFiscalCode: false });
  if (state.status !== "available") state = await loadAnacEntityProcurementPage({ codiceIpa: code.toLowerCase(), currentEntityCf: null, verifyLiveFiscalCode: false });
  if (state.status !== "available") throw new SiteDataQueryError(`Appalti non disponibili per ${code}: ${state.message}`);
  const { profile } = state;
  const national = await loadAnacEntityNationalRefs(profile.codiceIpa);
  const suppliers = new Map(profile.operators.map((row) => [row.ref, row]));
  const context = { limiti: profile.meta.limitations, perimetro: profile.meta.scope, osservatoIl: profile.meta.observedAt };
  const base = { ...heading(input.code), codiceIpa: profile.codiceIpa, contesto: context };
  switch (input.table) {
    case undefined:
      return { ...base, sintesi: profile.summary, concentrazione: profile.concentration, tabelle: [
        { table: "fornitori", righe: profile.operators.length }, { table: "procedure", righe: profile.procedures.length }, { table: "aggiudicazioni", righe: profile.awards.length },
      ] };
    case "fornitori":
      return { ...base, table: "fornitori", ...paged(profile.operators.map((row) => ({ ...row, codiceNazionale: national.get(row.ref) ?? null })), input, false) };
    case "procedure": {
      const cpv = new Map((await loadAnacCpvRecord(profile)).procedures.map((row) => [row.cig, row]));
      return { ...base, table: "procedure", ...paged(profile.procedures.map((row) => {
        const found = cpv.get(row.cig);
        return { ...row, cpv: found?.rawCode ?? null, categoria: found?.description ?? null };
      }), input, false) };
    }
    case "aggiudicazioni":
      return { ...base, table: "aggiudicazioni", ...paged(profile.awards.map(({ operatorRefs, ...row }) => ({
        ...row, fornitori: operatorRefs.map((ref) => ({ nome: suppliers.get(ref)?.name ?? null, codiceNazionale: national.get(ref) ?? null })),
      })), input, false) };
    default: throw new SiteDataQueryError("Tabelle di appalti-ente: fornitori, procedure, aggiudicazioni.");
  }
}

async function supplierHistory(input: Input) {
  const ref = input.query?.trim().toLowerCase();
  if (!ref || !/^op-\d{8}$/u.test(ref)) throw new SiteDataQueryError("fornitore-storico richiede query con il codice op-######## restituito da anac_operatori.");
  const { getOperatorHistory, readOperatorHistoryAwards } = await import("@/lib/data/anac-operator-history");
  const history = await getOperatorHistory(ref);
  if (!history) throw new SiteDataQueryError(`Nessun fornitore con codice ${ref}.`);
  const { detail, ...summary } = history;
  const total = detail.filterRows.length;
  // The archive reads at most 25 awards at a time.
  const positions = Array.from({ length: Math.max(0, Math.min(input.limit, 25, total - input.offset)) }, (_, at) => input.offset + at);
  const awards = positions.length ? await readOperatorHistoryAwards(history, positions) : [];
  const next = input.offset + positions.length;
  return { ...heading(input.code), ...(input.offset === 0 ? { sintesi: summary } : {}), table: "aggiudicazioni", trovate: total, offset: input.offset, nextOffset: next < total ? next : null, dati: awards };
}

async function appointments(input: Input) {
  const { loadExplorerSearchIndex, loadInvestigativeMeta, searchExplorer } = await import("@/lib/investigative-explorer");
  const meta = loadInvestigativeMeta();
  const context = { cautela: meta.caveat, omonimi: meta.mergePolicy, fonte: meta.source, acquisitoIl: meta.acquisitionDate };
  if (!input.query?.trim()) return { ...heading(input.code), uso: "query = nome della persona o dell'ente", totale: meta.relationCount, ruoli: meta.edgesByRole, contesto: context, entiConPiuIncarichi: meta.topEntities };
  const found = searchExplorer(loadExplorerSearchIndex(), input.query, meta.relationCount);
  return { ...heading(input.code), contesto: context, ...paged(found, input, false) };
}

const packed = new Map<string, Promise<unknown>>();
/** The browser reads the same files; here they come from disk, one read per instance. */
function mapFile<T>(file: string): Promise<T> {
  let known = packed.get(file);
  if (!known) {
    known = readFile(join(/* turbopackIgnore: true */ process.cwd(), "public/mappe/comuni", file)).then(unzip).then((bytes) => JSON.parse(bytes.toString("utf8")) as unknown);
    known.catch(() => packed.delete(file));
    // Metrics and listing are few; the 107 province sheets are not worth keeping.
    if (!file.startsWith("flussi/")) packed.set(file, known);
  }
  return known as Promise<T>;
}
type RawListing = { rows: [string, string, number, number, string | null, number | null, number, number | null, 0 | 1][]; provinces: Unit[]; regions: Unit[] };
async function listing(): Promise<Listing> {
  const raw = await mapFile<RawListing>(mapManifest.listing.file);
  return { provinces: raw.provinces, regions: raw.regions, comuni: raw.rows.map(([istat, name, province, region, ipa, population, surface, altitude, coastal]) => ({ istat, name, province, region, ipa, population, surface, altitude, coastal: coastal === 1 })) };
}
const VALUES = mapManifest.values as Readonly<Record<string, { file: string }>>;
const YEARS = mapManifest.years as Readonly<Record<string, readonly string[]>>;
const describeMetric = (metric: MapMetric) => ({
  table: metric.id, indicatore: metric.label, gruppo: metric.group, unita: metric.unit, ...(metric.per ? { ancheRelativo: metric.per } : {}),
  descrizione: metric.description, fonte: metric.source, ...(metric.scope ? { copertura: metric.scope } : {}), ...(metric.noRanking ? { cautela: metric.noRanking } : {}), anni: YEARS[metric.id],
});
const shown = (metric: MapMetric, value: number | null | undefined) => (metric.unit === "state" && typeof value === "number" ? STATE_LABELS[value] ?? value : value ?? null);
const place = (comune: Comune, list: Listing) => ({ comune: comune.name, istat: comune.istat, provincia: list.provinces[comune.province]?.name, regione: list.regions[comune.region]?.name });

/** An exact name or code wins over the names that only contain it. */
function placesFor(query: string | undefined, list: Listing): number[] {
  const all = list.comuni.map((_, at) => at);
  const wanted = query ? normalise(query) : "";
  if (!wanted) return all;
  const exact = all.filter((at) => normalise(list.comuni[at]!.name) === wanted || list.comuni[at]!.istat === query?.trim() || list.comuni[at]!.ipa === query?.trim().toLowerCase());
  if (exact.length) return exact;
  return all.filter((at) => { const row = place(list.comuni[at]!, list); return wanted.split(" ").every((word) => normalise(`${row.comune} ${row.provincia} ${row.regione}`).includes(word)); });
}

async function municipalMap(input: Input) {
  const list = await listing();
  const base = heading(input.code);
  if (!input.table) {
    if (!input.query) return { ...base, uso: ARCHIVES[3].usage, comuni: list.comuni.length, indicatori: MAP_METRICS.map(describeMetric), limiti: mapManifest.crisisGaps, tabelle: ["territori", "flussi", "comuni", ...MAP_METRICS.map((metric) => metric.id)] };
    const found = placesFor(input.query, list);
    if (found.length !== 1) return { ...base, uso: "Più Comuni corrispondono: ripeti con il nome esatto o il codice ISTAT.", ...paged(found.map((at) => place(list.comuni[at]!, list)), input, false) };
    const at = found[0]!, comune = list.comuni[at]!;
    const values = await Promise.all(MAP_METRICS.map(async (metric) => {
      const data = await mapFile<MetricData>(VALUES[metric.id]!.file);
      return { indicatore: metric.label, table: metric.id, unita: metric.unit, fonte: metric.source, valori: Object.fromEntries(Object.entries(data.years).map(([year, entry]) => [year, { valore: shown(metric, entry.c[at]), ...(entry.per ? { [metric.per ?? "relativo"]: entry.per.c[at] ?? null } : {}) }])) };
    }));
    return { ...base, ...place(comune, list), abitanti: comune.population, superficieKm2: comune.surface, altitudine: comune.altitude, costiero: comune.coastal, codiceIpa: comune.ipa, indicatori: values };
  }
  if (input.table === "comuni") return { ...base, table: "comuni", ...paged(placesFor(input.query, list).map((at) => { const row = list.comuni[at]!; return { ...place(row, list), abitanti: row.population, superficieKm2: row.surface, altitudine: row.altitude, costiero: row.coastal, codiceIpa: row.ipa }; }), input, false) };
  if (input.table === "territori") {
    const rows = [];
    for (const metric of MAP_METRICS) {
      const data = await mapFile<MetricData>(VALUES[metric.id]!.file);
      for (const [year, entry] of Object.entries(data.years)) {
        const common = { indicatore: metric.label, id: metric.id, anno: year, unita: metric.unit };
        const relative = (value: number | null | undefined) => (entry.per ? { [metric.per ?? "relativo"]: value ?? null } : {});
        rows.push({ ...common, territorio: "Italia", valore: entry.i ?? null, ...relative(entry.per?.i), comuniConDato: entry.n });
        entry.r?.forEach((value, at) => rows.push({ ...common, territorio: list.regions[at]!.name, livello: "Regione", valore: value, ...relative(entry.per?.r?.[at]) }));
        entry.p?.forEach((value, at) => rows.push({ ...common, territorio: list.provinces[at]!.name, livello: "provincia", valore: value, ...relative(entry.per?.p?.[at]) }));
      }
    }
    return { ...base, table: "territori", ...paged(rows, input) };
  }
  if (input.table === "flussi") return { ...base, table: "flussi", ...(await flows(input, list)) };
  const metric = metricById(input.table);
  if (!metric) throw new SiteDataQueryError(`Indicatore ${input.table} assente. Chiedi mappa-comuni senza table per l'elenco.`);
  const data = await mapFile<MetricData>(VALUES[metric.id]!.file);
  const rows = placesFor(input.query, list).map((at) => ({
    ...place(list.comuni[at]!, list),
    ...Object.fromEntries(Object.entries(data.years).flatMap(([year, entry]) => [[year, shown(metric, entry.c[at])], ...(entry.per ? [[`${year} ${metric.per ?? "relativo"}`, entry.per.c[at] ?? null]] : [])])),
  }));
  return { ...base, ...describeMetric(metric), ...paged(rows, input, false) };
}

async function flows(input: Input, list: Listing) {
  const summary = await mapFile<FlowSummary>(flowManifest.summary.file);
  const context = { unita: "euro", fonte: "SIOPE per incassi e pagamenti; ANAC per i contratti, che sono aggiudicazioni e non pagamenti", osservatoIl: flowManifest.observedAt, copertura: flowManifest.coverage };
  const labelled = (keys: readonly string[], labels: Readonly<Record<string, string>>, values: readonly number[] | null | undefined) => (values ? Object.fromEntries(keys.map((key, at) => [labels[key] ?? key, values[at] ?? 0])) : null);
  const wanted = normalise(input.query ?? "Italia");
  const region = list.regions.findIndex((row) => normalise(row.name) === wanted);
  if (wanted === "italia" || region >= 0) {
    const pick = (rows: readonly number[][]) => (region >= 0 ? rows[region] : rows.reduce<number[]>((sum, row) => row.map((value, at) => value + (sum[at] ?? 0)), []));
    return { territorio: region >= 0 ? list.regions[region]!.name : "Italia", contesto: context, anni: Object.fromEntries(Object.entries(summary.years).map(([year, entry]) => [year, { mesi: entry.months, incassi: labelled(summary.in, IN_LABELS, pick(entry.inR)), pagamenti: labelled(summary.out, OUT_LABELS, pick(entry.outR)) }])) };
  }
  const found = placesFor(input.query, list);
  if (found.length !== 1) return { uso: "query = nome esatto o codice ISTAT di un Comune, nome di una Regione oppure Italia", ...paged(found.map((at) => place(list.comuni[at]!, list)), input, false) };
  const comune = list.comuni[found[0]!]!;
  const sheet = (flowManifest.sheets as Readonly<Record<string, { file: string }>>)[list.provinces[comune.province]!.code]!;
  const data = (await mapFile<{ comuni: Record<string, PlaceFlows> }>(sheet.file)).comuni[comune.istat];
  return { ...place(comune, list), contesto: context, anni: Object.fromEntries(Object.entries(data ?? {}).map(([year, entry]) => [year, {
    mesi: summary.years[year]?.months, incassi: labelled(summary.in, IN_LABELS, entry.in), pagamenti: labelled(summary.out, OUT_LABELS, entry.out),
    ...(entry.contracts ? { contratti: {
      numero: entry.contracts.n, fornitoriEsteri: entry.contracts.abroad, sedeSconosciuta: entry.contracts.unknown, piuFornitori: entry.contracts.several,
      sediPrincipali: entry.contracts.top.map(([index, euro, count]) => ({ comune: list.comuni[index]?.name ?? null, euro, contratti: count })),
      altreSedi: { comuni: entry.contracts.rest[0], euro: entry.contracts.rest[1], contratti: entry.contracts.rest[2] },
    } } : {}),
  }])) };
}

type TrainColumns = (number | null)[][];
const TRAIN_KINDS = { tutti: "tutti i treni", regionali: "regionali e metropolitani", intercity: "Intercity", alta: "Frecce", altri: "internazionali e altri" } as const;
const trainFile = async <T>(file: string) => JSON.parse((await unzip(await readFile(join(/* turbopackIgnore: true */ process.cwd(), "public/mappe/treni", file)))).toString("utf8")) as T;

async function trainDelays(input: Input) {
  const { cellAt, coveredDays, readDepartures, routeTotal, ROUTE_KINDS, valueOf } = await import("@/lib/ritardi-treni/data");
  const years = Object.keys(trainManifest.monthly), files = { months: trainManifest.months, days: trainManifest.days as [number, number][] };
  const base = { ...heading(input.code), uso: ARCHIVES.find((entry) => entry.code === input.code)!.usage, contesto: {
    fonte: trainManifest.source, periodo: trainManifest.period, regola: "In ritardo: arrivo oltre 4 minuti. Percentuale e media sugli arrivi misurati, soppresse su tutte le fermate previste.",
    limiti: "La fonte non comprende Italo. Un treno in ritardo conta in ogni stazione dove arriva tardi. null = nessun dato.", tabelle: ["anni", "mesi", "classifica", "tratte"] } };
  const figures = (cell: readonly (number | null)[] | null, period: string) => (cell ? {
    fermatePreviste: cell[0], arriviMisurati: cell[1], arriviInRitardo: cell[2], fermateSoppresse: cell[3], minutiDiRitardo: cell[4],
    percentualeInRitardo: valueOf("ritardo", cell as never, 1), ritardoMedioMinuti: valueOf("minuti", cell as never, 1), percentualeSoppresse: cell[0] ? (100 * cell[3]!) / cell[0] : null, fermateAlGiorno: valueOf("fermate", cell as never, coveredDays(files, period)),
  } : null);
  if (!input.query && input.table !== "classifica") {
    if (input.table === "mesi") return { ...base, table: "mesi", territorio: "Italia", ...paged(trainManifest.months.map((month, at) => ({ mese: month, giorniCoperti: trainManifest.days[at]![0], ...figures(trainManifest.italyMonths[at]!, month) })), input, false) };
    return { ...base, territorio: "Italia", copertura: trainManifest.coverage, anni: Object.fromEntries(years.map((year) => [year, Object.fromEntries(Object.entries(trainManifest.italy[year as "2025"]).map(([kind, cell]) => [TRAIN_KINDS[kind as "tutti"], figures(cell, year)]))])) };
  }
  const stations = await trainFile<[string, number | null, number | null, string | null][]>(trainManifest.stations.file);
  const regions: Record<string, string> = Object.fromEntries((await listing()).regions.map((row) => [row.code, row.name]));
  const describe = (at: number) => ({ stazione: stations[at]![0], regione: regions[stations[at]![3] ?? ""] ?? null, latitudine: stations[at]![1], longitudine: stations[at]![2] });
  if (input.table === "classifica") {
    const year = input.query?.trim() || "2025", at = years.indexOf(year);
    if (at < 0) throw new SiteDataQueryError(`Anno ${year} assente. Anni: ${years.join(", ")}.`);
    const all = (await trainFile<TrainColumns[]>(trainManifest.series.tutti.file))[at]! as never;
    const rows = stations.flatMap((_, i) => { const cell = cellAt(all, i); return cell && cell[1] >= 3000 ? [{ ...describe(i), ...figures(cell, year)! }] : []; }).sort((a, b) => b.percentualeInRitardo! - a.percentualeInRitardo!);
    return { ...base, table: "classifica", anno: year, soglia: "almeno 3.000 arrivi misurati nell'anno", ...paged(rows, input, false) };
  }
  if (input.table === "tratte") {
    const place = (name: string) => {
      const at = stations.findIndex((row) => normalise(row[0]) === normalise(name));
      if (at < 0) throw new SiteDataQueryError(`Stazione ${name.trim() || "mancante"} non trovata. Serve il nome esatto: si cerca con query = parte del nome, senza table. Le tratte si chiedono come Milano Centrale > Roma Termini.`);
      return at;
    };
    const [start, end, ...rest] = input.query!.split(/>|→/u);
    if (rest.length) throw new SiteDataQueryError("Una tratta ha una partenza e un arrivo: Milano Centrale > Roma Termini.");
    const from = place(start!), entry = trainManifest.routes.files.findLast((file) => file.from <= from)!;
    const found = readDepartures((await trainFile<number[][][]>(entry.file))[from - entry.from] ?? []);
    const note = { regola: "Treni diretti che fermano in entrambe le stazioni. Il ritardo è quello all'arrivo. La fonte pubblica una tratta solo nei mesi con almeno 30 treni: mesiContati dice quanti.", partenza: describe(from) };
    const route = (rows: Parameters<typeof routeTotal>[0], at: number, kind?: "regionali" | "intercity" | "alta") => {
      const total = routeTotal(rows, at, kind);
      return total && { treni: total.cell[0], arriviMisurati: total.cell[1], arriviInRitardo: total.cell[2], arriviSoppressi: total.cell[3], minutiDiRitardo: total.cell[4], arriviCon15MinutiOPiu: total.over15,
        percentualeInRitardo: valueOf("ritardo", total.cell, 1), ritardoMedioMinuti: valueOf("minuti", total.cell, 1), mesiContati: total.months };
    };
    if (end === undefined) {
      const at = years.indexOf("2025"), rows = [...found].flatMap(([to, own]) => { const total = route(own, at); return total ? [{ arrivo: stations[to]![0], ...total }] : []; }).sort((a, b) => b.treni - a.treni);
      return { ...base, ...note, table: "tratte", anno: "2025", ...paged(rows, input, false) };
    }
    const to = place(end), own = found.get(to);
    if (!own) return { ...base, ...note, table: "tratte", arrivo: describe(to), nota: "Nessun treno diretto pubblicato dalla fonte tra le due stazioni, in questa direzione.", anni: {} };
    return { ...base, ...note, table: "tratte", arrivo: describe(to), anni: Object.fromEntries(years.flatMap((year, at) => { const total = route(own, at); return total ? [[year, { "tutti i treni": total, ...Object.fromEntries(ROUTE_KINDS.flatMap((kind) => { const part = kind === "altri" ? null : route(own, at, kind); return part ? [[TRAIN_KINDS[kind], part]] : []; })) }]] : []; })) };
  }
  if (input.table && !["anni", "mesi"].includes(input.table)) throw new SiteDataQueryError("Tabelle di ritardi-treni: anni, mesi, classifica, tratte.");
  const wanted = normalise(input.query!), exact = stations.findIndex((row) => normalise(row[0]) === wanted);
  const found = exact >= 0 ? [exact] : stations.flatMap((row, i) => (wanted.split(" ").every((word) => normalise(`${row[0]} ${regions[row[3] ?? ""] ?? ""}`).includes(word)) ? [i] : []));
  if (found.length !== 1) return { ...base, nota: "Più stazioni, o nessuna, corrispondono: ripeti con il nome esatto.", ...paged(found.map(describe), input, false) };
  const at = found[0]!;
  if (input.table === "mesi") {
    const packs = await Promise.all(years.map((year) => trainFile<TrainColumns[]>(trainManifest.monthly[year as "2025"].file)));
    return { ...base, ...describe(at), table: "mesi", ...paged(packs.flat().map((columns, i) => ({ mese: trainManifest.months[i], ...figures(cellAt(columns as never, at), trainManifest.months[i]!) })), input, false) };
  }
  const packs = await Promise.all(Object.entries(TRAIN_KINDS).map(async ([kind, name]) => [name, await trainFile<TrainColumns[]>(trainManifest.series[kind as "tutti"].file)] as const));
  return { ...base, ...describe(at), table: "anni", anni: Object.fromEntries(years.map((year, i) => [year, Object.fromEntries(packs.map(([name, pack]) => [name, figures(cellAt(pack[i] as never, at), year)]))])) };
}

const NETWORKS = "public/mappe/mobilita/explorer/cities";
type Network = Record<string, unknown> & { id: string; name: string; mode: string; license: string; segments: Record<string, unknown>[]; stops: Record<string, unknown>[] };

const without = (row: Record<string, unknown>, names: readonly string[]) => Object.fromEntries(Object.entries(row).filter(([name]) => !names.includes(name)));

/** The street background of the map is OpenStreetMap's, not a datum of the feed. */
async function transport(input: Input) {
  const base = { ...heading(input.code), uso: ARCHIVES.find((entry) => entry.code === input.code)!.usage };
  const files = new Map((await readdir(join(/* turbopackIgnore: true */ process.cwd(), NETWORKS))).sort()
    .flatMap((name) => { const id = /^(.+)-[0-9a-f]{64}\.json\.gz$/u.exec(name)?.[1]; return id ? [[id, name] as const] : []; }));
  if (!input.query) return { ...base, reti: [...files.keys()] };
  const wanted = normalise(input.query).replaceAll(" ", "-");
  const file = files.get(wanted);
  if (!file) {
    const near = [...files.keys()].filter((id) => id.includes(wanted));
    throw new SiteDataQueryError(`Rete ${input.query} assente. ${near.length ? `Reti simili: ${near.join(", ")}.` : "Chiedi trasporto-pubblico-citta senza query per l'elenco."}`);
  }
  const network = JSON.parse((await unzip(await readFile(join(/* turbopackIgnore: true */ process.cwd(), NETWORKS, file)))).toString("utf8")) as Network;
  const { segments, stops } = network;
  const summary = without(network, ["segments", "stops", "basemap", "mapDetail", "focus", "initialView", "viewWidthMetres", "allowedRedirectHosts", "publicationVerdict"]);
  const open = network.license !== "not-declared";
  if (!input.table) return { ...base, rete: summary, tabelle: open ? [{ table: "tratte", righe: segments.length }, { table: "fermate", righe: stops.length }] : [],
    ...(open ? {} : { limite: "La fonte non dichiara una licenza: qui ci sono i totali, le tratte sono sulla mappa del sito." }) };
  if (!open) throw new SiteDataQueryError(`La fonte di ${network.name} non dichiara una licenza: le singole tratte si consultano sulla mappa del sito.`);
  const context = { rete: network.name, mezzo: network.mode, licenza: network.license, fonte: network.url, giornoDiServizio: network.serviceDate };
  switch (input.table) {
    case "tratte": return { ...base, contesto: context, table: "tratte", ...paged(segments.map((row) => without(row, ["coordinates"])), input, false) };
    case "fermate": return { ...base, contesto: context, table: "fermate", ...paged(stops, input, false) };
    default: throw new SiteDataQueryError("Tabelle di trasporto-pubblico-citta: tratte, fermate.");
  }
}

export function queryArchive(input: Input): Promise<unknown> {
  switch (input.code) {
    case "appalti-ente": return entityProcurement(input);
    case "fornitore-storico": return supplierHistory(input);
    case "incarichi-nominativi": return appointments(input);
    case "mappa-comuni": return municipalMap(input);
    case "ritardi-treni": return trainDelays(input);
    case "trasporto-pubblico-citta": return transport(input);
  }
}
