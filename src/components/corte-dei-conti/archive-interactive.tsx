"use client";

import { Suspense, use, useMemo, useRef, useState } from "react";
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

const searchCache = new Map<string, Promise<SearchResponse>>();

function loadDelibere(queryString: string): Promise<SearchResponse> {
  const cached = searchCache.get(queryString);
  if (cached) return cached;
  const promise = (async () => {
    const res = await fetch(`/api/corte-dei-conti/delibere?${queryString}`, { cache: "no-store" });
    const data = (await res.json()) as SearchResponse & { error?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, rows: [], total: 0, limit: PAGE_SIZE, offset: 0 };
    }
    return data;
  })();
  searchCache.set(queryString, promise);
  return promise;
}

function DelibereResults({
  queryString,
  enteKey,
  onLoadMore,
}: {
  queryString: string;
  enteKey: string;
  onLoadMore: () => void;
}) {
  const data = use(useMemo(() => loadDelibere(queryString), [queryString]));
  if (!data.ok) {
    return <p className={styles.summaryLine}>Ricerca momentaneamente non disponibile.</p>;
  }
  const hasMore = data.total > data.offset + PAGE_SIZE;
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
      {hasMore ? (
        <button type="button" className={styles.moreButton} onClick={onLoadMore}>
          Mostra altri risultati
        </button>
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
  const activeEnteKey = searchParams.get("ente") ?? "";
  const [anno, setAnno] = useState<string>("");
  const [tipo, setTipo] = useState<string>("");
  const [sezione, setSezione] = useState<string>("");
  const [enteTipo, setEnteTipo] = useState<string>("");
  const [gravita, setGravita] = useState<string>("");
  const [esito, setEsito] = useState<string>("");
  const [criticita, setCriticita] = useState<string>("");
  const [soloPrimarie, setSoloPrimarie] = useState(true);
  const [q, setQ] = useState("");
  const [enteQuery, setEnteQuery] = useState("");
  const [enteLabel, setEnteLabel] = useState("");
  const [suggest, setSuggest] = useState<SuggestHit[]>([]);
  const [offset, setOffset] = useState(0);
  const suggestTimer = useRef<number | undefined>(undefined);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (activeEnteKey) params.set("ente", activeEnteKey);
    if (anno) params.set("anno", anno);
    if (tipo) params.set("tipo", tipo);
    if (sezione) params.set("sezione", sezione);
    if (enteTipo) params.set("enteTipo", enteTipo);
    if (gravita) params.set("gravita", gravita);
    if (esito) params.set("esito", esito);
    if (criticita) params.set("criticita", criticita);
    if (!soloPrimarie) params.set("primarie", "0");
    if (offset > 0) params.set("offset", String(offset));
    return params.toString();
  }, [q, activeEnteKey, anno, tipo, sezione, enteTipo, gravita, esito, criticita, soloPrimarie, offset]);

  const resetPage = () => setOffset(0);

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
    resetPage();
    router.replace(`/corte-dei-conti?ente=${encodeURIComponent(hit.enteKey)}`, { scroll: false });
  };

  const clearEnte = () => {
    setEnteLabel("");
    setEnteQuery("");
    setSuggest([]);
    resetPage();
    router.replace("/corte-dei-conti", { scroll: false });
  };

  return (
    <section className={styles.section} aria-labelledby="archivio-title" id="archivio">
      <h2 id="archivio-title">Cerca nelle delibere</h2>
      <p className={styles.prose}>
        Testo libero su oggetto e dispositivo (P.Q.M.), oppure seleziona un ente. Per default mostriamo solo le delibere
        primarie; puoi includere gli allegati collegati.
      </p>

      <div className={styles.filters}>
        <div className={styles.filterGrid}>
          <label>
            Anno
            <select value={anno} onChange={(e) => { setAnno(e.target.value); resetPage(); }}>
              <option value="">Tutti</option>
              {[...ANNI].reverse().map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </label>
          <label>
            Tipologia
            <select value={tipo} onChange={(e) => { setTipo(e.target.value); resetPage(); }}>
              <option value="">Tutte</option>
              {TIPO_CODES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Sezione regionale
            <select value={sezione} onChange={(e) => { setSezione(e.target.value); resetPage(); }}>
              <option value="">Tutte</option>
              {summary.sezioni.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Tipo ente
            <select value={enteTipo} onChange={(e) => { setEnteTipo(e.target.value); resetPage(); }}>
              <option value="">Tutti</option>
              {summary.entiTipo.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Gravità
            <select value={gravita} onChange={(e) => { setGravita(e.target.value); resetPage(); }}>
              <option value="">Tutte</option>
              {GRAVITA_LEVELS.map((g) => (
                <option key={g} value={g}>{GRAVITA_LABEL[g]}</option>
              ))}
            </select>
          </label>
          <label>
            Esito
            <select value={esito} onChange={(e) => { setEsito(e.target.value); resetPage(); }}>
              <option value="">Tutti</option>
              {ESITO_CATEGORIE.map((e) => (
                <option key={e} value={e}>{ESITO_LABEL[e]}</option>
              ))}
            </select>
          </label>
          <label>
            Criticità
            <select value={criticita} onChange={(e) => { setCriticita(e.target.value); resetPage(); }}>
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
            onChange={(e) => { setQ(e.target.value); resetPage(); }}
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
            onChange={(e) => { setSoloPrimarie(e.target.checked); resetPage(); }}
          />
          Solo delibere primarie
        </label>
      </div>

      <Suspense fallback={<p className={styles.summaryLine}>Caricamento…</p>} key={queryString}>
        <DelibereResults
          queryString={queryString}
          enteKey={activeEnteKey}
          onLoadMore={() => setOffset((v) => v + PAGE_SIZE)}
        />
      </Suspense>
    </section>
  );
}