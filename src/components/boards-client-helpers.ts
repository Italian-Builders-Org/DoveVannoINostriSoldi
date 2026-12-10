"use client";

import {
  assertBoardDocument,
  BOARDS_DOCUMENT_SCHEMA_VERSION,
  type BoardDocument,
  type BoardItemKind,
  type BoardLocalTable,
  type BoardTile,
  type BoardTileFrame,
  type BoardTileView,
} from "@/lib/data/boards-document";
import {
  boardTileCatalogEntry,
  type BoardTileCatalogEntry,
} from "@/lib/boards/tile-catalog";

// Browser-only board HTML/library/local-store helpers that avoid bundling
// server-only `linkedom` (~402 KB) into client chunks.

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

const ALLOWED_TAGS = new Set([
  "P",
  "BR",
  "B",
  "STRONG",
  "I",
  "EM",
  "U",
  "SPAN",
  "DIV",
]);

const ALLOWED_STYLES = new Set([
  "color",
  "font-size",
  "font-family",
  "font-weight",
  "font-style",
  "letter-spacing",
  "text-decoration",
  "text-align",
]);

const SAFE_FONT_FAMILY_TOKEN =
  /^(?:[a-z0-9\s-]+|'[a-z0-9\s-]+'|"[a-z0-9\s-]+"|var\(--[a-z0-9-]+\))$/iu;

function isSafeFontFamily(val: string): boolean {
  const tokens = val.split(",").map((part) => part.trim());
  return tokens.length > 0 && tokens.every((token) => SAFE_FONT_FAMILY_TOKEN.test(token));
}

const FONT_SIZE_MAP: Record<string, string> = {
  "1": "0.75rem",
  "2": "0.85rem",
  "3": "1rem",
  "4": "1.15rem",
  "5": "1.35rem",
  "6": "1.6rem",
  "7": "1.85rem",
};

const IT_COLLATOR = new Intl.Collator("it");

function sanitizeStyle(value: string): string | null {
  const parts: string[] = [];
  for (const declaration of value.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon === -1) continue;
    const prop = declaration.slice(0, colon).trim().toLowerCase();
    const val = declaration.slice(colon + 1).trim();
    if (!ALLOWED_STYLES.has(prop) || !val) continue;
    if (prop === "font-family") {
      if (!isSafeFontFamily(val)) continue;
    } else if (/[<>'"\\]|expression|url\s*\(|javascript:|@import/iu.test(val)) {
      continue;
    }
    parts.push(`${prop}: ${val}`);
  }
  return parts.length > 0 ? parts.join("; ") : null;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function paragraphHtml(text: string, style?: string): string {
  const safe = escapeHtml(text);
  const safeStyle = style ? sanitizeStyle(style) : null;
  return safeStyle ? `<p style="${escapeHtml(safeStyle)}">${safe}</p>` : `<p>${safe}</p>`;
}

/** Sanitizes rich text HTML in the browser using native DOMParser (zero linkedom). */
export function sanitizeBoardHtml(html: string): string {
  if (typeof DOMParser === "undefined") {
    // SSR fallback: strip tags conservatively (shared pages pre-sanitize on server).
    const stripped = html
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/giu, "")
      .replace(/<[^>]+>/gu, "");
    return stripped ? paragraphHtml(stripped).slice(0, 8_000) : "";
  }
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild;
  if (!root) return "";
  const walk = (node: Node): string => {
    if (node.nodeType === TEXT_NODE) {
      return escapeHtml(node.textContent ?? "");
    }
    if (node.nodeType !== ELEMENT_NODE) return "";
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (tag === "SCRIPT" || tag === "STYLE") return "";
    if (tag === "FONT") {
      const rawParts: string[] = [];
      const color = el.getAttribute("color");
      const face = el.getAttribute("face");
      const size = el.getAttribute("size");
      if (color) rawParts.push(`color: ${color}`);
      if (face) rawParts.push(`font-family: ${face}`);
      if (size) rawParts.push(`font-size: ${FONT_SIZE_MAP[size] ?? "1rem"}`);
      const existing = el.getAttribute("style");
      if (existing) rawParts.push(existing);
      const safeFontStyle = rawParts.length > 0 ? sanitizeStyle(rawParts.join("; ")) : null;
      const inner = Array.from(el.childNodes, walk).join("");
      return safeFontStyle ? `<span style="${escapeHtml(safeFontStyle)}">${inner}</span>` : inner;
    }
    if (!ALLOWED_TAGS.has(tag)) {
      return Array.from(el.childNodes, walk).join("");
    }
    if (tag === "BR") return "<br>";
    const style = el.getAttribute("style");
    const safeStyle = style ? sanitizeStyle(style) : null;
    const lowerTag = tag.toLowerCase();
    const inner = Array.from(el.childNodes, walk).join("");
    if (tag === "SPAN" && !safeStyle) return inner;
    return safeStyle
      ? `<${lowerTag} style="${escapeHtml(safeStyle)}">${inner}</${lowerTag}>`
      : `<${lowerTag}>${inner}</${lowerTag}>`;
  };
  return Array.from(root.childNodes, walk).join("").slice(0, 8_000);
}

