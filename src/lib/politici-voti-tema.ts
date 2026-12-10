import { join } from "node:path";
import { z } from "zod";
import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import {
  parseCameraAttiVotiSnapshot,
  type CameraAct,
  type CameraAttiVotiSnapshot,
  type CameraFinalVote,
} from "@/lib/data/camera-atti-voti-contract";
import {
  parseSenatoAttiVotiSnapshot,
  type SenatoAct,
  type SenatoAttiVotiSnapshot,
  type SenatoFinalVote,
} from "@/lib/data/senato-atti-voti-contract";
import {
  parsePoliticiCameraSnapshot,
  type PoliticiCameraSnapshot,
} from "@/lib/data/politici-camera-contract";
import {
  parsePoliticiSenatoSnapshot,
  type PoliticiSenatoSnapshot,
} from "@/lib/data/politici-senato-contract";
import {
  findRepublicPerson,
  getRepubblicaGraph,
  type RepublicActVote,
} from "@/lib/politici-repubblica";
import {
  addRepublicVoteState,
  emptyRepublicVoteStateCounts,
  REPUBLIC_VOTE_STATE_META,
  type RepublicVoteStateCounts,
} from "@/lib/politici-vote-states";
import {
  VOTE_THEMES,
  type VoteThemeDefinition,
} from "@/lib/politici-voti-tema-catalog";

export { VOTE_THEMES, type VoteThemeDefinition } from "@/lib/politici-voti-tema-catalog";

const IT_COLLATOR = new Intl.Collator("it");
const IT_BASE_COLLATOR = new Intl.Collator("it", { sensitivity: "base" });

// --------------------------------------------------------------------------- //
// Lazy shared snapshot loaders and indexes
// --------------------------------------------------------------------------- //

function getCameraSnapshot(): CameraAttiVotiSnapshot {
  return readCachedJsonSnapshot(
    "camera-atti-voti-xix",
    join(process.cwd(), "src/data/generated/camera-atti-voti-xix.json"),
    16 * 1024 * 1024,
    parseCameraAttiVotiSnapshot,
  );
}

function getCameraPeopleSnapshot(): PoliticiCameraSnapshot {
  return readCachedJsonSnapshot(
    "politici-camera-xix",
    join(process.cwd(), "src/data/generated/politici-camera-xix.json"),
    4 * 1024 * 1024,
    parsePoliticiCameraSnapshot,
  );
}

function getSenatoSnapshot(): SenatoAttiVotiSnapshot {
  return readCachedJsonSnapshot(
    "senato-atti-voti-xix",
    join(process.cwd(), "src/data/generated/senato-atti-voti-xix.json"),
    16 * 1024 * 1024,
    parseSenatoAttiVotiSnapshot,
  );
}

function getSenatoPeopleSnapshot(): PoliticiSenatoSnapshot {
  return readCachedJsonSnapshot(
    "politici-senato-xix",
    join(process.cwd(), "src/data/generated/politici-senato-xix.json"),
    4 * 1024 * 1024,
    parsePoliticiSenatoSnapshot,
  );
}

let cachedCameraVoteById: Map<string, CameraFinalVote> | null = null;
function getCameraVoteById() {
  if (cachedCameraVoteById) return cachedCameraVoteById;
  cachedCameraVoteById = new Map(getCameraSnapshot().finalVotes.map((vote) => [vote.id, vote]));
  return cachedCameraVoteById;
}

let cachedSenatoVoteById: Map<string, SenatoFinalVote> | null = null;
function getSenatoVoteById() {
  if (cachedSenatoVoteById) return cachedSenatoVoteById;
  cachedSenatoVoteById = new Map(getSenatoSnapshot().finalVotes.map((vote) => [vote.id, vote]));
  return cachedSenatoVoteById;
}

let cachedSenatoActsByVoteId: Map<string, SenatoAct[]> | null = null;
function getSenatoActsByVoteId() {
  if (cachedSenatoActsByVoteId) return cachedSenatoActsByVoteId;
  const map = new Map<string, SenatoAct[]>();
  for (const act of getSenatoSnapshot().acts) {
    for (const voteId of act.finalVoteIds) {
      let linked = map.get(voteId);
      if (!linked) {
        linked = [];
        map.set(voteId, linked);
      }
      linked.push(act);
    }
  }
  cachedSenatoActsByVoteId = map;
  return map;
}

let cachedCameraMembershipsByDeputy: Map<string, PoliticiCameraSnapshot["groupMemberships"]> | null = null;
function getCameraMembershipsByDeputy() {
  if (cachedCameraMembershipsByDeputy) return cachedCameraMembershipsByDeputy;
  cachedCameraMembershipsByDeputy = Map.groupBy(
    getCameraPeopleSnapshot().groupMemberships,
    (membership) => membership.deputyId,
  );
  return cachedCameraMembershipsByDeputy;
}

let cachedSenatoMembershipsBySenator: Map<string, PoliticiSenatoSnapshot["groupMemberships"]> | null = null;
function getSenatoMembershipsBySenator() {
  if (cachedSenatoMembershipsBySenator) return cachedSenatoMembershipsBySenator;
  cachedSenatoMembershipsBySenator = Map.groupBy(
    getSenatoPeopleSnapshot().groupMemberships,
    (membership) => membership.senatorId,
  );
  return cachedSenatoMembershipsBySenator;
}

