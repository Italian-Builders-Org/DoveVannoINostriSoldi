"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MapSearchField } from "@/components/map-search-field";
import styles from "@/components/accesso-civico/accesso-civico.module.css";
import type { GlobalSearchResponse } from "@/lib/global-search-contract";

type Hit = Readonly<{ id: string; name: string; detail: string }>;

const ENTITY_HREF = /^\/enti\/([^/?#]+)$/u;

export function EntitySearch() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ query: string; hits: readonly Hit[]; failed: boolean }>({ query: "", hits: [], failed: false });
  const words = query.trim();
  const ready = words.length >= 2;

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(words)}&limit=20`, { signal: controller.signal })
        .then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.json() as Promise<GlobalSearchResponse>;
        })
        .then((payload) => {
          const hits = payload.groups.flatMap((group) => group.results).flatMap((item) => {
            const code = item.type === "ente" ? ENTITY_HREF.exec(item.href)?.[1] : undefined;
            return code ? [{ id: code, name: item.title, detail: item.context }] : [];
          });
          setResult({ query: words, hits: hits.slice(0, 8), failed: !payload.entitiesAvailable });
        })
        .catch(() => {
          if (!controller.signal.aborted) setResult({ query: words, hits: [], failed: true });
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [words, ready]);

  const settled = ready && result.query === words;

  return (
    <div className={styles.search}>
      <MapSearchField
        id="ente"
        label="Cerca un ente"
        placeholder="Comune, ministero, ASL…"
        listLabel="Enti"
        value={query}
        options={ready ? result.hits : []}
        empty={!ready ? undefined : !settled ? "Cerco…" : result.failed ? "Non disponibile" : "Nessun ente"}
        onChange={setQuery}
        onPick={(code) => router.push(`/enti/${code}/accesso-civico`)}
      />
    </div>
  );
}
