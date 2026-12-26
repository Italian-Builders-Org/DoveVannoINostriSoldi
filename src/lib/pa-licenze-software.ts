/**
 * Spesa della PA in licenze software (#886): contratto di confine e vista.
 *
 * Misure ufficiali che rispondono a domande diverse e non si sommano mai:
 * ordinato sulle convenzioni e sul MePA Consip (per anno), importi aggiudicati
 * delle procedure ANAC con CPV 48 (coorte 2025, comprende anche ordini Consip),
 * pagamenti di cassa SIOPE delle ASL sul codice 5205, ordinato sugli accordi
 * quadro Consip Public Cloud e contratti 2025 che nominano un prodotto di
 * intelligenza artificiale (#1012). La vista non calcola risparmi: nessuna
 * fonte pubblica il costo di un'alternativa equivalente.
 *
 * Validazione scritta a mano, come per gli emendamenti: niente Zod nel
 * percorso del typecheck.
 */

export type Amount = { cents: number; orders: number | null };
export type VendorRow = { vendor: string; cents: number; orders: number; openSource: boolean };
export type ConventionYear = {
  year: number;
  cents: number;
  orders: number;
  allConventionsCents: number;
  byVendor: VendorRow[];
  byConvention: { convention: string; cents: number; orders: number }[];
  byAdministrationType: { type: string; cents: number; orders: number }[];
};
export type MepaYear = {
  year: number;
  cents: number;
  /** Null: la fonte non pubblica il numero di ordini sulle righe delle licenze. */
  orders: number | null;
  allMepaCents: number;
  byAdministrationType: { type: string; cents: number; orders: number | null }[];
};
export type AnacAward = {
  cig: string;
  codiceIpa: string;
  entity: string | null;
  vendor: string | null;
  cpv: string;
  cents: number;
  awardedAt: string | null;
};
export type CloudYear = {
  year: number;
  cents: number;
  orders: number;
  byService: { service: string; cents: number; orders: number }[];
  /** vendor null: il lotto Consip non nomina il fornitore (prima edizione, lotti per area). */
  byVendor: { vendor: string | null; cents: number; orders: number }[];
};
export const IA_STATUSES = ["annullato", "senza-esito", "senza-importo", "importi-diversi"] as const;
export type IaStatus = (typeof IA_STATUSES)[number];
export type IaContract = {
  cig: string;
  buyer: string;
  group: string;
  product: string;
  object: string;
  cents: number;
  /** aggiudicato: importo di aggiudicazione ANAC; base: importo a base del lotto, quando ANAC non pubblica l'aggiudicazione. */
  amountKind: "aggiudicato" | "base";
  procedure: string;
  published: string;
};
export type IaFramework = { cig: string; buyer: string; object: string; cents: number; procedure: string; published: string; note: string };
export type IaSection = {
  cohort: string;
  products: { id: string; label: string }[];
  buyerGroups: { id: string; label: string }[];
  classes: Record<string, string>;
  candidates: number;
  byClass: { class: string; cigs: number }[];
  counted: { cents: number; cigs: number; buyers: number; awardedCigs: number; baseCigs: number };
  notCounted: { status: IaStatus; cigs: number }[];
  byProduct: { product: string; cents: number; cigs: number }[];
  byBuyerGroup: { group: string; cents: number; cigs: number }[];
  contracts: IaContract[];
  frameworks: IaFramework[];
  classificationPath: string;
};
export type LicenzeSnapshot = {
  partialYear: number;
  /** Last-Modified of the Consip file of the partial year: orders are counted up to that update. */
  partialYearUpdatedAt: string;
  sources: {
    consip: { owner: string; landingUrl: string; license: string; licenseUrl: string; acquiredAt: string };
    anac: { owner: string; landingUrl: string; license: string; licenseUrl: string; cohort: string };
    siope: { owner: string; landingUrl: string; license: string };
    ipa: { url: string; acquiredAt: string; license: string };
    ipaCategories: { datasetUrl: string; acquiredAt: string; license: string };
  };
  consip: {
    families: { id: string; label: string }[];
    conventions: ConventionYear[];
    mepa: MepaYear[];
    mepaCategories: string[];
    cloudServices: { id: string; label: string }[];
    cloud: CloudYear[];
  };
  anac: {
    cohort: string;
    cpvDivision: string;
    cents: number;
    awards: number;
    attributedCents: number;
    byCpv: { code: string; label: string; cents: number; awards: number }[];
    topVendors: { vendor: string; cents: number; awards: number }[];
    topEntities: { codiceIpa: string; entity: string | null; cents: number; awards: number }[];
    largestAwards: AnacAward[];
  };
  siope: {
    code: string;
    label: string;
    entityType: string;
    byYear: { year: number; cents: number; entities: number; monthsObserved: number }[];
  };
  ia: IaSection;
};