export function plainTextFromHtml(html: string): string {
  let rawText = html;
  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
    rawText = doc.body.firstElementChild?.textContent ?? html;
  } else {
    rawText = html.replace(/<[^>]+>/gu, "");
  }
  const text = rawText.replace(/\n{3,}/gu, "\n\n").trim();
  return text.slice(0, 120) || "Testo";
}

export function ensureBoardHtml(raw: string | undefined | null, fallback = ""): string {
  const value = (raw ?? "").trim();
  if (!value) return fallback ? paragraphHtml(fallback) : "";
  if (/<[a-z][\s\S]*>/iu.test(value)) {
    return sanitizeBoardHtml(value);
  }
  return paragraphHtml(value);
}

// ── Local board tile helpers ────────────────────────────────────────

export function emptyBoardDocument(title = "La mia board"): BoardDocument {
  return {
    schemaVersion: BOARDS_DOCUMENT_SCHEMA_VERSION,
    title,
    layout: "free",
    tiles: [],
  };
}

function snap(value: number, grid = 20): number {
  return Math.round(value / grid) * grid;
}

function nextTileFrame(existing: readonly BoardTile[]): BoardTileFrame {
  const index = existing.length;
  const col = index % 3;
  const row = Math.floor(index / 3);
  return {
    x: snap(40 + col * 380),
    y: snap(40 + row * 280),
    w: 360,
    h: 260,
  };
}

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createDataTile(
  datasetId: string,
  existing: readonly BoardTile[],
  catalog: readonly BoardTileCatalogEntry[] = [],
  view?: BoardTileView,
  origin?: Readonly<{ x: number; y: number }>,
): BoardTile {
  const entry = boardTileCatalogEntry(datasetId, catalog);
  const base = nextTileFrame(existing);
  const frame = origin
    ? {
        x: Math.max(0, snap(origin.x - base.w / 2)),
        y: Math.max(0, snap(origin.y - base.h / 2)),
        w: base.w,
        h: base.h,
      }
    : base;
  return {
    id: newId("tile"),
    kind: "data",
    datasetId,
    view: view ?? entry.defaultView,
    filters: {},
    title: entry.label,
    frame,
    color: "#2f5d73",
  };
}

export function createLocalTile(
  table: BoardLocalTable,
  existing: readonly BoardTile[],
  view: BoardTileView = "table",
): BoardTile {
  const frame = nextTileFrame(existing);
  const stem = table.filename.replace(/\.[^.]+$/u, "").slice(0, 80) || "Dati importati";
  return {
    id: newId("local"),
    kind: "local",
    title: stem,
    subtitle: `${table.rows.length} righe · file locale`,
    localTable: table,
    view,
    frame: { ...frame, w: 420, h: 300 },
    color: "#b42332",
  };
}

export const BOARD_TOOL_PRESETS = [
  {
    id: "heading",
    label: "Titolo",
    blurb: "Intestazione formattabile",
    glyph: "T",
  },
  {
    id: "paragraph",
    label: "Paragrafo",
    blurb: "Nota, sommario, metodo…",
    glyph: "¶",
  },
  {
    id: "link",
    label: "Link",
    blurb: "URL HTTPS ufficiale",
    glyph: "↗",
  },
  {
    id: "image",
    label: "Immagine",
    blurb: "URL immagine pubblica",
    glyph: "▣",
  },
] as const;

