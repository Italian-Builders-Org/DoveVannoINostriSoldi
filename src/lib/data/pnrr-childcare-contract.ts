export type PnrrChildcareLocation = {
  regionCode: string | null;
  region: string;
  provinceCode: string | null;
  province: string | null;
  municipalityCode: string | null;
  municipality: string | null;
  address: string | null;
  postalCode: string | null;
  shareBasisPoints: number | null;
};

export type PnrrChildcareTender = {
  cig: string | null;
  frameworkCig: string | null;
  userProcedureCode: string | null;
  internalProcedureCode: string | null;
  procedure: string | null;
  deliveryMode: string | null;
  contractType: string | null;
  subject: string | null;
  publishedAt: string | null;
  absenceReason: string | null;
  amountCents: number | null;
  awardAmountCents: number | null;
  awardedAt: string | null;
};

export type PnrrChildcareAwardee = {
  cig: string | null;
  userProcedureCode: string | null;
  internalProcedureCode: string | null;
  taxId: string | null;
  name: string | null;
  role: string | null;
  legalForm: string | null;
  atecoCode: string | null;
};

export type PnrrChildcareProject = {
  cup: string;
  localProjectCode: string | null;
  title: string;
  summary: string | null;
  classification: {
    nature: string | null;
    type: string | null;
    sector: string | null;
    subsector: string | null;
    category: string | null;
  };
  status: {
    cup: string | null;
    progress: string | null;
    phaseCode: string | null;
    phase: string | null;
    phaseStatus: string | null;
    validationOutcome: string | null;
    validatedAt: string | null;
  };
  funding: {
    pnrrCents: number | null;
    totalCents: number | null;
    netPublicCents: number | null;
    stateCents: number | null;
    municipalityCents: number | null;
    regionCents: number | null;
    privateCents: number | null;
    toBeFoundCents: number | null;
  };
  implementer: { name: string | null; taxCode: string | null };
  timeline: {
    plannedStart: string | null;
    actualStart: string | null;
    plannedEnd: string | null;
    actualEnd: string | null;
  };
  existingProject: string | null;
  locations: PnrrChildcareLocation[];
  tenders: PnrrChildcareTender[];
  awardees: PnrrChildcareAwardee[];
};

export type PnrrChildcareData = {
  schemaVersion: 1;
  dataset: "pnrr_asili";
  submeasure: { code: "M4C1I1.01.00"; label: string };
  referenceDate: string;
  projects: PnrrChildcareProject[];
};

export type PnrrChildcareMeta = {
  schemaVersion: 1;
  dataset: "pnrr_asili";
  generatedAt: string;
  observedAt: string;
  referenceDate: string;
  submeasure: { code: "M4C1I1.01.00"; label: string };
  coverage: {
    projectRows: number;
    uniqueProjects: number;
    locationRows: number;
    tenderRows: number;
    awardeeRows: number;
    projectsWithLocations: number;
    projectsWithTenders: number;
    projectsWithAwardees: number;
    municipalities: number;
    unmatchedAwardeeRows: number;
  };
  totals: {
    pnrrFundingCents: number;
    totalFundingCents: number;
    tenderAmountCents: number;
    awardAmountCents: number;
  };
  source: {
    owner: string;
    landingUrl: string;
    license: string;
    licenseUrl: string;
    attribution: string;
    assets: Record<string, { fileName: string; url: string; bytes: number; sha256: string }>;
  };
  methodology: {
    join: string;
    fundingWarning: string;
    territorialWarning: string;
    validationWarning: string;
  };
  integrity: {
    algorithm: "sha256";
    sourceLockSha256: string;
    dataArtifact: { bytes: number; sha256: string };
  };
};

const DAYS_IN_MONTH = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

type KeySchema = Readonly<{
  sorted: readonly string[];
  set: ReadonlySet<string>;
}>;

function makeKeySchema(sortedKeys: readonly string[]): KeySchema {
  return { sorted: sortedKeys, set: new Set(sortedKeys) };
}

