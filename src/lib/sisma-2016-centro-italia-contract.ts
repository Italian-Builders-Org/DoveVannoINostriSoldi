/**
 * Snapshot dello studio Sisma 2016, generato da scripts/etl/sisma_2016.py.
 * Importi in centesimi di euro; ogni importo porta il proprio stato contabile.
 */
type Importo = Readonly<{ interventi: number; importoCents: number }>;
type Voce = Readonly<{ nome: string; numero: number }>;
type VoceImporto = Voce & Readonly<{ importoCents: number }>;
type Contratti = Readonly<{ nome: string; contratti: number; importoCents: number }>;
type Opere = Readonly<{ nome: string; opere: number; importoCents: number }>;

export type Sisma2016Snapshot = Readonly<{
  id: "sisma-2016-centro-italia";
  schemaVersion: 2;
  title: string;
  updatedAt: string;
  caveats: readonly string[];
  quadro: readonly Readonly<{ canale: string; dettaglio: string; fonte: string; url: string; stato: string; importoCents: number; dataAggiornamento: string }>[];
  privataRegioni: readonly Readonly<{ regione: string; richiestoCents: number; concessoCents: number; liquidatoCents: number; rcrPresentate: number; rcrApprovate: number }>[];
  pubblicaMacrofasi: Readonly<Record<"non_avviati" | "pre_lavori" | "in_corso" | "conclusi" | "rinunce", Importo>>;
  gare: Readonly<{ righe: number; cigUnici: number; cupConGara: number; baseAstaCents: number; conAggiudicazione: number }>;
  contratti: Readonly<{
    cig: number;
    piccoli: number;
    singoli: Readonly<{ numero: number; importoCents: number }>;
    accordiQuadro: Readonly<{ numero: number; importoCents: number }>;
    esclusi: number;
    senzaImporto: number;
    perSettore: readonly Contratti[];
    ribassi: Readonly<{ numero: number; mediana: number }>;
    varianti: Readonly<{ cig: number; numero: number; motivi: readonly Voce[] }>;
    sospensioni: Readonly<{ cig: number; numero: number; senzaRipresa: number; motivi: readonly Voce[] }>;
    subappalti: Readonly<{ cig: number; numero: number }>;
    collaudi: number;
    chiusureAnticipate: Readonly<{ cig: number; motivi: readonly Voce[] }>;
    termini: Readonly<{ lavori: number; conTermine: number; scaduti: number; senzaFine: number; conFine: number; oltre: number; medianaGiorni: number }>;
  }>;
  stazioni: readonly Contratti[];
  /** L'importo di un raggruppamento non è divisibile: «prime» conta solo i contratti con una sola impresa. */
  imprese: Readonly<Record<"una" | "gruppo" | "altri", Omit<Contratti, "nome">> & { prime: readonly Contratti[] }>;
  avanzamento: Readonly<{
    confronto: readonly Opere[];
    stessaFase: readonly Opere[];
    maggiori: readonly Readonly<{ nome: string; comune: string; provincia: string; fase: string; importoCents: number }>[];
  }>;
  tracciabilita: Readonly<{ opere: number; senzaCup: number; conCupSenzaCig: number; conCig: number; comuni: number }>;
  altriCanali: Readonly<{
    protezioneCivile: Readonly<{ trasferimenti: number; importoCents: number; enti: readonly VoceImporto[] }>;
    emergenzaLazio: Readonly<{ vociCents: number; totaleStampatoCents: number; contatoDueVolteCents: number }>;
    openCoesione: Readonly<{ progetti: number; finanziatoCents: number; impegniCents: number; pagamentiCents: number }>;
    nextAppennino: Readonly<{ voci: number; esiti: readonly Voce[] }>;
    aiutiImprese: readonly VoceImporto[];
  }>;
  focusCamerino: Readonly<{
    privata: { richiestoCents: number; concessoCents: number; liquidatoCents: number; cantieriInCorso: number } | null;
    pubblica: { interventi: number; programmatoCents: number } | null;
  }>;
  datasets: readonly string[];
  gaps: readonly string[];
  sources: Readonly<Record<string, string>>;
}>;

function fail(message: string): never {
  throw new Error(`sisma-2016-centro-italia: ${message}`);
}

/** Ogni campo *Cents è un intero non negativo, a qualunque livello. */
function checkCents(value: unknown, path: string): void {
  if (Array.isArray(value)) return value.forEach((item, i) => checkCents(item, `${path}[${i}]`));
  if (!value || typeof value !== "object") return;
  for (const [key, item] of Object.entries(value)) {
    if (key.endsWith("Cents")) {
      if (!Number.isSafeInteger(item) || (item as number) < 0) fail(`importo non valido in ${path}.${key}`);
    } else checkCents(item, `${path}.${key}`);
  }
}
const somma = <T,>(righe: readonly T[], valore: (riga: T) => number) => righe.reduce((n, r) => n + valore(r), 0);

export function assertSisma2016Snapshot(payload: unknown): Sisma2016Snapshot {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) fail("payload mancante");
  const root = payload as Sisma2016Snapshot;
  if (root.id !== "sisma-2016-centro-italia" || root.schemaVersion !== 2) fail("id o versione non riconosciuti");
  for (const campo of ["quadro", "privataRegioni", "stazioni", "datasets", "gaps"] as const) if (!Array.isArray(root[campo]) || root[campo].length === 0) fail(`${campo} vuoto`);
  for (const campo of ["pubblicaMacrofasi", "gare", "contratti", "imprese", "avanzamento", "tracciabilita", "altriCanali"] as const) if (!root[campo] || typeof root[campo] !== "object") fail(`${campo} mancante`);
  checkCents(root, "snapshot");
  if (root.privataRegioni.length !== 4) fail("regioni private incomplete");
  const { contratti, avanzamento, tracciabilita: t, pubblicaMacrofasi } = root;
  if (somma(contratti.perSettore, (r) => r.importoCents) !== contratti.singoli.importoCents || somma(contratti.perSettore, (r) => r.contratti) !== contratti.singoli.numero) fail("settori e contratti non tornano");
  // Alcuni importi della fonte hanno millesimi: tre arrotondamenti possono scostarsi di un centesimo.
  if (Math.abs(somma([root.imprese.una, root.imprese.gruppo, root.imprese.altri], (r) => r.importoCents) - contratti.singoli.importoCents) > 2) fail("imprese e contratti non tornano");
  if (somma(Object.values(pubblicaMacrofasi), (r) => r.interventi) !== t.opere || somma(avanzamento.confronto, (r) => r.opere) !== t.opere || t.senzaCup + t.conCupSenzaCig + t.conCig !== t.opere) fail("conteggio delle opere non torna");
  if (contratti.termini.senzaFine > contratti.termini.scaduti || contratti.termini.oltre > contratti.termini.conFine) fail("termini dei lavori incoerenti");
  return root;
}