export type BoardToolId = (typeof BOARD_TOOL_PRESETS)[number]["id"];

function createContentTile(
  kind: Exclude<BoardItemKind, "data" | "local">,
  existing: readonly BoardTile[],
): BoardTile {
  const frame = nextTileFrame(existing);
  if (kind === "heading") {
    return {
      id: newId("heading"),
      kind,
      title: "Titolo di sezione",
      body: paragraphHtml("Titolo di sezione", "font-size: 1.6rem; font-weight: 650; letter-spacing: -0.03em;"),
      frame: { ...frame, w: 420, h: 120 },
      color: "#182b3a",
    };
  }
  if (kind === "note") {
    return {
      id: newId("note"),
      kind,
      title: "Paragrafo",
      body: paragraphHtml(
        "Scrivi qui: sommario, nota di contesto, metodo o caveat…",
        "font-size: 1rem; line-height: 1.45;",
      ),
      frame: { ...frame, w: 400, h: 140 },
      color: "#6ea8d8",
    };
  }
  if (kind === "link") {
    return {
      id: newId("link"),
      kind,
      title: "Fonte ufficiale",
      href: "https://www.dovevannoinostrisoldi.com/fonti",
      frame: { ...frame, w: 320, h: 160 },
      color: "#d4a35c",
    };
  }
  return {
    id: newId("image"),
    kind: "image",
    title: "Immagine",
    subtitle: "Incolla un URL HTTPS pubblico",
    imageUrl: "https://www.dovevannoinostrisoldi.com/brand/dvns-mark-transparent.png",
    frame: { ...frame, w: 320, h: 240 },
  };
}

export function createToolTile(toolId: BoardToolId, existing: readonly BoardTile[]): BoardTile {
  if (toolId === "heading") return createContentTile("heading", existing);
  if (toolId === "paragraph") return createContentTile("note", existing);
  if (toolId === "link") return createContentTile("link", existing);
  return createContentTile("image", existing);
}

export function moveTileFrame(frame: BoardTileFrame, dx: number, dy: number): BoardTileFrame {
  return {
    ...frame,
    x: Math.max(0, snap(frame.x + dx)),
    y: Math.max(0, snap(frame.y + dy)),
  };
}

export function resizeTileFrame(frame: BoardTileFrame, dw: number, dh: number): BoardTileFrame {
  return {
    ...frame,
    w: Math.max(160, snap(frame.w + dw)),
    h: Math.max(120, snap(frame.h + dh)),
  };
}

export function clampBoardTileFrames(document: BoardDocument): BoardDocument {
  let changed = false;
  const tiles = document.tiles.map((tile) => {
    if (!tile.frame) return tile;
    const w = Math.max(160, tile.frame.w);
    const h = Math.max(120, tile.frame.h);
    if (w === tile.frame.w && h === tile.frame.h) return tile;
    changed = true;
    return { ...tile, frame: { ...tile.frame, w, h } };
  });
  return changed ? { ...document, tiles } : document;
}

// ── Local board library & client store ──────────────────────────────

const INDEX_PREFIX = "dvns-boards-index:v1:";
const DOC_PREFIX = "dvns-boards-doc:v2:";
const LEGACY_DOC_PREFIX = "dvns-boards-doc:v1:";

export const BOARD_LIBRARY_SCHEMA_VERSION = 1 as const;

export const BOARD_CATEGORY_SUGGESTIONS = [
  "Generale",
  "Comuni",
  "Sanità",
  "Debito",
  "Stato",
  "Lavoro",
  "Personale",
] as const;

export type BoardMeta = {
  id: string;
  title: string;
  category: string;
  createdAt: string;
  updatedAt: string;
};