let cachedSenatoNamesByGroup: Map<string, PoliticiSenatoSnapshot["groupNames"]> | null = null;
function getSenatoNamesByGroup() {
  if (cachedSenatoNamesByGroup) return cachedSenatoNamesByGroup;
  cachedSenatoNamesByGroup = Map.groupBy(
    getSenatoPeopleSnapshot().groupNames,
    (name) => name.groupId,
  );
  return cachedSenatoNamesByGroup;
}

const curatedCatalogSchema = z.object({
  schemaVersion: z.literal(1),
  allowedPositionHosts: z.array(z.string().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/u)).min(1),
  comparisons: z.array(z.object({
    id: z.string().regex(/^[a-z0-9-]+$/u),
    chamber: z.enum(["camera", "senato"]),
    subject: z.object({ kind: z.enum(["person", "group"]), id: z.string().trim().min(1) }).strict(),
    position: z.object({
      date: z.iso.date(),
      summary: z.string().trim().min(1),
      sourceLabel: z.string().trim().min(1),
      sourceUrl: z.url(),
    }).strict(),
    actId: z.string().min(1),
    voteId: z.string().min(1),
    voteSourceUrl: z.url(),
  }).strict()).min(1),
}).strict();

export type ThemeVoteRow = {
  voteId: string;
  actId: string;
  actNumber: string;
  actTitle: string;
  officialPage: string;
  date: string;
  approved: boolean;
  confidenceVote: boolean;
  favorevoli: number;
  contrari: number;
  astenuti: number;
  ownVote: RepublicActVote;
  matchedNeedles: string[];
  linkedActs?: ThemeLinkedAct[];
};

export type ThemeLinkedAct = {
  id: string;
  number: string;
  title: string;
  officialPage: string;
};

export type ThemeVoteSummary = RepublicVoteStateCounts & {
  totale: number;
};

export type ThemeOptionStats = VoteThemeDefinition & {
  chamberVotes: number;
  expressedVotes: number;
};

export type ThemeYearBucket = RepublicVoteStateCounts & {
  year: string;
  events: number;
  cameraEvents: number;
  senatoEvents: number;
};

export type ThemeVotesResult = {
  personId: string;
  chamber: "camera" | "senato";
  theme: VoteThemeDefinition | null;
  query: string | null;
  periodLabel: string;
  observedDate: string;
  sourceUrl: string;
  sourceLabel: string;
  licenseLabel: string;
  summary: ThemeVoteSummary;
  votes: ThemeVoteRow[];
  years: ThemeYearBucket[];
  themes: ThemeOptionStats[];
  caveats: string[];
};

export type ThemeEventVoter = {
  personId: string;
  name: string;
  groupLabel: string | null;
  ownVote: RepublicActVote;
};

export type ThemeHistoryEventBase = {
  voteId: string;
  chamber: "camera" | "senato";
  actId: string;
  actNumber: string;
  actTitle: string;
  officialPage: string;
  date: string;
  approved: boolean;
  confidenceVote: boolean;
  favorevoli: number;
  contrari: number;
  astenuti: number;
  matchedNeedles: string[];
  linkedActs?: ThemeLinkedAct[];
};

export type ThemeHistoryEvent = ThemeHistoryEventBase & {
  /** Voti individuali espressi nel perimetro filtrato (F/C/A). */
  voters: {
    favorevoli: ThemeEventVoter[];
    contrari: ThemeEventVoter[];
    astenuti: ThemeEventVoter[];
  };
  groupVotes: ThemeGroupVote[];
};

export type ThemeGroupVote = {
  groupId: string | null;
  groupLabel: string;
  favorevoli: number;
  contrari: number;
  astenuti: number;
};

export type ThemeHistoryMember = {
  personId: string;
  name: string;
  chamber: "camera" | "senato";
  groupLabel: string | null;
  summary: ThemeVoteSummary;
  expressedVotes: number;
  years: ThemeYearBucket[];
  otherVotes: Record<string, Exclude<RepublicActVote, "F" | "C" | "A" | "non-rilevato">>;
};

export type ThemeChamberFilter = "tutti" | "camera" | "senato";

export type ThemeHistoryCoverage = Record<"camera" | "senato", {
  periodLabel: string;
  observedDate: string;
  acquiredAt: string;
  included: number;
  excluded: number;
}>;

export type ThemeHistoryResult = {
  theme: VoteThemeDefinition | null;
  query: string | null;
  personQuery: string | null;
  chamber: ThemeChamberFilter;
  expressedOnly: boolean;
  coverage: ThemeHistoryCoverage;
  cameraSourceUrl: string;
  cameraSourceLabel: string;
  senatoSourceUrl: string;
  senatoSourceLabel: string;
  senatoGroupSourceUrl: string;
  senatoGroupSourceLabel: string;
  events: ThemeHistoryEvent[];
  comparisons: CuratedComparison[];
  years: ThemeYearBucket[];
  members: ThemeHistoryMember[];
  themes: Array<VoteThemeDefinition & { chamberVotes: number }>;
  caveats: string[];
};

type IndexedVote = {
  event: ThemeHistoryEventBase;
  votesByNumericId: Readonly<Record<string, string>>;
};

function stripMarkup(value: string): string {
  return value.replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ").trim();
}

