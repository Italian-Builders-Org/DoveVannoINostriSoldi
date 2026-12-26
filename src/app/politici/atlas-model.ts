import type { RepublicMap, RepublicMapPerson } from "@/lib/politici-repubblica";

export type GraphSelection =
  | { kind: "overview"; }
  | { kind: "person"; id: string; }
  | { kind: "group"; id: string; }
  | { kind: "institution"; id: string; };
export type AtlasScope = "camera" | "senato" | "governo" | "repubblica" | "grafo" | "presenze" | "condanne" | "storico-voti";
export type AtlasMode = "mappa" | "elenco";
export type RoleFilter = "tutti" | "governo" | "presidenza" | "capigruppo";
/** Legislatures read per chamber from the official sources (#556). */
export type TermFilter = "tutti" | "primo-ramo" | "primo-parlamento" | "gia-parlamento";
/** Group changes in the XIX, from the chambers' dated adhesions (#556). */
export type GroupChangeFilter = "tutti" | "cambio" | "nessun-cambio";
export type ThemeChamberFilter = "tutti" | "camera" | "senato";
export type AtlasPanelTab = "profilo" | "atti" | "temi" | "notizie";
export type AtlasState = {
  scope: AtlasScope;
  selection: GraphSelection;
  mode: AtlasMode;
  query: string;
  family: string | null;
  role: RoleFilter;
  term: TermFilter;
  groupChange: GroupChangeFilter;
  /** Tema attivo nella vista Storico voti (e deep-link). */
  themeId: string | null;
  themeChamber: ThemeChamberFilter;
  /** Solo parlamentari con almeno un voto espresso F/C/A sul tema. */
  themeExpressedOnly: boolean;
  /** Tab iniziale della scheda persona (es. da Storico voti). */
  panelTab: AtlasPanelTab | null;
  /** Hemicycle composition on this day of the XIX (#556); `null` shows today. */
  asOf: string | null;
};
export type SearchHit = { key: string; label: string; detail: string; selection: GraphSelection; };

export const SCOPES: ReadonlyArray<{ id: AtlasScope; label: string; }> = [
  { id: "storico-voti", label: "Storico voti" },
  { id: "camera", label: "Camera" },
  { id: "senato", label: "Senato" },
  { id: "governo", label: "Governo" },
  { id: "repubblica", label: "Repubblica" },
  { id: "grafo", label: "Grafo" },
  { id: "presenze", label: "Presenze" },
  { id: "condanne", label: "Condanne" },
];
export const ROLES: ReadonlyArray<{ id: RoleFilter; label: string; }> = [
  { id: "tutti", label: "Tutti gli incarichi" },
  { id: "governo", label: "Membri del Governo" },
  { id: "presidenza", label: "Presidenze e uffici" },
  { id: "capigruppo", label: "Capigruppo" },
];
export const TERMS: ReadonlyArray<{ id: TermFilter; label: string; }> = [
  { id: "tutti", label: "Tutte le legislature" },
  { id: "primo-ramo", label: "Prima nel ramo" },
  { id: "primo-parlamento", label: "Prima in Parlamento" },
  { id: "gia-parlamento", label: "Anche prima della XIX" },
];
export const GROUP_CHANGES: ReadonlyArray<{ id: GroupChangeFilter; label: string; }> = [
  { id: "tutti", label: "Tutti i percorsi" },
  { id: "cambio", label: "Ha cambiato gruppo" },
  { id: "nessun-cambio", label: "Nessun cambio di gruppo" },
];
export const THEME_CHAMBERS: ReadonlyArray<{ id: ThemeChamberFilter; label: string; }> = [
  { id: "tutti", label: "Camera e Senato" },
  { id: "camera", label: "Solo Camera" },
  { id: "senato", label: "Solo Senato" },
];
/** Keep in sync with `VOTE_THEMES` ids in politici-voti-tema-catalog. */
export const KNOWN_THEME_IDS = [
  "lavoro",
  "sicurezza",
  "sanita",
  "istruzione",
  "giustizia",
  "parita",
  "ambiente",
  "europa",
] as const;
export const DEFAULT_THEME_ID = "lavoro";

function resolveThemeId(value: string | null | undefined): string | null {
  if (!value) return null;
  return (KNOWN_THEME_IDS as readonly string[]).includes(value) ? value : null;
}