// Alphabetical order matches canonical JSON emission so the fast key-check loop
// hits V8's EnumCache directly; non-canonical order falls back to Set verification.
const PROJECT_KEYS = makeKeySchema([
  "awardees", "classification", "cup", "existingProject", "funding", "implementer",
  "localProjectCode", "locations", "status", "summary", "tenders", "timeline", "title",
]);
const FUNDING_KEYS = makeKeySchema([
  "municipalityCents", "netPublicCents", "pnrrCents", "privateCents", "regionCents",
  "stateCents", "toBeFoundCents", "totalCents",
]);
const FUNDING_VALIDATION_ORDER = [
  "pnrrCents", "totalCents", "netPublicCents", "stateCents", "municipalityCents", "regionCents",
  "privateCents", "toBeFoundCents",
] as const;
const LOCATION_KEYS = makeKeySchema([
  "address", "municipality", "municipalityCode", "postalCode", "province", "provinceCode",
  "region", "regionCode", "shareBasisPoints",
]);
const TENDER_KEYS = makeKeySchema([
  "absenceReason", "amountCents", "awardAmountCents", "awardedAt", "cig", "contractType",
  "deliveryMode", "frameworkCig", "internalProcedureCode", "procedure", "publishedAt",
  "subject", "userProcedureCode",
]);
const AWARDEE_KEYS = makeKeySchema([
  "atecoCode", "cig", "internalProcedureCode", "legalForm", "name", "role", "taxId",
  "userProcedureCode",
]);
const CLASSIFICATION_KEYS = makeKeySchema(["category", "nature", "sector", "subsector", "type"]);
const CLASSIFICATION_VALIDATION_ORDER = ["nature", "type", "sector", "subsector", "category"] as const;
const STATUS_KEYS = makeKeySchema([
  "cup", "phase", "phaseCode", "phaseStatus", "progress", "validatedAt", "validationOutcome",
]);
const STATUS_TEXT_VALIDATION_ORDER = [
  "cup", "progress", "phaseCode", "phase", "phaseStatus", "validationOutcome",
] as const;
const IMPLEMENTER_KEYS = makeKeySchema(["name", "taxCode"]);
const TIMELINE_KEYS = makeKeySchema(["actualEnd", "actualStart", "plannedEnd", "plannedStart"]);
const TIMELINE_VALIDATION_ORDER = ["plannedStart", "actualStart", "plannedEnd", "actualEnd"] as const;
const DATA_KEYS = makeKeySchema(["dataset", "projects", "referenceDate", "schemaVersion", "submeasure"]);
const SUBMEASURE_KEYS = makeKeySchema(["code", "label"]);
const META_KEYS = makeKeySchema([
  "coverage", "dataset", "generatedAt", "integrity", "methodology", "observedAt",
  "referenceDate", "schemaVersion", "source", "submeasure", "totals",
]);
const COVERAGE_KEYS = makeKeySchema([
  "awardeeRows", "locationRows", "municipalities", "projectRows", "projectsWithAwardees",
  "projectsWithLocations", "projectsWithTenders", "tenderRows", "uniqueProjects",
  "unmatchedAwardeeRows",
]);
const COVERAGE_VALIDATION_ORDER = [
  "projectRows", "uniqueProjects", "locationRows", "tenderRows", "awardeeRows", "projectsWithLocations",
  "projectsWithTenders", "projectsWithAwardees", "municipalities", "unmatchedAwardeeRows",
] as const;
const TOTALS_KEYS = makeKeySchema(["awardAmountCents", "pnrrFundingCents", "tenderAmountCents", "totalFundingCents"]);
const TOTALS_VALIDATION_ORDER = ["pnrrFundingCents", "totalFundingCents", "tenderAmountCents", "awardAmountCents"] as const;
const SOURCE_KEYS = makeKeySchema(["assets", "attribution", "landingUrl", "license", "licenseUrl", "owner"]);
const ASSET_KEYS = makeKeySchema(["bytes", "fileName", "sha256", "url"]);
const METHODOLOGY_KEYS = makeKeySchema(["fundingWarning", "join", "territorialWarning", "validationWarning"]);
const METHODOLOGY_VALIDATION_ORDER = ["join", "fundingWarning", "territorialWarning", "validationWarning"] as const;
const INTEGRITY_KEYS = makeKeySchema(["algorithm", "dataArtifact", "sourceLockSha256"]);
const ARTIFACT_KEYS = makeKeySchema(["bytes", "sha256"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function object(value: unknown, field: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error(`${field}: oggetto atteso`);
  }
  return value;
}

function hasExactKeys(value: Record<string, unknown>, schema: KeySchema): boolean {
  const keys = Object.keys(value);
  const sorted = schema.sorted;
  const len = sorted.length;
  if (keys.length !== len) return false;
  for (let i = 0; i < len; i += 1) {
    if (keys[i] !== sorted[i]) {
      const set = schema.set;
      for (let j = 0; j < len; j += 1) {
        if (!set.has(keys[j])) return false;
      }
      return true;
    }
  }
  return true;
}

function exactKeys(value: Record<string, unknown>, schema: KeySchema, field: string): void {
  if (!hasExactKeys(value, schema)) {
    throw new Error(`${field}: chiavi non conformi`);
  }
}

function isNonEmptyText(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length === 0) return false;
  const c0 = value.charCodeAt(0);
  if (c0 > 32 && c0 < 127) return true;
  return value.trim().length > 0;
}

function text(value: unknown, field: string): string {
  if (!isNonEmptyText(value)) throw new Error(`${field}: testo atteso`);
  return value;
}

