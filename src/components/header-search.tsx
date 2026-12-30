"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import {
  GLOBAL_SEARCH_MIN_QUERY_LENGTH,
  type GlobalSearchResponse,
  type SearchResult,
} from "@/lib/global-search-contract";
import { getLanguage } from "@/lib/i18n/language";

/** An English reader's words, in the language of the index. Italian readers download nothing more. */
async function indexQuery(query: string): Promise<string> {
  if (getLanguage() !== "en") return query;
  // Without the rules the search still opens, with the words as typed.
  return import("@/lib/i18n/search").then((rules) => rules.italianQuery(query), () => query);
}

const RESULT_ICONS = {
  pagina: "file",
  sezione: "research",
  dataset: "chart-column",
  strumento: "simulators",
  ente: "institutions",
} satisfies Record<SearchResult["type"], IconName>;

const DEBOUNCE_MS = 600;
const SUGGESTION_LIMIT = 8;
const CLIENT_SEARCH_CACHE_LIMIT = 24;

const clientSearchCache = new Map<string, GlobalSearchResponse>();

/** The same word is looked up in a different way in the two languages. */
function cacheKey(query: string): string {
  return getLanguage() === "en" ? `en:${query}` : query;
}

function rememberClientSearch(query: string, payload: GlobalSearchResponse): void {
  clientSearchCache.set(query, payload);
  if (clientSearchCache.size <= CLIENT_SEARCH_CACHE_LIMIT) return;
  const oldest = clientSearchCache.keys().next().value;
  if (oldest !== undefined) clientSearchCache.delete(oldest);
}

function flattenResults(response: GlobalSearchResponse | null): readonly SearchResult[] {
  return response?.groups.flatMap((group) => group.results) ?? [];
}

