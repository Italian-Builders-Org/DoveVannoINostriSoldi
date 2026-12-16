/** Test and local profiling hooks; never logged with user content in production responses. */
export type AssistantTurnTiming = {
  planningMs: number;
  queryMs: number;
  answerMs: number;
  fallbackUsed: boolean;
};

let lastTurnTiming: AssistantTurnTiming | null = null;

export function recordAssistantTurnTiming(value: AssistantTurnTiming | null) {
  lastTurnTiming = value;
}

export function readAssistantTurnTiming(): AssistantTurnTiming | null {
  return lastTurnTiming;
}