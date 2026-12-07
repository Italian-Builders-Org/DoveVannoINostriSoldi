import "server-only";

import { IntegratedQueryError, selectAllIntegratedDatasetRows } from "@/lib/integrated-public-view";

export const FULL_DATASET_PAGE_SIZE = 25;

export function loadAllIntegratedDatasetRows(datasetId: string, q: unknown) {
  return selectAllIntegratedDatasetRows(datasetId, q);
}

export function pageOffsetFromCursor(cursor: unknown): number {
  if (cursor === undefined || cursor === null || cursor === "") return 0;
  if (typeof cursor !== "string" || !/^\d+$/.test(cursor)) {
    throw new IntegratedQueryError("Cursor di paginazione non valido.");
  }
  const offset = Number.parseInt(cursor, 10);
  if (offset < 0) throw new IntegratedQueryError("Cursor di paginazione non valido.");
  return offset;
}

export function paginateFilteredRows<T>(
  items: readonly T[],
  offset: number,
  pageSize = FULL_DATASET_PAGE_SIZE,
) {
  const page = items.slice(offset, offset + pageSize);
  const nextOffset = offset + page.length;
  const exhausted = nextOffset >= items.length;
  return {
    page,
    matchedRows: items.length,
    limit: pageSize,
    offset,
    pagination: {
      returned: page.length,
      scannedRows: items.length,
      scanStartSourceRow: null,
      scanEndSourceRow: null,
      nextCursor: exhausted ? null : String(nextOffset),
      exhausted,
    },
  };
}