export function HeaderSearch() {
  const router = useRouter();
  const listboxId = useId();
  const [query, setQuery] = useState("");
  const [response, setResponse] = useState<GlobalSearchResponse | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [expanded, setExpanded] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLFormElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const results = flattenResults(response);
  const trimmedQuery = query.trim();
  const showDropdown = open && trimmedQuery.length >= GLOBAL_SEARCH_MIN_QUERY_LENGTH;

  useLayoutEffect(() => { if (expanded) inputRef.current?.focus(); }, [expanded]);

  function changeQuery(nextQuery: string) {
    requestIdRef.current += 1;
    abortRef.current?.abort();
    setQuery(nextQuery);
    setResponse(null);
    setActiveIndex(-1);
    setSearchError(false);
    setLoading(nextQuery.trim().length >= GLOBAL_SEARCH_MIN_QUERY_LENGTH);
    setOpen(true);
  }

  function closeSearch(restoreFocus = false) {
    setOpen(false);
    setExpanded(false);
    setActiveIndex(-1);
    if (restoreFocus && window.matchMedia("(max-width: 1099px)").matches) triggerRef.current?.focus();
  }

  useEffect(() => {
    const effectQuery = query.trim();
    const requestId = ++requestIdRef.current;
    abortRef.current?.abort();

    if (effectQuery.length < GLOBAL_SEARCH_MIN_QUERY_LENGTH) {
      return;
    }

    const timer = setTimeout(() => {
      if (requestId !== requestIdRef.current) return;

      const cached = clientSearchCache.get(cacheKey(effectQuery));
      if (cached) {
        setResponse(cached);
        setActiveIndex(-1);
        setSearchError(false);
        setLoading(false);
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);

      indexQuery(effectQuery)
        .then((words) => fetch(`/api/search?q=${encodeURIComponent(words)}&limit=${SUGGESTION_LIMIT}`, {
          signal: controller.signal,
        }))
        .then((request) => {
          if (!request.ok) throw new Error(`Ricerca globale HTTP ${request.status}`);
          return request.json() as Promise<GlobalSearchResponse>;
        })
        .then((payload) => {
          if (requestId !== requestIdRef.current || payload.ok !== true) return;
          rememberClientSearch(cacheKey(effectQuery), payload);
          setResponse(payload);
          setActiveIndex(-1);
          setSearchError(false);
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") return;
          if (requestId !== requestIdRef.current) return;
          setResponse(null);
          setActiveIndex(-1);
          setSearchError(true);
        })
        .finally(() => {
          if (requestId === requestIdRef.current) setLoading(false);
        });
    }, clientSearchCache.has(cacheKey(effectQuery)) ? 0 : DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
      if (requestId === requestIdRef.current) requestIdRef.current += 1;
    };
  }, [query]);

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (!wrapperRef.current?.contains(event.target as Node)) closeSearch();
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  useEffect(() => {
    const compact = window.matchMedia("(max-width: 1099px)");
    function preserveSearchFocus() {
      if (compact.matches && rootRef.current?.contains(document.activeElement)) setExpanded(true);
      if (!compact.matches && document.activeElement === triggerRef.current) inputRef.current?.focus();
    }
    compact.addEventListener("change", preserveSearchFocus);
    return () => compact.removeEventListener("change", preserveSearchFocus);
  }, []);

  function goToResult(result: SearchResult) {
    closeSearch();
    router.push(result.href);
  }

  function activateOption(index: number) {
    setActiveIndex(index);
    // Focus stays on the combobox, so the browser won't reveal the active link.
    document.getElementById(`${listboxId}-${index}`)?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeSearch(true);
      return;
    }

    if (!showDropdown && results.length > 0 && event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex(0);
      return;
    }
    if (!showDropdown || results.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      activateOption((activeIndex + 1) % results.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      activateOption(activeIndex <= 0 ? results.length - 1 : activeIndex - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      activateOption(0);
    } else if (event.key === "End") {
      event.preventDefault();
      activateOption(results.length - 1);
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      goToResult(results[activeIndex]);
    }
  }

  return (
    <div className="header-search-root" data-expanded={expanded} ref={wrapperRef}
      onKeyDown={(event) => { if (event.key === "Escape" && !event.defaultPrevented) { event.preventDefault(); closeSearch(true); } }}
      onBlurCapture={(event) => { if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) closeSearch(); }}>
      <button ref={triggerRef} type="button" className="navigation-button header-search-trigger"
        aria-label={expanded ? "Chiudi ricerca" : "Apri ricerca"} aria-expanded={expanded} aria-controls="header-search-form"
        onClick={() => expanded ? closeSearch(true) : setExpanded(true)}>
        <Icon name={expanded ? "close" : "search"} size={21} />
      </button>
    <form
      id="header-search-form"
      className="header-search"
      action="/cerca"
      method="get"
      role="search"
      autoComplete="off"
      ref={rootRef}
      onSubmit={(event) => {
        closeSearch();
        if (getLanguage() !== "en") return;
        event.preventDefault();
        void indexQuery(trimmedQuery).then((words) => router.push(`/cerca?q=${encodeURIComponent(words)}`));
      }}
    >
      <label htmlFor="global-site-search">Cerca nel sito</label>
      <input
        className="input"
        id="global-site-search"
        ref={inputRef}
        name="q"
        type="search"
        placeholder="Cerca pagine, dati o enti"
        autoComplete="off"
        value={query}
        maxLength={180}
        onChange={(event) => changeQuery(event.target.value)}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onKeyDown={handleKeyDown}
        role="combobox"
        aria-expanded={showDropdown}
        aria-controls={showDropdown ? listboxId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={
          showDropdown && activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined
        }
      />
      <button type="submit" aria-label="Cerca nel sito">
        <Icon name="search" size={18} />
      </button>

      {query && (
        <button type="button" className="header-search-clear" aria-label="Cancella ricerca"
          onClick={() => { changeQuery(""); inputRef.current?.focus(); }}>
          <Icon name="close" size={16} />
        </button>
      )}

      {showDropdown ? (
        <div className="header-search-dropdown">
          {loading ? (
            <p className="header-search-empty" role="status" aria-live="polite">
              Ricerca…
            </p>
          ) : searchError ? (
            <p className="header-search-empty" role="status" aria-live="polite">
              Ricerca non disponibile. Premi Invio per riprovare.
            </p>
          ) : response && results.length === 0 ? (
            <p className="header-search-empty" role="status" aria-live="polite">
              Nessun risultato per &ldquo;{trimmedQuery}&rdquo;
            </p>
          ) : null}

          <div id={listboxId} role="listbox" aria-label="Risultati della ricerca" aria-busy={loading}>
            {response?.groups.map((group) => {
              // Give a shared source its own heading instead of repeating it in every row.
              const firstContext = group.results[0]?.context;
              const sharedContext = group.results.length > 1 && group.results.every((item) => item.context === firstContext)
                ? firstContext : null;
              return (
                <div key={group.type} role="group" aria-label={sharedContext ? `${group.label}, ${sharedContext}` : group.label}>
                  <div className="header-search-group-label" aria-hidden="true">
                    {group.label}
                    {sharedContext && <span>{sharedContext}</span>}
                  </div>
                  {group.results.map((result) => {
                    const resultIndex = results.indexOf(result);
                    return (
                      <Link
                        key={result.id}
                        prefetch={false}
                        href={result.href}
                        id={`${listboxId}-${resultIndex}`}
                        role="option"
                        tabIndex={-1}
                        aria-selected={resultIndex === activeIndex}
                        className="header-search-option"
                        onMouseMove={() => setActiveIndex(resultIndex)}
                        onClick={() => closeSearch()}
                      >
                        <Icon name={RESULT_ICONS[group.type]} size={20} />
                        <span className="header-search-option-copy">
                          <span className="header-search-option-name">{result.title}</span>
                          {!sharedContext && <span className="header-search-option-context">{result.context}</span>}
                        </span>
                        <Icon name="chevron-right" size={18} />
                      </Link>
                    );
                  })}
                </div>
              );
            })}
          </div>

          {response?.hasMore ? (
            <Link
              prefetch={false}
              href={`/cerca?q=${encodeURIComponent(response.query)}`}
              className="header-search-all"
              onClick={() => closeSearch()}
            >
              Tutti i risultati <Icon name="arrow-right" size={18} />
            </Link>
          ) : null}
        </div>
      ) : null}
    </form>
    </div>
  );
}