function normalizeNeedle(value: string): string {
  return value
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

type CompiledNeedle = Readonly<{
  raw: string;
  isPhrase: boolean;
  regex: RegExp | null;
  stem: string;
  allowPrefix: boolean;
}>;

type PreparedActTitle = Readonly<{
  cleanTitle: string;
  haystack: string;
  tokens: readonly string[];
  tokenSet: ReadonlySet<string>;
}>;

const MAX_COMPILED_NEEDLE_CACHE = 256;
const compiledNeedleCache = new Map<string, CompiledNeedle | null>();

function cacheCompiledNeedle(needle: string, compiled: CompiledNeedle | null): CompiledNeedle | null {
  if (compiledNeedleCache.size >= MAX_COMPILED_NEEDLE_CACHE) {
    const oldest = compiledNeedleCache.keys().next().value;
    if (oldest !== undefined) compiledNeedleCache.delete(oldest);
  }
  compiledNeedleCache.set(needle, compiled);
  return compiled;
}

function compileNeedle(needle: string): CompiledNeedle | null {
  const existing = compiledNeedleCache.get(needle);
  if (existing !== undefined) return existing;
  const n = normalizeNeedle(needle);
  if (!n) {
    return cacheCompiledNeedle(needle, null);
  }
  const parts = n.split(/\s+/u).filter(Boolean);
  let compiled: CompiledNeedle;
  if (parts.length > 1) {
    const pattern = parts.map(escapeRegExp).join("\\s+");
    compiled = {
      raw: needle,
      isPhrase: true,
      regex: new RegExp(`(?:^|\\s)${pattern}(?:$|\\s)`, "u"),
      stem: "",
      allowPrefix: false,
    };
  } else {
    const stem = parts[0]!;
    compiled = {
      raw: needle,
      isPhrase: false,
      regex: null,
      stem,
      allowPrefix: stem.length >= 4,
    };
  }
  return cacheCompiledNeedle(needle, compiled);
}

function matchesCompiledNeedle(prepared: PreparedActTitle, compiled: CompiledNeedle | null): boolean {
  if (!compiled) return false;
  if (compiled.isPhrase) return compiled.regex!.test(prepared.haystack);
  if (prepared.tokenSet.has(compiled.stem)) return true;
  if (!compiled.allowPrefix) return false;
  const tokens = prepared.tokens;
  const stem = compiled.stem;
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i]!.startsWith(stem)) return true;
  }
  return false;
}

function prepareActTitle(title: string): PreparedActTitle {
  const cleanTitle = stripMarkup(title);
  const haystack = normalizeNeedle(cleanTitle);
  const tokens = haystack ? haystack.split(/\s+/u).filter(Boolean) : [];
  return {
    cleanTitle,
    haystack,
    tokens,
    tokenSet: new Set(tokens),
  };
}

let cachedPreparedCameraActs: readonly { act: CameraAct; prepared: PreparedActTitle }[] | null = null;
function getPreparedCameraActs() {
  if (cachedPreparedCameraActs) return cachedPreparedCameraActs;
  const out: Array<{ act: CameraAct; prepared: PreparedActTitle }> = [];
  for (const act of getCameraSnapshot().acts) {
    if (!act.title || act.finalVoteIds.length === 0) continue;
    const prepared = prepareActTitle(act.title);
    if (prepared.haystack) out.push({ act, prepared });
  }
  cachedPreparedCameraActs = out;
  return out;
}

let cachedPreparedSenatoActs: readonly { act: SenatoAct; prepared: PreparedActTitle }[] | null = null;
function getPreparedSenatoActs() {
  if (cachedPreparedSenatoActs) return cachedPreparedSenatoActs;
  const out: Array<{ act: SenatoAct; prepared: PreparedActTitle }> = [];
  for (const act of getSenatoSnapshot().acts) {
    if (!act.title || act.finalVoteIds.length === 0) continue;
    const prepared = prepareActTitle(act.title);
    if (prepared.haystack) out.push({ act, prepared });
  }
  cachedPreparedSenatoActs = out;
  return out;
}

function matchPreparedTitle(
  prepared: PreparedActTitle,
  compiledNeedles: readonly (CompiledNeedle | null)[],
  compiledRefine: readonly (CompiledNeedle | null)[],
): string[] {
  for (let i = 0; i < compiledRefine.length; i += 1) {
    if (!matchesCompiledNeedle(prepared, compiledRefine[i]!)) return [];
  }
  let matched: string[] | null = null;
  for (let i = 0; i < compiledNeedles.length; i += 1) {
    const compiled = compiledNeedles[i]!;
    if (matchesCompiledNeedle(prepared, compiled)) {
      if (!matched) matched = [compiled.raw];
      else matched.push(compiled.raw);
    }
  }
  return matched ?? [];
}

function emptySummary(): ThemeVoteSummary {
  return { totale: 0, ...emptyRepublicVoteStateCounts() };
}

function accumulate(summary: ThemeVoteSummary, ownVote: RepublicActVote): void {
  summary.totale += 1;
  addRepublicVoteState(summary, ownVote);
}

function yearOf(date: string): string | null {
  const match = /^(\d{4})-/u.exec(date);
  return match?.[1] ?? null;
}

function emptyYearBucket(year: string): ThemeYearBucket {
  return {
    year,
    events: 0,
    cameraEvents: 0,
    senatoEvents: 0,
    ...emptyRepublicVoteStateCounts(),
  };
}

function accumulateYear(
  bucket: ThemeYearBucket,
  ownVote: RepublicActVote | null,
  chamber: "camera" | "senato" | null,
): void {
  bucket.events += 1;
  if (chamber === "camera") bucket.cameraEvents += 1;
  if (chamber === "senato") bucket.senatoEvents += 1;
  if (ownVote !== null) addRepublicVoteState(bucket, ownVote);
}