export type BoardLibraryIndex = {
  schemaVersion: typeof BOARD_LIBRARY_SCHEMA_VERSION;
  boards: BoardMeta[];
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nowIso(): string {
  return new Date().toISOString();
}

function normalizeCategory(raw: string | undefined): string {
  const value = (raw ?? "").trim();
  return value === "" ? "Generale" : value.slice(0, 48);
}

function assertMeta(value: unknown): BoardMeta {
  if (!isPlainObject(value)) throw new Error("BoardMeta: oggetto richiesto");
  const id = typeof value.id === "string" ? value.id.trim() : "";
  const title = typeof value.title === "string" ? value.title.trim() : "";
  if (!/^board_[a-z0-9_]+$/u.test(id)) throw new Error("BoardMeta: id non valido");
  if (!title) throw new Error("BoardMeta: title obbligatorio");
  const category = normalizeCategory(typeof value.category === "string" ? value.category : undefined);
  const createdAt = typeof value.createdAt === "string" ? value.createdAt : nowIso();
  const updatedAt = typeof value.updatedAt === "string" ? value.updatedAt : createdAt;
  return { id, title: title.slice(0, 120), category, createdAt, updatedAt };
}

function assertIndex(value: unknown): BoardLibraryIndex {
  if (!isPlainObject(value)) throw new Error("BoardLibraryIndex: oggetto richiesto");
  if (value.schemaVersion !== BOARD_LIBRARY_SCHEMA_VERSION) {
    throw new Error("BoardLibraryIndex: schemaVersion non supportata");
  }
  if (!Array.isArray(value.boards)) throw new Error("BoardLibraryIndex: boards array");
  if (value.boards.length > 64) throw new Error("BoardLibraryIndex: massimo 64 board");
  const seen = new Set<string>();
  const boards = value.boards.map((entry) => {
    const meta = assertMeta(entry);
    if (seen.has(meta.id)) throw new Error(`BoardLibraryIndex: id duplicato ${meta.id}`);
    seen.add(meta.id);
    return meta;
  });
  return { schemaVersion: BOARD_LIBRARY_SCHEMA_VERSION, boards };
}

function emptyIndex(): BoardLibraryIndex {
  return { schemaVersion: BOARD_LIBRARY_SCHEMA_VERSION, boards: [] };
}

function indexKey(userId: string): string {
  return `${INDEX_PREFIX}${userId}`;
}

function docKey(userId: string, boardId: string): string {
  return `${DOC_PREFIX}${userId}:${boardId}`;
}

function writeIndex(userId: string, index: BoardLibraryIndex): void {
  window.localStorage.setItem(indexKey(userId), JSON.stringify(assertIndex(index)));
}

function readRawIndex(userId: string): BoardLibraryIndex | null {
  const raw = window.localStorage.getItem(indexKey(userId));
  if (!raw) return null;
  return assertIndex(JSON.parse(raw));
}

function migrateLegacyIfNeeded(userId: string): BoardLibraryIndex {
  const existing = readRawIndex(userId);
  if (existing) return existing;

  const legacyRaw = window.localStorage.getItem(`${LEGACY_DOC_PREFIX}${userId}`);
  if (!legacyRaw) {
    const index = emptyIndex();
    writeIndex(userId, index);
    return index;
  }

  let document: BoardDocument;
  try {
    document = assertBoardDocument(JSON.parse(legacyRaw));
  } catch {
    const index = emptyIndex();
    writeIndex(userId, index);
    return index;
  }

  const stamp = nowIso();
  const meta: BoardMeta = {
    id: newId("board"),
    title: document.title || "La mia board",
    category: "Generale",
    createdAt: stamp,
    updatedAt: stamp,
  };
  window.localStorage.setItem(docKey(userId, meta.id), JSON.stringify(document));
  const index: BoardLibraryIndex = {
    schemaVersion: BOARD_LIBRARY_SCHEMA_VERSION,
    boards: [meta],
  };
  writeIndex(userId, index);
  return index;
}

export function loadBoardLibrary(userId: string): BoardLibraryIndex {
  if (typeof window === "undefined") return emptyIndex();
  try {
    return migrateLegacyIfNeeded(userId);
  } catch (error) {
    console.error("DVNS Boards: indice locale illegibile", error);
    return emptyIndex();
  }
}

export function listBoardMetas(userId: string): BoardMeta[] {
  return [...loadBoardLibrary(userId).boards].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
}

export function loadBoardDocument(userId: string, boardId: string): BoardDocument | null {
  if (typeof window === "undefined") return null;
  try {
    const index = loadBoardLibrary(userId);
    if (!index.boards.some((board) => board.id === boardId)) return null;
    const raw = window.localStorage.getItem(docKey(userId, boardId));
    if (!raw) return emptyBoardDocument("Board");
    return assertBoardDocument(JSON.parse(raw));
  } catch (error) {
    console.error("DVNS Boards: documento board illegibile", error);
    return null;
  }
}

export function saveBoardDocument(userId: string, boardId: string, document: BoardDocument): void {
  if (typeof window === "undefined") return;
  try {
    const valid = assertBoardDocument(document);
    const index = loadBoardLibrary(userId);
    const stamp = nowIso();
    let found = false;
    const boards = index.boards.map((board) => {
      if (board.id === boardId) {
        found = true;
        return { ...board, title: valid.title, updatedAt: stamp };
      }
      return board;
    });
    if (!found) {
      throw new Error("Board non presente in libreria");
    }
    window.localStorage.setItem(docKey(userId, boardId), JSON.stringify(valid));
    writeIndex(userId, { ...index, boards });
  } catch (error) {
    console.error("DVNS Boards: salvataggio board rifiutato", error);
  }
}

export function createBoard(
  userId: string,
  input: { title?: string; category?: string } = {},
): BoardMeta {
  const stamp = nowIso();
  const title = (input.title?.trim() || "Nuova board").slice(0, 120);
  const meta: BoardMeta = {
    id: newId("board"),
    title,
    category: normalizeCategory(input.category),
    createdAt: stamp,
    updatedAt: stamp,
  };
  const document: BoardDocument = {
    schemaVersion: BOARDS_DOCUMENT_SCHEMA_VERSION,
    title,
    layout: "free",
    tiles: [],
  };
  const index = loadBoardLibrary(userId);
  if (index.boards.length >= 64) {
    throw new Error("Hai raggiunto il massimo di 64 board");
  }
  window.localStorage.setItem(docKey(userId, meta.id), JSON.stringify(document));
  writeIndex(userId, { ...index, boards: [meta, ...index.boards] });
  return meta;
}

export function updateBoardMeta(
  userId: string,
  boardId: string,
  patch: { title?: string; category?: string },
): BoardMeta | null {
  const index = loadBoardLibrary(userId);
  const current = index.boards.find((board) => board.id === boardId);
  if (!current) return null;

  const next: BoardMeta = {
    ...current,
    title: patch.title !== undefined
      ? (patch.title.trim() || current.title).slice(0, 120)
      : current.title,
    category: patch.category !== undefined
      ? normalizeCategory(patch.category)
      : current.category,
    updatedAt: nowIso(),
  };

  writeIndex(userId, {
    ...index,
    boards: index.boards.map((board) => (board.id === boardId ? next : board)),
  });

  if (patch.title !== undefined) {
    const raw = window.localStorage.getItem(docKey(userId, boardId));
    if (raw) {
      try {
        const document = assertBoardDocument(JSON.parse(raw));
        window.localStorage.setItem(
          docKey(userId, boardId),
          JSON.stringify({ ...document, title: next.title }),
        );
      } catch {
        /* ignore corrupt doc on rename */
      }
    }
  }

  return next;
}

export function deleteBoard(userId: string, boardId: string): boolean {
  const index = loadBoardLibrary(userId);
  if (!index.boards.some((board) => board.id === boardId)) return false;
  writeIndex(userId, {
    ...index,
    boards: index.boards.filter((board) => board.id !== boardId),
  });
  window.localStorage.removeItem(docKey(userId, boardId));
  return true;
}

export function clearAllLocalBoardsForUser(userId: string): void {
  if (typeof window === "undefined") return;
  const index = loadBoardLibrary(userId);
  for (const board of index.boards) {
    window.localStorage.removeItem(docKey(userId, board.id));
  }
  window.localStorage.removeItem(`${INDEX_PREFIX}${userId}`);
  window.localStorage.removeItem(`${LEGACY_DOC_PREFIX}${userId}`);
}

export function groupBoardsByCategory(boards: readonly BoardMeta[]): {
  category: string;
  boards: BoardMeta[];
}[] {
  const order: string[] = [];
  const map = new Map<string, BoardMeta[]>();
  for (const board of boards) {
    const key = board.category || "Generale";
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
      order.push(key);
    }
    list.push(board);
  }
  order.sort(IT_COLLATOR.compare);
  return order.map((category) => ({
    category,
    boards: (map.get(category) ?? []).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  }));
}