const ASCII_ONLY_RE = /^[\x00-\x7f]*$/;
const IT_BASE_COLLATOR = new Intl.Collator("it", { sensitivity: "base" });
const IT_COLLATOR = new Intl.Collator("it");
const DEFAULT_COLLATOR = new Intl.Collator();
const LONG_DATE_FMT = new Intl.DateTimeFormat("it-IT", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const MAX_DATE_CACHE = 2048;
const longDateCache = new Map<string, string>();
const PRESIDENCY_ROLE_KINDS: ReadonlySet<string> = new Set([
  "capo-stato",
  "presidente-assemblea",
  "vicepresidente-assemblea",
  "questore",
  "segretario-presidenza",
]);

type IndexedPerson = {
  person: RepublicMapPerson;
  normName: string;
  searchText: string;
};

type IndexedGroup = {
  group: RepublicMap["groups"][number];
  normShortLabel: string;
  searchText: string;
};

type AtlasMapIndex = {
  peopleRef: RepublicMap["people"];
  peopleLen: number;
  groupsRef: RepublicMap["groups"];
  groupsLen: number;
  institutionsRef: RepublicMap["institutions"];
  institutionsLen: number;
  familiesRef: RepublicMap["partyFamilies"];
  familiesLen: number;
  peopleById: Map<string, RepublicMapPerson>;
  groupsById: Map<string, RepublicMap["groups"][number]>;
  institutionIds: Set<string>;
  familyIds: Set<string>;
  peopleSorted: IndexedPerson[];
  groupsIndexed: IndexedGroup[];
};

const atlasMapIndexCache = new WeakMap<RepublicMap, AtlasMapIndex>();

function getAtlasMapIndex(map: RepublicMap): AtlasMapIndex {
  const existing = atlasMapIndexCache.get(map);
  if (
    existing
    && existing.peopleRef === map.people
    && existing.peopleLen === map.people.length
    && existing.groupsRef === map.groups
    && existing.groupsLen === map.groups.length
    && existing.institutionsRef === map.institutions
    && existing.institutionsLen === map.institutions.length
    && existing.familiesRef === map.partyFamilies
    && existing.familiesLen === map.partyFamilies.length
  ) {
    return existing;
  }

  const groupsById = new Map<string, RepublicMap["groups"][number]>();
  const groupsIndexed: IndexedGroup[] = new Array(map.groups.length);
  for (let i = 0; i < map.groups.length; i++) {
    const group = map.groups[i]!;
    groupsById.set(group.id, group);
    groupsIndexed[i] = {
      group,
      normShortLabel: normalizeSearch(group.shortLabel),
      searchText: normalizeSearch(`${group.label} ${group.shortLabel}`),
    };
  }

  const peopleById = new Map<string, RepublicMapPerson>();
  const peopleSorted: IndexedPerson[] = new Array(map.people.length);
  for (let i = 0; i < map.people.length; i++) {
    const person = map.people[i]!;
    peopleById.set(person.id, person);
    const group = person.groupId ? groupsById.get(person.groupId) : undefined;
    peopleSorted[i] = {
      person,
      normName: normalizeSearch(person.name),
      searchText: normalizeSearch(`${person.name} ${person.roleLabel} ${group?.label ?? ""} ${group?.shortLabel ?? ""}`),
    };
  }
  peopleSorted.sort(
    (a, b) => IT_BASE_COLLATOR.compare(a.person.name, b.person.name)
      || DEFAULT_COLLATOR.compare(a.person.id, b.person.id),
  );

  const institutionIds = new Set<string>();
  for (let i = 0; i < map.institutions.length; i++) {
    institutionIds.add(map.institutions[i]!.id);
  }
  const familyIds = new Set<string>();
  for (let i = 0; i < map.partyFamilies.length; i++) {
    familyIds.add(map.partyFamilies[i]!.id);
  }

  const built: AtlasMapIndex = {
    peopleRef: map.people,
    peopleLen: map.people.length,
    groupsRef: map.groups,
    groupsLen: map.groups.length,
    institutionsRef: map.institutions,
    institutionsLen: map.institutions.length,
    familiesRef: map.partyFamilies,
    familiesLen: map.partyFamilies.length,
    peopleById,
    groupsById,
    institutionIds,
    familyIds,
    peopleSorted,
    groupsIndexed,
  };
  atlasMapIndexCache.set(map, built);
  return built;
}

export function normalizeSearch(value: string): string {
  if (ASCII_ONLY_RE.test(value)) {
    return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }
  return value.normalize("NFKD").replaceAll(/\p{M}/gu, "")
    .toLocaleLowerCase("it-IT").replaceAll(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/u).filter(Boolean);
  return (words.length > 1 ? [words[0], words.at(-1)] : words)
    .map((word) => Array.from(word ?? "")[0] ?? "").join("").toLocaleUpperCase("it-IT");
}

export function countLabel(value: number, singular: string, plural: string): string {
  return `${value} ${value === 1 ? singular : plural}`;
}

export function longDate(value: string | null | undefined): string {
  if (!value) return "Data non disponibile";
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T|$)/u.exec(value);
  if (!match) return "Data non disponibile";
  const key = value.slice(0, 10);
  const cached = longDateCache.get(key);
  if (cached !== undefined) return cached;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return "Data non disponibile";
  }
  const formatted = LONG_DATE_FMT.format(date);
  if (longDateCache.size >= MAX_DATE_CACHE) {
    const oldest = longDateCache.keys().next().value;
    if (oldest !== undefined) longDateCache.delete(oldest);
  }
  longDateCache.set(key, formatted);
  return formatted;
}

