import { integer } from "@/lib/format";

const decimale = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function euro(valore: number): string {
  if (valore >= 1_000_000_000) return `${decimale.format(valore / 1_000_000_000)} miliardi €`;
  if (valore >= 1_000_000) return `${decimale.format(valore / 1_000_000)} milioni €`;
  return `${integer(Math.round(valore))} €`;
}

/** Gli enti nel registro sono in maiuscolo e lunghissimi: qui basta riconoscerli. */
const ENTI: readonly (readonly [RegExp, string])[] = [
  [/^AZIENDA VENEZIANA DELLA MOB/, "AVM, la società dei trasporti di Venezia"],
  [/^RETE FERROVIARIA/, "Rete ferroviaria italiana"],
  [/^ISTITUTO CENTRALE PER LA DIGITALIZZ/, "Ministero della Cultura, Digital Library"],
  [/^SOCIET.+DELLA SALUTE SENESE/, "Società della Salute Senese"],
  [/^SOCIET.+INFRASTRUTTURE MI/, "SIMICO, la società delle opere olimpiche"],
  [/^COMANDO FORZE OPERATIVE SU/, "Esercito, Comando forze operative sud"],
  [/^RAI RADIOTELEVISIONE/, "Rai"],
  [/^AZIENDA SOCIO SANITARIA TE.+CREMA/, "Azienda sanitaria di Crema"],
];

export function enteBreve(ente: string): string {
  return ENTI.find(([re]) => re.test(ente.toUpperCase()))?.[1] ?? ente;
}
