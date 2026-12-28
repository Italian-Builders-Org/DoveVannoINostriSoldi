import type { AiConnection } from "@/lib/assistant/byok-contracts";
import { AiProviderError } from "@/lib/assistant/provider-client";

/** Codes for which entering the reserve model is worth another shared-account call. The provider counts
 * requests and tokens per model, so a rate limit on one leaves the other free. */
export function recoverableProviderError(error: unknown): boolean {
  return error instanceof AiProviderError
    ? ["model", "provider", "response", "authentication", "rate_limit"].includes(error.code)
    : error instanceof TypeError;
}

const TIMEOUT_ABORT = new DOMException("phase deadline exceeded", "TimeoutError");
const IDLE_ABORT = new DOMException("answer idle", "TimeoutError");

/** Result of one provider call as the race helpers see it. */
export type RunOutcome<T> =
  | { ok: true; value: T; conn: AiConnection }
  | { ok: false; conn: AiConnection; reason?: string; error?: unknown; timeout?: boolean };
/** Result of one raced provider call. `reserveFailed` describes the reserve model itself
 * breaking, so the caller knows whether a regeneration on it is still meaningful. */
export type CallOutcome<T> =
  | { ok: true; value: T; conn: AiConnection; reserveFailed?: undefined }
  | { ok: false; conn: AiConnection; reason?: string; error?: unknown; timeout?: boolean; reserveFailed?: boolean };

type Participant<T> = { conn: AiConnection; controller: AbortController; isPrimary: boolean; settled: boolean; outcome: Promise<CallOutcome<T>> };

/** Race one primary call against an optional reserve model, started either after
 * `hedgeMs` without a settled primary (slowness) or right after a recoverable
 * primary error. The first value `accept` admits wins and the loser is aborted; a
 * definitive provider error rejects immediately; `timeoutMs` caps the phase.
 * A caller abort rejects. */
export function raceProviderCall<T>(args: {
  signal: AbortSignal;
  primary: AiConnection;
  reserve: AiConnection | null;
  hedgeMs: number;
  timeoutMs: number;
  run: (conn: AiConnection, callSignal: AbortSignal) => Promise<CallOutcome<T>>;
  accept: (value: T) => boolean;
  onHedge?: () => void;
}): Promise<CallOutcome<T>> {
  const { signal, primary, reserve, run, accept } = args;
  return new Promise<CallOutcome<T>>((resolve, reject) => {
    const participants: Participant<T>[] = [];
    const settledOutcome: CallOutcome<T>[] = [];
    let resolved = false;
    let reserveStarted = false;
    let reserveFailed = false;
    let hedgeTimer: ReturnType<typeof setTimeout> | undefined;
    let capTimer: ReturnType<typeof setTimeout> | undefined;

    const stopTimers = () => { clearTimeout(hedgeTimer); clearTimeout(capTimer); };
    const abortOthers = () => { for (const participant of participants) participant.controller.abort(TIMEOUT_ABORT); };
    const conclude = (action: () => void) => { if (!resolved) { resolved = true; stopTimers(); abortOthers(); action(); } };

    const start = (conn: AiConnection, isPrimary: boolean) => {
      const controller = new AbortController();
      const participant: Participant<T> = { conn, controller, isPrimary, settled: false, outcome: run(conn, AbortSignal.any([signal, controller.signal])) };
      participants.push(participant);
      participant.outcome.then((result) => {
        if (resolved || participant.settled) return;
        participant.settled = true;
        if (result.ok && accept(result.value)) { conclude(() => resolve(result)); return; }
        // A value `accept` refuses is a recoverable response error: a reserve already running may
        // still win, and one not yet started gets its chance, as after any other bad response.
        const outcome: CallOutcome<T> = result.ok ? { ok: false, conn: result.conn, error: new AiProviderError("response") } : result;
        settledOutcome.push(outcome);
        if (outcome.ok) return;
        if (signal.aborted) { conclude(() => reject(signal.reason instanceof Error ? signal.reason : new Error("aborted"))); return; }
        if (outcome.timeout) { conclude(() => resolve({ ...outcome, reserveFailed })); return; }
        if (isPrimary && outcome.error && !reserveStarted && reserve) {
          if (!recoverableProviderError(outcome.error)) { conclude(() => reject(outcome.error)); return; }
          reserveStarted = true;
          args.onHedge?.();
          start(reserve, false);
          return;
        }
        if (!isPrimary && outcome.error) reserveFailed = true;
        if (participants.every((candidate) => candidate.settled)) {
          // Nothing accepted: an actionable rejection (feedback for a corrected attempt)
          // outranks a timeout, which outranks a bare provider error.
          const chosen = settledOutcome.find((result) => !result.ok && result.reason)
            ?? settledOutcome.find((result) => !result.ok && result.timeout)
            ?? settledOutcome.find((result) => !result.ok && result.error);
          conclude(() => resolve(chosen && !chosen.ok ? { ...chosen, reserveFailed } : { ok: false, conn, timeout: true, reserveFailed }));
        }
      }, (error) => conclude(() => reject(error)));
    };

    start(primary, true);
    if (reserve && args.hedgeMs > 0) {
      hedgeTimer = setTimeout(() => {
        if (resolved || signal.aborted || reserveStarted || participants.some((participant) => participant.isPrimary && participant.settled)) return;
        reserveStarted = true;
        args.onHedge?.();
        start(reserve, false);
      }, args.hedgeMs);
    }
    if (args.timeoutMs > 0) {
      capTimer = setTimeout(() => conclude(() => resolve({ ok: false, conn: primary, timeout: true, reserveFailed })), args.timeoutMs);
    }
  });
}