/** "dall'8 giugno", "all'11 marzo": the article elides before a day read with a vowel. */
function withArticle(preposition: "da" | "a", date: string): string {
  const text = longDate(date);
  const elided = /^(8|11) /u.test(text);
  return `${preposition === "da" ? "dal" : "al"}${elided ? "l'" : " "}${text}`;
}

/** "al 3 maggio 2024", "all'8 marzo 2023": the day a composition refers to (#556). */
export function atDate(date: string): string {
  return withArticle("a", date);
}

export function groupPeriod(entry: { startDate: string; endDate: string | null; }): string {
  return entry.endDate === null
    ? `${withArticle("da", entry.startDate)}, in corso`
    : `${withArticle("da", entry.startDate)} ${withArticle("a", entry.endDate)}`;
}

export function isSafeExternalUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
  } catch { return false; }
}

/** Views that render their own directory instead of a chamber or the Government. */
export function isDirectoryScope(scope: AtlasScope): scope is "presenze" | "condanne" | "storico-voti" {
  return scope === "presenze" || scope === "condanne" || scope === "storico-voti";
}

export function defaultSelection(scope: AtlasScope): GraphSelection {
  return scope === "repubblica" || scope === "grafo" || isDirectoryScope(scope)
    ? { kind: "overview" }
    : { kind: "institution", id: scope };
}

export function scopeForSelection(selection: GraphSelection, map: RepublicMap, current: AtlasScope = "camera"): AtlasScope {
  if (selection.kind === "overview") {
    if (current === "grafo" || isDirectoryScope(current)) return current;
    return "repubblica";
  }
  if (selection.kind === "institution") {
    if (selection.id === "camera" || selection.id === "senato" || selection.id === "governo") return selection.id;
    if (current === "grafo" || isDirectoryScope(current)) return current;
    return "repubblica";
  }
  if (selection.kind === "group") {
    if (current === "storico-voti") return "storico-voti";
    return getAtlasMapIndex(map).groupsById.get(selection.id)?.chamberId ?? current;
  }
  const person = getAtlasMapIndex(map).peopleById.get(selection.id);
  if (!person) return current;
  if (current === "grafo" && (person.government || person.roleKind === "capo-stato")) return "grafo";
  if (isDirectoryScope(current)) return current;
  if (person.government && current === "governo") return "governo";
  return person.chamberId ?? (person.government ? "governo" : current === "grafo" ? "grafo" : "repubblica");
}

export function validSelection(selection: GraphSelection, map: RepublicMap): boolean {
  if (selection.kind === "overview") return true;
  const index = getAtlasMapIndex(map);
  if (selection.kind === "person") return index.peopleById.has(selection.id);
  if (selection.kind === "group") return index.groupsById.has(selection.id);
  return index.institutionIds.has(selection.id);
}

