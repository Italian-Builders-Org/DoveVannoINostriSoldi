import { REGION_NAME_BY_ISTAT_CODE } from "@/lib/italy-regions";

/** Region names by ISTAT code, indexable by any string read from the snapshot. */
export const ITALY_REGION_NAMES: Readonly<Record<string, string>> = REGION_NAME_BY_ISTAT_CODE;