function isSafeNonNegativeInt(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function safeInteger(value: unknown, field: string): number {
  if (!isSafeNonNegativeInt(value)) {
    throw new Error(`${field}: intero sicuro non negativo atteso`);
  }
  return value;
}

function positiveInteger(value: unknown, field: string): number {
  const result = safeInteger(value, field);
  if (result === 0) throw new Error(`${field}: intero positivo atteso`);
  return result;
}

function isUpperAlnumLen(value: string, expectedLen: number): boolean {
  if (value.length !== expectedLen) return false;
  for (let i = 0; i < expectedLen; i += 1) {
    const c = value.charCodeAt(i);
    if (!((c >= 65 && c <= 90) || (c >= 48 && c <= 57))) return false;
  }
  return true;
}

function officialUrl(value: unknown, field: string): string {
  const result = text(value, field);
  let url: URL;
  try {
    url = new URL(result);
  } catch {
    throw new Error(`${field}: URL non valido`);
  }
  if (url.protocol !== "https:" || url.hostname !== "www.italiadomani.gov.it") {
    throw new Error(`${field}: URL ufficiale ItaliaDomani atteso`);
  }
  return result;
}

// 0 = valid, 1 = non-text/empty, 2 = bad ISO shape, 3 = invalid calendar day
function checkIsoDateCode(value: unknown): 0 | 1 | 2 | 3 {
  if (!isNonEmptyText(value)) return 1;
  if (value.length !== 10 || value.charCodeAt(4) !== 45 || value.charCodeAt(7) !== 45) return 2;
  const y0 = value.charCodeAt(0) - 48;
  const y1 = value.charCodeAt(1) - 48;
  const y2 = value.charCodeAt(2) - 48;
  const y3 = value.charCodeAt(3) - 48;
  const m0 = value.charCodeAt(5) - 48;
  const m1 = value.charCodeAt(6) - 48;
  const d0 = value.charCodeAt(8) - 48;
  const d1 = value.charCodeAt(9) - 48;
  if (
    (y0 | y1 | y2 | y3 | m0 | m1 | d0 | d1) < 0 ||
    y0 > 9 || y1 > 9 || y2 > 9 || y3 > 9 ||
    m0 > 9 || m1 > 9 || d0 > 9 || d1 > 9
  ) {
    return 2;
  }
  const year = y0 * 1000 + y1 * 100 + y2 * 10 + y3;
  const month = m0 * 10 + m1;
  const day = d0 * 10 + d1;
  if (month < 1 || month > 12) return 3;
  let maxDay: number = DAYS_IN_MONTH[month];
  if (month === 2 && year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) {
    maxDay = 29;
  }
  if (day < 1 || day > maxDay) return 3;
  return 0;
}

function throwIsoDateError(code: 1 | 2 | 3, field: string): never {
  if (code === 1) throw new Error(`${field}: testo atteso`);
  if (code === 2) throw new Error(`${field}: data ISO attesa`);
  throw new Error(`${field}: data ISO non valida`);
}

function isoDate(value: unknown, field: string): string {
  const code = checkIsoDateCode(value);
  if (code !== 0) throwIsoDateError(code, field);
  return value as string;
}

function utcTimestamp(value: unknown, field: string): string {
  const result = text(value, field);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(result)) {
    throw new Error(`${field}: timestamp UTC atteso`);
  }
  const parsed = new Date(result);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().replace(".000Z", "Z") !== result) {
    throw new Error(`${field}: timestamp UTC non valido`);
  }
  return result;
}

