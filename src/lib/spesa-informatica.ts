/** Study on public IT spending and subcontracts: SIOPE payments and ANAC contracts, 2019-2025. */

type Voce = Readonly<{ id: string; nome: string }>;
export type RigaEnte = Readonly<{ nome: string; gruppo: string; euro: readonly number[]; pagamenti: readonly number[] }>;
export type EnteSubappalti = Readonly<{ ente: string; contratti: number; conSubappalto: number }>;
type Quota = Readonly<{ contratti: number; conSubappalto: number }>;

export type SpesaInformatica = Readonly<{
  id: string;
  fonti: readonly Readonly<{ id: string; nome: string; ente: string; url: string; scaricata: string; periodo: string }>[];
  pagamenti: Readonly<{
    anni: readonly number[];
    totale: readonly number[];
    pagamentiTotali: readonly number[];
    enti: readonly number[];
    categorie: readonly (Voce & Readonly<{ codici: readonly string[]; euro: readonly number[] }>)[];
    gruppi: readonly (Voce & Readonly<{ euro: readonly number[] }>)[];
    sempre: Readonly<{ enti: number; euro: readonly number[] }>;
    assenti2023: Readonly<{ enti: number; euro2022: number; euro2024: number }>;
    maggiori: readonly RigaEnte[];
    comuni: readonly RigaEnte[];
  }>;
  contratti: Readonly<{
    anni: readonly number[];
    totale: readonly number[];
    canali: readonly (Voce & Readonly<{ contratti: readonly number[]; euro2019_2023: number }>)[];
    tipi: readonly (Voce & Readonly<{ contratti: readonly number[] }>)[];
    cloud: readonly number[];
    poloStrategico: Readonly<{ contratti: readonly number[]; enti: number }>;
    pnrr: readonly (number | null)[];
    conVincitore: readonly number[];
    raggruppamenti: readonly number[];
  }>;
  imprese: Readonly<{ totale: number; quotaPrime10: Readonly<{ contratti: number; su: number }>; elenco: readonly Readonly<{ nome: string; contratti: number; enti: number; perAnno: readonly number[] }>[] }>;
  compratori: readonly Readonly<{ nome: string; contratti: number }>[];
  importi: Readonly<{
    partitaIva: Readonly<{ contratti: number; euro: number; elenco: readonly Readonly<{ cig: string; anno: number; ente: string; impresa: string | null; partitaIva: string | null; euro: number | null }>[] }>;
    tettoCopiato: Readonly<{ contratti: readonly number[]; euro: readonly number[]; esempi: readonly Readonly<{ cig: string; anno: number; ente: string; oggetto: string; euro: number; accordo: string; tettoAccordo: number; motivo: string }>[] }>;
  }>;
  subappalti: Readonly<{
    perAnno: readonly (Quota & Readonly<{ anno: number; natura: string }>)[];
    periodo: readonly [number, number];
    settori: readonly (Quota & Readonly<{ cpv: string }>)[];
    fasceLavori: readonly (Quota & Readonly<{ voce: string }>)[];
    fasceInformatica: readonly (Quota & Readonly<{ voce: string }>)[];
    informatica: Quota;
    minimoEnte: number;
    enti: readonly EnteSubappalti[];
  }>;
}>;

const fail = (what: string): never => {
  throw new Error(`Spesa informatica: ${what}`);
};
export const somma = (values: readonly number[]) => values.reduce((a, n) => a + n, 0);

/** The parts must add up to the totals, and no person's tax code may be in the file. */
export function parseSpesaInformatica(value: unknown): SpesaInformatica {
  const data = value as SpesaInformatica;
  if (data?.id !== "spesa-informatica") fail("file inatteso");
  const { pagamenti: p, contratti: c, importi, subappalti } = data;
  p.anni.forEach((anno, i) => {
    // Every part is rounded to the euro on its own.
    for (const parti of [p.categorie, p.gruppi]) {
      if (Math.abs(somma(parti.map((x) => x.euro[i])) - p.totale[i]) > parti.length) fail(`le parti del ${anno} non danno il totale`);
    }
  });
  c.anni.forEach((anno, i) => {
    for (const parti of [c.canali, c.tipi]) if (somma(parti.map((x) => x.contratti[i])) !== c.totale[i]) fail(`i contratti del ${anno} non danno il totale`);
  });
  const { elenco, contratti } = importi.partitaIva;
  if (elenco.length !== contratti || elenco.some((r) => (r.impresa === null) !== (r.euro === null) || (r.euro !== null && String(r.euro).padStart(11, "0") !== r.partitaIva))) fail("importo diverso dalla partita IVA");
  const quote: readonly Quota[] = [...subappalti.perAnno, ...subappalti.settori, ...subappalti.fasceLavori, ...subappalti.fasceInformatica, ...subappalti.enti, subappalti.informatica];
  if (quote.some((q) => !(q.contratti > 0) || q.conSubappalto < 0 || q.conSubappalto > q.contratti)) fail("quota di subappalti fuori scala");
  if (/\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b/u.test(JSON.stringify(data))) fail("codice fiscale di una persona");
  return data;
}

export const cigUrl = (cig: string) => `https://dati.anticorruzione.it/superset/dashboard/dettaglio_cig/?cig=${encodeURIComponent(cig)}`;

/** Two-digit CPV divisions shown on the page, in everyday words. */
export const SETTORI: Readonly<Record<string, string>> = {
  "45": "Lavori edili e stradali", "37": "Strumenti musicali, sport e giochi", "77": "Verde e agricoltura", "50": "Riparazione e manutenzione",
  "51": "Installazione di impianti", "44": "Materiali da costruzione", "32": "Reti e telecomunicazioni", "34": "Mezzi di trasporto",
  "42": "Macchinari industriali", "90": "Rifiuti, pulizie e ambiente", "72": "Servizi informatici", "71": "Architettura e ingegneria",
  "48": "Software", "85": "Sanità e assistenza", "33": "Farmaci e dispositivi medici",
};