export type BoardsStorageMode = "local" | "cloud";

export type BoardsCapabilities = {
  authMode: string;
  storage: BoardsStorageMode;
  share: boolean;
  export: boolean;
  signedIn: boolean;
};

let cachedCapabilities: BoardsCapabilities | null = null;

export async function fetchBoardsCapabilities(): Promise<BoardsCapabilities> {
  const response = await fetch("/api/boards/capabilities", { cache: "no-store" });
  if (!response.ok) {
    return {
      authMode: "local_preview",
      storage: "local",
      share: false,
      export: true,
      signedIn: false,
    };
  }
  const data = (await response.json()) as BoardsCapabilities;
  cachedCapabilities = data;
  return data;
}

export async function listBoardsClient(
  userId: string,
  capsOverride?: BoardsCapabilities,
): Promise<{
  storage: BoardsStorageMode;
  boards: BoardMeta[];
}> {
  const caps = capsOverride ?? (await fetchBoardsCapabilities());
  if (caps.storage === "cloud") {
    const response = await fetch("/api/boards/library", { cache: "no-store" });
    if (!response.ok) throw new Error("Impossibile leggere le board cloud.");
    const data = (await response.json()) as { storage: BoardsStorageMode; boards: BoardMeta[] };
    return { storage: "cloud", boards: data.boards ?? [] };
  }
  return { storage: "local", boards: listBoardMetas(userId) };
}

