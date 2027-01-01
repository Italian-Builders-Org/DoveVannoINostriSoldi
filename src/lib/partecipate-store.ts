import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

import studioJson from "@/data/generated/partecipate-studio.json";
import { validaElenco, validaStudio, type Societa } from "@/lib/partecipate";

export const studioPartecipate = validaStudio(studioJson);

type Elenco = { societa: Societa[]; perCf: Map<string, Societa> };
let lettura: Promise<Elenco> | null = null;

/** Un solo parse per istanza (circa 4 MB); un errore non resta in memoria. */
export function elencoPartecipate(): Promise<Elenco> {
  lettura ??= readFile(path.join(process.cwd(), "src/data/generated/partecipate-societa.json"))
    .then((bytes) => {
      const societa = validaElenco(bytes, studioPartecipate.elenco);
      return { societa, perCf: new Map(societa.map((s) => [s.cf, s])) };
    })
    .catch((error: unknown) => {
      lettura = null;
      throw error;
    });
  return lettura;
}
