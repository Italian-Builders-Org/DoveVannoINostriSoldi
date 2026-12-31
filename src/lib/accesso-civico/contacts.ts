import type { IpaEntity } from "@/lib/ipa";

export type IpaContacts =
  | Readonly<{ status: "ok"; entity: IpaEntity }>
  | Readonly<{ status: "not-found" }>
  | Readonly<{ status: "unavailable" }>;

export async function readIpaContacts(code: string, lookup: (code: string) => Promise<IpaEntity | null>): Promise<IpaContacts> {
  try {
    const entity = await lookup(code);
    return entity ? { status: "ok", entity } : { status: "not-found" };
  } catch {
    return { status: "unavailable" };
  }
}

export function obligationCertain(tipologia: string | null): boolean {
  return tipologia === "Pubbliche Amministrazioni";
}