export async function createBoardClient(
  userId: string,
  input: { title?: string; category?: string },
): Promise<BoardMeta> {
  const caps = await fetchBoardsCapabilities();
  if (caps.storage === "cloud") {
    const response = await fetch("/api/boards/library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Creazione non riuscita.");
    return data.board as BoardMeta;
  }
  return createBoard(userId, input);
}

export async function loadBoardClient(
  userId: string,
  boardId: string,
  capsOverride?: BoardsCapabilities,
): Promise<BoardDocument | null> {
  const caps = capsOverride ?? (await fetchBoardsCapabilities());
  if (caps.storage === "cloud") {
    const response = await fetch(`/api/boards/library/${encodeURIComponent(boardId)}`, {
      cache: "no-store",
    });
    if (response.status === 404) return null;
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Lettura board non riuscita.");
    return data.document as BoardDocument;
  }
  return loadBoardDocument(userId, boardId);
}

export async function saveBoardClient(
  userId: string,
  boardId: string,
  document: BoardDocument,
): Promise<void> {
  const caps = cachedCapabilities ?? (await fetchBoardsCapabilities());
  if (caps.storage === "cloud") {
    const response = await fetch(`/api/boards/library/${encodeURIComponent(boardId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ document }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(
        typeof data.error === "string" ? data.error : "Salvataggio cloud non riuscito.",
      );
    }
    return;
  }
  saveBoardDocument(userId, boardId, document);
}

export async function updateBoardMetaClient(
  userId: string,
  boardId: string,
  patch: { title?: string; category?: string },
): Promise<void> {
  const caps = await fetchBoardsCapabilities();
  if (caps.storage === "cloud") {
    const response = await fetch(`/api/boards/library/${encodeURIComponent(boardId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(typeof data.error === "string" ? data.error : "Aggiornamento non riuscito.");
    }
    return;
  }
  updateBoardMeta(userId, boardId, patch);
}

export async function deleteBoardClient(userId: string, boardId: string): Promise<void> {
  const caps = await fetchBoardsCapabilities();
  if (caps.storage === "cloud") {
    const response = await fetch(`/api/boards/library/${encodeURIComponent(boardId)}`, {
      method: "DELETE",
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(typeof data.error === "string" ? data.error : "Eliminazione non riuscita.");
    }
    return;
  }
  deleteBoard(userId, boardId);
}

export async function createShareClient(boardId: string): Promise<{ url: string; token: string }> {
  const response = await fetch("/api/boards/share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ boardId }),
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string; url?: string; token?: string };
  if (!response.ok) {
    throw new Error(typeof data.error === "string" ? data.error : "Condivisione non riuscita.");
  }
  if (typeof data.url !== "string" || typeof data.token !== "string") {
    throw new Error("Risposta share incompleta.");
  }
  return { url: data.url, token: data.token };
}

export function downloadJson(filename: string, value: unknown): void {
  const blob = new Blob([`${JSON.stringify(value, null, 2)}\n`], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
