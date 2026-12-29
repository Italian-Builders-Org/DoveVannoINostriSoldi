/**
 * What the national map can show. One entry per metric: the words the reader
 * sees, how the number is written, and how it becomes a height and a colour.
 * The values live in `public/mappe/comuni`, built by scripts/etl/comuni_map.py.
 */
export type MetricUnit = "euro" | "euroUnit" | "percent" | "count" | "index" | "days" | "ratio" | "km2" | "metres" | "density" | "state";
export type RampId = "brace" | "mare" | "bosco" | "viola" | "ocra";

export type MapMetric = Readonly<{
  id: string;
  group: string;
  label: string;
  unit: MetricUnit;
  description: string;
  source: string;
  ramp: RampId;
  /** Label of the per-inhabitant series, when the metric has one. */
  per?: "per abitante" | "ogni 1.000 abitanti";
  /** Opens on the per-inhabitant series: the raw count would only repeat the population. */
  perDefault?: boolean;
  /** Positive and negative values mean different things: colours split at zero. */
  diverging?: boolean;
  /** Heights start from the lowest values instead of zero, where zero has no meaning. */
  fromMinimum?: boolean;
  /** How provinces, Regions and Italy are computed. */
  aggregate: "sum" | "ratio" | "median" | "count";
  /** Who the source leaves out, when it is not every Comune. */
  scope?: string;
  /** Why this metric has no ranking, when lining the Comuni up would mislead. */
  noRanking?: string;
}>;

const SIOPE = "SIOPE, Ragioneria Generale dello Stato e Banca d'Italia";
const OC = "OpenCivitas, MEF e SOSE";
const ANAC = "ANAC, bandi pubblicati nel 2025 e aggiudicazioni collegate";
const PNRR = "ReGiS, Italia Domani, 13 giugno 2026";
const IRPEF = "MEF, Dipartimento delle Finanze, dichiarazioni 2025 sui redditi 2024";
const ORDINARY = "La fonte copre solo le Regioni a statuto ordinario.";
const ISTAT = "ISTAT";

