import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import { Icon } from "@/components/icons";
import {
  GLOBAL_SEARCH_DEFAULT_LIMIT,
  GLOBAL_SEARCH_MAX_QUERY_LENGTH,
  GLOBAL_SEARCH_MIN_QUERY_LENGTH,
  searchGlobal,
  searchGlobalLocalFallback,
} from "@/lib/global-search";
import styles from "./cerca.module.css";

export const metadata = publicPageMetadata({
  path: "/cerca",
  title: "Cerca nel sito",
  description: "Pagine, dataset, strumenti ed enti del registro IPA in un'unica ricerca.",
  robots: {
    index: false,
    follow: true,
  },
});

const PAGE_DATA_BUDGET_MS = 5_000;

// Shown under an empty search box: the most visited destinations, so the
// page is a starting point rather than a lone input. Every href is a route.
const SEARCH_SUGGESTIONS = [
  { href: "/spese/panoramica", label: "Spesa pubblica" },
  { href: "/comuni/mappa", label: "Mappa dei Comuni" },
  { href: "/appalti", label: "DVNS Appalti" },
  { href: "/dvns-index", label: "DVNS Index" },
  { href: "/pnrr", label: "Progetti PNRR" },
  { href: "/enti", label: "Enti pubblici" },
  { href: "/dvns-law", label: "DVNS Law" },
  { href: "/fonti", label: "Fonti dei dati" },
] as const;

type SearchPageProps = {
  searchParams: Promise<{ q?: string | string[] }>;
};

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const params = await searchParams;
  const query = first(params.q).trim().slice(0, GLOBAL_SEARCH_MAX_QUERY_LENGTH);
  let result: Awaited<ReturnType<typeof searchGlobal>> | null = null;
  let upstreamError = false;
  if (query.length >= GLOBAL_SEARCH_MIN_QUERY_LENGTH) {
    try {
      result = await searchGlobal({
        query,
        limit: GLOBAL_SEARCH_DEFAULT_LIMIT * 2,
        signal: AbortSignal.timeout(PAGE_DATA_BUDGET_MS),
      });
    } catch {
      upstreamError = true;
      result = searchGlobalLocalFallback({ query, limit: GLOBAL_SEARCH_DEFAULT_LIMIT * 2 });
    }
  }

  return (
    <main className="shell page">
      <div className="page-intro">
        <h1>Cerca nel sito</h1>
      </div>

      <section className="panel" aria-labelledby="global-search-title">
        <h2 id="global-search-title" className="sr-only">Modulo di ricerca</h2>
        <form className={styles.searchForm} action="/cerca" method="get">
          <label htmlFor="site-search-query">
            Parole da cercare
            <input
              className="input"
              id="site-search-query"
              name="q"
              type="search"
              defaultValue={query}
              minLength={GLOBAL_SEARCH_MIN_QUERY_LENGTH}
              maxLength={GLOBAL_SEARCH_MAX_QUERY_LENGTH}
              placeholder="es. Milano, PNRR, pensioni"
              autoComplete="off"
            />
          </label>
          <button className="btn btn-primary" type="submit">
            <Icon name="search" size={16} />
            Cerca
          </button>
        </form>
        {query.length === 0 ? (
          <nav className={styles.suggestions} aria-labelledby="search-suggestions-title">
            <h3 id="search-suggestions-title">Da dove iniziare</h3>
            <ul>
              {SEARCH_SUGGESTIONS.map((item) => (
                <li key={item.href}>
                  <Link prefetch={false} href={item.href}>{item.label} <Icon name="chevron-right" size={16} /></Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </section>

      {query.length > 0 && query.length < GLOBAL_SEARCH_MIN_QUERY_LENGTH ? (
        <div className="notice warning-notice">
          <strong>Scrivi almeno due caratteri</strong>
          <p>Puoi cercare anche per codice IPA.</p>
        </div>
      ) : null}

      {upstreamError ? (
        <div className="notice warning-notice">
          <strong>Ricerca parziale</strong>
          <p>Il registro degli enti pubblici non ha risposto in tempo: mostriamo pagine, dataset e Comuni. Riprova tra poco.</p>
        </div>
      ) : null}

      {result ? (
        <section aria-labelledby="global-search-results-title">
          <p id="global-search-results-title" className={styles.resultSummary} aria-live="polite">
            {result.total > 0
              ? `${result.total} risultat${result.total === 1 ? "o" : "i"} per “${result.query}”.`
              : `Nessun risultato per “${result.query}”.`}
            {!result.entitiesAvailable && !upstreamError ? " Ora possiamo cercare solo pagine, dataset e Comuni: gli altri enti pubblici non sono disponibili, riprova più tardi." : ""}
          </p>

          {result.groups.length > 0 ? (
            <div className={styles.resultGroups}>
              {result.groups.map((group) => (
                <section className={styles.resultGroup} data-kind={group.type} key={group.type} aria-labelledby={`search-group-${group.type}`}>
                  <h2 id={`search-group-${group.type}`}>{group.label}</h2>
                  <ul className={styles.resultList}>
                    {group.results.map((entry) => (
                      <li className={styles.resultItem} key={entry.id}>
                        <div>
                          <Link prefetch={false} href={entry.href}>{entry.title}</Link>
                          <span className={styles.resultContext}>{entry.context}</span>
                        </div>
                        {entry.description ? (
                          <span className={styles.resultDescription}>{entry.description}</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : (
            <div className="notice">
              <p>Prova con una parola più breve, un sinonimo oppure il nome dell&apos;ente.</p>
            </div>
          )}

          {result.hasMore ? (
            <p className={styles.noticeLink}>
              Mostro i risultati più pertinenti. Prova ad aggiungere una parola per restringere la
              ricerca.
            </p>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}
