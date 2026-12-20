"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Icon } from "@/components/icons";
import { AI_MAX_HISTORY_CHARS, AI_MAX_HISTORY_MESSAGES, AI_MAX_PROMPT_CHARS, AI_PROVIDERS, type AiAnswer, type AiConnection, type AiFailure, type AiMessage, type AiResponse } from "@/lib/assistant/byok-contracts";
import { FREE_MODEL } from "@/lib/assistant/free-contracts";
import { failureQuotaRefunded, failureRetryAfterMs } from "@/components/assistant-error";
import { useAssistantQuota } from "@/components/use-assistant-quota";
import { AssistantFreeConsent } from "@/components/assistant-free-consent";
import { AssistantProviderSettings } from "@/components/assistant-provider-settings";
import { AssistantAiReply } from "@/components/assistant-ai-reply";
import { AssistantMarkdown } from "@/components/assistant-markdown";
import { plainLinks } from "@/components/assistant-markdown-parse";
import { readChatStream } from "@/lib/assistant/chat-stream";
import { AssistantActivity } from "@/components/assistant-activity";
import type { AiActivity } from "@/lib/assistant/activity-contracts";
import { AssistantAttachments, AssistantAttachmentPreview } from "@/components/assistant-attachments";
import { useAssistantAttachments } from "@/components/use-assistant-attachments";
import { ATTACHMENT_ACCEPT, ATTACHMENT_MAX_FILES, ATTACHMENT_MAX_TEXT_CHARS, attachmentTextSize, type AiAttachment } from "@/lib/assistant/attachment-contracts";
import { assistantPrefill } from "@/lib/assistant-home";
import { integer } from "@/lib/format";
import { useAssistantVoice } from "@/components/use-assistant-voice";
import styles from "@/app/assistente/assistant.module.css";