export const MAP_METRICS: readonly MapMetric[] = [
  { id: "spesa", group: "Spese", label: "Pagamenti totali", unit: "euro", per: "per abitante", ramp: "brace", aggregate: "sum", source: SIOPE,
    description: "Tutto ciò che è uscito dalla cassa del Comune nell'anno, comprese partite di giro e anticipazioni." },
  { id: "correnti", group: "Spese", label: "Spese correnti", unit: "euro", per: "per abitante", ramp: "brace", aggregate: "sum", source: SIOPE,
    description: "Il funzionamento di ogni giorno: personale, utenze, manutenzioni, servizi acquistati." },
  { id: "investimenti", group: "Spese", label: "Investimenti", unit: "euro", per: "per abitante", ramp: "brace", aggregate: "sum", source: SIOPE,
    description: "Opere pubbliche e beni durevoli: le spese in conto capitale." },
  { id: "prestiti", group: "Spese", label: "Rimborso prestiti", unit: "euro", per: "per abitante", ramp: "brace", aggregate: "sum", source: SIOPE,
    description: "Rate di mutui e prestiti: restituiscono capitale, non pagano nuovi servizi." },
  { id: "giro", group: "Spese", label: "Partite di giro", unit: "euro", per: "per abitante", ramp: "brace", aggregate: "sum", source: SIOPE,
    description: "Denaro che passa dai conti del Comune per conto di altri, come le ritenute sugli stipendi e i depositi cauzionali. Non paga servizi." },
  { id: "spesaKm2", group: "Spese", label: "Pagamenti per km²", unit: "euro", ramp: "brace", aggregate: "ratio", source: `${SIOPE}; superfici ISTAT`,
    description: "I pagamenti totali divisi per la superficie del territorio." },
  { id: "quotaCorrenti", group: "Spese", label: "Quota di spese correnti", unit: "percent", ramp: "brace", aggregate: "ratio", source: SIOPE,
    description: "Parte dei pagamenti totali che va al funzionamento di ogni giorno." },
  { id: "quotaInvestimenti", group: "Spese", label: "Quota di investimenti", unit: "percent", ramp: "brace", aggregate: "ratio", source: SIOPE,
    description: "Parte dei pagamenti totali che va a opere e beni durevoli." },

  { id: "incassi", group: "Entrate", label: "Incassi totali", unit: "euro", per: "per abitante", ramp: "mare", aggregate: "sum", source: SIOPE,
    description: "Tutto ciò che è entrato in cassa nell'anno, compresi prestiti e partite di giro." },
  { id: "tributi", group: "Entrate", label: "Tributi e perequazione", unit: "euro", per: "per abitante", ramp: "mare", aggregate: "sum", source: SIOPE,
    description: "Tributi locali, come IMU, addizionale IRPEF e TARI, più il fondo di solidarietà, che ridistribuisce risorse tra i Comuni." },
  { id: "trasferimenti", group: "Entrate", label: "Trasferimenti correnti", unit: "euro", per: "per abitante", ramp: "mare", aggregate: "sum", source: SIOPE,
    description: "Soldi ricevuti da Stato, Regione e altri enti per la spesa corrente." },
  { id: "extratributarie", group: "Entrate", label: "Tariffe, multe e canoni", unit: "euro", per: "per abitante", ramp: "mare", aggregate: "sum", source: SIOPE,
    description: "Entrate extratributarie: tariffe dei servizi, multe, canoni, affitti e altri proventi propri." },
  { id: "incassiCapitale", group: "Entrate", label: "Entrate in conto capitale", unit: "euro", per: "per abitante", ramp: "mare", aggregate: "sum", source: SIOPE,
    description: "Contributi per investimenti, PNRR compreso, vendite di beni e oneri di urbanizzazione." },
  { id: "prestitiNuovi", group: "Entrate", label: "Nuovi prestiti", unit: "euro", per: "per abitante", ramp: "mare", aggregate: "sum", source: SIOPE,
    description: "Mutui e altri prestiti incassati nell'anno." },
  { id: "anticipazioni", group: "Entrate", label: "Anticipazioni di tesoreria", unit: "euro", per: "per abitante", ramp: "mare", aggregate: "sum", source: SIOPE,
    noRanking: "Lo stesso anticipo può essere registrato più volte nell'anno: mettere i Comuni in fila sarebbe fuorviante. Il valore resta nella scheda di ciascun Comune.",
    description: "Anticipi di cassa dalla banca tesoriera. Lo stesso anticipo può essere preso e restituito più volte nell'anno." },
  { id: "autonomia", group: "Entrate", label: "Quota di entrate proprie", unit: "percent", ramp: "mare", aggregate: "ratio", source: SIOPE,
    description: "Tributi ed entrate extratributarie sul totale delle entrate correnti incassate. Calcolo sulla cassa, diverso dall'indicatore di bilancio." },

  { id: "ocTotale", group: "Servizi", label: "Spesa per i servizi", unit: "euroUnit", ramp: "ocra", aggregate: "ratio", source: OC, scope: ORDINARY,
    description: "Quanto ha speso il Comune per i servizi fondamentali, come rifiuti, scuola, strade e sociale, in euro per abitante." },
  { id: "ocScostamento", group: "Servizi", label: "Spesa rispetto al fabbisogno", unit: "percent", ramp: "brace", diverging: true, aggregate: "ratio", source: OC, scope: ORDINARY,
    description: "Differenza tra quanto il Comune ha speso e il fabbisogno standard, cioè la spesa stimata per un Comune con le sue caratteristiche. Sopra zero spende di più: non è una misura di spreco." },
  { id: "ocServizi", group: "Servizi", label: "Servizi offerti rispetto ai simili", unit: "percent", ramp: "bosco", diverging: true, aggregate: "median", source: OC, scope: ORDINARY,
    description: "Quantità di servizi offerti rispetto alla media dei Comuni simili. Sopra zero ne offre di più." },
  { id: "ocRifiuti", group: "Servizi", label: "Rifiuti", unit: "euroUnit", ramp: "ocra", aggregate: "ratio", source: OC, scope: ORDINARY,
    description: "Spesa storica per raccolta e smaltimento dei rifiuti, in euro per abitante." },
  { id: "ocIstruzione", group: "Servizi", label: "Istruzione", unit: "euroUnit", ramp: "ocra", aggregate: "ratio", source: OC, scope: ORDINARY,
    description: "Spesa storica per scuole, mense e trasporto scolastico, in euro per abitante." },
  { id: "ocPolizia", group: "Servizi", label: "Polizia locale", unit: "euroUnit", ramp: "ocra", aggregate: "ratio", source: OC, scope: ORDINARY,
    description: "Spesa storica per la polizia municipale, in euro per abitante." },
  { id: "ocViabilita", group: "Servizi", label: "Viabilità e territorio", unit: "euroUnit", ramp: "ocra", aggregate: "ratio", source: OC, scope: ORDINARY,
    description: "Spesa storica per strade, illuminazione pubblica e territorio, in euro per abitante." },
  { id: "ocSociale", group: "Servizi", label: "Sociale e asili nido", unit: "euroUnit", ramp: "ocra", aggregate: "ratio", source: OC, scope: ORDINARY,
    description: "Spesa storica per servizi sociali e asili nido, in euro per abitante." },
  { id: "ocAmministrazione", group: "Servizi", label: "Amministrazione generale", unit: "euroUnit", ramp: "ocra", aggregate: "ratio", source: OC, scope: ORDINARY,
    description: "Spesa storica per uffici, organi e gestione generale, in euro per abitante." },
  { id: "differenziata", group: "Servizi", label: "Raccolta differenziata", unit: "percent", ramp: "bosco", aggregate: "median", source: "ISPRA, Catasto nazionale rifiuti",
    description: "Parte dei rifiuti urbani raccolta in modo differenziato." },
  { id: "scuole", group: "Servizi", label: "Sedi scolastiche statali", unit: "count", per: "ogni 1.000 abitanti", ramp: "bosco", aggregate: "sum", source: "Ministero dell'Istruzione, anno scolastico 2026/27",
    description: "Sedi di scuole statali nel territorio. I Comuni senza sedi nell'anagrafe restano senza dato, come quelli di Trento, Bolzano e Valle d'Aosta, che hanno anagrafi proprie." },

  { id: "indice", group: "Gestione", label: "Indice DVNS", unit: "index", ramp: "bosco", aggregate: "median", source: "Elaborazione DVNS, edizione 2026.3", scope: ORDINARY,
    description: "Punteggio da 0 a 100: come spende il Comune rispetto a quelli simili. Metodo e pesi sono nella pagina dell'Indice." },
  { id: "ritardo", group: "Gestione", label: "Ritardo nei pagamenti", unit: "days", ramp: "brace", diverging: true, aggregate: "median", source: "Ragioneria Generale dello Stato, Piattaforma dei Crediti Commerciali",
    description: "Giorni medi di ritardo nel pagare i fornitori. Sotto zero il Comune paga prima della scadenza." },
  { id: "crisi", group: "Gestione", label: "Dissesti e riequilibri", unit: "state", ramp: "brace", aggregate: "count", source: "Corte dei conti, situazione al 31 dicembre 2025",
    description: "Dissesto: il Comune non riesce più a garantire i servizi essenziali o a pagare i debiti. Riequilibrio: un piano di più anni per evitarlo. Procedure in corso secondo la Corte dei conti." },
  { id: "personale", group: "Gestione", label: "Dipendenti comunali", unit: "count", per: "ogni 1.000 abitanti", perDefault: true, ramp: "viola", aggregate: "sum", source: "Conto Annuale, Ragioneria Generale dello Stato",
    description: "Personale del Comune a fine anno, a tempo indeterminato e con contratti flessibili." },
  { id: "gare", group: "Gestione", label: "Procedure di appalto", unit: "count", per: "ogni 1.000 abitanti", ramp: "ocra", aggregate: "sum", source: ANAC,
    description: "Acquisti, servizi e lavori per cui il Comune ha pubblicato una procedura nel 2025. Ognuna ha un codice identificativo, il CIG." },
  { id: "aggiudicazioni", group: "Gestione", label: "Aggiudicazioni", unit: "count", per: "ogni 1.000 abitanti", ramp: "ocra", aggregate: "sum", source: ANAC,
    description: "Contratti aggiudicati per le procedure pubblicate nel 2025." },
  { id: "aggiudicato", group: "Gestione", label: "Valore aggiudicato", unit: "euro", per: "per abitante", ramp: "ocra", aggregate: "sum", source: ANAC,
    description: "Importo delle aggiudicazioni, che può coprire più anni di contratto." },
  { id: "senzaGara", group: "Gestione", label: "Affidato senza gara aperta", unit: "percent", ramp: "brace", aggregate: "median", source: ANAC,
    description: "Parte del valore delle procedure da 40.000 euro in su affidata direttamente o con negoziazione senza bando. La legge lo consente in molti casi." },
  { id: "primoFornitore", group: "Gestione", label: "Peso del primo fornitore", unit: "percent", ramp: "brace", aggregate: "median", source: ANAC,
    description: "Parte del valore aggiudicato che va all'impresa con gli importi più alti. Esclusi rifiuti, energia e acqua." },
  { id: "immobili", group: "Gestione", label: "Immobili di proprietà", unit: "count", per: "ogni 1.000 abitanti", ramp: "viola", aggregate: "sum", source: "MEF, censimento del patrimonio pubblico 2023",
    description: "Fabbricati e terreni che il Comune ha dichiarato come propri." },
  { id: "immobiliVuoti", group: "Gestione", label: "Immobili non utilizzati", unit: "percent", ramp: "viola", aggregate: "ratio", source: "MEF, censimento del patrimonio pubblico 2023",
    description: "Parte degli immobili di proprietà dichiarata non utilizzata o inutilizzabile." },

  { id: "pnrrEuro", group: "PNRR", label: "Fondi PNRR sul territorio", unit: "euro", per: "per abitante", ramp: "mare", aggregate: "sum", source: PNRR,
    description: "Finanziamento PNRR dei progetti localizzati nel Comune, chiunque li realizzi. Un progetto in più Comuni è diviso secondo le quote della fonte. Restano fuori circa 80 miliardi di progetti nazionali o regionali senza un Comune indicato." },
  { id: "pnrrProgetti", group: "PNRR", label: "Progetti sul territorio", unit: "count", per: "ogni 1.000 abitanti", ramp: "mare", aggregate: "sum", source: PNRR,
    description: "Progetti PNRR localizzati nel Comune, chiunque li realizzi. Il conteggio segue le registrazioni della fonte." },
  { id: "pnrrAttuatore", group: "PNRR", label: "Progetti gestiti dal Comune", unit: "count", per: "ogni 1.000 abitanti", ramp: "mare", aggregate: "sum", source: PNRR,
    description: "Progetti PNRR realizzati dal Comune, che ne è il soggetto attuatore. Il conteggio segue le registrazioni della fonte." },

  { id: "reddito", group: "Redditi", label: "Reddito medio dichiarato", unit: "euroUnit", ramp: "viola", fromMinimum: true, aggregate: "ratio", source: IRPEF,
    description: "Reddito complessivo diviso per chi lo dichiara. Riguarda le persone, non le famiglie." },
  { id: "imposta", group: "Redditi", label: "IRPEF media", unit: "euroUnit", ramp: "viola", fromMinimum: true, aggregate: "ratio", source: IRPEF,
    description: "IRPEF dovuta dopo le detrazioni, divisa per le persone che la pagano." },
  { id: "contribuenti", group: "Redditi", label: "Contribuenti ogni 100 abitanti", unit: "ratio", ramp: "viola", fromMinimum: true, aggregate: "ratio", source: `${IRPEF}; residenti ISTAT`,
    description: "Persone presenti nelle dichiarazioni IRPEF rispetto ai residenti." },
  { id: "redditiBassi", group: "Redditi", label: "Redditi fino a 15.000 euro", unit: "percent", ramp: "viola", aggregate: "ratio", source: IRPEF,
    description: "Dichiaranti con reddito complessivo fino a 15.000 euro. Dove la fonte oscura le fasce con meno di quattro persone il dato manca." },
  { id: "redditiAlti", group: "Redditi", label: "Redditi oltre 55.000 euro", unit: "percent", ramp: "viola", aggregate: "ratio", source: IRPEF,
    description: "Dichiaranti con reddito complessivo oltre 55.000 euro. Dove la fonte oscura le fasce con meno di quattro persone il dato manca." },

  { id: "popolazione", group: "Persone e territorio", label: "Residenti", unit: "count", ramp: "bosco", aggregate: "sum", source: ISTAT,
    description: "Persone che hanno la residenza nel Comune." },
  { id: "densita", group: "Persone e territorio", label: "Densità", unit: "density", ramp: "bosco", aggregate: "ratio", source: ISTAT,
    description: "Residenti per chilometro quadrato." },
  { id: "vecchiaia", group: "Persone e territorio", label: "Indice di vecchiaia", unit: "ratio", ramp: "ocra", aggregate: "median", source: "ISTAT, A misura di Comune",
    description: "Persone di 65 anni e più ogni 100 ragazzi fino a 14 anni." },
  { id: "dipendenza", group: "Persone e territorio", label: "Dipendenza strutturale", unit: "ratio", ramp: "ocra", fromMinimum: true, aggregate: "median", source: "ISTAT, A misura di Comune",
    description: "Ragazzi fino a 14 anni e persone di 65 e più, ogni 100 persone tra 15 e 64 anni." },
  { id: "dipendenzaAnziani", group: "Persone e territorio", label: "Dipendenza degli anziani", unit: "ratio", ramp: "ocra", fromMinimum: true, aggregate: "median", source: "ISTAT, A misura di Comune",
    description: "Persone di 65 anni e più ogni 100 persone tra 15 e 64 anni." },
  { id: "superficie", group: "Persone e territorio", label: "Superficie", unit: "km2", ramp: "bosco", aggregate: "sum", source: ISTAT,
    description: "Superficie del territorio comunale." },
  { id: "altitudine", group: "Persone e territorio", label: "Altitudine del centro", unit: "metres", ramp: "ocra", aggregate: "median", source: ISTAT,
    description: "Altitudine della sede comunale sul livello del mare." },
];

