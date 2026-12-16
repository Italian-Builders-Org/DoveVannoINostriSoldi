/** Trimmed server env override with an exact default when unset or blank. */
export function readAssistantModelEnv(name: string, defaultValue: string): string {
  const raw = process.env[name];
  if (raw == null) return defaultValue;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : defaultValue;
}

export const DEFAULT_FREE_MODEL = "deepseek-v4.1-flash";
export const DEFAULT_FREE_RESERVE_MODEL = "glm5.3";