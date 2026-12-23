import { join } from "node:path";

import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";

const SHOWCASE_PATH = join(process.cwd(), "data/dvns-law/versioning-showcase.json");
const SHOWCASE_MAX_BYTES = 12_000_000;

export type DvnsLawVersioningMeta = Readonly<{
  generated_at: string;
  corpus_acts: number;
  corpus_versions: number;
  corpus_commits: number;
  corpus_unique_nodes: number;
  corpus_current_nodes: number;
  corpus_diffs: number;
  corpus_inverse_links: number;
  distinct_modifying_acts: number;
  distinct_modifying_acts_with_codice: number;
  inverse_links_without_codice: number;
  source: string;
  source_db_sha256: string;
  showcase_note: string;
  featured_acts_count: number;
}>;

export type DvnsLawTipoRow = Readonly<{ tipo: string; acts: number }>;
export type DvnsLawDecadeRow = Readonly<{ decade: string; acts: number }>;
export type DvnsLawRepealedBreakdown = Readonly<Record<string, number>>;
export type DvnsLawRankAct = Readonly<{
  codice: string;
  titolo: string;
  tipo: string;
  data_atto: string | null;
  commits_count: number;
  diffs_count?: number;
  inverse_links?: number;
  source_codice?: string;
  links_count?: number;
  acts_modified?: number;
}>;
export type DvnsLawBigCommit = Readonly<{
  commit_id: number;
  act_codice: string;
  titolo: string;
  effective_date: string;
  summary: string;
  diffs_count: number;
}>;

export type DvnsLawGlobalStats = Readonly<{
  by_tipo: readonly DvnsLawTipoRow[];
  by_decade: readonly DvnsLawDecadeRow[];
  repealed_breakdown: DvnsLawRepealedBreakdown;
  top_most_modified_acts: readonly DvnsLawRankAct[];
  top_omnibus_sources: readonly DvnsLawRankAct[];
  top_biggest_commits: readonly DvnsLawBigCommit[];
}>;

export type DvnsLawCommit = Readonly<{
  id: number;
  tag: string;
  commit_type: string;
  effective_date: string;
  date_precision: string;
  summary: string;
  nodes_added: number;
  nodes_modified: number;
  nodes_removed: number;
  commit_hash: string;
  sources: readonly string[];
}>;

export type DvnsLawNode = Readonly<{
  node_key: string;
  node_type: string;
  num: string;
  heading: string;
  text_body: string;
  position: number;
  text_body_truncated?: boolean;
  text_body_chars?: number;
}>;

export type DvnsLawWordDiffOp = readonly ["eq" | "ins" | "del", string];

export type DvnsLawSampleDiff = Readonly<{
  commit_id: number;
  node_key: string;
  node_type: string;
  change_type: string;
  words_added: number;
  words_deleted: number;
  old_text: string;
  new_text: string;
  word_diff: string | readonly DvnsLawWordDiffOp[];
  old_text_truncated?: boolean;
  new_text_truncated?: boolean;
  word_diff_truncated?: boolean;
}>;

export type DvnsLawInverseImpact = Readonly<{
  target_codice: string;
  target_titolo: string;
  event_date: string;
  commit_summary: string;
  commit_id: number;
  confidence: string;
}>;

export type DvnsLawFeaturedAct = Readonly<{
  codice: string;
  urn: string;
  eli: string;
  tipo: string;
  data_atto: string | null;
  gu_date: string;
  titolo: string;
  repealed_by: string;
  total_commits: number;
  total_current_nodes: number;
  total_diffs: number;
  commits: readonly DvnsLawCommit[];
  current_nodes: readonly DvnsLawNode[];
  current_nodes_truncated: boolean;
  current_nodes_included: number;
  sample_diffs: readonly DvnsLawSampleDiff[];
  sample_diff_commit_ids: readonly number[];
  sample_diff_commit_totals: Readonly<Record<string, number>>;
  art_117_para_1_history?: readonly DvnsLawSampleDiff[];
  inverse_impacts: readonly DvnsLawInverseImpact[];
  total_inverse_impacts: number;
  inverse_impacts_distinct_acts: number;
}>;

export type DvnsLawFeaturedActIndexEntry = Readonly<{
  codice: string;
  titolo: string;
  tipo: string;
  gu_date: string;
  total_commits: number;
  total_current_nodes: number;
  total_diffs: number;
  total_inverse_impacts: number;
}>;

type ShowcaseRoot = Readonly<{
  meta: DvnsLawVersioningMeta;
  global_stats: DvnsLawGlobalStats;
  featured_acts: readonly DvnsLawFeaturedAct[];
}>;