export const METRIC_GROUPS: readonly string[] = [...new Set(MAP_METRICS.map((metric) => metric.group))];
const byId = new Map(MAP_METRICS.map((metric) => [metric.id, metric]));
export const metricById = (id: string | null | undefined): MapMetric | null => (id ? byId.get(id) ?? null : null);

/** The current year of the cash data is still open: it is never compared silently with a full year. */
export const OPEN_YEAR = { year: "2026", metrics: new Set(["spesa", "correnti", "investimenti", "prestiti", "giro", "spesaKm2", "quotaCorrenti", "quotaInvestimenti",
  "incassi", "tributi", "trasferimenti", "extratributarie", "incassiCapitale", "prestitiNuovi", "anticipazioni", "autonomia"]) } as const;

const number = (digits: number, minimum = 0) => new Intl.NumberFormat("it-IT", { maximumFractionDigits: digits, minimumFractionDigits: minimum, useGrouping: "always" });
const whole = number(0), one = number(1), two = number(2);
export const integer = (value: number) => whole.format(value);

/** 1,24 mld €, 38,5 mln €, 812 €. */
export function shortEuro(value: number): string {
  const size = Math.abs(value);
  if (size >= 1e9) return `${two.format(value / 1e9)} mld €`;
  if (size >= 1e6) return `${(size >= 1e8 ? whole : one).format(value / 1e6)} mln €`;
  return `${whole.format(value)} €`;
}

