/**
 * Snapshot dello studio Sisma 2016, generato da scripts/etl/sisma_2016.py.
 * Importi in centesimi di euro; stati contabili distinti.
 */

export type QuadroRiga = Readonly<{
  canale: string;
  stato: string;
  importoCents: number;
  dataAggiornamento: string;
}>;

export type PrivataRegione = Readonly<{
  regione: string;
  richiestoCents: number;
  concessoCents: number;
  liquidatoCents: number;
  rcrPresentate: number;
  rcrApprovate: number;
}>;

export type Sisma2016Snapshot = Readonly<{
  id: "sisma-2016-centro-italia";
  schemaVersion: 1;
  title: string;
  updatedAt: string;
  caveats: readonly string[];
  quadro: readonly QuadroRiga[];
  privataRegioni: readonly PrivataRegione[];
  pubblicaMacrofasi: Readonly<Record<string, { interventi: number; importoCents: number }>>;
  gare: Readonly<{ righe: number; cigUnici: number; cupConGara: number }>;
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

export function assertSisma2016Snapshot(payload: unknown): Sisma2016Snapshot {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) fail("payload mancante");
  const root = payload as Record<string, unknown>;
  if (root.id !== "sisma-2016-centro-italia" || root.schemaVersion !== 1) fail("id o versione non riconosciuti");
  if (!Array.isArray(root.quadro) || root.quadro.length === 0) fail("quadro fondi vuoto");
  for (const row of root.quadro) {
    const entry = row as Record<string, unknown>;
    if (
      typeof entry.importoCents !== "number" ||
      !Number.isInteger(entry.importoCents) ||
      entry.importoCents < 0
    ) {
      fail("quadro: importo non valido");
    }
  }
  if (!Array.isArray(root.privataRegioni) || root.privataRegioni.length !== 4) fail("regioni private incomplete");
  const gare = root.gare as Record<string, unknown>;
  if (typeof gare?.cigUnici !== "number" || gare.cigUnici < 7000) fail("conteggio CIG inatteso");
  return root as Sisma2016Snapshot;
}