const EXAMPLES = [
  { label: "Pagamenti dei Comuni", source: "SIOPE", detail: "Pagamenti di cassa dei Comuni", command: "pagamenti", icon: "coins", prompt: "Pagamenti dei Comuni in Lombardia nel 2025?" },
  { label: "Redditi dichiarati", source: "MEF", detail: "Dichiarazioni dei redditi IRPEF", command: "redditi", icon: "receipt", prompt: "Imposta netta dichiarata in Calabria nel 2024?" },
  { label: "Comuni di una regione", source: "SIOPE", detail: "Totale e Comuni principali", command: "regione", icon: "building", prompt: "Pagamenti dei Comuni in Campania nel 2024?" },
  { label: "Confronta due anni", source: "SIOPE", detail: "Variazione tra annualità complete", command: "confronta", icon: "chart-line", prompt: "Come sono cambiati i pagamenti dei Comuni in Calabria tra il 2024 e il 2025?" },
] as const;
const MAX_TURNS = 12;
/** Safety net only: the server owns the budget (AI_REQUEST_TIMEOUT_MS = 80 s per turn); this leaves room for the refund and release calls. */
const CLIENT_STREAM_DEADLINE_MS = 100_000;
/** `free_busy` auto-retry: at most three waits, all inside a ten-second budget. */
const FREE_BUSY_MAX_RETRIES = 3;
const FREE_BUSY_RETRY_BUDGET_MS = 10_000;
/** Show a discreet «it is taking longer» subtext only after the turn has produced no text for this long. */
const SLOW_WAIT_HINT_MS = 10_000;
/** An abortable wait: the user's stop cancels a pending free_busy retry, not just the request. */
function sleepUntilAborted(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException("aborted", "AbortError")); return; }
    const onAbort = () => { clearTimeout(timer); reject(new DOMException("aborted", "AbortError")); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", onAbort); resolve(); }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
/** Plain text for the clipboard: Markdown links become their label, site pages and sources absolute URLs. */
function copyableAnswer(response: AiAnswer) {
  const pages = (response.siteLinks ?? []).map((link) => `${link.title}: ${new URL(link.href, window.location.origin).href}`);
  const sources = response.evidence.flatMap((entry) => entry.sources.map((source) => `${source.name}: ${source.url}`));
  return [plainLinks(response.text), ...(pages.length ? [`Approfondisci su DVNS:\n${pages.join("\n")}`] : []), ...sources].join("\n\n");
}
type Turn = { id: number; prompt: string; response: AiResponse | null; attachments?: AiAttachment[]; activities?: AiActivity[]; contextReduced?: boolean; startedAt: number; finishedAt?: number; partial?: string; stopped?: boolean; waiting?: boolean };

/** A discreet, one-message error block: what happened, whether the question was counted, and how to retry. */
// Only the latest turn offers "Riprova": on an older turn it would silently replace every later
// message, which the explicit edit and "Rigenera" actions already do with a warning.
function AssistantErrorBlock({ failure, disabled, onRetry }: { failure: AiFailure; disabled: boolean; onRetry?: () => void }) {
  return <div className={styles.errorBlock} role="status" data-assistant-error>
    <div className={styles.errorBody}>
      <Icon name="alert" size={16} strokeWidth={1.8} aria-hidden="true" />
      <div>
        {/* The server owns the wording: it knows the mode (free or personal key) and the precise cause. */}
        <p>{failure.message}</p>
        {failureQuotaRefunded(failure) ? <p className={styles.errorRefund}>Questa domanda non è stata conteggiata.</p> : null}
      </div>
    </div>
    {onRetry ? <button type="button" className={styles.errorRetry} disabled={disabled} onClick={onRetry}>Riprova</button> : null}
  </div>;
}

/** The turn is still waiting for its first token; after a while say so plainly, without a new spinner. */
function WaitHint({ startedAt }: { startedAt: number }) {
  const [slow, setSlow] = useState(() => Date.now() - startedAt >= SLOW_WAIT_HINT_MS);
  useEffect(() => {
    if (slow) return;
    const remaining = Math.max(0, SLOW_WAIT_HINT_MS - (Date.now() - startedAt));
    const timer = setTimeout(() => setSlow(true), remaining);
    return () => clearTimeout(timer);
  }, [slow, startedAt]);
  return slow ? <p className={styles.slowHint}>Ci sto mettendo più del solito…</p> : null;
}

const EMPTY_ACTIVITIES: AiActivity[] = [];

const ConversationTurn = memo(function ConversationTurn({
  turn,
  isLast,
  loading,
  hasConnection,
  editingValue,
  copiedKind,
  turnRef,
  onOpenPreview,
  onCopy,
  onStartEdit,
  onChangeEdit,
  onCancelEdit,
  onSubmitEdit,
  onRetry,
}: {
  turn: Turn;
  isLast: boolean;
  loading: boolean;
  hasConnection: boolean;
  editingValue: string | null;
  copiedKind: "user" | "assistant" | null;
  turnRef?: React.RefObject<HTMLDivElement | null>;
  onOpenPreview: (file: AiAttachment) => void;
  onCopy: (value: string, label: string) => void;
  onStartEdit: (id: number, value: string) => void;
  onChangeEdit: (id: number, value: string) => void;
  onCancelEdit: () => void;
  onSubmitEdit: (value: string, id: number) => void;
  onRetry: (prompt: string, id: number) => void;
}) {
  const attachmentItems = useMemo(
    () => (turn.attachments?.length ? turn.attachments.map((file, id) => ({ id, name: file.name, file })) : null),
    [turn.attachments],
  );
  const activities = turn.activities ?? EMPTY_ACTIVITIES;
  const hasActivity = activities.some((item) => item.id === "attachments" || item.id.startsWith("query-"));
  const failure = turn.response && !turn.response.ok ? turn.response : null;
  return (
    <div className={styles.turn} ref={turnRef}>
      <div className={styles.userBlock}>
        {attachmentItems ? <AssistantAttachments items={attachmentItems} onPreview={onOpenPreview} /> : null}
        {editingValue !== null ? <form className={styles.editMessage} onSubmit={(event) => { event.preventDefault(); onSubmitEdit(editingValue, turn.id); }}>
          <label className={styles.srOnly} htmlFor={`edit-message-${turn.id}`}>Modifica la domanda</label>
          <textarea id={`edit-message-${turn.id}`} autoFocus value={editingValue} aria-invalid={editingValue.length > AI_MAX_PROMPT_CHARS || undefined} onChange={(event) => onChangeEdit(turn.id, event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); onCancelEdit(); } }} />
          <p>{editingValue.length > AI_MAX_PROMPT_CHARS ? `Massimo 8.000 caratteri. Rimuovine ${integer(editingValue.length - AI_MAX_PROMPT_CHARS)} per inviare.` : "La modifica sostituirà la risposta e gli eventuali messaggi successivi."}</p>
          <div><button type="button" onClick={onCancelEdit}>Annulla modifica</button><button type="submit" disabled={!editingValue.trim() || editingValue.length > AI_MAX_PROMPT_CHARS || loading}>Invia modifica</button></div>
        </form> : <><div className={styles.userMessage}><span className={styles.srOnly}>Tu: </span>{turn.prompt}</div>
        <div className={styles.messageActions}>
          <button type="button" aria-label="Copia domanda" title={copiedKind === "user" ? "Copiato" : "Copia domanda"} onClick={() => onCopy(turn.prompt, `user-${turn.id}`)}><Icon name={copiedKind === "user" ? "check" : "copy"} size={17} aria-hidden="true" /></button>
          <button type="button" aria-label="Modifica domanda" title="Modifica domanda" disabled={loading} onClick={() => onStartEdit(turn.id, turn.prompt)}><Icon name="edit" size={17} aria-hidden="true" /></button>
        </div></>}
      </div>
      <div className={styles.assistantMessage} data-assistant-reply aria-live={loading && !turn.response ? "off" : "polite"} aria-busy={!turn.response && !turn.stopped}>
        {hasActivity ? <div className={styles.replyIdentity}><span className={styles.srOnly}>DVNS:</span>
          <AssistantActivity key={turn.startedAt} activities={activities} active={loading && !turn.response && !turn.stopped} stopped={turn.stopped || turn.response?.ok === false} startedAt={turn.startedAt} finishedAt={turn.finishedAt} />
        </div> : null}
        {turn.contextReduced ? <p className={styles.contextNotice}>I nuovi allegati superano il limite del contesto: i file dei messaggi più vecchi non sono inclusi in questa risposta. Per confrontarli, riallega insieme i file utili (massimo 3).</p> : null}
        {/* Partial text is never thrown away: after an error it stays on screen above the error block. */}
        {turn.partial ? <div className={styles.aiText} data-streaming={!turn.response && !turn.stopped}><AssistantMarkdown text={turn.partial} streaming={!turn.response && !turn.stopped} /></div> : null}
        {failure ? <AssistantErrorBlock failure={failure} disabled={loading} onRetry={isLast ? () => onRetry(turn.prompt, turn.id) : undefined} />
          : turn.response ? <AssistantAiReply response={turn.response} />
            : turn.partial ? (turn.stopped ? <p className={styles.status}>Risposta interrotta.</p> : null)
              : turn.waiting ? <p className={styles.status}>Attendo la chiusura della richiesta precedente…</p>
                : hasActivity ? null
                  : <p className={styles.status}>{turn.stopped ? "Ricerca interrotta." : <span className={styles.activityStep}><Icon name="search" size={18} /><span className={styles.working}>Preparo la ricerca…</span></span>}</p>}
        {loading && !turn.response && !turn.stopped && !turn.partial && !turn.waiting ? <WaitHint startedAt={turn.startedAt} /> : null}
        {turn.response?.ok || turn.stopped ? <div className={styles.messageActions}>
          {turn.response?.ok ? <button type="button" aria-label="Copia risposta" title={copiedKind === "assistant" ? "Copiato" : "Copia risposta"} onClick={() => { if (turn.response?.ok) onCopy(copyableAnswer(turn.response), `assistant-${turn.id}`); }}><Icon name={copiedKind === "assistant" ? "check" : "copy"} size={17} aria-hidden="true" /></button> : null}
          <button type="button" aria-label="Rigenera risposta" title={`Rigenera risposta; sostituisce anche i messaggi successivi${hasConnection ? "" : " e usa una domanda gratuita"}`} disabled={loading} onClick={() => onRetry(turn.prompt, turn.id)}><Icon name="refresh" size={17} aria-hidden="true" /></button>
        </div> : null}
      </div>
    </div>
  );
});