/** The URL is shared by the subdomain and /politici; never rewrite the host or discard unrelated parameters. */
export function readAtlasState(params: URLSearchParams, map: RepublicMap): { state: AtlasState; invalidSelection: boolean; } {
  const requestedScope = params.get("vista");
  let scope: AtlasScope = SCOPES.find((item) => item.id === requestedScope)?.id ?? "camera";
  const person = params.get("person") ?? (params.get("deputy") ? `dep-${params.get("deputy")}` : null);
  const group = params.get("group");
  const institution = params.get("istituzione");
  const requested: GraphSelection = person ? { kind: "person", id: person }
    : group ? { kind: "group", id: group }
      : institution ? { kind: "institution", id: institution } : defaultSelection(scope);
  const invalidSelection = !validSelection(requested, map);
  const selection = invalidSelection ? defaultSelection(scope) : requested;
  scope = scopeForSelection(selection, map, scope);
  const family = params.get("famiglia");
  const themeId = resolveThemeId(params.get("tema"))
    ?? (scope === "storico-voti" ? DEFAULT_THEME_ID : null);
  const ramo = params.get("ramo");
  const themeChamber: ThemeChamberFilter = ramo === "camera" || ramo === "senato" ? ramo : "tutti";
  const scheda = params.get("scheda");
  const panelTab: AtlasPanelTab | null = scheda === "temi" || scheda === "atti" || scheda === "notizie" || scheda === "profilo"
    ? scheda
    : null;
  return {
    invalidSelection,
    state: {
      scope, selection,
      mode: params.get("modo") === "elenco" ? "elenco" : "mappa",
      query: (params.get("q") ?? "").slice(0, 120),
      family: family && getAtlasMapIndex(map).familyIds.has(family) ? family : null,
      role: ROLES.find((item) => item.id === params.get("incarico"))?.id ?? "tutti",
      term: supportsTermFilter(scope) ? TERMS.find((item) => item.id === params.get("mandato"))?.id ?? "tutti" : "tutti",
      groupChange: supportsTermFilter(scope) ? GROUP_CHANGES.find((item) => item.id === params.get("cambi"))?.id ?? "tutti" : "tutti",
      themeId: scope === "storico-voti" ? themeId : resolveThemeId(params.get("tema")),
      themeChamber: scope === "storico-voti" ? themeChamber : "tutti",
      themeExpressedOnly: params.get("espressi") === "0" ? false : true,
      panelTab: selection.kind === "person" ? panelTab : null,
      asOf: supportsTimeline(scope) && isCalendarDay(params.get("al")) ? params.get("al") : null,
    },
  };
}

export function atlasUrl(href: string, state: AtlasState): string {
  const url = new URL(href);
  for (const name of ["person", "deputy", "group", "istituzione", "vista", "modo", "q", "famiglia", "incarico", "mandato", "cambi", "tema", "ramo", "espressi", "scheda", "al"]) {
    url.searchParams.delete(name);
  }
  url.searchParams.set("vista", state.scope);
  if (state.selection.kind === "person") url.searchParams.set("person", state.selection.id);
  if (state.selection.kind === "group") url.searchParams.set("group", state.selection.id);
  if (state.selection.kind === "institution") url.searchParams.set("istituzione", state.selection.id);
  if (state.mode === "elenco") url.searchParams.set("modo", "elenco");
  if (state.query.trim()) url.searchParams.set("q", state.query.trim());
  if (state.family) url.searchParams.set("famiglia", state.family);
  if (state.role !== "tutti") url.searchParams.set("incarico", state.role);
  if (state.term !== "tutti" && supportsTermFilter(state.scope)) url.searchParams.set("mandato", state.term);
  if (state.groupChange !== "tutti" && supportsTermFilter(state.scope)) url.searchParams.set("cambi", state.groupChange);
  if (state.scope === "storico-voti") {
    url.searchParams.set("tema", state.themeId ?? DEFAULT_THEME_ID);
    if (state.themeChamber !== "tutti") url.searchParams.set("ramo", state.themeChamber);
    if (!state.themeExpressedOnly) url.searchParams.set("espressi", "0");
  } else if (state.themeId) {
    url.searchParams.set("tema", state.themeId);
  }
  if (state.selection.kind === "person" && state.panelTab && state.panelTab !== "profilo") {
    url.searchParams.set("scheda", state.panelTab);
  }
  if (state.asOf && supportsTimeline(state.scope)) url.searchParams.set("al", state.asOf);
  return `${url.pathname}${url.search}${url.hash}`;
}

export function belongsToScope(person: RepublicMapPerson, scope: AtlasScope): boolean {
  if (scope === "repubblica" || scope === "grafo" || isDirectoryScope(scope)) return true;
  if (scope === "governo") return person.government;
  return person.chamberId === scope;
}

export function matchesRole(person: RepublicMapPerson, role: RoleFilter): boolean {
  if (role === "tutti") return true;
  if (role === "governo") return person.government;
  if (role === "capigruppo") return person.groupLeader;
  return PRESIDENCY_ROLE_KINDS.has(person.roleKind);
}

/**
 * A real calendar day as `YYYY-MM-DD`. Local rather than imported: this model has
 * no runtime dependencies and the atlas tests load it without the path alias.
 */
function isCalendarDay(value: string | null): value is string {
  if (value === null || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value);
}

/** The hemicycles and the Grafo draw groups by day, so only they read a date (#556). */
function supportsTimeline(scope: AtlasScope): scope is "camera" | "senato" | "grafo" {
  return scope === "camera" || scope === "senato" || scope === "grafo";
}