export const STATE_LABELS = ["Nessuna procedura", "Riequilibrio", "Dissesto"] as const;

/** `per` is true for the per-inhabitant series, `unit` for a province, a Region or Italy. */
export function formatMetric(metric: MapMetric, value: number | null | undefined, per: boolean, unit = false): string {
  if (value === null || value === undefined) return "n.d.";
  if (metric.unit === "state") return unit ? `${whole.format(value)} Comuni` : STATE_LABELS[value] ?? "n.d.";
  if (per) return metric.unit === "euro" ? `${(Math.abs(value) < 10 ? two : whole).format(value)} €` : (Math.abs(value) < 10 ? two : one).format(value);
  switch (metric.unit) {
    case "euro": case "euroUnit": return shortEuro(value);
    case "percent": return `${metric.diverging && value > 0 ? "+" : ""}${one.format(value)}%`;
    case "days": { const days = one.format(Math.abs(value)); return value > 0 ? `${days} giorni di ritardo` : value < 0 ? `${days} giorni di anticipo` : "alla scadenza"; }
    case "index": case "ratio": return one.format(value);
    case "km2": return `${one.format(value)} km²`;
    case "metres": return `${whole.format(value)} m`;
    case "density": return `${(value < 10 ? one : whole).format(value)} ab./km²`;
    default: return whole.format(value);
  }
}
/** Short form for legends: no words, only the number and its sign. */
export function tickLabel(metric: MapMetric, value: number, per: boolean): string {
  if (metric.unit === "days") return `${value > 0 ? "+" : ""}${whole.format(value)} gg`;
  if (metric.unit === "density") return whole.format(value);
  return formatMetric(metric, value, per);
}