function parseWordDiff(raw: unknown): string | readonly DvnsLawWordDiffOp[] {
  if (typeof raw === "string") return raw;
  if (!Array.isArray(raw)) return "";
  return raw as readonly DvnsLawWordDiffOp[];
}

function parseFeaturedAct(raw: unknown): DvnsLawFeaturedAct {
  if (typeof raw !== "object" || raw === null) throw new Error("Atto in vetrina non valido.");
  const o = raw as Record<string, unknown>;
  const codice = String(o.codice ?? "");
  if (!codice) throw new Error("Atto in vetrina senza codice.");
  return {
    codice,
    urn: String(o.urn ?? ""),
    eli: String(o.eli ?? ""),
    tipo: String(o.tipo ?? ""),
    data_atto: o.data_atto === null || o.data_atto === undefined ? null : String(o.data_atto),
    gu_date: String(o.gu_date ?? ""),
    titolo: String(o.titolo ?? ""),
    repealed_by: String(o.repealed_by ?? ""),
    total_commits: Number(o.total_commits ?? 0),
    total_current_nodes: Number(o.total_current_nodes ?? 0),
    total_diffs: Number(o.total_diffs ?? 0),
    commits: (o.commits as DvnsLawCommit[]) ?? [],
    current_nodes: (o.current_nodes as DvnsLawNode[]) ?? [],
    current_nodes_truncated: Boolean(o.current_nodes_truncated),
    current_nodes_included: Number(o.current_nodes_included ?? 0),
    sample_diffs: ((o.sample_diffs as unknown[]) ?? []).map((d) => {
      const row = d as DvnsLawSampleDiff;
      return { ...row, word_diff: parseWordDiff((d as Record<string, unknown>).word_diff) };
    }),
    sample_diff_commit_ids: (o.sample_diff_commit_ids as number[]) ?? [],
    sample_diff_commit_totals: (o.sample_diff_commit_totals as Record<string, number>) ?? {},
    art_117_para_1_history: o.art_117_para_1_history
      ? ((o.art_117_para_1_history as unknown[]) ?? []).map((d) => {
          const row = d as DvnsLawSampleDiff;
          return { ...row, word_diff: parseWordDiff((d as Record<string, unknown>).word_diff) };
        })
      : undefined,
    inverse_impacts: (o.inverse_impacts as DvnsLawInverseImpact[]) ?? [],
    total_inverse_impacts: Number(o.total_inverse_impacts ?? 0),
    inverse_impacts_distinct_acts: Number(o.inverse_impacts_distinct_acts ?? 0),
  };
}

function parseShowcase(raw: unknown): ShowcaseRoot {
  if (typeof raw !== "object" || raw === null) throw new Error("Showcase normativa assente o non valido.");
  const root = raw as Record<string, unknown>;
  const meta = root.meta as DvnsLawVersioningMeta;
  if (!meta?.corpus_acts) throw new Error("Meta del showcase normativa non valida.");
  const global_stats = root.global_stats as DvnsLawGlobalStats;
  if (!global_stats?.by_tipo) throw new Error("Statistiche globali del showcase assenti.");
  const featured = root.featured_acts;
  if (!Array.isArray(featured) || featured.length === 0) throw new Error("Elenco leggi in vetrina assente.");
  return {
    meta,
    global_stats,
    featured_acts: featured.map(parseFeaturedAct),
  };
}

function loadShowcase(): ShowcaseRoot {
  return readCachedJsonSnapshot("dvns-law-versioning-showcase", SHOWCASE_PATH, SHOWCASE_MAX_BYTES, parseShowcase);
}

export function loadDvnsLawVersioningMeta(): DvnsLawVersioningMeta {
  return loadShowcase().meta;
}

export function loadDvnsLawGlobalStats(): DvnsLawGlobalStats {
  return loadShowcase().global_stats;
}

export function loadDvnsLawFeaturedActIndex(): readonly DvnsLawFeaturedActIndexEntry[] {
  return loadShowcase().featured_acts.map((act) => ({
    codice: act.codice,
    titolo: act.titolo,
    tipo: act.tipo,
    gu_date: act.gu_date,
    total_commits: act.total_commits,
    total_current_nodes: act.total_current_nodes,
    total_diffs: act.total_diffs,
    total_inverse_impacts: act.total_inverse_impacts,
  }));
}

export function loadDvnsLawFeaturedAct(codice: string): DvnsLawFeaturedAct | null {
  const normalized = codice.trim();
  if (!normalized) return null;
  return loadShowcase().featured_acts.find((act) => act.codice === normalized) ?? null;
}

export function listDvnsLawFeaturedCodici(): readonly string[] {
  return loadShowcase().featured_acts.map((act) => act.codice);
}