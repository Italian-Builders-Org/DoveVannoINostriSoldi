import "server-only";

import { semplice } from "@/components/dossier/formato";
import { REGION_NAME_BY_ISTAT_CODE } from "@/lib/italy-regions";
import { rgsTerritorialSnapshot } from "@/lib/rgs-territorial-snapshot";
import type { RgsTerritoryLevel } from "@/lib/rgs-territorial-contract";

// Reads the published rows once: each figure adds up rows of one territory and one measure only.
// The source publishes hundredths of a million euro for totals and hundredths of a euro per inhabitant.

export type TerritorialAmount = Readonly<{ label: string; totalCents: number; perInhabitantCents: number }>;
export type RegionAmount = TerritorialAmount & Readonly<{ code: string; name: string }>;

const { territories, missions, categories } = rgsTerritorialSnapshot.dimensions;

const CODE_BY_LABEL = new Map(Object.entries(REGION_NAME_BY_ISTAT_CODE).map(([code, name]) => [semplice(name), { code, name: name.split("/")[0] }]));

function sumByTerritory(level: RgsTerritoryLevel, mission?: string): TerritorialAmount[] {
  const totals = new Map(territories.map((t, index) => [index, { label: t.label, level: t.level, totalCents: 0, perInhabitantCents: 0 }]));
  for (const row of rgsTerritorialSnapshot.rows) {
    if (mission && !missions[row.mission].startsWith(`${mission}-`)) continue;
    const total = totals.get(row.territory)!;
    total.totalCents += row.values[0] * 1_000_000;
    total.perInhabitantCents += row.values[2];
  }
  return [...totals.values()].filter((t) => t.level === level).map(({ label, totalCents, perInhabitantCents }) => ({ label, totalCents, perInhabitantCents }));
}

/** Regions from the highest to the lowest amount per inhabitant; `mission` is the three-digit code used by the source. */
export function regionsPerInhabitant(mission?: string): RegionAmount[] {
  return sumByTerritory("region", mission)
    .map((r) => {
      const region = CODE_BY_LABEL.get(semplice(r.label));
      if (!region) throw new Error(`Regione non riconosciuta: ${r.label}`);
      return { ...r, ...region };
    })
    .sort((a, b) => b.perInhabitantCents - a.perInhabitantCents);
}

export function nationalAmount(mission?: string): TerritorialAmount {
  return sumByTerritory("national", mission)[0];
}

export function macroAreasPerInhabitant(): TerritorialAmount[] {
  return sumByTerritory("macroarea").sort((a, b) => b.perInhabitantCents - a.perInhabitantCents);
}

/** Missions of the national level, largest first, without the numeric prefix of the source. */
export function nationalMissions(): Readonly<{ code: string; name: string; totalCents: number; perInhabitantCents: number }>[] {
  return missions
    .map((label) => ({ code: label.slice(0, 3), name: withAccents(label.slice(4)), ...pick(nationalAmount(label.slice(0, 3))) }))
    .sort((a, b) => b.totalCents - a.totalCents);
}

/** The source writes final accents as an apostrophe ("attivita'"). */
const ACCENTED: Readonly<Record<string, string>> = { a: "à", e: "è", i: "ì", o: "ò", u: "ù" };
const withAccents = (label: string) => label.replace(/([aeiou])'(?=\s|,|$)/gu, (_, vowel: string) => ACCENTED[vowel]);
const pick = ({ totalCents, perInhabitantCents }: TerritorialAmount) => ({ totalCents, perInhabitantCents });

/** Labels of the source without codes and capitals: "01-REDDITI DA LAVORO DIPENDENTE" reads "Redditi da lavoro dipendente". */
export function readableLabel(label: string): string {
  const text = label.replace(/^(?:\d+-|TITOLO [IVX]+ - )/u, "");
  const plain = text === text.toUpperCase() ? text.toLowerCase() : text;
  return withAccents(plain.charAt(0).toUpperCase() + plain.slice(1));
}

export function readableTerritory(label: string): string {
  return CODE_BY_LABEL.get(semplice(label))?.name ?? readableLabel(label);
}

/** Rows the source labels as debt interest although its notes describe the data as net of interest. */
export function nationalDebtInterestCents(): number {
  return rgsTerritorialSnapshot.rows
    .filter((r) => territories[r.territory].level === "national" && categories[r.category].startsWith("09-") && missions[r.mission].startsWith("034-"))
    .reduce((sum, r) => sum + r.values[0] * 1_000_000, 0);
}