function yearsFromRows(
  rows: ReadonlyArray<{ date: string; ownVote: RepublicActVote; chamber?: "camera" | "senato" }>,
): ThemeYearBucket[] {
  const byYear = new Map<string, ThemeYearBucket>();
  for (const row of rows) {
    const year = yearOf(row.date);
    if (!year) continue;
    const bucket = byYear.get(year) ?? emptyYearBucket(year);
    accumulateYear(bucket, row.ownVote, row.chamber ?? null);
    byYear.set(year, bucket);
  }
  return [...byYear.values()].sort((left, right) => right.year.localeCompare(left.year));
}

function yearsFromEvents(events: readonly ThemeHistoryEvent[]): ThemeYearBucket[] {
  const byYear = new Map<string, ThemeYearBucket>();
  for (const event of events) {
    const year = yearOf(event.date);
    if (!year) continue;
    const bucket = byYear.get(year) ?? emptyYearBucket(year);
    accumulateYear(bucket, null, event.chamber);
    byYear.set(year, bucket);
  }
  return [...byYear.values()].sort((left, right) => right.year.localeCompare(left.year));
}

function sortVotes(rows: ThemeVoteRow[]): ThemeVoteRow[] {
  return [...rows].sort((left, right) => {
    const byDate = right.date.localeCompare(left.date);
    if (byDate !== 0) return byDate;
    return IT_COLLATOR.compare(left.actNumber, right.actNumber);
  });
}

function summarizeRows(rows: readonly ThemeVoteRow[]): ThemeVoteSummary {
  const summary = emptySummary();
  for (const vote of rows) accumulate(summary, vote.ownVote);
  return summary;
}

function expressedCount(summary: ThemeVoteSummary): number {
  return summary.favorevoli + summary.contrari + summary.astenuti;
}

function cameraGroupAt(numericId: string, date: string): string | null {
  const list = getCameraMembershipsByDeputy().get(`d${numericId}_19`);
  if (!list) return null;
  let found: string | null = null;
  for (let i = 0; i < list.length; i += 1) {
    const m = list[i]!;
    if (m.startDate <= date && (m.endDate === null || date < m.endDate)) {
      if (found !== null) return null;
      found = m.groupId;
    }
  }
  return found;
}

function senatoGroupAt(numericId: string, date: string): string | null {
  const list = getSenatoMembershipsBySenator().get(numericId);
  if (!list) return null;
  let found: string | null = null;
  for (let i = 0; i < list.length; i += 1) {
    const m = list[i]!;
    if (m.startDate <= date && (m.endDate === null || date <= m.endDate)) {
      if (found === null) found = m.groupId;
      else if (found !== m.groupId) return null;
    }
  }
  return found;
}

function senatoGroupLabel(groupId: string | null, date: string, compact = false): string {
  if (!groupId) return "Gruppo non determinato";
  const list = getSenatoNamesByGroup().get(groupId);
  if (!list) return "Gruppo non determinato";
  let match: PoliticiSenatoSnapshot["groupNames"][number] | null = null;
  for (let i = 0; i < list.length; i += 1) {
    const n = list[i]!;
    if (n.startDate <= date && (n.endDate === null || date <= n.endDate)) {
      if (match !== null) return "Gruppo non determinato";
      match = n;
    }
  }
  if (!match) return "Gruppo non determinato";
  return (compact ? match.shortLabel : match.label) ?? match.label;
}

function trustedHost(url: string, owners: readonly string[]): boolean {
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  return parsed.protocol === "https:"
    && owners.some((owner) => host === owner || host.endsWith(`.${owner}`));
}

export function parseCuratedComparisonCatalog(input: unknown) {
  const cameraSnapshot = getCameraSnapshot();
  const senatoSnapshot = getSenatoSnapshot();
  const cameraPeopleSnapshot = getCameraPeopleSnapshot();
  const senatoPeopleSnapshot = getSenatoPeopleSnapshot();
  const cameraVoteById = getCameraVoteById();
  const senatoVoteById = getSenatoVoteById();
  const catalog = curatedCatalogSchema.parse(input);
  const ids = new Set<string>();
  const sources = new Set<string>();
  return catalog.comparisons.map((record) => {
    if (ids.has(record.id)) throw new Error(`Confronto curato duplicato: ${record.id}`);
    ids.add(record.id);
    const sourceKey = `${record.chamber}:${record.subject.kind}:${record.subject.id}:${record.voteId}:${record.position.sourceUrl}`;
    if (sources.has(sourceKey)) throw new Error(`Fonte duplicata nel confronto ${record.id}`);
    sources.add(sourceKey);
    if (!trustedHost(record.position.sourceUrl, catalog.allowedPositionHosts)
      || !trustedHost(record.voteSourceUrl, [record.chamber === "camera" ? "camera.it" : "senato.it"])) {
      throw new Error(`Fonte non ammessa nel confronto ${record.id}`);
    }

    const acts = record.chamber === "camera" ? cameraSnapshot.acts : senatoSnapshot.acts;
    const vote = (record.chamber === "camera" ? cameraVoteById : senatoVoteById).get(record.voteId);
    const act = acts.find((item) => item.id === record.actId);
    if (!vote || !act?.finalVoteIds.includes(record.voteId)) {
      throw new Error(`Atto o votazione non risolti nel confronto ${record.id}`);
    }

    let label: string;
    let voteState: "F" | "C" | "A" | null = null;
    if (record.subject.kind === "person") {
      if (record.chamber === "camera") {
        const person = cameraPeopleSnapshot.deputies.find((item) => `dep-${item.numericId}` === record.subject.id);
        if (!person) throw new Error(`Persona non risolta nel confronto ${record.id}`);
        label = person.displayName;
        const state = vote.votes[person.numericId];
        if (state === "F" || state === "C" || state === "A") voteState = state;
      } else {
        const person = senatoPeopleSnapshot.senators.find((item) => `sen-${item.id}` === record.subject.id);
        if (!person) throw new Error(`Persona non risolta nel confronto ${record.id}`);
        label = person.displayName;
        const state = vote.votes[person.id.slice(1)];
        if (state === "F" || state === "C" || state === "A") voteState = state;
      }
      if (!voteState) throw new Error(`Voto personale non espresso nel confronto ${record.id}`);
    } else {
      const group = record.chamber === "camera"
        ? cameraPeopleSnapshot.groups.find((item) => item.id === record.subject.id)
        : senatoPeopleSnapshot.groups.find((item) => item.id === record.subject.id);
      if (!group || !Object.entries(vote.votes).some(([numericId, state]) =>
        (state === "F" || state === "C" || state === "A")
        && (record.chamber === "camera" ? cameraGroupAt(numericId, vote.date) : senatoGroupAt(numericId, vote.date)) === record.subject.id)) {
        throw new Error(`Gruppo senza voti espressi nel confronto ${record.id}`);
      }
      label = record.chamber === "camera" ? group.label : senatoGroupLabel(group.id, vote.date);
    }
    return { ...record, subject: { ...record.subject, label }, voteState };
  });
}

