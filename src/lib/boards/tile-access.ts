import type { BoardDocument, BoardTileFilters } from "@/lib/data/boards-document";

function primitiveFilterEntries(filters: BoardTileFilters): readonly [string, string | number | boolean | null][] {
  return Object.entries(filters).filter((entry): entry is [string, string | number | boolean | null] => {
    const value = entry[1];
    return value === null || ["string", "number", "boolean"].includes(typeof value);
  });
}

function sameFilters(left: BoardTileFilters, right: BoardTileFilters): boolean {
  const leftEntries = primitiveFilterEntries(left);
  const rightEntries = primitiveFilterEntries(right);
  if (
    leftEntries.length !== rightEntries.length ||
    leftEntries.length !== Object.keys(left).length ||
    rightEntries.length !== Object.keys(right).length
  ) return false;
  return leftEntries.every(([key, value]) => Object.prototype.hasOwnProperty.call(right, key) && Object.is(right[key], value));
}

/** A public share may fetch only the dataset/filter pair already published in its document. */
export function sharedBoardAllowsTileRequest(
  document: BoardDocument,
  datasetId: string,
  filters: BoardTileFilters,
): boolean {
  return document.tiles.some((tile) =>
    tile.kind === "data" &&
    tile.datasetId === datasetId &&
    sameFilters(tile.filters ?? {}, filters)
  );
}
