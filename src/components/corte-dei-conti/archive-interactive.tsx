"use client";

import { Suspense, use, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import {
  ANNI,
  CRITICITA_TAGS,
  CRITICITA_LABEL,
  ESITO_CATEGORIE,
  ESITO_LABEL,
  GRAVITA_LEVELS,
  GRAVITA_LABEL,
  TIPO_CODES,
  type ArchiveSummary,
  type DeliberaRow,
} from "@/lib/corte-dei-conti";

import { DeliberaCard } from "./delibera-card";
import { integer } from "./format";
import styles from "./corte-dei-conti.module.css";

type SuggestHit = { enteKey: string; label: string; detail: string; codiceIstat: string | null };

type SearchResponse = {
  ok: boolean;
  rows: DeliberaRow[];
  total: number;
  limit: number;
  offset: number;
};

const PAGE_SIZE = 50;

const SEARCH_CACHE_MAX = 40;
const TEXT_DEBOUNCE_MS = 350;
const FILTER_KEYS = ["anno", "tipo", "sezione", "enteTipo", "gravita", "esito", "criticita"] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

type CacheEntry = { promise: Promise<SearchResponse>; failedAt?: number };

const searchCache = new Map<string, CacheEntry>();

const failedResponse: SearchResponse = { ok: false, rows: [], total: 0, limit: PAGE_SIZE, offset: 0 };

// Un errore resta in cache solo per poco: abbastanza da non rilanciare la richiesta a ogni
// render (Suspense rimonta il componente quando la promessa si risolve), ma non come se
// fosse un risultato definitivo.
const FAILURE_TTL_MS = 30_000;

function loadDelibere(queryString: string): Promise<SearchResponse> {
  const cached = searchCache.get(queryString);
  if (cached && (cached.failedAt === undefined || Date.now() - cached.failedAt < FAILURE_TTL_MS)) {
    return cached.promise;
  }
  const entry: CacheEntry = { promise: Promise.resolve(failedResponse) };
  entry.promise = (async () => {
      try {
        const res = await fetch(`/api/corte-dei-conti/delibere?${queryString}`, { cache: "no-store" });
        const data = (await res.json()) as SearchResponse & { error?: string };
        if (res.ok && data.ok) return data;
      } catch {
        // gestito sotto come risposta non riuscita
      }
      entry.failedAt = Date.now();
      return failedResponse;
    })();
  searchCache.delete(queryString);
  if (searchCache.size >= SEARCH_CACHE_MAX) {
    const oldest = searchCache.keys().next().value;
    if (oldest !== undefined) searchCache.delete(oldest);
  }
  searchCache.set(queryString, entry);
  return entry.promise;
}

const subscribeNever = () => () => {};
const loading = <p className={styles.summaryLine}>Caricamento…</p>;

function DelibereResults({
  queryString,
  enteKey,
  onPage,
}: {
  queryString: string;
  enteKey: string;
  onPage: (offset: number) => void;
}) {
  const data = use(useMemo(() => loadDelibere(queryString), [queryString]));
  if (!data.ok) {
    return <p className={styles.summaryLine}>Ricerca momentaneamente non disponibile.</p>;
  }
  const hasMore = data.total > data.offset + PAGE_SIZE;
  const hasPrevious = data.offset > 0;
  return (
    <>
      <p className={styles.summaryLine} aria-live="polite">
        {`${integer.format(data.total)} risultati${data.total > PAGE_SIZE ? ` · pagina ${Math.floor(data.offset / PAGE_SIZE) + 1}` : ""}`}
      </p>
      <div>
        {data.rows.map((row) => (
          <DeliberaCard key={row.docKey} row={row} enteKey={enteKey || undefined} />
        ))}
      </div>
      {hasPrevious || hasMore ? (
        <nav className={styles.pager} aria-label="Pagine dei risultati">
          {hasPrevious ? (
            <button type="button" className={styles.moreButton} onClick={() => onPage(Math.max(0, data.offset - PAGE_SIZE))}>
              Pagina precedente
            </button>
          ) : null}
          {hasMore ? (
            <button type="button" className={styles.moreButton} onClick={() => onPage(data.offset + PAGE_SIZE)}>
              Pagina successiva
            </button>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

export function CorteDeiContiArchiveInteractive({
  summary,
}: {
  summary: ArchiveSummary;
  initialEnteKey?: string | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  // La ricerca usa un URL relativo, che sul server fallisce sempre: parte solo nel browser.
  const inBrowser = useSyncExternalStore(subscribeNever, () => true, () => false);
  // L'URL è l'unica fonte dei filtri: una ricerca si può condividere o ricaricare.
  const activeEnteKey = searchParams.get("ente") ?? "";
  const urlQ = searchParams.get("q") ?? "";
  const filter = (key: FilterKey) => searchParams.get(key) ?? "";
  const soloPrimarie = searchParams.get("primarie") !== "0";
  const offsetParam = Number(searchParams.get("offset") ?? "0");
  const offset = Number.isInteger(offsetParam) && offsetParam > 0 ? offsetParam : 0;
  const [q, setQ] = useState(urlQ);
  const [enteQuery, setEnteQuery] = useState("");
  const [enteLabel, setEnteLabel] = useState("");
  const [suggest, setSuggest] = useState<SuggestHit[]>([]);
  const suggestTimer = useRef<number | undefined>(undefined);
  const textTimer = useRef<number | undefined>(undefined);

  const updateUrl = (changes: Record<string, string | null>, keepOffset = false) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!keepOffset) next.delete("offset");
    const qs = next.toString();
    router.replace(qs ? `/corte-dei-conti?${qs}` : "/corte-dei-conti", { scroll: false });
  };

  // Allinea il campo di testo quando l'URL cambia da fuori (indietro, link condiviso),
  // senza riscrivere ciò che l'utente sta digitando.
  const [syncedUrlQ, setSyncedUrlQ] = useState(urlQ);
  if (urlQ !== syncedUrlQ) {
    setSyncedUrlQ(urlQ);
    if (urlQ !== q.trim()) setQ(urlQ);
  }

  useEffect(() => () => {
    window.clearTimeout(textTimer.current);
    window.clearTimeout(suggestTimer.current);
  }, []);

  const onTextChange = (value: string) => {
    setQ(value);
    window.clearTimeout(textTimer.current);
    textTimer.current = window.setTimeout(() => {
      updateUrl({ q: value.trim().slice(0, 200) || null });
    }, TEXT_DEBOUNCE_MS);
  };

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (urlQ.trim()) params.set("q", urlQ.trim());
    if (activeEnteKey) params.set("ente", activeEnteKey);
    for (const key of FILTER_KEYS) {
      const value = searchParams.get(key);
      if (value) params.set(key, value);
    }
    if (!soloPrimarie) params.set("primarie", "0");
    if (offset > 0) params.set("offset", String(offset));
    return params.toString();
  }, [urlQ, activeEnteKey, searchParams, soloPrimarie, offset]);

  const scheduleSuggest = (value: string) => {
    window.clearTimeout(suggestTimer.current);
    if (value.trim().length < 2) {
      setSuggest([]);
      return;
    }
    suggestTimer.current = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(`/api/corte-dei-conti/enti/suggest?q=${encodeURIComponent(value.trim())}`);
          const data = (await res.json()) as { ok: boolean; hits: SuggestHit[] };
          setSuggest(data.ok ? data.hits : []);
        } catch {
          setSuggest([]);
        }
      })();
    }, 220);
  };

  const pickEnte = (hit: SuggestHit) => {
    setEnteLabel(hit.label);
    setEnteQuery(hit.label);
    setSuggest([]);
    updateUrl({ ente: hit.enteKey });
  };

  const clearEnte = () => {
    setEnteLabel("");
    setEnteQuery("");
    setSuggest([]);
    updateUrl({ ente: null });
  };

  return (
    <section className={styles.section} aria-labelledby="archivio-title" id="archivio">
      <h2 id="archivio-title">Cerca nelle delibere</h2>
      <p className={styles.prose}>
        Testo libero su oggetto e dispositivo (P.Q.M.), oppure seleziona un ente. Di norma sono mostrate solo le delibere;
        puoi includere anche gli allegati.
      </p>

      <div className={styles.filters}>
        <div className={styles.filterGrid}>
          <label>
            Anno
            <select value={filter("anno")} onChange={(e) => updateUrl({ anno: e.target.value || null })}>
              <option value="">Tutti</option>
              {[...ANNI].reverse().map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </label>
          <label>
            Tipologia
            <select value={filter("tipo")} onChange={(e) => updateUrl({ tipo: e.target.value || null })}>
              <option value="">Tutte</option>
              {TIPO_CODES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Sezione regionale
            <select value={filter("sezione")} onChange={(e) => updateUrl({ sezione: e.target.value || null })}>
              <option value="">Tutte</option>
              {summary.sezioni.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Tipo ente
            <select value={filter("enteTipo")} onChange={(e) => updateUrl({ enteTipo: e.target.value || null })}>
              <option value="">Tutti</option>
              {summary.entiTipo.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Livello di esito
            <select value={filter("gravita")} onChange={(e) => updateUrl({ gravita: e.target.value || null })}>
              <option value="">Tutte</option>
              {GRAVITA_LEVELS.map((g) => (
                <option key={g} value={g}>{GRAVITA_LABEL[g]}</option>
              ))}
            </select>
          </label>
          <label>
            Esito
            <select value={filter("esito")} onChange={(e) => updateUrl({ esito: e.target.value || null })}>
              <option value="">Tutti</option>
              {ESITO_CATEGORIE.map((e) => (
                <option key={e} value={e}>{ESITO_LABEL[e]}</option>
              ))}
            </select>
          </label>
          <label>
            Tema citato
            <select value={filter("criticita")} onChange={(e) => updateUrl({ criticita: e.target.value || null })}>
              <option value="">Tutte</option>
              {CRITICITA_TAGS.map((tag) => (
                <option key={tag} value={tag}>{CRITICITA_LABEL[tag]}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Cerca nel testo (oggetto e P.Q.M.)
          <input
            value={q}
            onChange={(e) => onTextChange(e.target.value)}
            placeholder="es. anticipazioni di tesoreria, PNRR, dissesto..."
            autoComplete="off"
          />
        </label>
        <label>
          Ente (Comune, ASL, Provincia…)
          <input
            value={enteQuery}
            onChange={(e) => {
              const value = e.target.value;
              setEnteQuery(value);
              scheduleSuggest(value);
              if (!value) clearEnte();
            }}
            placeholder="Digita almeno 2 caratteri"
            autoComplete="off"
          />
        </label>
        {suggest.length > 0 ? (
          <ul className={styles.suggestList}>
            {suggest.map((hit) => (
              <li key={hit.enteKey}>
                <button type="button" onClick={() => pickEnte(hit)}>
                  {hit.label}
                  <small>{hit.detail}</small>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {activeEnteKey ? (
          <p className={styles.summaryLine}>
            Filtro ente attivo: <strong>{enteLabel || activeEnteKey}</strong>{" "}
            <button type="button" className={styles.linkButton} onClick={clearEnte}>Rimuovi</button>
          </p>
        ) : null}
        <label className={styles.primaryToggle}>
          <input
            type="checkbox"
            checked={soloPrimarie}
            onChange={(e) => updateUrl({ primarie: e.target.checked ? null : "0" })}
          />
          Solo delibere primarie
        </label>
      </div>

      {inBrowser ? (
        <Suspense fallback={loading} key={queryString}>
          <DelibereResults
            queryString={queryString}
            enteKey={activeEnteKey}
            onPage={(next) => updateUrl({ offset: next > 0 ? String(next) : null }, true)}
          />
        </Suspense>
      ) : loading}
    </section>
  );
}