export function AssistantChat() {
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [loading, setLoading] = useState(false);
  const [menu, setMenu] = useState<"sources" | "commands" | "add" | null>(null);
  const [query, setQuery] = useState("");
  const [activeOption, setActiveOption] = useState(0);
  const [info, setInfo] = useState(false);
  const [preview, setPreview] = useState<AiAttachment | null>(null);
  const [dragging, setDragging] = useState(false);
  const previewTrigger = useRef<HTMLElement | null>(null);
  const openPreview = useCallback((file: AiAttachment) => {
    previewTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPreview(file);
  }, []);
  const fileInput = useRef<HTMLInputElement>(null);
  const attachments = useAssistantAttachments();
  const [connection, setConnection] = useState<AiConnection | null>(null);
  const connectionRef = useRef<AiConnection | null>(null);
  const [settings, setSettings] = useState(false);
  const free = useAssistantQuota();
  const freeConsent = useRef(false);
  const [freeRequest, setFreeRequest] = useState<{ value: string; retryId?: number } | null>(null);
  const [editing, setEditing] = useState<{ id: number; value: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [copyError, setCopyError] = useState(false);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  // Phones only (CSS): the page toolbar slides away while the reader scrolls down and returns on any scroll up.
  const [toolbarHidden, setToolbarHidden] = useState(false);
  const lastScrollTop = useRef(0);
  const userScrollAt = useRef(0);
  const followBottom = useRef(true);
  const composerArea = useRef<HTMLDivElement>(null);
  const beforeComposer = useRef<DOMRect | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settingsTrigger = useRef<HTMLButtonElement | null>(null);
  const providerButton = useRef<HTMLButtonElement>(null);
  const pageRoot = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const composer = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const lastTurn = useRef<HTMLDivElement>(null);
  const pending = useRef<AbortController | null>(null);
  const nextId = useRef(0);
  const voice = useAssistantVoice(draft, setDraft);
  const hasConversation = turns.length > 0;
  const tooLong = draft.length > AI_MAX_PROMPT_CHARS;
  const atLimit = turns.length >= MAX_TURNS;
  const options = useMemo(() => {
    const base = menu === "add" ? [] : menu === "sources" ? EXAMPLES.slice(0, 3) : EXAMPLES;
    const needle = query.toLocaleLowerCase("it-IT");
    if (!needle) return base;
    return base.filter((option) =>
      `${option.source} ${option.label} ${option.command}`.toLocaleLowerCase("it-IT").includes(needle),
    );
  }, [menu, query]);

  useLayoutEffect(() => {
    const header = document.querySelector(".site-header");
    const viewport = window.visualViewport;
    const update = () => {
      if (header) pageRoot.current?.style.setProperty("--assistant-header-height", `${header.getBoundingClientRect().height}px`);
      if (!viewport || viewport.scale === 1) pageRoot.current?.style.setProperty("--assistant-viewport-height", `${viewport?.height ?? window.innerHeight}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    if (header) observer.observe(header);
    viewport?.addEventListener("resize", update);
    window.addEventListener("resize", update);
    return () => { observer.disconnect(); viewport?.removeEventListener("resize", update); window.removeEventListener("resize", update); };
  }, []);
  useEffect(() => {
    // A question typed on the home page arrives as ?q=: it becomes a draft, never an automatic send.
    const prefill = assistantPrefill(window.location.search);
    if (!prefill) return;
    // After the first paint: the server-rendered empty composer hydrates first, then takes the draft.
    // The URL is cleaned in the same callback, so a cancelled frame (Strict Mode) leaves ?q= for the rerun.
    const frame = requestAnimationFrame(() => {
      setDraft(prefill);
      const url = new URL(window.location.href);
      url.searchParams.delete("q");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
      input.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    const leave = () => { connectionRef.current = null; freeConsent.current = false; setFreeRequest(null); pending.current?.abort(); pending.current = null; setConnection(null); setSettings(false); setLoading(false); setTurns([]); setEditing(null); setPreview(null); };
    window.addEventListener("pagehide", leave);
    return () => { window.removeEventListener("pagehide", leave); pending.current?.abort(); if (copyTimer.current) clearTimeout(copyTimer.current); };
  }, []);
  const resizeTextarea = useCallback((conversationActive: boolean) => {
    const field = input.current;
    if (!field) return;
    field.style.height = "0px";
    field.style.height = `${Math.min(conversationActive ? 140 : 180, Math.max(44, field.scrollHeight))}px`;
  }, []);
  useLayoutEffect(() => {
    resizeTextarea(hasConversation);
  }, [draft, hasConversation, resizeTextarea]);
  useEffect(() => {
    const onResize = () => resizeTextarea(hasConversation);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [hasConversation, resizeTextarea]);
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    if (!hasConversation || !beforeComposer.current || !composerArea.current) return;
    const from = beforeComposer.current;
    beforeComposer.current = null;
    const to = composerArea.current.getBoundingClientRect();
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      composerArea.current.animate([{ transform: `translateY(${from.top - to.top}px)` }, { transform: "translateY(0)" }], { duration: 240, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
    }
  }, [hasConversation]);
  useEffect(() => {
    if (!followBottom.current) return;
    const element = scroller.current;
    if (!element) return;
    element.scrollTop = element.scrollHeight;
    // The composer (and its notices) can finish reflowing after this commit, which would clip the
    // last message behind it; a second frame keeps the error or new turn in view above the composer.
    const frame = requestAnimationFrame(() => { if (followBottom.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight; });
    return () => cancelAnimationFrame(frame);
  }, [turns]);
  useEffect(() => {
    // Content that grows on its own (the slow-wait hint, a timer-driven notice) changes no turn:
    // keep following the bottom while the reader has not scrolled away.
    const element = scroller.current;
    const content = element?.firstElementChild;
    if (!element || !content) return;
    const observer = new ResizeObserver(() => { if (followBottom.current) element.scrollTop = element.scrollHeight; });
    observer.observe(content);
    return () => observer.disconnect();
  }, [hasConversation]);
  useEffect(() => {
    if (!menu) return;
    const outside = (event: PointerEvent) => {
      if (!composer.current?.contains(event.target as Node)) setMenu(null);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [menu]);

  const chooseExample = useCallback((value: string) => {
    setDraft(value);
    setMenu(null);
    requestAnimationFrame(() => input.current?.focus());
  }, []);

  function changeDraft(value: string) {
    setDraft(value);
    const token = /(?:^|\s)([@/])([^\s]*)$/u.exec(value);
    setMenu(token ? token[1] === "@" ? "sources" : "commands" : null);
    setQuery(token?.[2] ?? "");
    setActiveOption(0);
  }

  const copyText = useCallback(async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label); setCopyError(false);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(null), 1800);
    } catch { setCopyError(true); }
  }, []);
  const handleStartEdit = useCallback((id: number, value: string) => setEditing({ id, value }), []);
  const handleChangeEdit = useCallback((id: number, value: string) => setEditing({ id, value }), []);
  const handleCancelEdit = useCallback(() => setEditing(null), []);
  const askRef = useRef<(value: string, retryId?: number) => Promise<void>>(async () => {});
  const handleRetryOrEdit = useCallback((value: string, id: number) => { void askRef.current(value, id); }, []);
  const handleCopy = useCallback((value: string, label: string) => { void copyText(value, label); }, [copyText]);
  async function ask(value: string, retryId?: number) {
    if ((retryId === undefined && attachments.blocked) || pending.current || !value.trim() || value.length > AI_MAX_PROMPT_CHARS || (atLimit && retryId === undefined)) return;
    const ai = connectionRef.current;
    if (!ai && (!free.quota?.available || free.quota.remaining === 0)) { settingsTrigger.current = null; setSettings(true); return; }
    if (!ai && !freeConsent.current) { setFreeRequest({ value, retryId }); return; }
    if (!hasConversation) beforeComposer.current = composerArea.current?.getBoundingClientRect() ?? null;
    followBottom.current = true;
    setAwayFromBottom(false);
    setEditing(null);
    const controller = new AbortController();
    pending.current = controller;
    const id = retryId ?? nextId.current++;
    const files = retryId === undefined ? attachments.ready : turns.find((turn) => turn.id === id)?.attachments ?? [];
    voice.close();
    setMenu(null);
    setLoading(true);
    // On touch screens the keyboard would cover half of the answer that is about to stream in.
    if (retryId === undefined && window.matchMedia("(pointer: coarse)").matches) input.current?.blur();
    if (retryId === undefined) {
      setTurns((current) => [...current, { id, prompt: value.trim(), response: null, attachments: files, startedAt: Date.now() }]);
      setDraft("");
      attachments.clear();
    } else setTurns((current) => current.slice(0, current.findIndex((turn) => turn.id === id) + 1).map((turn) => turn.id === id ? { id, prompt: value.trim(), response: null, attachments: files, startedAt: Date.now() } : turn));
    const history: AiMessage[] = [];
    {
      for (const turn of turns) {
        if (turn.id === retryId) break;
        if (turn.response?.ok && turn.response.kind === "ai_answer") {
          history.push({ role: "user", content: turn.prompt, ...(turn.attachments?.length ? { attachments: turn.attachments } : {}) }, { role: "assistant", content: turn.response.text });
        }
      }
    }
    const messages = history.slice(-AI_MAX_HISTORY_MESSAGES);
    const contextTooLarge = () => {
      const included = [...messages.flatMap((message) => message.attachments ?? []), ...files];
      return messages.reduce((sum, message) => sum + message.content.length, 0) + value.trim().length > AI_MAX_HISTORY_CHARS || included.length > ATTACHMENT_MAX_FILES || attachmentTextSize(included) > ATTACHMENT_MAX_TEXT_CHARS;
    };
    let removedFiles = 0;
    while (messages.length && contextTooLarge()) removedFiles += messages.splice(0, 2).reduce((sum, message) => sum + (message.attachments?.length ?? 0), 0);
    if (removedFiles) setTurns((current) => current.map((turn) => turn.id === id ? { ...turn, contextReduced: true } : turn));
    messages.push({ role: "user", content: value.trim(), ...(files.length ? { attachments: files } : {}) });
    const deadline = setTimeout(() => controller.abort(), CLIENT_STREAM_DEADLINE_MS);
    let partialFrame = 0;
    let latestPartial: string | null = null;
    const flushPartial = () => {
      partialFrame = 0;
      if (latestPartial === null || pending.current !== controller) return;
      const snapshot = latestPartial;
      latestPartial = null;
      setTurns((current) => current.map((turn) => turn.id === id ? { ...turn, partial: snapshot } : turn));
    };
    const cancelPartialFrame = () => {
      if (partialFrame) {
        cancelAnimationFrame(partialFrame);
        partialFrame = 0;
      }
      latestPartial = null;
    };
    const onPartial = (partial: string) => {
      if (pending.current !== controller) return;
      latestPartial = partial;
      if (!partialFrame) partialFrame = requestAnimationFrame(flushPartial);
    };
    const onActivity = (activity: AiActivity) => {
      if (pending.current === controller) setTurns((current) => current.map((turn) => {
        if (turn.id !== id) return turn;
        const previous = turn.activities ?? [];
        return { ...turn, activities: previous.some((item) => item.id === activity.id) ? previous.map((item) => item.id === activity.id ? activity : item) : [...previous, activity] };
      }));
    };
    const setWaiting = (waiting: boolean) => setTurns((current) => current.map((turn) => turn.id === id ? { ...turn, waiting } : turn));
    // `free_busy` is the server refusing a concurrent request on the same browser/network, not a dead
    // end: wait the suggested interval and retry, within a small bound. The user's stop cancels the wait.
    async function sendRequest(): Promise<AiResponse> {
      let retries = 0;
      let waited = 0;
      for (;;) {
        const http = await fetch("/api/assistant/chat", {
          method: "POST", headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...(ai ? { Authorization: `Bearer ${ai.apiKey}` } : {}) },
          body: JSON.stringify({ ...(ai ? { provider: ai.provider, model: ai.model, ...(ai.reasoning ? { reasoning: ai.reasoning } : {}) } : { mode: "free", provider: "regolo", model: FREE_MODEL }), consent: true, messages }), signal: controller.signal,
          cache: "no-store", credentials: "same-origin",
        });
        if (!ai) free.readHeaders(http);
        const next = await readChatStream(http, controller.signal, onPartial, onActivity);
        const retryAfterMs = next.ok ? null : failureRetryAfterMs(next, http.headers.get("Retry-After"));
        if (!next.ok && retryAfterMs !== null && next.code === "free_busy" && retries < FREE_BUSY_MAX_RETRIES && waited + retryAfterMs <= FREE_BUSY_RETRY_BUDGET_MS) {
          retries += 1;
          waited += retryAfterMs;
          setWaiting(true);
          await sleepUntilAborted(retryAfterMs, controller.signal);
          setWaiting(false);
          continue;
        }
        return next;
      }
    }
    try {
      const response = await sendRequest();
      // Only a real answer replaces the visible text; a failure keeps the partial on screen.
      const keptPartial = latestPartial;
      cancelPartialFrame();
      if (pending.current !== controller) return;
      setTurns((current) => current.map((turn) => turn.id === id ? { ...turn, response, partial: response.ok ? undefined : (keptPartial ?? turn.partial), waiting: undefined, finishedAt: Date.now() } : turn));
    } catch {
      const keptPartial = latestPartial;
      cancelPartialFrame();
      if (pending.current !== controller) return;
      setTurns((current) => current.map((turn) => turn.id === id ? { ...turn, waiting: undefined, partial: keptPartial ?? turn.partial, finishedAt: Date.now(), response: {
        ok: false, kind: "ai_error", code: controller.signal.aborted ? "timeout" : "data_unavailable",
        message: controller.signal.aborted ? "La ricerca sta impiegando troppo tempo. Puoi riprovare." : "Non riesco a raggiungere il servizio. Puoi riprovare tra poco.",
      } } : turn));
    } finally {
      cancelPartialFrame();
      clearTimeout(deadline);
      if (!ai) void free.refresh();
      if (pending.current === controller) {
        pending.current = null;
        setLoading(false);
      }
    }
  }
  useEffect(() => {
    askRef.current = ask;
  });

  function stop() {
    pending.current?.abort();
    pending.current = null;
    setLoading(false);
    setTurns((current) => current.map((turn) => turn.response === null ? { ...turn, stopped: true, waiting: undefined, finishedAt: Date.now() } : turn));
  }
  function reset() {
    stop();
    setToolbarHidden(false);
    voice.close();
    setTurns([]);
    setEditing(null);
    attachments.clear();
    setPreview(null);
    setDraft("");
    setMenu(null);
    input.current?.focus();
  }
  function submit(event: FormEvent) { event.preventDefault(); if (!voice.busy) void ask(draft); }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      if (menu) { event.preventDefault(); setMenu(null); }
      else if (voice.voice) { event.preventDefault(); voice.cancel(); }
    } else if (menu && ["ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      if (options.length) setActiveOption((current) => (current + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
    } else if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (menu) { if (options[activeOption]) chooseExample(options[activeOption].prompt); }
      else if (!voice.busy) void ask(draft);
    }
  }

  function openSettings(event: React.MouseEvent<HTMLButtonElement>) {
    settingsTrigger.current = event.currentTarget;
    setSettings(true);
  }

  // During a conversation the count shows only when it starts to matter; screen readers still hear each update.
  const quotaLine = !connection && free.quota?.available ? <span className={hasConversation && free.quota.remaining > 3 ? styles.srOnly : styles.quota} role="status" aria-live="polite" data-free-quota>
    {free.quota.remaining > 0 ? `${free.quota.remaining} ${free.quota.remaining === 1 ? "domanda gratuita rimasta" : "domande gratuite rimaste"} oggi` : "Domande gratuite esaurite fino a mezzanotte."}
    {free.quota.remaining === 0 ? <> <button type="button" className={styles.inlineAction} onClick={openSettings}>Usa la tua chiave</button></> : null}
  </span> : null;

  return (
    <main ref={pageRoot} className={styles.page} data-conversation={hasConversation} data-toolbar-hidden={hasConversation && toolbarHidden} aria-label="Assistente sui dati pubblici"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        if (menu) { event.preventDefault(); setMenu(null); input.current?.focus(); }
        else if (voice.voice) { event.preventDefault(); voice.cancel(); input.current?.focus(); }
        else if (info) { event.preventDefault(); setInfo(false); }
      }}>
      <header className={styles.toolbar}>
        {/* The page title stays in every state; the welcome question is the empty state's subheading. */}
        <h1 className={styles.toolbarTitle}>Assistente</h1>
        <div className={styles.toolbarActions}>
          {/* Only a conversation has something to reset: the toolbar does not change while typing a first question. */}
          {hasConversation ? <button type="button" className={styles.newChat} aria-label="Nuova chat" title="Nuova chat" onClick={reset}><Icon name="chat-plus" size={18} strokeWidth={1.7} aria-hidden="true" /><span>Nuova chat</span></button> : null}
          <button ref={providerButton} type="button" className={styles.providerButton} data-connected={Boolean(connection)} onClick={openSettings} aria-haspopup="dialog" title={connection ? undefined : "Usa la tua chiave AI"} aria-label={connection ? `Impostazioni AI: ${AI_PROVIDERS[connection.provider].label}, ${connection.model}` : "Usa la tua chiave AI"}>
            <Icon name="key" size={17} aria-hidden="true" /><span>{connection ? AI_PROVIDERS[connection.provider].label : "La tua chiave AI"}</span>
          </button>
        </div>
      </header>

      <div className={styles.stage}>
        {hasConversation ? (
          <div className={styles.conversation} ref={scroller} onScroll={() => {
            const element = scroller.current;
            if (!element) return;
            followBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
            setAwayFromBottom(!followBottom.current);
            const delta = element.scrollTop - lastScrollTop.current;
            lastScrollTop.current = element.scrollTop;
            // Only a scroll the reader makes moves the toolbar: streaming and "Vai in fondo" never hide controls.
            if (element.scrollTop < 48 || delta < -6) setToolbarHidden(false);
            else if (delta > 6 && Date.now() - userScrollAt.current < 300) setToolbarHidden(true);
          }} onWheel={() => { userScrollAt.current = Date.now(); }} onTouchMove={() => { userScrollAt.current = Date.now(); }} role="log" aria-label="Conversazione di questa pagina">
            <div className={styles.thread}>
              {turns.map((turn, index) => (
                <ConversationTurn
                  key={turn.id}
                  turn={turn}
                  isLast={index === turns.length - 1}
                  loading={loading}
                  hasConnection={Boolean(connection)}
                  editingValue={editing?.id === turn.id ? editing.value : null}
                  copiedKind={copied === `user-${turn.id}` ? "user" : copied === `assistant-${turn.id}` ? "assistant" : null}
                  turnRef={index === turns.length - 1 ? lastTurn : undefined}
                  onOpenPreview={openPreview}
                  onCopy={handleCopy}
                  onStartEdit={handleStartEdit}
                  onChangeEdit={handleChangeEdit}
                  onCancelEdit={handleCancelEdit}
                  onSubmitEdit={handleRetryOrEdit}
                  onRetry={handleRetryOrEdit}
                />
              ))}
            </div>
          </div>
        ) : <div className={styles.welcome}>
          <h2>Cosa vuoi sapere sui dati pubblici?</h2>
        </div>}

        <div className={styles.composerArea} ref={composerArea}>
          {hasConversation && awayFromBottom ? <button type="button" className={styles.jumpLatest} aria-label="Vai in fondo alla conversazione" title="Vai in fondo alla conversazione" onClick={() => { followBottom.current = true; setAwayFromBottom(false); scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }); }}><Icon name="chevron-down" size={16} aria-hidden="true" /><span>Vai in fondo</span></button> : null}
          <div className={styles.composerAnchor} ref={composer}>
            {menu && menu !== "add" ? <div className={styles.optionMenu} id="assistant-options" role="listbox" aria-label={menu === "sources" ? "Domande dalle fonti" : "Scorciatoie"}>
              <p>{menu === "sources" ? "Scegli una domanda dalla fonte" : "Inizia da una domanda"}</p>
              {options.length ? options.map((option, index) => <button type="button" role="option" aria-selected={activeOption === index} id={`assistant-option-${index}`} key={option.command} className={styles.option} onMouseEnter={() => setActiveOption(index)} onClick={() => chooseExample(option.prompt)}>
                <Icon name={option.icon} size={20} strokeWidth={1.6} aria-hidden="true" />
                <span><strong>{menu === "sources" ? option.source : `/${option.command}`}</strong><small>{menu === "sources" ? option.detail : option.label}</small></span>
                <span className={styles.optionArrow} aria-hidden="true">↵</span>
              </button>) : <p className={styles.noOptions}>Nessun esempio per questa ricerca.</p>}
            </div> : null}
            {menu === "add" ? <div className={styles.optionMenu} id="assistant-add-menu" role="group" aria-label="Aggiungi alla domanda">
              <button type="button" className={styles.option} onClick={() => { setMenu(null); if (attachments.items.length >= ATTACHMENT_MAX_FILES) attachments.notifyLimit(); else fileInput.current?.click(); }}><Icon name="paperclip" size={20} aria-hidden="true" /><span><strong>Allega file o immagini</strong><small>PDF, Word, Excel e testo · fino a 8 file, 10 MB ciascuno</small></span></button>
              <button type="button" className={styles.option} onClick={() => { setMenu("sources"); setQuery(""); setActiveOption(0); input.current?.focus(); }}><Icon name="book-open" size={20} aria-hidden="true" /><span><strong>Fonti ed esempi</strong><small>Inizia dai dataset del sito</small></span></button>
            </div> : null}
            <input ref={fileInput} type="file" accept={ATTACHMENT_ACCEPT} multiple className={styles.srOnly} tabIndex={-1} aria-label="Scegli gli allegati" onChange={(event) => { attachments.add(Array.from(event.target.files ?? [])); event.target.value = ""; input.current?.focus({ preventScroll: true }); }} />
            <form className={styles.composer} onSubmit={submit} data-dragging={dragging}
              onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDragging(true); } }}
              onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }}
              onDrop={(event) => { event.preventDefault(); setDragging(false); if (!voice.busy && !loading) attachments.add(Array.from(event.dataTransfer.files)); }}
              onPaste={(event) => {
                if (voice.busy || loading) return;
                const files = Array.from(event.clipboardData.files);
                if (files.length) { event.preventDefault(); attachments.add(files); return; }
                const text = event.clipboardData.getData("text/plain");
                if (event.target === input.current && text.length > AI_MAX_PROMPT_CHARS) {
                  event.preventDefault();
                  const name = `testo-incollato-${attachments.items.length + 1}.txt`;
                  if (attachments.add([new File([text], name, { type: "text/plain;charset=utf-8" })]) && !draft.trim()) setDraft("Analizza il testo allegato.");
                }
              }}>

              <div className={`assistant-composer ${styles.inputSurface}`} data-recording={voice.active}>
                {attachments.items.length ? <AssistantAttachments items={attachments.items} onRemove={attachments.remove} onPreview={openPreview} /> : null}
                {dragging ? <span className={styles.dropHint}>Rilascia i file qui</span> : null}
                <label htmlFor="assistant-prompt" className={styles.srOnly}>Domanda in italiano</label>
                <textarea ref={input} id="assistant-prompt" value={draft} onChange={(event) => changeDraft(event.target.value)} onKeyDown={keyDown}
                  placeholder={hasConversation ? "Fai un’altra domanda…" : "Chiedi ai dati…"} rows={1} readOnly={voice.busy} aria-invalid={tooLong || undefined}
                  aria-describedby={`assistant-help assistant-count${tooLong ? " assistant-prompt-limit" : ""}`} aria-controls={menu && menu !== "add" ? "assistant-options" : undefined}
                  aria-activedescendant={menu && options[activeOption] ? `assistant-option-${activeOption}` : undefined} aria-haspopup="listbox" />
                <div className={styles.composerControls}>
                  <button type="button" className={styles.iconButton} disabled={voice.busy || loading} aria-label="Aggiungi allegati e fonti" aria-expanded={menu === "add"} aria-controls="assistant-add-menu" title="Aggiungi allegati e fonti" onClick={() => setMenu(menu === "add" ? null : "add")}>
                    <Icon name="plus" size={23} strokeWidth={1.6} aria-hidden="true" />
                  </button>
                  {attachments.items.length ? <span key={attachments.items.length} className={styles.attachmentCount} data-full={attachments.items.length === ATTACHMENT_MAX_FILES} aria-label={`Allegati: ${attachments.items.length} di ${ATTACHMENT_MAX_FILES}`}><Icon name="paperclip" size={13} aria-hidden="true" />{attachments.items.length}/{ATTACHMENT_MAX_FILES}</span> : null}
                  <span id="assistant-count" className={styles.count} data-overflow={tooLong}>{draft.length >= AI_MAX_PROMPT_CHARS * .8 ? `${draft.length}/${AI_MAX_PROMPT_CHARS}` : ""}</span>
                  <button type="button" className={`${styles.iconButton} ${styles.microphone}`} data-recording={voice.active} disabled={loading || voice.voice?.status === "checking" || voice.voice?.status === "installing" || voice.voice?.status === "stopping"}
                    aria-label={voice.active ? "Termina dettatura" : "Detta la domanda"} aria-pressed={voice.active} title={voice.active ? "Termina dettatura" : "Detta la domanda"} onClick={voice.start}>
                    <Icon name={voice.active ? "stop" : "mic"} size={22} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                  {loading ? <button type="button" className={styles.send} aria-label="Interrompi ricerca" title="Interrompi ricerca" onClick={stop}><Icon name="stop" size={21} strokeWidth={1.9} aria-hidden="true" /></button>
                    : <button type="submit" className={styles.send} disabled={!draft.trim() || tooLong || voice.busy || atLimit || attachments.blocked} aria-label="Invia domanda" title="Invia domanda"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" strokeLinejoin="miter" /></svg></button>}
                </div>
              </div>
              {voice.voice ? <div className={styles.voiceNotice} data-recording={voice.active}>
                <div role="status" aria-live="polite">
                  {voice.active ? <p><span className={styles.recordingDot} />{voice.voice.status === "starting" ? "Attendo il permesso microfono…" : voice.voice.status === "stopping" ? "Completo la trascrizione…" : "Ti ascolto…"}<time>{`0:${String(voice.seconds).padStart(2, "0")}`}</time></p>
                    : <p>{voice.voice.status === "downloadable" ? "Per dettare serve il pacchetto italiano del browser." : voice.voice.status === "review" ? "Testo pronto. Controllalo prima di inviare." : voice.voice.message}</p>}
                  {voice.voice.status === "downloadable" || voice.voice.status === "installing" ? <small>Download gestito dal browser; può proseguire se chiudi. Il microfono resta spento.</small> : null}
                  {voice.active ? <small>Dettatura locale · massimo 30 secondi · invio manuale</small> : null}
                </div>
                {voice.voice.status === "downloadable" ? <button type="button" className={styles.inlineAction} onClick={async () => { await voice.install(); input.current?.focus(); }}>Scarica italiano</button> : null}
                <button type="button" className={styles.iconButton} aria-label={voice.active ? "Annulla dettatura" : "Chiudi messaggio voce"} title={voice.active ? "Annulla dettatura" : "Chiudi"} onClick={() => { if (voice.active) voice.cancel(); else voice.close(); input.current?.focus(); }}><Icon name="close" size={18} aria-hidden="true" /></button>
              </div> : null}
            </form>
          </div>
          {attachments.error ? <p key={attachments.noticeVersion} className={styles.limitNotice} role="alert">{attachments.error}</p> : null}
          {tooLong ? <p id="assistant-prompt-limit" className={styles.draftError} role="alert">Massimo 8.000 caratteri. Rimuovine {integer(draft.length - AI_MAX_PROMPT_CHARS)} per inviare.</p> : null}
          {atLimit ? <p className={styles.draftError}>Hai raggiunto il limite di questa conversazione. Apri una nuova chat per continuare.</p> : null}
          <p className={voice.active || (!connection && free.quota && !free.quota.available) ? styles.composerHint : styles.srOnly} id="assistant-help">
            {voice.active ? "Premi il microfono per terminare."
              : connection ? `${AI_PROVIDERS[connection.provider].label} · L’AI può commettere errori.`
              : free.quota?.available ? "Le risposte fallite non consumano domande; se interrompi tu la ricerca, sì."
              : free.quota ? <>Domande gratuite non disponibili.{" "}
                  <button type="button" aria-haspopup="dialog" onClick={openSettings}>Collega la tua chiave AI</button>
                </> : "Verifico la disponibilità delle domande gratuite."}
          </p>
          {hasConversation ? null : quotaLine}
          {!hasConversation ? <div className={styles.suggestions} aria-label="Domande di esempio">
            {EXAMPLES.map((example) => <button key={example.label} type="button" onClick={() => chooseExample(example.prompt)} disabled={voice.busy}><Icon name={example.icon} size={17} strokeWidth={1.6} aria-hidden="true" /><span>{example.prompt}</span><Icon name="arrow-right" size={15} aria-hidden="true" /></button>)}
          </div> : null}
        </div>
      </div>

      {/* The only AI notice on the page, in every state: answers carry no labels or verification notes of their own. */}
      <footer className={styles.footer}>
        <p className={styles.footerNote}><span>L’AI può sbagliare: verifica le fonti.</span>{hasConversation ? quotaLine : null}</p>
        <button type="button" aria-expanded={info} aria-controls="assistant-info" onClick={() => setInfo(!info)}>Come funziona</button>
      </footer>
      {freeRequest ? <AssistantFreeConsent onClose={() => { setFreeRequest(null); requestAnimationFrame(() => input.current?.focus()); }} onAccept={() => { const request = freeRequest; freeConsent.current = true; setFreeRequest(null); requestAnimationFrame(() => input.current?.focus()); void ask(request.value, request.retryId); }} /> : null}
      {settings ? <AssistantProviderSettings connection={connection} onSave={(next) => { stop(); voice.close(); connectionRef.current = next; setConnection(next); setEditing(null); freeConsent.current = false; }} onClose={() => { setSettings(false); requestAnimationFrame(() => (settingsTrigger.current?.isConnected ? settingsTrigger.current : providerButton.current)?.focus()); }} /> : null}
      {preview ? <AssistantAttachmentPreview file={preview} onClose={() => { setPreview(null); requestAnimationFrame(() => { if (previewTrigger.current?.isConnected) previewTrigger.current.focus({ preventScroll: true }); else input.current?.focus(); }); }} /> : null}
      <span className={styles.srOnly} role="status">{copied ? "Testo copiato" : copyError ? "Copia non disponibile: seleziona il testo e copialo manualmente." : loading ? "L’assistente sta rispondendo" : ""}</span>
      {info ? <div className={styles.infoPanel} id="assistant-info" role="region" aria-label="Come funziona l’assistente">
        <button type="button" className={styles.iconButton} aria-label="Chiudi informazioni" onClick={() => setInfo(false)}><Icon name="close" size={18} aria-hidden="true" /></button>
        <h2>Dati e conversazione</h2>
        <p>Usa le domande gratuite con Regolo oppure collega la tua chiave: il modello consulta i dataset del sito attraverso ricerche validate e può commettere errori. Controlla sempre periodo, fonti e limiti.</p>
        <p>La conversazione resta nella memoria di questa pagina. “Nuova chat” la svuota. La voce usa il riconoscimento locale nei browser compatibili: nessun audio viene inviato a DVNS.</p>
        <p>Una risposta fallita per un errore del servizio non consuma una domanda; se interrompi tu la ricerca, la domanda resta conteggiata. Digita @ o / nel campo per partire da una domanda di esempio. <a href="/privacy" target="_blank" rel="noreferrer">Informativa privacy<span className={styles.srOnly}> (nuova scheda)</span></a></p>
      </div> : null}
    </main>
  );
}