function array(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${field}: elenco atteso`);
  return value;
}

function assertProject(value: unknown, index: number): PnrrChildcareProject {
  if (!isRecord(value)) throw new Error(`snapshot.projects[${index}]: oggetto atteso`);
  if (!hasExactKeys(value, PROJECT_KEYS)) throw new Error(`snapshot.projects[${index}]: chiavi non conformi`);

  const cup = value.cup;
  if (!isNonEmptyText(cup)) throw new Error(`snapshot.projects[${index}].cup: testo atteso`);
  if (!isUpperAlnumLen(cup, 15)) throw new Error(`snapshot.projects[${index}].cup non valido`);

  const funding = value.funding;
  if (!isRecord(funding)) throw new Error(`snapshot.projects[${index}].funding: oggetto atteso`);
  if (!hasExactKeys(funding, FUNDING_KEYS)) throw new Error(`snapshot.projects[${index}].funding: chiavi non conformi`);
  for (let i = 0; i < FUNDING_VALIDATION_ORDER.length; i += 1) {
    const key = FUNDING_VALIDATION_ORDER[i];
    const amount = funding[key];
    if (amount !== null && !isSafeNonNegativeInt(amount)) {
      throw new Error(`snapshot.projects[${index}].funding.${key}: intero sicuro non negativo atteso`);
    }
  }

  const locations = value.locations;
  if (!Array.isArray(locations)) throw new Error(`snapshot.projects[${index}].locations: elenco atteso`);
  const tenders = value.tenders;
  if (!Array.isArray(tenders)) throw new Error(`snapshot.projects[${index}].tenders: elenco atteso`);
  const awardees = value.awardees;
  if (!Array.isArray(awardees)) throw new Error(`snapshot.projects[${index}].awardees: elenco atteso`);

  for (let li = 0; li < locations.length; li += 1) {
    const loc = locations[li];
    if (!isRecord(loc)) throw new Error(`snapshot.projects[${index}].locations[${li}]: oggetto atteso`);
    if (!hasExactKeys(loc, LOCATION_KEYS)) throw new Error(`snapshot.projects[${index}].locations[${li}]: chiavi non conformi`);
    if (loc.regionCode !== null && !isNonEmptyText(loc.regionCode)) throw new Error(`snapshot.projects[${index}].locations[${li}].regionCode: testo atteso`);
    if (!isNonEmptyText(loc.region)) throw new Error(`snapshot.projects[${index}].locations[${li}].region: testo atteso`);
    if (loc.provinceCode !== null && !isNonEmptyText(loc.provinceCode)) throw new Error(`snapshot.projects[${index}].locations[${li}].provinceCode: testo atteso`);
    if (loc.province !== null && !isNonEmptyText(loc.province)) throw new Error(`snapshot.projects[${index}].locations[${li}].province: testo atteso`);
    if (loc.municipalityCode !== null && !isNonEmptyText(loc.municipalityCode)) throw new Error(`snapshot.projects[${index}].locations[${li}].municipalityCode: testo atteso`);
    if (loc.municipality !== null && !isNonEmptyText(loc.municipality)) throw new Error(`snapshot.projects[${index}].locations[${li}].municipality: testo atteso`);
    if (loc.address !== null && !isNonEmptyText(loc.address)) throw new Error(`snapshot.projects[${index}].locations[${li}].address: testo atteso`);
    if (loc.postalCode !== null && !isNonEmptyText(loc.postalCode)) throw new Error(`snapshot.projects[${index}].locations[${li}].postalCode: testo atteso`);
    if (loc.shareBasisPoints !== null) {
      if (!isSafeNonNegativeInt(loc.shareBasisPoints)) {
        throw new Error(`snapshot.projects[${index}].locations[${li}].shareBasisPoints: intero sicuro non negativo atteso`);
      }
      if (loc.shareBasisPoints > 10_000) {
        throw new Error(`snapshot.projects[${index}].locations[${li}].shareBasisPoints fuori intervallo`);
      }
    }
  }

  for (let ti = 0; ti < tenders.length; ti += 1) {
    const tender = tenders[ti];
    if (!isRecord(tender)) throw new Error(`snapshot.projects[${index}].tenders[${ti}]: oggetto atteso`);
    if (!hasExactKeys(tender, TENDER_KEYS)) throw new Error(`snapshot.projects[${index}].tenders[${ti}]: chiavi non conformi`);
    if (tender.cig !== null) {
      if (!isNonEmptyText(tender.cig)) throw new Error(`snapshot.projects[${index}].tenders[${ti}].cig: testo atteso`);
      if (!isUpperAlnumLen(tender.cig, 10)) throw new Error(`snapshot.projects[${index}].tenders[${ti}].cig non valido`);
    }
    if (tender.frameworkCig !== null) {
      if (!isNonEmptyText(tender.frameworkCig)) throw new Error(`snapshot.projects[${index}].tenders[${ti}].frameworkCig: testo atteso`);
      if (!isUpperAlnumLen(tender.frameworkCig, 10)) throw new Error(`snapshot.projects[${index}].tenders[${ti}].frameworkCig non valido`);
    }
    if (tender.userProcedureCode !== null && !isNonEmptyText(tender.userProcedureCode)) throw new Error(`snapshot.projects[${index}].tenders[${ti}].userProcedureCode: testo atteso`);
    if (tender.internalProcedureCode !== null && !isNonEmptyText(tender.internalProcedureCode)) throw new Error(`snapshot.projects[${index}].tenders[${ti}].internalProcedureCode: testo atteso`);
    if (tender.procedure !== null && !isNonEmptyText(tender.procedure)) throw new Error(`snapshot.projects[${index}].tenders[${ti}].procedure: testo atteso`);
    if (tender.deliveryMode !== null && !isNonEmptyText(tender.deliveryMode)) throw new Error(`snapshot.projects[${index}].tenders[${ti}].deliveryMode: testo atteso`);
    if (tender.contractType !== null && !isNonEmptyText(tender.contractType)) throw new Error(`snapshot.projects[${index}].tenders[${ti}].contractType: testo atteso`);
    if (tender.subject !== null && !isNonEmptyText(tender.subject)) throw new Error(`snapshot.projects[${index}].tenders[${ti}].subject: testo atteso`);
    if (tender.absenceReason !== null && !isNonEmptyText(tender.absenceReason)) throw new Error(`snapshot.projects[${index}].tenders[${ti}].absenceReason: testo atteso`);
    if (tender.amountCents !== null && !isSafeNonNegativeInt(tender.amountCents)) throw new Error(`snapshot.projects[${index}].tenders[${ti}].amountCents: intero sicuro non negativo atteso`);
    if (tender.awardAmountCents !== null && !isSafeNonNegativeInt(tender.awardAmountCents)) throw new Error(`snapshot.projects[${index}].tenders[${ti}].awardAmountCents: intero sicuro non negativo atteso`);
    if (tender.publishedAt !== null) {
      const code = checkIsoDateCode(tender.publishedAt);
      if (code !== 0) throwIsoDateError(code, `snapshot.projects[${index}].tenders[${ti}].publishedAt`);
    }
    if (tender.awardedAt !== null) {
      const code = checkIsoDateCode(tender.awardedAt);
      if (code !== 0) throwIsoDateError(code, `snapshot.projects[${index}].tenders[${ti}].awardedAt`);
    }
  }

  for (let ai = 0; ai < awardees.length; ai += 1) {
    const awardee = awardees[ai];
    if (!isRecord(awardee)) throw new Error(`snapshot.projects[${index}].awardees[${ai}]: oggetto atteso`);
    if (!hasExactKeys(awardee, AWARDEE_KEYS)) throw new Error(`snapshot.projects[${index}].awardees[${ai}]: chiavi non conformi`);
    if (awardee.cig !== null) {
      if (!isNonEmptyText(awardee.cig)) throw new Error(`snapshot.projects[${index}].awardees[${ai}].cig: testo atteso`);
      if (!isUpperAlnumLen(awardee.cig, 10)) throw new Error(`snapshot.projects[${index}].awardees[${ai}].cig non valido`);
    }
    if (awardee.userProcedureCode !== null && !isNonEmptyText(awardee.userProcedureCode)) throw new Error(`snapshot.projects[${index}].awardees[${ai}].userProcedureCode: testo atteso`);
    if (awardee.internalProcedureCode !== null && !isNonEmptyText(awardee.internalProcedureCode)) throw new Error(`snapshot.projects[${index}].awardees[${ai}].internalProcedureCode: testo atteso`);
    if (awardee.taxId !== null && !isNonEmptyText(awardee.taxId)) throw new Error(`snapshot.projects[${index}].awardees[${ai}].taxId: testo atteso`);
    if (awardee.name !== null && !isNonEmptyText(awardee.name)) throw new Error(`snapshot.projects[${index}].awardees[${ai}].name: testo atteso`);
    if (awardee.role !== null && !isNonEmptyText(awardee.role)) throw new Error(`snapshot.projects[${index}].awardees[${ai}].role: testo atteso`);
    if (awardee.legalForm !== null && !isNonEmptyText(awardee.legalForm)) throw new Error(`snapshot.projects[${index}].awardees[${ai}].legalForm: testo atteso`);
    if (awardee.atecoCode !== null && !isNonEmptyText(awardee.atecoCode)) throw new Error(`snapshot.projects[${index}].awardees[${ai}].atecoCode: testo atteso`);
  }

  if (!isNonEmptyText(value.title)) throw new Error(`snapshot.projects[${index}].title: testo atteso`);

  const classification = value.classification;
  if (!isRecord(classification)) throw new Error(`snapshot.projects[${index}].classification: oggetto atteso`);
  if (!hasExactKeys(classification, CLASSIFICATION_KEYS)) throw new Error(`snapshot.projects[${index}].classification: chiavi non conformi`);
  for (let i = 0; i < CLASSIFICATION_VALIDATION_ORDER.length; i += 1) {
    const key = CLASSIFICATION_VALIDATION_ORDER[i];
    if (classification[key] !== null && !isNonEmptyText(classification[key])) {
      throw new Error(`snapshot.projects[${index}].classification.${key}: testo atteso`);
    }
  }

  const status = value.status;
  if (!isRecord(status)) throw new Error(`snapshot.projects[${index}].status: oggetto atteso`);
  if (!hasExactKeys(status, STATUS_KEYS)) throw new Error(`snapshot.projects[${index}].status: chiavi non conformi`);
  for (let i = 0; i < STATUS_TEXT_VALIDATION_ORDER.length; i += 1) {
    const key = STATUS_TEXT_VALIDATION_ORDER[i];
    if (status[key] !== null && !isNonEmptyText(status[key])) {
      throw new Error(`snapshot.projects[${index}].status.${key}: testo atteso`);
    }
  }
  if (status.validatedAt !== null) {
    const code = checkIsoDateCode(status.validatedAt);
    if (code !== 0) throwIsoDateError(code, `snapshot.projects[${index}].status.validatedAt`);
  }

  const implementer = value.implementer;
  if (!isRecord(implementer)) throw new Error(`snapshot.projects[${index}].implementer: oggetto atteso`);
  if (!hasExactKeys(implementer, IMPLEMENTER_KEYS)) throw new Error(`snapshot.projects[${index}].implementer: chiavi non conformi`);
  if (implementer.name !== null && !isNonEmptyText(implementer.name)) throw new Error(`snapshot.projects[${index}].implementer.name: testo atteso`);
  if (implementer.taxCode !== null && !isNonEmptyText(implementer.taxCode)) throw new Error(`snapshot.projects[${index}].implementer.taxCode: testo atteso`);

  const timeline = value.timeline;
  if (!isRecord(timeline)) throw new Error(`snapshot.projects[${index}].timeline: oggetto atteso`);
  if (!hasExactKeys(timeline, TIMELINE_KEYS)) throw new Error(`snapshot.projects[${index}].timeline: chiavi non conformi`);
  for (let i = 0; i < TIMELINE_VALIDATION_ORDER.length; i += 1) {
    const key = TIMELINE_VALIDATION_ORDER[i];
    if (timeline[key] !== null) {
      const code = checkIsoDateCode(timeline[key]);
      if (code !== 0) throwIsoDateError(code, `snapshot.projects[${index}].timeline.${key}`);
    }
  }

  if (value.summary !== null && !isNonEmptyText(value.summary)) throw new Error(`snapshot.projects[${index}].summary: testo atteso`);
  if (value.localProjectCode !== null && !isNonEmptyText(value.localProjectCode)) throw new Error(`snapshot.projects[${index}].localProjectCode: testo atteso`);
  if (value.existingProject !== null && !isNonEmptyText(value.existingProject)) throw new Error(`snapshot.projects[${index}].existingProject: testo atteso`);
  return value as unknown as PnrrChildcareProject;
}

export function assertPnrrChildcareData(value: unknown): PnrrChildcareData {
  const record = object(value, "snapshot");
  exactKeys(record, DATA_KEYS, "snapshot");
  if (record.schemaVersion !== 1 || record.dataset !== "pnrr_asili") {
    throw new Error("snapshot PNRR asili: schema o dataset inatteso");
  }
  const submeasure = object(record.submeasure, "snapshot.submeasure");
  exactKeys(submeasure, SUBMEASURE_KEYS, "snapshot.submeasure");
  if (submeasure.code !== "M4C1I1.01.00") throw new Error("snapshot.submeasure.code inatteso");
  const rawProjects = array(record.projects, "snapshot.projects");
  const count = rawProjects.length;
  const projects = new Array<PnrrChildcareProject>(count);
  const cups = new Set<string>();
  for (let i = 0; i < count; i += 1) {
    const project = assertProject(rawProjects[i], i);
    projects[i] = project;
    cups.add(project.cup);
  }
  if (cups.size !== count) throw new Error("snapshot.projects: CUP duplicati");
  const referenceDate = isoDate(record.referenceDate, "snapshot.referenceDate");
  return {
    schemaVersion: 1,
    dataset: "pnrr_asili",
    submeasure: { code: "M4C1I1.01.00", label: text(submeasure.label, "snapshot.submeasure.label") },
    referenceDate,
    projects,
  };
}

export function assertPnrrChildcareMeta(value: unknown): PnrrChildcareMeta {
  const record = object(value, "meta");
  exactKeys(record, META_KEYS, "meta");
  if (record.schemaVersion !== 1 || record.dataset !== "pnrr_asili") {
    throw new Error("meta PNRR asili: schema o dataset inatteso");
  }
  const submeasure = object(record.submeasure, "meta.submeasure");
  exactKeys(submeasure, SUBMEASURE_KEYS, "meta.submeasure");
  if (submeasure.code !== "M4C1I1.01.00") throw new Error("meta.submeasure.code inatteso");
  text(submeasure.label, "meta.submeasure.label");
  utcTimestamp(record.generatedAt, "meta.generatedAt");
  utcTimestamp(record.observedAt, "meta.observedAt");
  isoDate(record.referenceDate, "meta.referenceDate");
  if (record.generatedAt !== record.observedAt) throw new Error("meta: observedAt e generatedAt diversi");
  const coverage = object(record.coverage, "meta.coverage");
  const totals = object(record.totals, "meta.totals");
  exactKeys(coverage, COVERAGE_KEYS, "meta.coverage");
  exactKeys(totals, TOTALS_KEYS, "meta.totals");
  for (let i = 0; i < COVERAGE_VALIDATION_ORDER.length; i += 1) {
    const key = COVERAGE_VALIDATION_ORDER[i];
    safeInteger(coverage[key], `meta.coverage.${key}`);
  }
  for (let i = 0; i < TOTALS_VALIDATION_ORDER.length; i += 1) {
    const key = TOTALS_VALIDATION_ORDER[i];
    safeInteger(totals[key], `meta.totals.${key}`);
  }
  const uniqueProjects = safeInteger(coverage.uniqueProjects, "meta.coverage.uniqueProjects");
  const projectsWithLocations = safeInteger(coverage.projectsWithLocations, "meta.coverage.projectsWithLocations");
  const projectsWithTenders = safeInteger(coverage.projectsWithTenders, "meta.coverage.projectsWithTenders");
  const projectsWithAwardees = safeInteger(coverage.projectsWithAwardees, "meta.coverage.projectsWithAwardees");
  if (projectsWithLocations > uniqueProjects || projectsWithTenders > uniqueProjects || projectsWithAwardees > uniqueProjects) {
    throw new Error("meta.coverage: progetti con record oltre i progetti unici");
  }
  const source = object(record.source, "meta.source");
  exactKeys(source, SOURCE_KEYS, "meta.source");
  text(source.owner, "meta.source.owner");
  if (source.license !== "CC BY 4.0") throw new Error("meta.source.license inattesa");
  officialUrl(source.landingUrl, "meta.source.landingUrl");
  if (source.licenseUrl !== "https://creativecommons.org/licenses/by/4.0/") throw new Error("meta.source.licenseUrl inatteso");
  text(source.attribution, "meta.source.attribution");
  const assets = object(source.assets, "meta.source.assets");
  const expectedAssets = new Set(["projects", "locations", "tenders", "awardees"]);
  const expectedFileNames: Record<string, string> = {
    projects: "PNRR_Progetti.csv",
    locations: "PNRR_Localizzazione.csv",
    tenders: "PNRR_Gare.csv",
    awardees: "PNRR_Aggiudicatari_Gare.csv",
  };
  if (Object.keys(assets).length !== expectedAssets.size || Object.keys(assets).some((key) => !expectedAssets.has(key))) {
    throw new Error("meta.source.assets: elenco inatteso");
  }
  for (const [key, item] of Object.entries(assets)) {
    const asset = object(item, `meta.source.assets.${key}`);
    exactKeys(asset, ASSET_KEYS, `meta.source.assets.${key}`);
    if (text(asset.fileName, `meta.source.assets.${key}.fileName`) !== expectedFileNames[key]) {
      throw new Error(`meta.source.assets.${key}.fileName inatteso`);
    }
    officialUrl(asset.url, `meta.source.assets.${key}.url`);
    positiveInteger(asset.bytes, `meta.source.assets.${key}.bytes`);
    if (!/^[a-f0-9]{64}$/.test(text(asset.sha256, `meta.source.assets.${key}.sha256`))) throw new Error(`meta.source.assets.${key}.sha256 non valido`);
  }
  const methodology = object(record.methodology, "meta.methodology");
  exactKeys(methodology, METHODOLOGY_KEYS, "meta.methodology");
  for (let i = 0; i < METHODOLOGY_VALIDATION_ORDER.length; i += 1) {
    const key = METHODOLOGY_VALIDATION_ORDER[i];
    text(methodology[key], `meta.methodology.${key}`);
  }
  const integrity = object(record.integrity, "meta.integrity");
  exactKeys(integrity, INTEGRITY_KEYS, "meta.integrity");
  if (integrity.algorithm !== "sha256") throw new Error("meta.integrity.algorithm inatteso");
  if (!/^[a-f0-9]{64}$/.test(text(integrity.sourceLockSha256, "meta.integrity.sourceLockSha256"))) throw new Error("meta.integrity.sourceLockSha256 non valido");
  const artifact = object(integrity.dataArtifact, "meta.integrity.dataArtifact");
  exactKeys(artifact, ARTIFACT_KEYS, "meta.integrity.dataArtifact");
  positiveInteger(artifact.bytes, "meta.integrity.dataArtifact.bytes");
  if (!/^[a-f0-9]{64}$/.test(text(artifact.sha256, "meta.integrity.dataArtifact.sha256"))) throw new Error("meta.integrity.dataArtifact.sha256 non valido");
  return value as PnrrChildcareMeta;
}

// Length-prefixed injective triple key: collision-free for arbitrary strings and nulls without JSON.stringify.
function tripleKey(a: string | null, b: string | null, c: string | null): string {
  return `${a === null ? "-" : `${a.length}:${a}`}|${b === null ? "-" : `${b.length}:${b}`}|${c === null ? "-" : `${c.length}:${c}`}`;
}

export function assertPnrrChildcareReconciliation(
  data: PnrrChildcareData,
  meta: PnrrChildcareMeta,
): void {
  if (
    data.referenceDate !== meta.referenceDate ||
    data.submeasure.code !== meta.submeasure.code ||
    data.submeasure.label !== meta.submeasure.label
  ) {
    throw new Error("Snapshot PNRR asili: periodo o submisura non riconciliati");
  }
  const projects = data.projects;
  const projectRows = projects.length;
  const cups = new Set<string>();
  const municipalitiesSet = new Set<string>();
  let locationRows = 0;
  let tenderRows = 0;
  let awardeeRows = 0;
  let projectsWithLocations = 0;
  let projectsWithTenders = 0;
  let projectsWithAwardees = 0;
  let unmatchedAwardeeRows = 0;
  let pnrrFundingCents = 0;
  let totalFundingCents = 0;
  let tenderAmountCents = 0;
  let awardAmountCents = 0;

  for (let i = 0; i < projectRows; i += 1) {
    const project = projects[i];
    cups.add(project.cup);
    if (project.funding.pnrrCents !== null) pnrrFundingCents += project.funding.pnrrCents;
    if (project.funding.totalCents !== null) totalFundingCents += project.funding.totalCents;

    const locations = project.locations;
    const locLen = locations.length;
    if (locLen > 0) {
      projectsWithLocations += 1;
      locationRows += locLen;
      for (let li = 0; li < locLen; li += 1) {
        const loc = locations[li];
        municipalitiesSet.add(tripleKey(loc.regionCode, loc.provinceCode, loc.municipalityCode));
      }
    }

    const tenders = project.tenders;
    const tenLen = tenders.length;
    if (tenLen > 0) {
      projectsWithTenders += 1;
      tenderRows += tenLen;
      for (let ti = 0; ti < tenLen; ti += 1) {
        const tender = tenders[ti];
        if (tender.amountCents !== null) tenderAmountCents += tender.amountCents;
        if (tender.awardAmountCents !== null) awardAmountCents += tender.awardAmountCents;
      }
    }

    const awardees = project.awardees;
    const awLen = awardees.length;
    if (awLen > 0) {
      projectsWithAwardees += 1;
      awardeeRows += awLen;
      if (tenLen === 0) {
        unmatchedAwardeeRows += awLen;
      } else if (tenLen <= 64) {
        for (let ai = 0; ai < awLen; ai += 1) {
          const aw = awardees[ai];
          const awCig = aw.cig;
          const awInt = aw.internalProcedureCode;
          const awUser = aw.userProcedureCode;
          if (awCig === null && awInt === null && awUser === null) {
            unmatchedAwardeeRows += 1;
            continue;
          }
          let matched = false;
          for (let ti = 0; ti < tenLen; ti += 1) {
            const t = tenders[ti];
            if (
              t.cig === awCig &&
              t.internalProcedureCode === awInt &&
              t.userProcedureCode === awUser
            ) {
              matched = true;
              break;
            }
          }
          if (!matched) unmatchedAwardeeRows += 1;
        }
      } else {
        const tenderKeys = new Set<string>();
        for (let ti = 0; ti < tenLen; ti += 1) {
          const t = tenders[ti];
          tenderKeys.add(tripleKey(t.cig, t.internalProcedureCode, t.userProcedureCode));
        }
        for (let ai = 0; ai < awLen; ai += 1) {
          const aw = awardees[ai];
          if (
            (aw.cig === null && aw.internalProcedureCode === null && aw.userProcedureCode === null) ||
            !tenderKeys.has(tripleKey(aw.cig, aw.internalProcedureCode, aw.userProcedureCode))
          ) {
            unmatchedAwardeeRows += 1;
          }
        }
      }
    }
  }

  const coverage: PnrrChildcareMeta["coverage"] = {
    projectRows,
    uniqueProjects: cups.size,
    locationRows,
    tenderRows,
    awardeeRows,
    projectsWithLocations,
    projectsWithTenders,
    projectsWithAwardees,
    municipalities: municipalitiesSet.size,
    unmatchedAwardeeRows,
  };
  for (let i = 0; i < COVERAGE_VALIDATION_ORDER.length; i += 1) {
    const key = COVERAGE_VALIDATION_ORDER[i];
    if (meta.coverage[key] !== coverage[key]) {
      throw new Error(`Snapshot PNRR asili: coverage.${key} non riconciliata`);
    }
  }
  const totals: PnrrChildcareMeta["totals"] = {
    pnrrFundingCents,
    totalFundingCents,
    tenderAmountCents,
    awardAmountCents,
  };
  for (let i = 0; i < TOTALS_VALIDATION_ORDER.length; i += 1) {
    const key = TOTALS_VALIDATION_ORDER[i];
    if (meta.totals[key] !== totals[key]) {
      throw new Error(`Snapshot PNRR asili: totals.${key} non riconciliato`);
    }
  }
}
