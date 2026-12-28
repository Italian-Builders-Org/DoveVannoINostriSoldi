import "server-only";

import { TRAINSTATS_DASHBOARD_DATA_BASE } from "@/lib/trainstats/constants";
import type { TrainstatsManifest } from "@/lib/trainstats/manifest";

const REVALIDATE_SECONDS = 3600;

export class TrainstatsFetchError extends Error {
  readonly status: number;
  readonly url: string;

  constructor(message: string, status: number, url: string) {
    super(message);
    this.name = "TrainstatsFetchError";
    this.status = status;
    this.url = url;
  }
}

export async function fetchTrainstatsText(relativePath: string): Promise<string> {
  const url = `${TRAINSTATS_DASHBOARD_DATA_BASE}/${relativePath.replace(/^\//, "")}`;
  const response = await fetch(url, {
    next: { revalidate: REVALIDATE_SECONDS, tags: ["trainstats", relativePath] },
  });
  if (!response.ok) {
    throw new TrainstatsFetchError(`TrainStats: ${response.status} su ${relativePath}`, response.status, url);
  }
  return response.text();
}

export async function loadTrainstatsManifest(): Promise<TrainstatsManifest> {
  const text = await fetchTrainstatsText("manifest.json");
  return JSON.parse(text) as TrainstatsManifest;
}

export function trainstatsShardName(baseFile: string, year: string, yearSharded: readonly string[]): string {
  const base = baseFile.replace(/\.csv$/u, "");
  if (yearSharded.includes(base)) {
    return `${base}.${year}.csv`;
  }
  return baseFile;
}