function fail(message: string): never {
  throw new Error(`Snapshot licenze software non valido: ${message}`);
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${path} non è un oggetto`);
  return value as Record<string, unknown>;
}

function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) fail(`${path} non è un elenco`);
  return value;
}

function text(value: unknown, path: string): string {
  if (typeof value !== "string" || value.trim() === "") fail(`${path} vuoto`);
  return value;
}

function optionalText(value: unknown, path: string): string | null {
  return value === null ? null : text(value, path);
}

/** Integer cents; reversals can make a single row negative, never a published total. */
function cents(value: unknown, path: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) fail(`${path} non è un importo in centesimi`);
  return value as number;
}

function count(value: unknown, path: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) fail(`${path} non è un conteggio`);
  return value as number;
}

function yearValue(value: unknown, path: string): number {
  if (!Number.isInteger(value) || (value as number) < 2000 || (value as number) > 2100) fail(`${path} anno non valido`);
  return value as number;
}

function httpsUrl(value: unknown, path: string): string {
  const url = text(value, path);
  if (!url.startsWith("https://")) fail(`${path} non è un URL https`);
  return url;
}

const CIG_PATTERN = /^[A-Z0-9]{10}$/u;

function cig(value: unknown, path: string): string {
  const code = text(value, path);
  // Il CIG finisce in un link di verifica: solo il formato ANAC a 10 caratteri.
  if (!CIG_PATTERN.test(code)) fail(`${path}: CIG non valido`);
  return code;
}

function isoDate(value: unknown, path: string): string {
  const date = text(value, path);
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(date)) fail(`${path}: data non valida`);
  return date;
}

function labels(value: unknown, path: string): { id: string; label: string }[] {
  const rows = list(value, path).map((entry, index) => {
    const row = record(entry, `${path}[${index}]`);
    return { id: text(row.id, `${path}[${index}].id`), label: text(row.label, `${path}[${index}].label`) };
  });
  if (new Set(rows.map((row) => row.id)).size !== rows.length) fail(`${path}: identificativi ripetuti`);
  return rows;
}

function member(value: unknown, known: Set<string>, path: string, what: string): string {
  const id = text(value, path);
  if (!known.has(id)) fail(`${path}: ${what} sconosciuto ${JSON.stringify(id)}`);
  return id;
}

function assertCloud(consip: Record<string, unknown>): { cloudServices: { id: string; label: string }[]; cloud: CloudYear[] } {
  const cloudServices = labels(consip.cloudServices, "consip.cloudServices");
  const known = new Set(cloudServices.map((service) => service.id));
  const cloud = list(consip.cloud, "consip.cloud").map((item, index): CloudYear => {
    const path = `consip.cloud[${index}]`;
    const row = record(item, path);
    const total = cents(row.cents, `${path}.cents`);
    const byService = list(row.byService, `${path}.byService`).map((entry, position) => {
      const service = record(entry, `${path}.byService[${position}]`);
      return {
        service: member(service.service, known, `${path}.byService[${position}].service`, "servizio"),
        cents: cents(service.cents, `${path}.byService[${position}].cents`),
        orders: count(service.orders, `${path}.byService[${position}].orders`),
      };
    });
    const byVendor = list(row.byVendor, `${path}.byVendor`).map((entry, position) => {
      const vendor = record(entry, `${path}.byVendor[${position}]`);
      return {
        vendor: optionalText(vendor.vendor, `${path}.byVendor[${position}].vendor`),
        cents: cents(vendor.cents, `${path}.byVendor[${position}].cents`),
        orders: count(vendor.orders, `${path}.byVendor[${position}].orders`),
      };
    });
    sumEquals(total, byService.map((entry) => entry.cents), `${path}.byService (somma)`);
    sumEquals(total, byVendor.map((entry) => entry.cents), `${path}.byVendor (somma)`);
    const orders = count(row.orders, `${path}.orders`);
    sumEquals(orders, byService.map((entry) => entry.orders), `${path}.byService ordini (somma)`);
    return { year: yearValue(row.year, `${path}.year`), cents: total, orders, byService, byVendor };
  });
  return { cloudServices, cloud };
}

function assertIa(value: unknown): IaSection {
  const ia = record(value, "ia");
  const products = labels(ia.products, "ia.products");
  const buyerGroups = labels(ia.buyerGroups, "ia.buyerGroups");
  const productIds = new Set(products.map((row) => row.id));
  const groupIds = new Set(buyerGroups.map((row) => row.id));
  const classesRecord = record(ia.classes, "ia.classes");
  const classes: Record<string, string> = {};
  for (const [key, label] of Object.entries(classesRecord)) classes[key] = text(label, `ia.classes.${key}`);
  if (!("ia" in classes) || !("accordo-quadro" in classes)) fail("ia.classes: classi obbligatorie assenti");
  const classIds = new Set(Object.keys(classes));
  const candidates = count(ia.candidates, "ia.candidates");
  const byClass = list(ia.byClass, "ia.byClass").map((entry, index) => {
    const row = record(entry, `ia.byClass[${index}]`);
    return { class: member(row.class, classIds, `ia.byClass[${index}].class`, "classe"), cigs: count(row.cigs, `ia.byClass[${index}].cigs`) };
  });
  sumEquals(candidates, byClass.map((row) => row.cigs), "ia.byClass (somma dei candidati)");
  const countedRow = record(ia.counted, "ia.counted");
  const counted = {
    cents: cents(countedRow.cents, "ia.counted.cents"),
    cigs: count(countedRow.cigs, "ia.counted.cigs"),
    buyers: count(countedRow.buyers, "ia.counted.buyers"),
    awardedCigs: count(countedRow.awardedCigs, "ia.counted.awardedCigs"),
    baseCigs: count(countedRow.baseCigs, "ia.counted.baseCigs"),
  };
  const statuses = new Set<string>(IA_STATUSES);
  const notCounted = list(ia.notCounted, "ia.notCounted").map((entry, index) => {
    const row = record(entry, `ia.notCounted[${index}]`);
    return {
      status: member(row.status, statuses, `ia.notCounted[${index}].status`, "stato") as IaStatus,
      cigs: count(row.cigs, `ia.notCounted[${index}].cigs`),
    };
  });
  const iaClass = byClass.find((row) => row.class === "ia")?.cigs ?? 0;
  sumEquals(iaClass, [counted.cigs, ...notCounted.map((row) => row.cigs)], "ia: contratti solo IA tra conteggiati e non conteggiati");
  const contracts = list(ia.contracts, "ia.contracts").map((entry, index): IaContract => {
    const path = `ia.contracts[${index}]`;
    const row = record(entry, path);
    const amountKind = row.amountKind;
    if (amountKind !== "aggiudicato" && amountKind !== "base") fail(`${path}.amountKind`);
    const amount = cents(row.cents, `${path}.cents`);
    if (amount === 0) fail(`${path}: importo zero conteggiato`);
    return {
      cig: cig(row.cig, `${path}.cig`),
      buyer: text(row.buyer, `${path}.buyer`),
      group: member(row.group, groupIds, `${path}.group`, "gruppo"),
      product: member(row.product, productIds, `${path}.product`, "prodotto"),
      object: text(row.object, `${path}.object`),
      cents: amount,
      amountKind,
      procedure: text(row.procedure, `${path}.procedure`),
      published: isoDate(row.published, `${path}.published`),
    };
  });
  if (new Set(contracts.map((row) => row.cig)).size !== contracts.length) fail("ia.contracts: CIG ripetuti");
  if (contracts.length !== counted.cigs) fail("ia.counted.cigs diverso dai contratti");
  sumEquals(counted.cents, contracts.map((row) => row.cents), "ia.counted (somma dei contratti)");
  if (counted.awardedCigs !== contracts.filter((row) => row.amountKind === "aggiudicato").length) fail("ia.counted.awardedCigs");
  if (counted.baseCigs !== contracts.filter((row) => row.amountKind === "base").length) fail("ia.counted.baseCigs");
  const grouped = (key: "byProduct" | "byBuyerGroup", field: "product" | "group", known: Set<string>, what: string) => {
    const rows = list(ia[key], `ia.${key}`).map((entry, index) => {
      const row = record(entry, `ia.${key}[${index}]`);
      return {
        [field]: member(row[field], known, `ia.${key}[${index}].${field}`, what),
        cents: cents(row.cents, `ia.${key}[${index}].cents`),
        cigs: count(row.cigs, `ia.${key}[${index}].cigs`),
      } as { cents: number; cigs: number } & Record<typeof field, string>;
    });
    sumEquals(counted.cents, rows.map((row) => row.cents), `ia.${key} (somma)`);
    sumEquals(counted.cigs, rows.map((row) => row.cigs), `ia.${key} contratti (somma)`);
    return rows;
  };
  const byProduct = grouped("byProduct", "product", productIds, "prodotto") as IaSection["byProduct"];
  const byBuyerGroup = grouped("byBuyerGroup", "group", groupIds, "gruppo") as IaSection["byBuyerGroup"];
  const frameworks = list(ia.frameworks, "ia.frameworks").map((entry, index): IaFramework => {
    const path = `ia.frameworks[${index}]`;
    const row = record(entry, path);
    return {
      cig: cig(row.cig, `${path}.cig`),
      buyer: text(row.buyer, `${path}.buyer`),
      object: text(row.object, `${path}.object`),
      cents: cents(row.cents, `${path}.cents`),
      procedure: text(row.procedure, `${path}.procedure`),
      published: isoDate(row.published, `${path}.published`),
      note: text(row.note, `${path}.note`),
    };
  });
  const artefacts = record(ia.artefacts, "ia.artefacts");
  const classificationPath = text(artefacts.classificationPath, "ia.artefacts.classificationPath");
  if (!/^scripts\/etl\/specs\/[a-z0-9.-]+\.json$/u.test(classificationPath)) fail("ia.artefacts.classificationPath");
  return {
    cohort: text(ia.cohort, "ia.cohort"),
    products,
    buyerGroups,
    classes,
    candidates,
    byClass,
    counted,
    notCounted,
    byProduct,
    byBuyerGroup,
    contracts,
    frameworks,
    classificationPath,
  };
}

function sumEquals(total: number, parts: number[], path: string): void {
  if (parts.reduce((sum, part) => sum + part, 0) !== total) fail(`${path}: il totale non è la somma delle righe`);
}

export function assertLicenzeSnapshot(value: unknown): LicenzeSnapshot {
  const root = record(value, "snapshot");
  if (root.schemaVersion !== 2) fail("schemaVersion 2 atteso");
  if (root.datasetId !== "pa-licenze-software") fail("datasetId inatteso");
  const sources = record(root.sources, "sources");
  const consipSource = record(sources.consip, "sources.consip");
  const anacSource = record(sources.anac, "sources.anac");
  const siopeSource = record(sources.siope, "sources.siope");
  const ipaSource = record(sources.ipa, "sources.ipa");
  const ipaCategoriesSource = record(sources.ipaCategories, "sources.ipaCategories");
  const consip = record(root.consip, "consip");
  const conventions = list(consip.conventions, "consip.conventions").map((item, index): ConventionYear => {
    const path = `consip.conventions[${index}]`;
    const row = record(item, path);
    const byVendor = list(row.byVendor, `${path}.byVendor`).map((entry, position) => {
      const vendor = record(entry, `${path}.byVendor[${position}]`);
      if (typeof vendor.openSource !== "boolean") fail(`${path}.byVendor[${position}].openSource`);
      return {
        vendor: text(vendor.vendor, `${path}.byVendor[${position}].vendor`),
        cents: cents(vendor.cents, `${path}.byVendor[${position}].cents`),
        orders: count(vendor.orders, `${path}.byVendor[${position}].orders`),
        openSource: vendor.openSource,
      };
    });
    const total = cents(row.cents, `${path}.cents`);
    sumEquals(total, byVendor.map((entry) => entry.cents), `${path}.byVendor (somma)`);
    const all = cents(row.allConventionsCents, `${path}.allConventionsCents`);
    if (all < total) fail(`${path}: il perimetro software supera il totale delle convenzioni`);
    const grouped = (key: "byConvention" | "byAdministrationType", label: "convention" | "type") =>
      list(row[key], `${path}.${key}`).map((entry, position) => {
        const item2 = record(entry, `${path}.${key}[${position}]`);
        return {
          [label]: text(item2[label], `${path}.${key}[${position}].${label}`),
          cents: cents(item2.cents, `${path}.${key}[${position}].cents`),
          orders: count(item2.orders, `${path}.${key}[${position}].orders`),
        };
      });
    const byConvention = grouped("byConvention", "convention") as ConventionYear["byConvention"];
    const byAdministrationType = grouped("byAdministrationType", "type") as ConventionYear["byAdministrationType"];
    sumEquals(total, byConvention.map((entry) => entry.cents), `${path}.byConvention (somma)`);
    sumEquals(total, byAdministrationType.map((entry) => entry.cents), `${path}.byAdministrationType (somma)`);
    return { year: yearValue(row.year, `${path}.year`), cents: total, orders: count(row.orders, `${path}.orders`), allConventionsCents: all, byVendor, byConvention, byAdministrationType };
  });
  const mepa = list(consip.mepa, "consip.mepa").map((item, index): MepaYear => {
    const path = `consip.mepa[${index}]`;
    const row = record(item, path);
    const byAdministrationType = list(row.byAdministrationType, `${path}.byAdministrationType`).map((entry, position) => {
      const type = record(entry, `${path}.byAdministrationType[${position}]`);
      return {
        type: text(type.type, `${path}.byAdministrationType[${position}].type`),
        cents: cents(type.cents, `${path}.byAdministrationType[${position}].cents`),
        orders: type.orders === null ? null : count(type.orders, `${path}.byAdministrationType[${position}].orders`),
      };
    });
    const total = cents(row.cents, `${path}.cents`);
    sumEquals(total, byAdministrationType.map((entry) => entry.cents), `${path}.byAdministrationType (somma)`);
    return {
      year: yearValue(row.year, `${path}.year`),
      cents: total,
      orders: row.orders === null ? null : count(row.orders, `${path}.orders`),
      allMepaCents: cents(row.allMepaCents, `${path}.allMepaCents`),
      byAdministrationType,
    };
  });
  const anac = record(root.anac, "anac");
  const division = text(anac.cpvDivision, "anac.cpvDivision");
  if (!/^\d{2}$/u.test(division)) fail("anac.cpvDivision");
  const anacCents = cents(anac.cents, "anac.cents");
  const attributedCents = cents(anac.attributedCents, "anac.attributedCents");
  if (attributedCents > anacCents) fail("anac: importo attribuito superiore al totale");
  const cpvCode = (value: unknown, path: string) => {
    const code = text(value, path);
    // ANAC sometimes publishes the bare eight digits without check digit; the
    // ETL keeps that form only when the source never gives the full code.
    if (!/^\d{8}(?:-\d)?$/u.test(code) || !code.startsWith(division)) fail(`${path}: codice fuori dalla divisione CPV ${division}`);
    return code;
  };
  const byCpv = list(anac.byCpv, "anac.byCpv").map((entry, index) => {
    const row = record(entry, `anac.byCpv[${index}]`);
    return {
      code: cpvCode(row.code, `anac.byCpv[${index}].code`),
      label: text(row.label, `anac.byCpv[${index}].label`),
      cents: cents(row.cents, `anac.byCpv[${index}].cents`),
      awards: count(row.awards, `anac.byCpv[${index}].awards`),
    };
  });
  const topVendors = list(anac.topVendors, "anac.topVendors").map((entry, index) => {
    const row = record(entry, `anac.topVendors[${index}]`);
    return {
      vendor: text(row.vendor, `anac.topVendors[${index}].vendor`),
      cents: cents(row.cents, `anac.topVendors[${index}].cents`),
      awards: count(row.awards, `anac.topVendors[${index}].awards`),
    };
  });
  const topEntities = list(anac.topEntities, "anac.topEntities").map((entry, index) => {
    const row = record(entry, `anac.topEntities[${index}]`);
    return {
      codiceIpa: text(row.codiceIpa, `anac.topEntities[${index}].codiceIpa`),
      entity: optionalText(row.entity, `anac.topEntities[${index}].entity`),
      cents: cents(row.cents, `anac.topEntities[${index}].cents`),
      awards: count(row.awards, `anac.topEntities[${index}].awards`),
    };
  });
  const largestAwards = list(anac.largestAwards, "anac.largestAwards").map((entry, index): AnacAward => {
    const path = `anac.largestAwards[${index}]`;
    const row = record(entry, path);
    const awardedAt = optionalText(row.awardedAt, `${path}.awardedAt`);
    if (awardedAt !== null && !/^\d{4}-\d{2}-\d{2}$/u.test(awardedAt)) fail(`${path}.awardedAt`);
    return {
      cig: cig(row.cig, `${path}.cig`),
      codiceIpa: text(row.codiceIpa, `${path}.codiceIpa`),
      entity: optionalText(row.entity, `${path}.entity`),
      vendor: optionalText(row.vendor, `${path}.vendor`),
      cpv: cpvCode(row.cpv, `${path}.cpv`),
      cents: cents(row.cents, `${path}.cents`),
      awardedAt,
    };
  });
  const siope = record(root.siope, "siope");
  const siopeYears = list(siope.byYear, "siope.byYear").map((entry, index) => {
    const row = record(entry, `siope.byYear[${index}]`);
    const months = count(row.monthsObserved, `siope.byYear[${index}].monthsObserved`);
    if (months < 1 || months > 12) fail(`siope.byYear[${index}].monthsObserved`);
    return {
      year: yearValue(row.year, `siope.byYear[${index}].year`),
      cents: cents(row.cents, `siope.byYear[${index}].cents`),
      entities: count(row.entities, `siope.byYear[${index}].entities`),
      monthsObserved: months,
    };
  });
  const partialYear = yearValue(root.partialYear, "partialYear");
  const assets = record(consipSource.assets, "sources.consip.assets");
  const partialAsset = record(assets[`convenzioni-${partialYear}`], `sources.consip.assets.convenzioni-${partialYear}`);
  const partialYearUpdatedAt = text(partialAsset.lastModified, "lastModified dell'anno parziale");
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(partialYearUpdatedAt)) fail("lastModified dell'anno parziale");
  return {
    partialYear,
    partialYearUpdatedAt,
    sources: {
      consip: {
        owner: text(consipSource.owner, "sources.consip.owner"),
        landingUrl: httpsUrl(consipSource.landingUrl, "sources.consip.landingUrl"),
        license: text(consipSource.license, "sources.consip.license"),
        licenseUrl: httpsUrl(consipSource.licenseUrl, "sources.consip.licenseUrl"),
        acquiredAt: text(consipSource.acquiredAt, "sources.consip.acquiredAt"),
      },
      anac: {
        owner: text(anacSource.owner, "sources.anac.owner"),
        landingUrl: httpsUrl(anacSource.landingUrl, "sources.anac.landingUrl"),
        license: text(anacSource.license, "sources.anac.license"),
        licenseUrl: httpsUrl(anacSource.licenseUrl, "sources.anac.licenseUrl"),
        cohort: text(anacSource.cohort, "sources.anac.cohort"),
      },
      siope: {
        owner: text(siopeSource.owner, "sources.siope.owner"),
        landingUrl: httpsUrl(siopeSource.landingUrl, "sources.siope.landingUrl"),
        license: text(siopeSource.license, "sources.siope.license"),
      },
      ipa: {
        url: httpsUrl(ipaSource.url, "sources.ipa.url"),
        acquiredAt: text(ipaSource.acquiredAt, "sources.ipa.acquiredAt"),
        license: text(ipaSource.license, "sources.ipa.license"),
      },
      ipaCategories: {
        datasetUrl: httpsUrl(ipaCategoriesSource.datasetUrl, "sources.ipaCategories.datasetUrl"),
        acquiredAt: isoDate(ipaCategoriesSource.acquiredAt, "sources.ipaCategories.acquiredAt"),
        license: text(ipaCategoriesSource.license, "sources.ipaCategories.license"),
      },
    },
    consip: {
      families: list(consip.families, "consip.families").map((entry, index) => {
        const row = record(entry, `consip.families[${index}]`);
        return { id: text(row.id, `consip.families[${index}].id`), label: text(row.label, `consip.families[${index}].label`) };
      }),
      conventions,
      mepa,
      mepaCategories: list(consip.mepaCategories, "consip.mepaCategories").map((entry, index) => text(entry, `consip.mepaCategories[${index}]`)),
      ...assertCloud(consip),
    },
    anac: {
      cohort: text(anac.cohort, "anac.cohort"),
      cpvDivision: division,
      cents: anacCents,
      awards: count(anac.awards, "anac.awards"),
      attributedCents,
      byCpv,
      topVendors,
      topEntities,
      largestAwards,
    },
    siope: {
      code: text(siope.code, "siope.code"),
      label: text(siope.label, "siope.label"),
      entityType: text(siope.entityType, "siope.entityType"),
      byYear: siopeYears,
    },
    ia: assertIa(root.ia),
  };
}

export type VendorShare = VendorRow & { share: number };
export type ReferenceYear = ConventionYear & {
  vendors: VendorShare[];
  openSourceCents: number;
  proprietaryCents: number;
  microsoftCents: number;
};
export type LicenzeView = {
  referenceYear: ReferenceYear;
  partialYear: ConventionYear | null;
  conventionYears: ConventionYear[];
  mepaYears: MepaYear[];
  anacAttributedShare: number;
  cloudYears: (CloudYear & { namedShare: number })[];
  cloudServiceLabel: (id: string) => string;
  ia: IaSection & {
    productLabel: (id: string) => string;
    groupLabel: (id: string) => string;
    /** CIG candidati classificati fuori dal perimetro "solo IA" (misti, corsi, tetti, falsi positivi). */
    otherClassCigs: number;
  };
};

function labelOf(rows: { id: string; label: string }[], what: string): (id: string) => string {
  const map = new Map(rows.map((row) => [row.id, row.label]));
  return (id) => {
    const label = map.get(id);
    if (label === undefined) throw new Error(`Snapshot licenze software: ${what} senza etichetta ${id}`);
    return label;
  };
}

/**
 * L'anno di riferimento è l'ultimo anno completo: l'anno in corso è parziale
 * (ordini fino all'ultimo aggiornamento Consip) e non si confronta con gli altri.
 */
export function buildLicenzeView(snapshot: LicenzeSnapshot): LicenzeView {
  const complete = snapshot.consip.conventions.filter((year) => year.year < snapshot.partialYear).sort((a, b) => b.year - a.year);
  const latest = complete[0];
  if (!latest) throw new Error("Snapshot licenze software senza un anno completo.");
  const vendors = latest.byVendor.map((row) => ({ ...row, share: latest.cents > 0 ? row.cents / latest.cents : 0 }));
  const openSourceCents = latest.byVendor.filter((row) => row.openSource).reduce((sum, row) => sum + row.cents, 0);
  return {
    referenceYear: {
      ...latest,
      vendors,
      openSourceCents,
      proprietaryCents: latest.cents - openSourceCents,
      microsoftCents: latest.byVendor.find((row) => row.vendor === "Microsoft")?.cents ?? 0,
    },
    partialYear: snapshot.consip.conventions.find((year) => year.year === snapshot.partialYear) ?? null,
    conventionYears: [...snapshot.consip.conventions].sort((a, b) => a.year - b.year),
    mepaYears: [...snapshot.consip.mepa].sort((a, b) => a.year - b.year),
    anacAttributedShare: snapshot.anac.cents > 0 ? snapshot.anac.attributedCents / snapshot.anac.cents : 0,
    cloudYears: [...snapshot.consip.cloud]
      .sort((a, b) => a.year - b.year)
      .map((year) => ({
        ...year,
        namedShare: year.cents > 0 ? year.byVendor.filter((row) => row.vendor !== null).reduce((sum, row) => sum + row.cents, 0) / year.cents : 0,
      })),
    cloudServiceLabel: labelOf(snapshot.consip.cloudServices, "servizio cloud"),
    ia: {
      ...snapshot.ia,
      productLabel: labelOf(snapshot.ia.products, "prodotto IA"),
      groupLabel: labelOf(snapshot.ia.buyerGroups, "gruppo di acquirenti"),
      otherClassCigs: snapshot.ia.candidates - (snapshot.ia.byClass.find((row) => row.class === "ia")?.cigs ?? 0),
    },
  };
}

/** Verifica di un CIG sul portale ANAC: la pagina pubblica di dettaglio. */
export function anacCigUrl(cig: string): string {
  return `https://dati.anticorruzione.it/superset/dashboard/dettaglio_cig/?cig=${encodeURIComponent(cig)}`;
}
