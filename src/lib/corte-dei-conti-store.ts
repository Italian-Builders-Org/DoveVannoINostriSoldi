import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  buildStudySnapshot,
  buildSummary,
  parseDeliberaRow,
  parseStatsAnnoRow,
  parseStatsCriticitaRow,
  parseStatsEnteRow,
  parseStatsRegioneRow,
  type ArchiveSummary,
  type DeliberaRow,
  type StatsEnteRow,
  type StudySnapshot,
  CorteDeiContiContractError,
} from "@/lib/corte-dei-conti";
import type { TransactionSql } from "postgres";

import { database, databaseConnectionUrl } from "@/lib/snapshot-database";

export class CorteDeiContiUnavailableError extends Error {
  constructor() {
    super("Archivio Corte dei conti non disponibile in questo ambiente.");
    this.name = "CorteDeiContiUnavailableError";
  }
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_ENTI_STATS = 6_000;
const MAX_CRITICITA_ROWS = 120;
const DELIBERE_PAGE_MAX = 50;
const SUGGEST_MAX = 12;

export type DelibereSearchParams = {
  q?: string;
  enteKey?: string;
  codiceIstat?: string;
  anno?: number;
  tipo?: string;
  sezione?: string;
  enteTipo?: string;
  gravita?: number;
  esito?: string;
  criticita?: string;
  soloPrimarie?: boolean;
  offset?: number;
};

export type DelibereSearchResult = {
  rows: DeliberaRow[];
  total: number;
  limit: number;
  offset: number;
};

function databaseConfigured(): boolean {
  try {
    databaseConnectionUrl();
    return true;
  } catch {
    return false;
  }
}

type RawBundle = {
  anno: unknown[];
  regione: unknown[];
  ente: unknown[];
  criticita: unknown[];
  meta: {
    pqm_pct: number;
    comuni_distinct: number;
    righe_comune: number;
    righe_comune_matched: number;
    prss_totali: number;
    dissesto: ArchiveSummary["dissesto"];
    ente_buckets: ArchiveSummary["enteBuckets"];
    enti_tipo: string[];
    sezioni: string[];
  };
};

async function readMeta(tx: TransactionSql): Promise<RawBundle["meta"]> {
  const [metaRow] = await tx<
    {
      pqm_pct: string | number;
      comuni_distinct: number;
      righe_comune: number;
      righe_comune_matched: number;
      prss_totali: number;
    }[]
  >`
    select
      round(100.0 * count(*) filter (where pqm_extracted) / nullif(count(*) filter (where is_primary and not is_duplicate), 0), 2) as pqm_pct,
      count(distinct codice_istat) filter (where ente_tipo = 'Comune' and codice_istat is not null and is_primary and not is_duplicate)::int as comuni_distinct,
      count(*) filter (where ente_tipo = 'Comune' and is_primary and not is_duplicate)::int as righe_comune,
      count(*) filter (where ente_tipo = 'Comune' and codice_istat is not null and is_primary and not is_duplicate)::int as righe_comune_matched,
      count(*) filter (where tipo_code = 'PRSS' and not is_duplicate)::int as prss_totali
    from public.corte_dei_conti_delibere`;
  const [dissestoRow] = await tx<
    {
      comuni_ufficiali: number;
      proc_d: number;
      proc_r: number;
      media_dissesto: string | number | null;
      media_altri: string | number | null;
      prse_prsp: number;
      avviso_prima: number;
      prse_prima: number;
    }[]
  >`
    select
      count(*) filter (where in_dissesto_ufficiale)::int as comuni_ufficiali,
      count(*) filter (where dissesto_procedura = 'D')::int as proc_d,
      count(*) filter (where dissesto_procedura = 'R')::int as proc_r,
      avg(totale_primarie) filter (where in_dissesto_ufficiale) as media_dissesto,
      avg(totale_primarie) filter (where not in_dissesto_ufficiale) as media_altri,
      count(*) filter (where prse > 0 and prsp > 0)::int as prse_prsp,
      count(*) filter (
        where in_dissesto_ufficiale
          and dissesto_anni is not null
          and exists (
            select 1
            from unnest(dissesto_anni) as d(anno)
            where d.anno >= primo_anno
          )
      )::int as avviso_prima,
      count(*) filter (
        where in_dissesto_ufficiale and prse > 0
          and dissesto_anni is not null
          and exists (
            select 1
            from unnest(dissesto_anni) as d(anno)
            where d.anno >= primo_anno
          )
      )::int as prse_prima
    from public.corte_dei_conti_stats_ente
    where ente_tipo = 'Comune'`;
  const buckets = await tx<{ bucket: string; count: number }[]>`
    select bucket, count(*)::int as count
    from (
      select case
        when totale_primarie = 1 then '1'
        when totale_primarie = 2 then '2'
        when totale_primarie = 3 then '3'
        when totale_primarie = 4 then '4'
        when totale_primarie between 5 and 9 then '5-9'
        when totale_primarie >= 10 then '10+'
        else '0'
      end as bucket
      from public.corte_dei_conti_stats_ente
      where ente_tipo = 'Comune'
    ) t
    where bucket <> '0'
    group by bucket
    order by case bucket when '1' then 1 when '2' then 2 when '3' then 3 when '4' then 4 when '5-9' then 5 else 6 end`;
  const entiTipoRows = await tx<{ ente_tipo: string }[]>`
  select distinct ente_tipo from public.corte_dei_conti_stats_ente order by ente_tipo`;
  const sezioniRows = await tx<{ sezione_regionale: string }[]>`
  select distinct sezione_regionale from public.corte_dei_conti_stats_regione order by sezione_regionale`;
  return {
    pqm_pct: Number(metaRow?.pqm_pct ?? 0),
    comuni_distinct: metaRow?.comuni_distinct ?? 0,
    righe_comune: metaRow?.righe_comune ?? 0,
    righe_comune_matched: metaRow?.righe_comune_matched ?? 0,
    prss_totali: metaRow?.prss_totali ?? 0,
    dissesto: {
      comuniUfficiali: dissestoRow?.comuni_ufficiali ?? 0,
      proceduraD: dissestoRow?.proc_d ?? 0,
      proceduraR: dissestoRow?.proc_r ?? 0,
      mediaPrimarieDissesto: dissestoRow?.media_dissesto === null ? null : Number(dissestoRow?.media_dissesto),
      mediaPrimarieAltri: dissestoRow?.media_altri === null ? null : Number(dissestoRow?.media_altri),
      comuniPrseEPrsp: dissestoRow?.prse_prsp ?? 0,
      comuniAvvisoPrimaDissesto: dissestoRow?.avviso_prima ?? 0,
      comuniPrsePrimaDissesto: dissestoRow?.prse_prima ?? 0,
    },
    ente_buckets: buckets.map((b) => ({
      label: b.bucket === "10+" ? "10 o più" : b.bucket === "5-9" ? "5-9" : b.bucket,
      count: b.count,
    })),
    enti_tipo: entiTipoRows.map((r) => r.ente_tipo),
    sezioni: sezioniRows.map((r) => r.sezione_regionale),
  };
}

async function readDatabaseBundle(): Promise<RawBundle> {
  const sql = database();
  return sql.begin("read only", async (tx) => {
    await tx`set local statement_timeout = '20s'`;
    await tx`set local lock_timeout = '2s'`;
    const anno = await tx`select * from public.corte_dei_conti_stats_anno order by anno`;
    const regione = await tx`select * from public.corte_dei_conti_stats_regione order by sezione_regionale`;
    const criticita = await tx`select * from public.corte_dei_conti_stats_criticita order by tag, anno limit ${MAX_CRITICITA_ROWS}`;
    const ente = await tx`select * from public.corte_dei_conti_stats_ente order by totale_primarie desc limit ${MAX_ENTI_STATS}`;
    if (ente.length > MAX_ENTI_STATS) throw new CorteDeiContiUnavailableError();
    const meta = await readMeta(tx);
    return { anno: [...anno], regione: [...regione], criticita: [...criticita], ente: [...ente], meta };
  });
}

async function readFixture(dir: string): Promise<RawBundle> {
  const read = async (name: string) => JSON.parse(await readFile(join(dir, name), "utf8")) as unknown;
  return {
    anno: (await read("stats_anno.json")) as unknown[],
    regione: (await read("stats_regione.json")) as unknown[],
    ente: (await read("stats_ente.json")) as unknown[],
    criticita: (await read("stats_criticita.json")) as unknown[],
    meta: (await read("meta.json")) as RawBundle["meta"],
  };
}

function assembleBundle(raw: RawBundle): { summary: ArchiveSummary; enti: StatsEnteRow[]; regioni: ReturnType<typeof parseStatsRegioneRow>[]; criticita: ReturnType<typeof parseStatsCriticitaRow>[]; prssTotali: number } {
  const byAnno = raw.anno.map(parseStatsAnnoRow).filter((r): r is NonNullable<typeof r> => r !== null);
  const regioni = raw.regione.map(parseStatsRegioneRow).filter((r): r is NonNullable<typeof r> => r !== null);
  const enti = raw.ente.map(parseStatsEnteRow).filter((r): r is NonNullable<typeof r> => r !== null);
  const criticita = raw.criticita.map(parseStatsCriticitaRow).filter((r): r is NonNullable<typeof r> => r !== null);
  if (byAnno.length !== 7 || regioni.length !== 21 || enti.length < 4_000 || criticita.length < 100) {
    throw new CorteDeiContiContractError("snapshot Corte dei conti incompleto o non valido");
  }
  const summary = buildSummary(
    byAnno,
    {
      pqmPct: raw.meta.pqm_pct,
      comuniDistinct: raw.meta.comuni_distinct,
      righeComune: raw.meta.righe_comune,
      righeComuneMatched: raw.meta.righe_comune_matched,
    },
    raw.meta.enti_tipo,
    raw.meta.sezioni,
    raw.meta.dissesto,
    raw.meta.ente_buckets,
  );
  return { summary, enti, regioni, criticita, prssTotali: raw.meta.prss_totali };
}

type CachedSnapshot = {
  summary: ArchiveSummary;
  study: StudySnapshot;
  entiByKey: Map<string, StatsEnteRow>;
  prssTotali: number;
};

async function resolveCached(): Promise<CachedSnapshot> {
  const fixture = process.env.VERCEL ? undefined : process.env.DVNS_CORTE_DEI_CONTI_FIXTURE_DIR;
  let raw: RawBundle;
  try {
    if (databaseConfigured()) raw = await readDatabaseBundle();
    else if (fixture) raw = await readFixture(fixture);
    else throw new CorteDeiContiUnavailableError();
  } catch (error) {
    if (!(error instanceof CorteDeiContiUnavailableError)) {
      console.error("corte-dei-conti: lettura non riuscita", error instanceof Error ? error.message : error);
    }
    throw new CorteDeiContiUnavailableError();
  }
  try {
    const { summary, enti, regioni, criticita, prssTotali } = assembleBundle(raw);
    const study = buildStudySnapshot(
      summary,
      regioni.filter((r): r is NonNullable<typeof r> => r !== null),
      criticita.filter((c): c is NonNullable<typeof c> => c !== null),
      enti,
    );
    study.sanita.totali = prssTotali;
    return {
      summary,
      study,
      entiByKey: new Map(enti.map((e) => [e.enteKey, e])),
      prssTotali,
    };
  } catch (error) {
    console.error(
      "corte-dei-conti: dati rifiutati",
      error instanceof CorteDeiContiContractError ? error.message : error,
    );
    throw new CorteDeiContiUnavailableError();
  }
}

let cached: { data: CachedSnapshot; at: number } | undefined;
let inflight: Promise<CachedSnapshot> | undefined;

function loadCached(now = Date.now()): Promise<CachedSnapshot> {
  if (cached && now - cached.at < CACHE_TTL_MS) return Promise.resolve(cached.data);
  inflight ??= resolveCached()
    .then((data) => {
      cached = { data, at: Date.now() };
      inflight = undefined;
      return data;
    })
    .catch((error) => {
      inflight = undefined;
      throw error;
    });
  return inflight;
}

export function loadCorteDeiContiSummary(now = Date.now()): Promise<ArchiveSummary> {
  return loadCached(now).then((c) => c.summary);
}

export function loadCorteDeiContiStudy(now = Date.now()): Promise<StudySnapshot> {
  return loadCached(now).then((c) => c.study);
}

export async function loadCorteDeiContiEnte(enteKey: string): Promise<{ ente: StatsEnteRow; delibere: DeliberaRow[] } | null> {
  const cachedView = await loadCached();
  const ente = cachedView.entiByKey.get(enteKey);
  if (!ente) return null;
  if (!databaseConfigured()) {
    const fixture = process.env.DVNS_CORTE_DEI_CONTI_FIXTURE_DIR;
    if (!fixture) throw new CorteDeiContiUnavailableError();
    const sample = JSON.parse(await readFile(join(fixture, "delibere_sample.json"), "utf8")) as unknown[];
    const delibere = sample.map(parseDeliberaRow).filter((r): r is DeliberaRow => r !== null);
    return { ente, delibere };
  }
  const sql = database();
  const codice = ente.codiceIstat;
  const rows = await sql.begin("read only", async (tx) => {
    await tx`set local statement_timeout = '15s'`;
    return tx`
      select
        doc_key, tipo_code, anno, numero, sezione_regionale, regione, data_deposito, data_adunanza,
        ente_tipo, ente_normalizzato, codice_istat, provincia_sigla, sintesi_breve, esito_categoria,
        gravita, criticita_tags, pqm_text, pqm_extracted, permalink, is_allegato, is_duplicate, is_primary
      from public.corte_dei_conti_delibere
      where not is_duplicate
        and (
          (${codice}::text is not null and codice_istat = ${codice})
          or (${codice}::text is null and ente_normalizzato = ${ente.enteNormalizzato})
        )
      order by anno desc, data_deposito desc nulls last, doc_key
      limit 200`;
  });
  const delibere = rows.map(parseDeliberaRow).filter((r): r is DeliberaRow => r !== null);
  return { ente, delibere };
}

function clampOffset(value: number | undefined): number {
  if (value === undefined || !Number.isInteger(value) || value < 0) return 0;
  return Math.min(value, 10_000);
}

export async function searchCorteDeiContiDelibere(params: DelibereSearchParams): Promise<DelibereSearchResult> {
  if (!databaseConfigured()) throw new CorteDeiContiUnavailableError();
  const limit = DELIBERE_PAGE_MAX;
  const offset = clampOffset(params.offset);
  const soloPrimarie = params.soloPrimarie !== false;
  const q = params.q?.trim().slice(0, 200) || null;
  const sql = database();
  const rows = await sql.begin("read only", async (tx) => {
    await tx`set local statement_timeout = '12s'`;
    const [countRow] = await tx<{ count: number }[]>`
      select count(*)::int as count
      from public.corte_dei_conti_delibere d
      left join public.corte_dei_conti_stats_ente e on e.codice_istat = d.codice_istat and e.ente_tipo = d.ente_tipo
      where not d.is_duplicate
        and (${soloPrimarie}::boolean = false or (d.is_primary = true))
        and (${params.anno ?? null}::smallint is null or d.anno = ${params.anno ?? null})
        and (${params.tipo ?? null}::text is null or d.tipo_code = ${params.tipo ?? null})
        and (${params.sezione ?? null}::text is null or d.sezione_regionale = ${params.sezione ?? null})
        and (${params.enteTipo ?? null}::text is null or d.ente_tipo = ${params.enteTipo ?? null})
        and (${params.gravita ?? null}::smallint is null or d.gravita = ${params.gravita ?? null})
        and (${params.esito ?? null}::text is null or d.esito_categoria = ${params.esito ?? null})
        and (${params.criticita ?? null}::text is null or ${params.criticita ?? null} = any(d.criticita_tags))
        and (${params.enteKey ?? null}::text is null or e.ente_key = ${params.enteKey ?? null})
        and (${params.codiceIstat ?? null}::text is null or d.codice_istat = ${params.codiceIstat ?? null})
        and (${q}::text is null or d.search_tsv @@ websearch_to_tsquery('italian', ${q}))`;
    const list = await tx`
      select
        d.doc_key, d.tipo_code, d.anno, d.numero, d.sezione_regionale, d.regione, d.data_deposito, d.data_adunanza,
        d.ente_tipo, d.ente_normalizzato, d.codice_istat, d.provincia_sigla, d.sintesi_breve, d.esito_categoria,
        d.gravita, d.criticita_tags, d.pqm_text, d.pqm_extracted, d.permalink, d.is_allegato, d.is_duplicate, d.is_primary
      from public.corte_dei_conti_delibere d
      left join public.corte_dei_conti_stats_ente e on e.codice_istat = d.codice_istat and e.ente_tipo = d.ente_tipo
      where not d.is_duplicate
        and (${soloPrimarie}::boolean = false or (d.is_primary = true))
        and (${params.anno ?? null}::smallint is null or d.anno = ${params.anno ?? null})
        and (${params.tipo ?? null}::text is null or d.tipo_code = ${params.tipo ?? null})
        and (${params.sezione ?? null}::text is null or d.sezione_regionale = ${params.sezione ?? null})
        and (${params.enteTipo ?? null}::text is null or d.ente_tipo = ${params.enteTipo ?? null})
        and (${params.gravita ?? null}::smallint is null or d.gravita = ${params.gravita ?? null})
        and (${params.esito ?? null}::text is null or d.esito_categoria = ${params.esito ?? null})
        and (${params.criticita ?? null}::text is null or ${params.criticita ?? null} = any(d.criticita_tags))
        and (${params.enteKey ?? null}::text is null or e.ente_key = ${params.enteKey ?? null})
        and (${params.codiceIstat ?? null}::text is null or d.codice_istat = ${params.codiceIstat ?? null})
        and (${q}::text is null or d.search_tsv @@ websearch_to_tsquery('italian', ${q}))
      order by d.anno desc, d.data_deposito desc nulls last, d.gravita desc, d.doc_key
      limit ${limit} offset ${offset}`;
    return { total: countRow?.count ?? 0, list: [...list] };
  });
  const parsed = rows.list.map(parseDeliberaRow).filter((r): r is DeliberaRow => r !== null);
  return { rows: parsed, total: rows.total, limit, offset };
}

export async function suggestCorteDeiContiEnti(query: string): Promise<{ enteKey: string; label: string; detail: string; codiceIstat: string | null }[]> {
  if (!databaseConfigured()) throw new CorteDeiContiUnavailableError();
  const q = query.trim().slice(0, 80);
  if (q.length < 2) return [];
  const sql = database();
  const rows = await sql.begin("read only", async (tx) => {
    await tx`set local statement_timeout = '5s'`;
    return tx<{ ente_key: string; ente_normalizzato: string; ente_tipo: string; codice_istat: string | null; provincia_sigla: string | null }[]>`
      select ente_key, ente_normalizzato, ente_tipo, codice_istat, provincia_sigla
      from public.corte_dei_conti_stats_ente
      where ente_normalizzato ilike ${"%" + q + "%"}
         or codice_istat like ${q + "%"}
      order by totale_primarie desc, ente_normalizzato
      limit ${SUGGEST_MAX}`;
  });
  return rows.map((r) => ({
    enteKey: r.ente_key,
    label: r.ente_normalizzato,
    detail: [r.ente_tipo, r.provincia_sigla].filter(Boolean).join(" · "),
    codiceIstat: r.codice_istat,
  }));
}

export { DELIBERE_PAGE_MAX };