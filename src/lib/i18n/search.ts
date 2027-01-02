/** The names the English version gives to places. */
const PLACES: Readonly<Record<string, string>> = {
  apulia: "puglia", florence: "firenze", genoa: "genova", lombardy: "lombardia", mantua: "mantova", milan: "milano", naples: "napoli",
  padua: "padova", piedmont: "piemonte", rome: "roma", sardinia: "sardegna", sicily: "sicilia", syracuse: "siracusa", turin: "torino",
  tuscany: "toscana", venice: "venezia",
};

/** The site's index is in Italian: the usual English words are searched as the Italian ones. */
const WORDS: Readonly<Record<string, string>> = {
  accounts: "conti", agencies: "agenzie", aid: "aiuti", amendments: "emendamenti", appointments: "incarichi", attendance: "presenze",
  benefits: "bonus", bonuses: "bonus", budget: "bilancio", building: "edilizia", buildings: "immobili", bus: "autobus", business: "imprese", businesses: "imprese",
  campaigns: "campagne", census: "popolazione", chamber: "camera", child: "infanzia", childcare: "asili", children: "figli", christmas: "natale",
  cohesion: "coesione", collection: "riscossione", companies: "società", company: "società", consultancy: "consulenze", consultants: "consulenze",
  contract: "contratti", contracts: "contratti", contractors: "fornitori", cost: "costi", costs: "costi", council: "comuni", councils: "comuni",
  court: "tribunali", courts: "tribunali", culture: "cultura", data: "dati", debt: "debito", defence: "difesa", defense: "difesa", deficit: "disavanzo",
  delay: "ritardi", delays: "ritardi", economy: "economia", education: "istruzione", elections: "elezioni", employees: "dipendenti", energy: "energia",
  errors: "errori", europe: "europa", expenditure: "spesa", families: "famiglie", films: "film", funds: "fondi", government: "governo", governments: "governi",
  grants: "contributi", gdp: "pil", health: "sanità", healthcare: "sanità", hospital: "ospedali", hospitals: "ospedali", households: "famiglie",
  housing: "casa", income: "redditi", inequality: "disuguaglianza", inflation: "inflazione", institutions: "istituzioni", interest: "interessi",
  judiciary: "magistratura", justice: "giustizia", land: "suolo", law: "legge", laws: "leggi", licences: "licenze", licenses: "licenze", lights: "luminarie",
  lists: "liste", loan: "prestiti", loans: "prestiti", map: "mappa", maps: "mappe", methodology: "metodologia", ministries: "ministeri", ministry: "ministero", mobility: "mobilità",
  money: "soldi", mps: "deputati", municipal: "comuni", municipalities: "comuni", municipality: "comune", nurseries: "asili", parliament: "parlamento",
  payments: "pagamenti", pension: "pensioni", pensions: "pensioni", permits: "permessi", politicians: "politici", politics: "politica", population: "popolazione",
  poverty: "povertà", prices: "prezzi", procurement: "appalti", projects: "progetti", property: "immobili", provinces: "province", public: "pubblica",
  railway: "treni", railways: "treni", ranking: "classifica", region: "regioni", regional: "regioni", regions: "regioni", research: "ricerca",
  revenue: "entrate", roads: "strade", salaries: "stipendi", salary: "stipendi", school: "scuola", schools: "scuola", security: "sicurezza",
  senate: "senato", software: "software", sources: "fonti", spending: "spesa", staff: "personale", state: "stato", student: "studenti", students: "studenti",
  studies: "studi", study: "studi", subcontracting: "subappalti", subcontracts: "subappalti", subsidies: "contributi", suppliers: "fornitori",
  tax: "tasse", taxes: "tasse", tender: "gare", tenders: "gare", tourism: "turismo", traffic: "traffico", train: "treni", trains: "treni", transport: "trasporti",
  travel: "missioni", trials: "processi", universities: "università", university: "università", vote: "voto", votes: "voto", voting: "voto",
  waiting: "attesa", waste: "sprechi", wealth: "patrimoniale", welfare: "welfare", work: "lavoro",
  church: "chiesa", civil: "civile", consulting: "consulenze", disability: "disabilità", emergency: "emergenza", emergencies: "emergenza",
  employment: "occupazione", jobs: "lavoro", minister: "ministro", mountain: "montagna", mountains: "montagna", protection: "protezione",
  publishing: "editoria", rent: "affitti", rents: "affitti", space: "spazio", unemployment: "disoccupazione", vat: "iva", women: "donne", youth: "giovani",
};
const FILLERS = new Set(["the", "of", "in", "on", "for", "and", "to", "by"]);

function italianWord(word: string): string | null {
  const key = word.toLowerCase();
  return Object.hasOwn(PLACES, key) ? PLACES[key]! : Object.hasOwn(WORDS, key) ? WORDS[key]! : null;
}

export function italianQuery(query: string): string {
  const words = query.split(/\s+/u).filter((word) => !FILLERS.has(word.toLowerCase()));
  if (!words.some((word) => italianWord(word) !== null)) return query;
  // «Budget law» is the manovra; the other budgets are bilanci.
  if (words.every((word) => /^(?:budget|law|package|\d{4})$/iu.test(word)) && /budget/iu.test(query)) return ["manovra", ...words.filter((word) => /\d/u.test(word))].join(" ");
  const italian = words.map((word) => italianWord(word) ?? word);
  // The page on healthcare answers to «servizio sanitario» with less noise than to «sanità».
  if (italian.includes("sanità") && italian.every((word) => ["sanità", "spesa", "pubblica"].includes(word))) return "servizio sanitario";
  return italian.join(" ");
}

/** For the lists of places: «Municipality of Rome» → «comune di roma». Other words are left alone: «land» can start a town. */
export function italianPlaces(query: string): string {
  return query
    .replace(/\bmunicipality of\b/giu, "comune di").replace(/\bprovince of\b/giu, "provincia di").replace(/\bmetropolitan city of\b/giu, "città metropolitana di")
    .replace(/\p{L}+/gu, (word) => { const key = word.toLowerCase(); return Object.hasOwn(PLACES, key) ? PLACES[key]! : word; });
}

/** For the lists filtered by a piece of a word: without the last vowel «prestiti» also finds «prestito». */
export function italianStems(query: string): string {
  return query.split(/\s+/u).filter((word) => !FILLERS.has(word.toLowerCase())).map((word) => {
    const italian = italianWord(word);
    return italian === null ? word : Object.hasOwn(PLACES, word.toLowerCase()) || italian.length < 5 ? italian : italian.replace(/[aeio]$/u, "");
  }).join(" ");
}
