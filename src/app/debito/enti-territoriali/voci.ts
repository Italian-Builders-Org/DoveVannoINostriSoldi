import type { Gruppo, Tipo, Voce } from "@/lib/enti-debito-contract";

export const NOMI_TIPI: Readonly<Record<Tipo, string>> = {
  regione: "Regione", "provincia-autonoma": "Provincia autonoma", provincia: "Provincia", consorzio: "Libero consorzio comunale", "citta-metropolitana": "Città metropolitana",
};
export const NOMI_VOCI: Readonly<Record<Gruppo, Readonly<Record<Voce, string>>>> = {
  interessi: { mutui: "Mutui e prestiti lunghi", obbligazioni: "Obbligazioni", breve: "Prestiti brevi e anticipazioni", leasing: "Leasing", derivati: "Derivati", mora: "Interessi di mora", altro: "Altri interessi" },
  rimborsi: { mutui: "Mutui e prestiti lunghi", obbligazioni: "Obbligazioni", breve: "Prestiti brevi e anticipazioni", leasing: "Leasing", derivati: "Derivati", mora: "Mora", altro: "Altri rimborsi" },
};
