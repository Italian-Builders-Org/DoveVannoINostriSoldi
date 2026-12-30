export type Language = "it" | "en";

export const LANGUAGE_KEY = "language";

let sessionLanguage: Language | null = null;

/**
 * Runs while the page is parsed. English is only a reader's choice (saved, or asked for by a
 * `?lang=en` link): the HTML is the same for everyone. The text stays hidden until the
 * dictionary is applied, for two seconds at most, so an English reader does not see it change.
 */
export const LANGUAGE_INIT_SCRIPT = `(() => {
  const root = document.documentElement;
  let language;
  try { language = localStorage.getItem("${LANGUAGE_KEY}"); } catch {}
  const url = new URL(location.href);
  const asked = url.searchParams.get("lang");
  if (asked === "en" || asked === "it") {
    language = asked;
    try { localStorage.setItem("${LANGUAGE_KEY}", asked); } catch {}
    url.searchParams.delete("lang");
    history.replaceState(history.state, "", url);
  }
  if (language !== "en") return;
  root.dataset.language = "en";
  root.dataset.translating = "";
  setTimeout(() => { delete root.dataset.translating; }, 2000);
})();`;

export function getLanguage(): Language {
  return document.documentElement.dataset.language === "en" ? "en" : "it";
}

function applyLanguage(language: Language): void {
  if (language === "en") document.documentElement.dataset.language = "en";
  else delete document.documentElement.dataset.language;
}

export function setLanguage(language: Language): void {
  applyLanguage(language);
  try {
    localStorage.setItem(LANGUAGE_KEY, language);
    sessionLanguage = null;
  } catch {
    sessionLanguage = language;
  }
}

export function subscribeToLanguage(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-language"] });
  const onStorage = (event: StorageEvent) => {
    if (event.key !== LANGUAGE_KEY && event.key !== null) return;
    let saved: string | null = sessionLanguage;
    try { saved ??= localStorage.getItem(LANGUAGE_KEY); } catch { /* Keep the choice of this page. */ }
    applyLanguage(saved === "en" ? "en" : "it");
  };
  window.addEventListener("storage", onStorage);
  return () => { observer.disconnect(); window.removeEventListener("storage", onStorage); };
}
