import { join } from "node:path";
import { readJsonSnapshot } from "@/lib/data/read-json-snapshot";
import {
  assertConsulentiRegionaliSnapshot,
  queryConsulentiRegionali,
  type ConsulentiRegionaliSnapshot,
  type ConsulentiRegionaliYear,
} from "@/lib/data/consulenti-regionali-contract";

export const consulentiRegionaliSnapshot: ConsulentiRegionaliSnapshot =
  assertConsulentiRegionaliSnapshot(
    readJsonSnapshot(join(process.cwd(), "src/data/generated/consulenti-regionali.json"), 2 * 1024 * 1024),
  );

export function getConsulentiRegionaliYear(year?: number): ConsulentiRegionaliYear {
  return queryConsulentiRegionali(consulentiRegionaliSnapshot, year);
}

export {
  assertConsulentiRegionaliSnapshot,
  queryConsulentiRegionali,
};
export type { ConsulentiRegionaliSnapshot, ConsulentiRegionaliYear };