export type AnswerAttemptResult =
  | { kind: "complete"; conn: AiConnection; text: string }
  | { kind: "timeout" }
  | { kind: "died"; conn: AiConnection; delivered: boolean; error?: unknown; reserveFailed: boolean };

type StreamEntry = { conn: AiConnection; controller: AbortController; isPrimary: boolean; done: boolean };

/** One streamed answer attempt. The primary stream starts first; after `hedgeMs`
 * without any text the reserve starts too, and the first stream to produce a token
 * becomes the only writer (the loser is aborted, so two streams never write the
 * same turn). Each delta of the winning stream re-arms an idle watchdog; the
 * first-token phase fails as a timeout after `timeoutMs` without text. On death
 * the attempt reports which stream was writing, whether the client had already
 * received text, and whether the reserve itself failed. */
export function raceStreamedAnswer(args: {
  signal: AbortSignal;
  primary: AiConnection;
  reserve: AiConnection | null;
  hedgeMs: number;
  timeoutMs: number;
  idleMs: number;
  run: (conn: AiConnection, callSignal: AbortSignal, onDelta: (text: string) => void) => Promise<string>;
  onDelta?: (text: string) => void;
  onHedge?: () => void;
}): Promise<AnswerAttemptResult> {
  const { signal, primary, reserve, run } = args;
  return new Promise<AnswerAttemptResult>((resolve, reject) => {
    const entries: StreamEntry[] = [];
    const errors = new Map<StreamEntry, unknown>();
    let resolved = false;
    let winner: StreamEntry | null = null;
    let delivered = false;
    let reserveStarted = false;
    let reserveFailed = false;
    let hedgeTimer: ReturnType<typeof setTimeout> | undefined;
    let capTimer: ReturnType<typeof setTimeout> | undefined;
    let idleTimer: ReturnType<typeof setTimeout> | undefined;

    const stopTimers = () => { clearTimeout(hedgeTimer); clearTimeout(capTimer); clearTimeout(idleTimer); };
    const abortOthers = (except?: StreamEntry) => { for (const entry of entries) if (entry !== except) entry.controller.abort(TIMEOUT_ABORT); };
    const stopRace = (action: () => void) => {
      if (!resolved) { resolved = true; stopTimers(); abortOthers(); action(); }
    };

    const start = (conn: AiConnection, isPrimary: boolean) => {
      const controller = new AbortController();
      const entry: StreamEntry = { conn, controller, isPrimary, done: false };
      entries.push(entry);
      run(entry.conn, AbortSignal.any([signal, controller.signal]), (text) => {
        if (resolved || !text || entry.done) return;
        // Only the elected writer reaches the client; a cancelled loser cannot.
        if (winner && winner !== entry) return;
        if (!winner) {
          winner = entry;
          abortOthers(entry);
          clearTimeout(hedgeTimer);
          clearTimeout(capTimer);
        }
        delivered = true;
        clearTimeout(idleTimer);
        if (args.idleMs > 0) idleTimer = setTimeout(() => entry.controller.abort(IDLE_ABORT), args.idleMs);
        args.onDelta?.(text);
      }).then((text) => {
        if (resolved) return;
        entry.done = true;
        if (winner && winner !== entry) return;
        // Only the writer can complete; a textless body or truncated stream throws instead.
        stopRace(() => resolve({ kind: "complete", conn, text }));
      }, (error) => {
        if (resolved) return;
        entry.done = true;
        errors.set(entry, error);
        // The caller's cancellation is the user's stop, never a model failure.
        if (signal.aborted) { stopRace(() => reject(signal.reason instanceof Error ? signal.reason : error)); return; }
        if (winner === entry) {
          if (!isPrimary) reserveFailed = true;
          stopRace(() => resolve({ kind: "died", conn, delivered, error, reserveFailed }));
          return;
        }
        // This stream failed before writing any text.
        if (entry.controller.signal.aborted && !signal.aborted) return; // our own cancellation of a loser
        if (!isPrimary) reserveFailed = true;
        if (isPrimary && !reserveStarted && reserve && !delivered && recoverableProviderError(error)) {
          reserveStarted = true;
          args.onHedge?.();
          start(reserve, false);
          return;
        }
        if (entries.every((candidate) => candidate.done)) {
          const failed = entries.find((candidate) => candidate.isPrimary) ?? entries[0]!;
          stopRace(() => resolve({ kind: "died", conn: failed.conn, delivered: false, error: errors.get(failed), reserveFailed }));
        }
      });
    };

    start(primary, true);
    if (reserve && args.hedgeMs > 0) {
      hedgeTimer = setTimeout(() => {
        if (resolved || signal.aborted || reserveStarted || winner || delivered) return;
        reserveStarted = true;
        args.onHedge?.();
        start(reserve, false);
      }, args.hedgeMs);
    }
    if (args.timeoutMs > 0) {
      capTimer = setTimeout(() => stopRace(() => resolve({ kind: "timeout" })), args.timeoutMs);
    }
  });
}
