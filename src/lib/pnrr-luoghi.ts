import luoghi from "@/data/generated/pnrr-luoghi.json";
import { readableName } from "@/lib/readable-case";

type Voce = readonly [nome: string | null, registrazioni: number];
export type Luogo = Readonly<{ code: string; nome: string; provincia: string; registrazioni: number }>;
const province = luoghi.provinces as unknown as Readonly<Record<string, Voce>>;
const comuni = luoghi.municipalities as unknown as Readonly<Record<string, Voce>>;

const chiave = (testo: string) => testo.normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase().replace(/[^A-Z0-9]+/gu, " ").trim();
let indice: Map<string, Luogo[]> | undefined;

/** Provinces of the search menu, by name. The source leaves the newest ones without a name. */
export const PROVINCE = Object.entries(province).flatMap(([code, [nome]]) => (nome ? [{ code, nome: readableName(nome) }] : [])).sort((a, b) => a.nome.localeCompare(b.nome, "it"));
export const nomeProvincia = (code: string): string => (province[code]?.[0] ? readableName(province[code]![0]!) : `provincia ${code}`);
export const nomeComune = (code: string): string | null => (comuni[code]?.[0] ? readableName(comuni[code]![0]!) : null);

/**
 * Codes under which the source files a town, most used first. There can be more than one:
 * towns that share a name, and towns the source files under both an old and a new province.
 */
export function comuniConNome(testo: string): readonly Luogo[] {
  if (!indice) {
    indice = new Map();
    for (const [code, [nome, registrazioni]] of Object.entries(comuni)) {
      if (!nome) continue;
      const luogo = { code, nome: readableName(nome), provincia: nomeProvincia(code.slice(0, 3)), registrazioni };
      // Bilingual names are filed whole: each half must find them too.
      for (const parte of new Set([nome, ...nome.split("/")].map(chiave))) indice.set(parte, [...(indice.get(parte) ?? []), luogo]);
    }
  }
  return [...(indice.get(chiave(testo)) ?? [])].sort((a, b) => b.registrazioni - a.registrazioni);
}