export type CuratedComparison = ReturnType<typeof parseCuratedComparisonCatalog>[number];

function getCuratedComparisons(): CuratedComparison[] {
  return readCachedJsonSnapshot(
    "politici-confronti-curati",
    join(process.cwd(), "src/data/politici-confronti-curati.json"),
    512 * 1024,
    parseCuratedComparisonCatalog,
  );
}

/** Index matching final votes once; reuse vote maps for every parliamentarian. */
const fixedThemeVoteIndexes = new Map<string, readonly IndexedVote[]>();

function indexChamberVotes(
  chamber: "camera" | "senato",
  needles: readonly string[],
  refineNeedles: readonly string[] = [],
): readonly IndexedVote[] {
  if (needles.length === 0) return [];
  const fixedTheme = refineNeedles.length === 0
    ? VOTE_THEMES.find((theme) => theme.needles === needles)
    : null;
  const cacheKey = fixedTheme ? `${chamber}:${fixedTheme.id}` : null;
  const cached = cacheKey ? fixedThemeVoteIndexes.get(cacheKey) : undefined;
  if (cached) return cached;
  const compiledNeedles = needles.map(compileNeedle);
  const compiledRefine = refineNeedles.length > 0 ? refineNeedles.map(compileNeedle) : [];
  const indexed = new Map<string, IndexedVote>();
  const finish = () => {
    const result = [...indexed.values()];
    if (cacheKey) fixedThemeVoteIndexes.set(cacheKey, result);
    return result;
  };
  if (chamber === "camera") {
    const cameraVoteById = getCameraVoteById();
    const preparedActs = getPreparedCameraActs();
    for (let i = 0; i < preparedActs.length; i += 1) {
      const { act, prepared } = preparedActs[i]!;
      const matched = matchPreparedTitle(prepared, compiledNeedles, compiledRefine);
      if (matched.length === 0) continue;
      for (const voteId of act.finalVoteIds) {
        const vote = cameraVoteById.get(voteId);
        if (!vote) continue;
        indexed.set(vote.id, {
          event: {
            voteId: vote.id,
            chamber: "camera",
            actId: act.id,
            actNumber: act.number,
            actTitle: prepared.cleanTitle,
            officialPage: act.officialPage,
            date: vote.date,
            approved: vote.approved,
            confidenceVote: vote.confidenceVote,
            favorevoli: vote.favorevoli,
            contrari: vote.contrari,
            astenuti: vote.astenuti,
            matchedNeedles: matched,
          },
          votesByNumericId: vote.votes,
        });
      }
    }
    return finish();
  }
  const senatoVoteById = getSenatoVoteById();
  const senatoActsByVoteId = getSenatoActsByVoteId();
  const preparedActs = getPreparedSenatoActs();
  for (let i = 0; i < preparedActs.length; i += 1) {
    const { act, prepared } = preparedActs[i]!;
    const matched = matchPreparedTitle(prepared, compiledNeedles, compiledRefine);
    if (matched.length === 0) continue;
    for (const voteId of act.finalVoteIds) {
      const vote = senatoVoteById.get(voteId);
      if (!vote) continue;
      const previous = indexed.get(vote.id);
      if (previous) {
        previous.event.matchedNeedles = [...new Set([...previous.event.matchedNeedles, ...matched])];
        continue;
      }
      indexed.set(vote.id, {
        event: {
          voteId: vote.id,
          chamber: "senato",
          actId: act.id,
          actNumber: act.number,
          actTitle: prepared.cleanTitle,
          officialPage: act.officialPage,
          date: vote.date,
          approved: vote.approved,
          confidenceVote: false,
          favorevoli: vote.favorevoli,
          contrari: vote.contrari,
          astenuti: vote.astenuti,
          matchedNeedles: matched,
          linkedActs: (senatoActsByVoteId.get(voteId) ?? []).map((linked) => ({
            id: linked.id,
            number: linked.number,
            title: stripMarkup(linked.title ?? `Disegno ${linked.number}`),
            officialPage: linked.officialPage,
          })),
        },
        votesByNumericId: vote.votes,
      });
    }
  }
  return finish();
}

