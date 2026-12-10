/** Shared structural types for ETL source-lock JSON specs read at runtime. */

export interface IstatBesIndicatorSpec {
  code: string;
  label?: string;
  description: string;
  source?: string;
  sourceLabel?: string;
  unit: string;
  unitLabel: string;
  sexes: string[];
  period: { from: number; to: number };
  observations: number;
  flagged?: number;
  coverage: Record<string, number>;
  summableAcrossTerritories?: boolean;
}

export interface IstatBesTerritorySpec {
  code: string;
  label: string;
  kind: string;
  depth: number;
  parent: string | null;
}

export interface IstatBesSourceAssetSpec {
  bytes: number;
  sha256: string;
  url?: string;
  [key: string]: unknown;
}

export interface IstatBesSourceSpec {
  owner: string;
  landingUrl: string;
  dataflowId: string;
  dataflowVersion: string;
  dataStructure: string;
  dataflowLastUpdate?: string;
  licenseId: string;
  licenseNote: string;
  reuseTermsEvidence?: string[];
  publicationDate: string;
  acquisitionDate: string;
  checkedAt: string;
  assets: Record<string, IstatBesSourceAssetSpec>;
  [key: string]: unknown;
}

export interface IstatBesIntegritySpec {
  sourceLockSha256: string;
  dataArtifact: {
    path?: string;
    bytes: number;
    sha256: string;
  };
  [key: string]: unknown;
}

export interface IstatBesSemanticsSpec {
  soldi?: Record<string, unknown>;
  periodo: {
    referencePeriod: string;
    note: string;
    [key: string]: unknown;
  };
  provenance: {
    publicationEdition?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface IstatBesSourceLock {
  schemaVersion: number;
  datasetId: string;
  domain: { code: string; label: string; edition?: string; [key: string]: unknown };
  period: { from: number; to: number };
  periodNote: string;
  source: IstatBesSourceSpec;
  semantics: IstatBesSemanticsSpec;
  headers: unknown;
  fixedDimensions: unknown;
  attributes: unknown;
  indicators: IstatBesIndicatorSpec[];
  territories: IstatBesTerritorySpec[];
  flags: unknown;
  caveats: string[];
  reconciliation: unknown;
  observations: number;
  nullCells: Array<Array<string | number>>;
  integrity: IstatBesIntegritySpec;
}

export interface IstatPovertaSogliaSourceLock {
  schemaVersion: number;
  datasetId: string;
  domain: Record<string, unknown>;
  period: { from: number; to: number };
  periodNote: string;
  source: {
    owner: string;
    landingUrl: string;
    dataflowId: string;
    dataflowVersion: string;
    dataflowLabel: string;
    dataStructure: string;
    dataflowLastUpdate: string;
    licenseId: string;
    licenseNote: string;
    reuseTermsEvidence: string[];
    acquisitionDate: string;
    checkedAt: string;
    assets: { csv: IstatBesSourceAssetSpec; [key: string]: IstatBesSourceAssetSpec };
    [key: string]: unknown;
  };
  semantics: {
    soldi: { present: boolean; [key: string]: unknown };
    periodo: { note: string; [key: string]: unknown };
    [key: string]: unknown;
  };
  indicators: Array<{
    code: string;
    description: string;
    unit: string;
    unitLabel: string;
    measure: string;
    measureLabel: string;
    period: { from: number; to: number };
    observations: number;
    coverage: Record<string, number>;
  }>;
  territories: Array<{
    code: string;
    label: string;
    kind: string;
    parent: string | null;
    parentOutsideDataset?: boolean;
  }>;
  householdTypologies: Array<{ code: string; label: string; [key: string]: unknown }>;
  municipalitySizes: Array<{ code: string; label: string; [key: string]: unknown }>;
  flags: unknown;
  caveats: string[];
  reconciliation: unknown;
  observations: number;
  nullCells: Array<Array<string | number>>;
  integrity: IstatBesIntegritySpec;
}

export interface MefIrpefDettaglioSourceLock {
  schemaVersion: number;
  datasetId: string;
  period: { from: number; to: number };
  periodBasis: string;
  taxPeriod: { from: number; to: number };
  source: {
    owner: string;
    landingUrl: string;
    licenseId: string;
    licenseNote: string;
    encoding: string;
    delimiter: string;
    thousandsSeparator: string;
    numberNote: string;
    acquisition: { acquiredAt: string; checkedAt: string; note: string };
    missingFiles: Record<string, string>;
    emptyReleases: Record<string, string>;
    catalogReceipt: Record<string, unknown>;
  };
  instruments: Record<string, unknown>;
  expected: {
    tables: Record<string, { url: string; bytes: number; sha256: string; [key: string]: unknown }>;
    [key: string]: unknown;
  };
  integrity: {
    lockSha256: string;
    dataArtifact: { path: string; bytes: number; sha256: string };
  };
}

export interface MefIvaSourceLock {
  schemaVersion: number;
  datasetId: string;
  period: { from: number; to: number };
  taxPeriod: { from: number; to: number };
  source: {
    owner: string;
    landingUrl: string;
    licenseId: string;
    licenseUrl: string;
    acquiredAt: string;
    checkedAt: string;
    encoding: string;
    delimiter: string;
    [key: string]: unknown;
  };
  tables: Array<{
    id: string;
    declarationYear: number;
    taxYear: number;
    breakdown: string;
    publicationDate: string;
    classificationEdition: string;
    sourceUrl: string;
    measures: unknown;
    receipts: unknown;
    dictionary: Array<{ id: string; sourceCode: string; label: string; kind: string }>;
  }>;
  integrity: { lockSha256: string };
  dataCanonicalSha256: string;
}
