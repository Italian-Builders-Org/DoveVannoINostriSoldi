export type PlantProps = {
  kind: string;
  h?: number;
  name?: string;
  code?: string;
  process?: string;
  official?: boolean;
  measured?: boolean;
  hsource?: string;
  area?: number;
  yard?: string;
  since?: number;
  stopped?: number;
  until?: number;
};
export type PlantInfo = { title: string; detail: string; credit: string };

/** What each kind of structure is for: shown on the cards and, as text, under the map. */
export const PLANT_GLOSSARY = {
  furnace: ["Altoforno", "trasforma minerale e coke in ghisa liquida; accanto ha il campo di colata e le torri cowper, che preriscaldano l'aria"],
  battery: ["Batteria di forni a coke", "distilla il carbone per produrre coke"],
  stack: ["Camino", "punto di emissione autorizzato"],
  gasholder: ["Gasometro", "serbatoio del gas di processo"],
  pile: ["Cumuli dei parchi", "materie prime a cielo aperto; la forma è quella rilevata nel 2008-2010"],
  dome: ["Copertura dei parchi", "chiude i cumuli di minerale e di carbone"],
  conveyor: ["Nastro trasportatore del porto", "collega le banchine allo stabilimento"],
  concession: ["Sporgente", "molo del porto di Taranto: area demaniale in concessione allo stabilimento, dove si scaricano minerali e carbone e si spediscono i prodotti"],
  hill: ["Collinette ecologiche", "rilievi artificiali di circa 9,5 ettari costruiti negli anni Settanta tra lo stabilimento e i Tamburi; sequestrati nel 2019 come deposito di rifiuti industriali"],
} as const;

const LIDAR = "rilievo laser del Ministero dell'Ambiente, 2008-2010";
const YARDS: Record<string, string> = { ore: "parco minerale", coal: "parco del carbone", other: "parco minerario secondario" };
const BUILDINGS: Record<string, string> = { industrial: "Capannone o impianto", shed: "Capannone", canopy: "Tettoia", silo: "Silo", tank: "Serbatoio" };
const metres = (h: number) => `${Math.round(h)} m`;
const heightFrom = (measured?: boolean) => `altezza: ${measured ? LIDAR : "ricostruita"}`;

/** Texts start in lower case where they follow another part: the card capitalises the first letter. */
export function describePlant(p: PlantProps, year: number): PlantInfo {
  const height = p.h ?? 0;
  if (p.kind in BUILDINGS) {
    const lidar = p.hsource === "lidar";
    return {
      title: p.name ? `${p.name} (${BUILDINGS[p.kind].toLowerCase()})` : BUILDINGS[p.kind],
      detail: `${(p.area ?? 0).toLocaleString("it-IT", { useGrouping: "always" })} m² di pianta, ${lidar ? "" : "circa "}${metres(height)} di altezza`,
      credit: `Forma: OpenStreetMap; ${heightFrom(lidar)}`,
    };
  }
  switch (p.kind) {
    case "furnace": {
      const stopped = p.stopped !== undefined && p.stopped <= year;
      const state = p.stopped === 2026 ? "spegnimento nel 2026" : `fermo dal ${p.stopped}`;
      return {
        title: `Altoforno ${(p.name ?? "").replace("AFO", "")}`.trim(),
        detail: [p.measured ? `alto ${metres(height)}` : "", stopped ? state : PLANT_GLOSSARY.furnace[1]].filter(Boolean).join("; "),
        credit: `Numerazione: planimetria AIA 2011; ${heightFrom(p.measured)}`,
      };
    }
    case "stack":
    case "e312":
      if (p.official) {
        return {
          title: p.code ? `Camino ${p.code}` : PLANT_GLOSSARY.stack[0],
          detail: [metres(height), p.process].filter(Boolean).join(", "),
          credit: "Fonte: planimetria e scheda B.6, AIA 2011",
        };
      }
      // 30 m is the placeholder for stacks the survey did not measure.
      return height === 30
        ? { title: PLANT_GLOSSARY.stack[0], detail: PLANT_GLOSSARY.stack[1], credit: "Fonte: planimetria AIA 2011" }
        : { title: PLANT_GLOSSARY.stack[0], detail: `${metres(height)}, ${PLANT_GLOSSARY.stack[1]}`, credit: `Posizione: planimetria AIA 2011; ${heightFrom(true)}` };
    case "battery":
      return {
        title: PLANT_GLOSSARY.battery[0],
        detail: `${PLANT_GLOSSARY.battery[1]}; alta circa ${metres(height)}`,
        credit: `Forma: OpenStreetMap; ${heightFrom(p.measured)}`,
      };
    case "gasholder":
      return { title: PLANT_GLOSSARY.gasholder[0], detail: `${PLANT_GLOSSARY.gasholder[1]}, alto ${metres(height)}`, credit: heightFrom(p.measured) };
    case "dome":
      return p.yard === "other"
        ? { title: `Copertura del ${YARDS.other}`, detail: "costruita tra il 2019 e il 2022", credit: "Ricostruzione su base cartografica" }
        : {
            title: `Copertura del ${YARDS[p.yard ?? ""] ?? "parco"}`,
            detail: `completata nel ${p.since}; navata di 700 × 254 m, alta 77 m`,
            credit: "Fonte: documentazione VIA, Ministero dell'Ambiente; ISPRA",
          };
    case "pile":
      return p.yard === "open"
        ? { title: "Cumuli dei parchi non coperti", detail: PLANT_GLOSSARY.pile[1], credit: `Forma: ${LIDAR}` }
        : {
            title: `Cumuli del ${YARDS[p.yard ?? ""] ?? "parco"}`,
            detail: `a cielo aperto fino al ${p.until}; la forma è quella rilevata nel 2008-2010`,
            credit: `Forma: ${LIDAR}`,
          };
    case "conveyor":
      return { title: PLANT_GLOSSARY.conveyor[0], detail: `${PLANT_GLOSSARY.conveyor[1]}, a circa ${metres(height)} da terra`, credit: `Tracciato: OpenStreetMap; quota: ${LIDAR}` };
    case "hill":
      return { title: PLANT_GLOSSARY.hill[0], detail: PLANT_GLOSSARY.hill[1], credit: `Forma: ${LIDAR}; sequestro: Il Fatto Quotidiano, 05/02/2019` };
    case "quay":
    case "concession":
      return {
        title: p.name ?? PLANT_GLOSSARY.concession[0],
        detail: PLANT_GLOSSARY.concession[1],
        credit: "Fonte: nota ILVA dell'11/11/2013 agli atti della Camera; Piano regolatore portuale; contorni OpenStreetMap",
      };
    case "casthouse":
      return { title: `Campo di colata ${p.name ?? ""}`.trim(), detail: "dove si spilla la ghisa liquida", credit: heightFrom() };
    case "cowper":
      return { title: `Cowper ${p.name ?? ""}`.trim(), detail: "torre che preriscalda l'aria soffiata nell'altoforno", credit: heightFrom() };
  }
  throw new Error(`impianto senza descrizione: ${p.kind}`);
}