function personRows(
  chamber: "camera" | "senato",
  numericId: string,
  needles: readonly string[],
  refineNeedles: readonly string[] = [],
): ThemeVoteRow[] {
  return indexChamberVotes(chamber, needles, refineNeedles).map((item) => ({
    ...item.event,
    ownVote: (item.votesByNumericId[numericId] ?? "non-rilevato") as RepublicActVote,
  }));
}

function themeStatsForPerson(
  chamber: "camera" | "senato",
  numericId: string,
): ThemeOptionStats[] {
  return VOTE_THEMES.map((theme) => {
    const indexed = indexChamberVotes(chamber, theme.needles);
    const summary = emptySummary();
    for (const item of indexed) {
      accumulate(summary, (item.votesByNumericId[numericId] ?? "non-rilevato") as RepublicActVote);
    }
    return {
      ...theme,
      chamberVotes: indexed.length,
      expressedVotes: expressedCount(summary),
    };
  });
}

let cachedThemeInventory: Array<VoteThemeDefinition & { chamberVotes: number }> | null = null;

function chamberThemeInventory(): Array<VoteThemeDefinition & { chamberVotes: number }> {
  if (cachedThemeInventory) return cachedThemeInventory;
  cachedThemeInventory = VOTE_THEMES.map((theme) => ({
    ...theme,
    chamberVotes:
      indexChamberVotes("camera", theme.needles).length
      + indexChamberVotes("senato", theme.needles).length,
  }));
  return cachedThemeInventory;
}

function resolveNeedles(themeId: string | null, queryRaw: string | null): {
  theme: VoteThemeDefinition | null;
  needles: readonly string[];
  refineNeedles: string[];
} | null {
  const theme = themeId ? VOTE_THEMES.find((item) => item.id === themeId) ?? null : null;
  if (themeId && !theme) return null;
  const queryNeedles = queryRaw && normalizeNeedle(queryRaw).length >= 3
    ? [normalizeNeedle(queryRaw)]
    : [];
  // Theme needles are OR'd; a free-text `q` with a theme *refines* (AND), it does not widen.
  if (theme) {
    return { theme, needles: theme.needles, refineNeedles: queryNeedles };
  }
  return { theme: null, needles: queryNeedles, refineNeedles: [] };
}

function numericIdFor(personId: string, chamber: "camera" | "senato"): string | null {
  if (chamber === "camera" && personId.startsWith("dep-")) return personId.slice("dep-".length);
  if (chamber === "senato" && personId.startsWith("sen-s")) return personId.slice("sen-s".length);
  return null;
}

const CAVEATS = [
  "I temi raggruppano votazioni finali il cui titolo ufficiale contiene le parole chiave del tema: non sono una classificazione ufficiale di Camera o Senato.",
  "Gli snapshot della XIX legislatura includono votazioni finali su atti parlamentari e governativi verificati; al Senato restano fuori gli altri tipi di iniziativa e gli atti senza una fase Senato ammissibile.",
  "Una ricerca senza votazioni finali collegate non prova assenza di attività sul tema: molte proposte non arrivano al voto d’aula nello snapshot.",
  "Il voto individuale segue i codici ufficiali della fonte: mancata partecipazione, presenza senza voto, missione o congedo e dato non rilevato restano stati distinti.",
  "Se una persona non compare nelle liste nominali della votazione, il dato resta «non rilevato»: non viene trasformato in assenza o mancata partecipazione.",
  "Gli snapshot non includono uno storico completo dei mandati: «fuori mandato» resta non disponibile, distinto dallo zero e dal dato non rilevato.",
  "La distribuzione per gruppo usa le appartenenze ufficiali alla data del voto: Camera e Senato conservano le rispettive semantiche temporali. Le denominazioni Camera vengono dal roster corrente e possono riflettere nomi successivi; quelle Senato sono storiche.",
  "La distribuzione conta tutti i voti nominali, anche di ex parlamentari; l'elenco delle persone mostra soltanto il roster corrente nel perimetro dei filtri. Il gruppo nell'elenco è corrente, quello accanto a un voto è storico.",
] as const;

export function listVoteThemesForChamber(chamber: "camera" | "senato") {
  return VOTE_THEMES.map((theme) => ({
    ...theme,
    chamberVotes: indexChamberVotes(chamber, theme.needles).length,
  }));
}

export function getRepubblicaThemeVotes(options: {
  personId: string;
  themeId?: string | null;
  query?: string | null;
}): ThemeVotesResult | null {
  const person = findRepublicPerson(options.personId);
  if (!person || (person.chamberId !== "camera" && person.chamberId !== "senato")) return null;

  const chamber = person.chamberId;
  const themeId = options.themeId?.trim() || null;
  const queryRaw = options.query?.trim() || null;
  const resolved = resolveNeedles(themeId, queryRaw);
  if (!resolved) return null;
  const { theme, needles, refineNeedles } = resolved;
  const numericId = numericIdFor(person.id, chamber);
  if (!numericId) return null;

  const votes = needles.length === 0
    ? []
    : sortVotes(personRows(chamber, numericId, needles, refineNeedles));

  const summary = summarizeRows(votes);
  const cameraSnapshot = chamber === "camera" ? getCameraSnapshot() : null;
  const senatoSnapshot = chamber === "senato" ? getSenatoSnapshot() : null;
  const source = chamber === "camera" ? cameraSnapshot!.provenance : senatoSnapshot!.provenance;
  const period = chamber === "camera" ? cameraSnapshot!.period : senatoSnapshot!.period;

  return {
    personId: person.id,
    chamber,
    theme,
    query: queryRaw,
    periodLabel: period.label,
    observedDate: period.observedDate,
    sourceUrl: source.landingUrl,
    sourceLabel: source.title,
    licenseLabel: source.license,
    summary,
    votes,
    years: yearsFromRows(votes.map((vote) => ({ date: vote.date, ownVote: vote.ownVote, chamber }))),
    themes: themeStatsForPerson(chamber, numericId),
    caveats: [...CAVEATS],
  };
}