/** Presenze, Condanne and Storico voti render their own directories, which read neither the term nor the group-change filter. */
export function supportsTermFilter(scope: AtlasScope): boolean {
  return !isDirectoryScope(scope);
}

/** Government members outside Parliament have no chamber terms: any term filter excludes them. */
function matchesTerm(person: RepublicMapPerson, term: TermFilter): boolean {
  if (term === "tutti") return true;
  if (person.firstTerm === null) return false;
  if (term === "primo-ramo") return person.firstTerm.chamber;
  if (term === "primo-parlamento") return person.firstTerm.parliament;
  return !person.firstTerm.parliament;
}

/** Government members outside Parliament have no group history: any group-change filter excludes them. */
function matchesGroupChange(person: RepublicMapPerson, filter: GroupChangeFilter): boolean {
  if (filter === "tutti") return true;
  if (person.groupChanges === null) return false;
  return filter === "cambio" ? person.groupChanges > 0 : person.groupChanges === 0;
}

function matchesAllTokens(haystack: string, tokens: readonly string[]): boolean {
  for (let i = 0; i < tokens.length; i++) {
    if (!haystack.includes(tokens[i]!)) return false;
  }
  return true;
}

export function filteredPeople(map: RepublicMap, state: AtlasState): RepublicMapPerson[] {
  const index = getAtlasMapIndex(map);
  const normalizedQuery = state.query ? normalizeSearch(state.query) : "";
  const tokens = normalizedQuery ? normalizedQuery.split(" ") : [];
  const hasTokens = tokens.length > 0;
  const checkTerms = supportsTermFilter(state.scope);
  const family = state.family;
  const out: RepublicMapPerson[] = [];
  const entries = index.peopleSorted;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    const person = entry.person;
    if (!belongsToScope(person, state.scope) || !matchesRole(person, state.role)) continue;
    if (checkTerms && (!matchesTerm(person, state.term) || !matchesGroupChange(person, state.groupChange))) continue;
    if (family && person.family !== family) continue;
    if (hasTokens && !matchesAllTokens(entry.searchText, tokens)) continue;
    out.push(person);
  }
  return out;
}

export function searchAtlas(map: RepublicMap, query: string, limit = 8): SearchHit[] {
  const normalized = normalizeSearch(query);
  if (!normalized || limit <= 0) return [];
  const tokens = normalized.split(" ");
  const index = getAtlasMapIndex(map);
  const candidates: Array<{ hit: SearchHit; starts: number }> = [];
  const people = index.peopleSorted;
  for (let i = 0; i < people.length; i++) {
    const entry = people[i]!;
    if (matchesAllTokens(entry.searchText, tokens)) {
      const person = entry.person;
      candidates.push({
        hit: { key: person.id, label: person.name, detail: person.roleLabel, selection: { kind: "person", id: person.id } },
        starts: entry.normName.startsWith(normalized) ? 1 : 0,
      });
    }
  }
  const groups = index.groupsIndexed;
  for (let i = 0; i < groups.length; i++) {
    const entry = groups[i]!;
    if (matchesAllTokens(entry.searchText, tokens)) {
      const group = entry.group;
      candidates.push({
        hit: {
          key: `group:${group.id}`,
          label: group.shortLabel,
          detail: `${group.chamberId === "camera" ? "Camera" : "Senato"} · ${group.memberCount} componenti`,
          selection: { kind: "group", id: group.id },
        },
        starts: entry.normShortLabel.startsWith(normalized) ? 1 : 0,
      });
    }
  }
  candidates.sort(
    (a, b) => (b.starts - a.starts)
      || IT_COLLATOR.compare(a.hit.label, b.hit.label)
      || DEFAULT_COLLATOR.compare(a.hit.key, b.hit.key),
  );
  const count = Math.min(limit, candidates.length);
  const result: SearchHit[] = new Array(count);
  for (let i = 0; i < count; i++) result[i] = candidates[i]!.hit;
  return result;
}

export function selectionPeople(map: RepublicMap, selection: GraphSelection): Set<string> | null {
  if (selection.kind === "overview") return null;
  if (selection.kind === "person") return new Set([selection.id]);
  if (selection.kind === "group") return new Set(map.people.filter((person) => person.groupId === selection.id).map((person) => person.id));
  return new Set(map.people.filter((person) => selection.id === "presidenza-repubblica"
    ? person.roleKind === "capo-stato"
    : belongsToScope(person, selection.id as AtlasScope)).map((person) => person.id));
}