const MAX_THEME_HISTORY_CACHE = 128;
const themeHistoryCache = new Map<string, ThemeHistoryResult>();

export function getThemeVoteHistory(options: {
  themeId?: string | null;
  query?: string | null;
  personQuery?: string | null;
  chamber?: ThemeChamberFilter | null;
  expressedOnly?: boolean | null;
}): ThemeHistoryResult | null {
  const themeId = options?.themeId?.trim() || null;
  const queryRaw = options?.query?.trim() || null;
  const personQueryRaw = options?.personQuery?.trim() || null;
  const chamber: ThemeChamberFilter = options?.chamber === "camera" || options?.chamber === "senato"
    ? options.chamber
    : "tutti";
  const personTokens = personQueryRaw
    ? normalizeNeedle(personQueryRaw).split(/\s+/u).filter(Boolean)
    : [];
  // Default: only expressed voters, unless searching a name (include every state) or explicitly disabled.
  const expressedOnly = options?.expressedOnly === false
    ? false
    : options?.expressedOnly === true
      ? true
      : personTokens.length === 0;

  const resolved = resolveNeedles(themeId, queryRaw);
  if (!resolved) {
    return null;
  }

  const cacheKey = JSON.stringify([themeId, queryRaw, personQueryRaw, chamber, expressedOnly]);
  const cachedResult = themeHistoryCache.get(cacheKey);
  if (cachedResult !== undefined) return cachedResult;

  const { theme, needles, refineNeedles } = resolved;

  const cameraIndexed = chamber === "senato" ? [] : indexChamberVotes("camera", needles, refineNeedles);
  const senatoIndexed = chamber === "camera" ? [] : indexChamberVotes("senato", needles, refineNeedles);
  const indexedByKey = new Map<string, IndexedVote>();
  for (let i = 0; i < cameraIndexed.length; i += 1) {
    const item = cameraIndexed[i]!;
    indexedByKey.set(`camera:${item.event.voteId}`, item);
  }
  for (let i = 0; i < senatoIndexed.length; i += 1) {
    const item = senatoIndexed[i]!;
    indexedByKey.set(`senato:${item.event.voteId}`, item);
  }

  const members: ThemeHistoryMember[] = [];
  let events: ThemeHistoryEvent[] = [];
  let comparisons: CuratedComparison[] = [];

  if (indexedByKey.size > 0) {
    const graph = getRepubblicaGraph();
    const groups = new Map(graph.groups.map((group) => [group.id, group]));
    const votersByEvent = new Map<string, ThemeHistoryEvent["voters"]>();

    const historicalCameraGroupLabel = (groupId: string | null, compact = false): string => {
      if (groupId === null) return "Gruppo non determinato";
      const group = groups.get(`camera-${groupId}`);
      return (compact ? group?.shortLabel : group?.label) ?? "Gruppo non determinato";
    };

    const groupAt = (ch: "camera" | "senato", numericId: string, date: string): string | null =>
      ch === "camera" ? cameraGroupAt(numericId, date) : senatoGroupAt(numericId, date);

    const groupLabelAt = (ch: "camera" | "senato", groupId: string | null, date: string, compact = false): string =>
      ch === "camera"
        ? historicalCameraGroupLabel(groupId, compact)
        : senatoGroupLabel(groupId, date, compact);

    const groupVotes = (item: IndexedVote): ThemeGroupVote[] => {
      const buckets = new Map<string, ThemeGroupVote>();
      const votesMap = item.votesByNumericId;
      for (const numericId in votesMap) {
        if (!Object.hasOwn(votesMap, numericId)) continue;
        const vote = votesMap[numericId];
        if (vote !== "F" && vote !== "C" && vote !== "A") continue;
        const groupId = groupAt(item.event.chamber, numericId, item.event.date);
        const key = groupId ?? "unknown";
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = {
            groupId,
            groupLabel: groupLabelAt(item.event.chamber, groupId, item.event.date),
            favorevoli: 0,
            contrari: 0,
            astenuti: 0,
          };
          buckets.set(key, bucket);
        }
        bucket[REPUBLIC_VOTE_STATE_META[vote].countKey] += 1;
      }
      return [...buckets.values()].sort((left, right) => (
        (right.favorevoli + right.contrari + right.astenuti)
        - (left.favorevoli + left.contrari + left.astenuti)
        || IT_COLLATOR.compare(left.groupLabel, right.groupLabel)
      ));
    };

    const emptyVoters = (): ThemeHistoryEvent["voters"] => ({
      favorevoli: [],
      contrari: [],
      astenuti: [],
    });

    const ensureVoters = (key: string): ThemeHistoryEvent["voters"] => {
      let existing = votersByEvent.get(key);
      if (!existing) {
        existing = emptyVoters();
        votersByEvent.set(key, existing);
      }
      return existing;
    };

    for (const person of graph.people) {
      if (person.chamberId !== "camera" && person.chamberId !== "senato") continue;
      if (chamber !== "tutti" && person.chamberId !== chamber) continue;
      const numericId = numericIdFor(person.id, person.chamberId);
      if (!numericId) continue;
      if (personTokens.length > 0) {
        const haystack = normalizeNeedle(person.displayName);
        if (!personTokens.every((token) => haystack.includes(token))) continue;
      }

      const indexed = person.chamberId === "camera" ? cameraIndexed : senatoIndexed;
      if (indexed.length === 0) continue;

      const summary = emptySummary();
      const otherVotes: ThemeHistoryMember["otherVotes"] = {};
      const yearRows: Array<{ date: string; ownVote: RepublicActVote; chamber: "camera" | "senato" }> = [];
      const group = person.groupId ? groups.get(person.groupId) : null;
      const groupLabel = group?.shortLabel ?? group?.label ?? null;

      for (let i = 0; i < indexed.length; i += 1) {
        const item = indexed[i]!;
        const ownVote = (item.votesByNumericId[numericId] ?? "non-rilevato") as RepublicActVote;
        accumulate(summary, ownVote);
        if (ownVote !== "F" && ownVote !== "C" && ownVote !== "A" && ownVote !== "non-rilevato") {
          otherVotes[item.event.voteId] = ownVote;
        }
        yearRows.push({ date: item.event.date, ownVote, chamber: person.chamberId });
        if (ownVote === "F" || ownVote === "C" || ownVote === "A") {
          const eventGroupLabel = groupLabelAt(
            person.chamberId,
            groupAt(person.chamberId, numericId, item.event.date),
            item.event.date,
            true,
          );
          const voters = ensureVoters(`${item.event.chamber}:${item.event.voteId}`);
          voters[REPUBLIC_VOTE_STATE_META[ownVote].countKey].push({
            personId: person.id,
            name: person.displayName,
            groupLabel: eventGroupLabel,
            ownVote,
          });
        }
      }
      const expressed = expressedCount(summary);
      if (expressedOnly && expressed === 0) continue;

      members.push({
        personId: person.id,
        name: person.displayName,
        chamber: person.chamberId,
        groupLabel,
        summary,
        expressedVotes: expressed,
        years: yearsFromRows(yearRows),
        otherVotes,
      });
    }

    members.sort((left, right) =>
      right.expressedVotes - left.expressedVotes
      || IT_BASE_COLLATOR.compare(left.name, right.name)
      || left.personId.localeCompare(right.personId));

    for (const bucket of votersByEvent.values()) {
      for (const list of Object.values(bucket)) {
        list.sort((left, right) => IT_BASE_COLLATOR.compare(left.name, right.name)
          || left.personId.localeCompare(right.personId));
      }
    }

    events = [...indexedByKey.values()]
      .map((item) => ({
        ...item.event,
        groupVotes: groupVotes(item),
        voters: votersByEvent.get(`${item.event.chamber}:${item.event.voteId}`)
          ?? emptyVoters(),
      }))
      .sort((left, right) => {
        const byDate = right.date.localeCompare(left.date);
        if (byDate !== 0) return byDate;
        return IT_COLLATOR.compare(left.actNumber, right.actNumber);
      });

    const eventKeySet = new Set(events.map((event) => `${event.chamber}:${event.voteId}`));
    comparisons = getCuratedComparisons().filter((comparison) =>
      eventKeySet.has(`${comparison.chamber}:${comparison.voteId}`));
  }

  const cameraSnapshot = getCameraSnapshot();
  const senatoSnapshot = getSenatoSnapshot();
  const senatoPeopleSnapshot = getSenatoPeopleSnapshot();

  const result: ThemeHistoryResult = {
    theme,
    query: queryRaw,
    personQuery: personQueryRaw,
    chamber,
    expressedOnly,
    coverage: {
      camera: {
        periodLabel: cameraSnapshot.period.label,
        observedDate: cameraSnapshot.period.observedDate,
        acquiredAt: cameraSnapshot.provenance.acquiredAt,
        included: cameraSnapshot.coverage.finalVotes,
        excluded: cameraSnapshot.coverage.finalVotesExcluded,
      },
      senato: {
        periodLabel: senatoSnapshot.period.label,
        observedDate: senatoSnapshot.period.observedDate,
        acquiredAt: senatoSnapshot.provenance.acquiredAt,
        included: senatoSnapshot.coverage.finalVotes,
        excluded: senatoSnapshot.coverage.finalVotesOnOtherActs,
      },
    },
    cameraSourceUrl: cameraSnapshot.provenance.landingUrl,
    cameraSourceLabel: cameraSnapshot.provenance.title,
    senatoSourceUrl: senatoSnapshot.provenance.landingUrl,
    senatoSourceLabel: senatoSnapshot.provenance.title,
    senatoGroupSourceUrl: senatoPeopleSnapshot.source.groupHistory.endpointUrl,
    senatoGroupSourceLabel: `Senato · storico gruppi parlamentari (acquisito il ${senatoPeopleSnapshot.source.groupHistory.observedDate})`,
    events,
    comparisons,
    years: yearsFromEvents(events),
    members,
    themes: chamberThemeInventory(),
    caveats: [...CAVEATS],
  };

  if (themeHistoryCache.size >= MAX_THEME_HISTORY_CACHE) {
    const oldest = themeHistoryCache.keys().next().value;
    if (oldest !== undefined) themeHistoryCache.delete(oldest);
  }
  themeHistoryCache.set(cacheKey, result);
  return result;
}

export const __testOnly_cameraGroupAt = cameraGroupAt;
export const __testOnly_senatoGroupAt = senatoGroupAt;
