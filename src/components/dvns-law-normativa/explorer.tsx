"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import type {
  DvnsLawCommit,
  DvnsLawFeaturedAct,
  DvnsLawFeaturedActIndexEntry,
  DvnsLawSampleDiff,
} from "@/lib/dvns-law-versioning";

import styles from "@/app/dvns-law/dvns-law.module.css";
import { NORMATIVA_PATH } from "@/app/dvns-law/shared";
import { WordDiffView } from "@/components/dvns-law-normativa/word-diff";

const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });

type TabId = "timeline" | "testo" | "diff" | "inversa";

function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function sortedCommits(commits: readonly DvnsLawCommit[]): DvnsLawCommit[] {
  return [...commits].sort((a, b) => b.effective_date.localeCompare(a.effective_date) || b.id - a.id);
}

function DiffList({ diffs, commits }: { diffs: readonly DvnsLawSampleDiff[]; commits: readonly DvnsLawCommit[] }) {
  const byCommit = useMemo(() => {
    const map = new Map<number, DvnsLawSampleDiff[]>();
    for (const d of diffs) {
      const list = map.get(d.commit_id) ?? [];
      list.push(d);
      map.set(d.commit_id, list);
    }
    return map;
  }, [diffs]);
  const commitDates = useMemo(() => new Map(commits.map((c) => [c.id, c.effective_date])), [commits]);

  if (diffs.length === 0) {
    return <p className={styles.note}>Nessun diff di esempio per questo atto nella vetrina.</p>;
  }

  const groups = [...byCommit.entries()].sort((a, b) => (commitDates.get(b[0]) ?? "").localeCompare(commitDates.get(a[0]) ?? ""));

  return (
  <div>
      {groups.map(([commitId, items]) => (
        <section key={commitId} className={styles.diffCard} aria-labelledby={`diff-commit-${commitId}`}>
          <h4 id={`diff-commit-${commitId}`}>
            Versione del {commitDates.get(commitId) ?? "n.d."} · {integer.format(items.length)} nodi in anteprima
          </h4>
          {items.map((diff) => (
            <article key={`${diff.commit_id}-${diff.node_key}`} style={{ marginTop: ".75rem" }}>
              <p className={styles.note}>
                <strong>{diff.node_key}</strong> · {diff.change_type}
                {diff.words_added || diff.words_deleted
                  ? ` · +${integer.format(diff.words_added)} / −${integer.format(diff.words_deleted)} parole`
                  : null}
              </p>
              <WordDiffView diff={diff} />
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}

function ActDetail({ act }: { act: DvnsLawFeaturedAct }) {
  const [tab, setTab] = useState<TabId>("timeline");
  const commits = useMemo(() => sortedCommits(act.commits), [act.commits]);
  const diffs = act.sample_diffs.length > 0 ? act.sample_diffs : (act.art_117_para_1_history ?? []);

  const tabs: { id: TabId; label: string }[] = [
    { id: "timeline", label: "Timeline versioni" },
    { id: "testo", label: "Testo vigente" },
    { id: "diff", label: "Diff parola per parola" },
    { id: "inversa", label: "Vista inversa" },
  ];

  return (
    <div className={styles.actDetail}>
      <h3>{act.titolo}</h3>
      <p className={styles.actDetailMeta}>
        {act.codice}
        {act.tipo ? ` · ${act.tipo}` : null}
        {act.gu_date ? ` · G.U. ${act.gu_date}` : null}
        {" · "}
        {integer.format(act.total_commits)} versioni, {integer.format(act.total_current_nodes)} nodi vigenti,{" "}
        {integer.format(act.total_diffs)} diff nel corpus
      </p>

      <div className={styles.detailTabs} role="tablist" aria-label="Sezioni dell'atto">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={styles.detailTab}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "timeline" ? (
        <ol className={styles.timeline}>
          {commits.map((c) => (
            <li key={c.id}>
              <div className={styles.timelineHead}>
                <time dateTime={c.effective_date}>{c.effective_date}</time>
                <span className={styles.timelineCounts}>
                  +{integer.format(c.nodes_added)} · ~{integer.format(c.nodes_modified)} · −{integer.format(c.nodes_removed)}
                </span>
              </div>
              <p className={styles.timelineSummary}>{c.summary || c.tag || "Aggiornamento"}</p>
              {c.sources.length > 0 ? (
                <p className={styles.note}>Atti modificatori: {c.sources.join(", ")}</p>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}

      {tab === "testo" ? (
        <div>
          {act.current_nodes_truncated ? (
            <p className={styles.note}>
              Anteprima limitata ai primi {integer.format(act.current_nodes_included)} nodi su{" "}
              {integer.format(act.total_current_nodes)} totali.
            </p>
          ) : null}
          <ol className={styles.nodeList}>
            {act.current_nodes.map((node) => (
              <li key={node.node_key} className={styles.nodeItem}>
                <h4>
                  {node.heading || node.num || node.node_key}
                  {node.node_type ? <span className={styles.note}> · {node.node_type}</span> : null}
                </h4>
                <pre>
                  {node.text_body}
                  {node.text_body_truncated
                    ? `\n\n[testo abbreviato: ${integer.format(node.text_body_chars ?? 0)} caratteri nel corpus]`
                    : null}
                </pre>
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      {tab === "diff" ? (
        <DiffSection act={act} diffs={diffs} commits={commits} />
      ) : null}

      {tab === "inversa" ? (
        <InverseSection act={act} />
      ) : null}
    </div>
  );
}

function DiffSection({
  act,
  diffs,
  commits,
}: {
  act: DvnsLawFeaturedAct;
  diffs: readonly DvnsLawSampleDiff[];
  commits: readonly DvnsLawCommit[];
}) {
  return (
    <section aria-labelledby="diff-section-title">
      <h4 id="diff-section-title" className="sr-only">
        Esempi di modifiche
      </h4>
      {act.art_117_para_1_history && act.art_117_para_1_history.length > 0 ? (
        <p className={styles.note}>
          Per la Costituzione l&apos;anteprima include anche la storia completa dell&apos;art. 117 comma 1 (
          {integer.format(act.art_117_para_1_history.length)} passaggi).
        </p>
      ) : null}
      <DiffList diffs={diffs} commits={commits} />
    </section>
  );
}

function InverseSection({ act }: { act: DvnsLawFeaturedAct }) {
  if (act.inverse_impacts.length === 0) {
    return (
      <p className={styles.note}>
        In vetrina non compaiono collegamenti inversi per questo atto, oppure l&apos;atto non ha modificato altre norme nel perimetro
        mostrato.
      </p>
    );
  }
  return (
    <>
      <p className={styles.prose}>
        Questa legge o decreto ha toccato altri {integer.format(act.inverse_impacts_distinct_acts)} atti (
        {integer.format(act.total_inverse_impacts)} collegamenti inversi nel corpus).
      </p>
      <ul className={styles.inverseList}>
        {act.inverse_impacts.map((row) => (
          <li key={`${row.target_codice}-${row.commit_id}`}>
            <strong>{row.target_codice}</strong> · {row.target_titolo}
            <br />
            <span className={styles.note}>
              {row.event_date} · {row.commit_summary}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function NormativaExplorer({
  index,
  act,
  selectedCodice,
}: {
  index: readonly DvnsLawFeaturedActIndexEntry[];
  act: DvnsLawFeaturedAct | null;
  selectedCodice: string | null;
}) {
  const [query, setQuery] = useState("");
  const [tipoFilter, setTipoFilter] = useState<string | null>(null);

  const tipos = useMemo(() => {
    const set = new Set(index.map((e) => e.tipo).filter(Boolean));
    return [...set].sort((a, b) => a.localeCompare(b, "it"));
  }, [index]);

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    return index.filter((entry) => {
      if (tipoFilter && entry.tipo !== tipoFilter) return false;
      if (!q) return true;
      return (
        normalize(entry.titolo).includes(q) ||
        normalize(entry.codice).includes(q) ||
        normalize(entry.tipo).includes(q)
      );
    });
  }, [index, query, tipoFilter]);

  return (
    <section className={styles.normativaExplorer} aria-labelledby="vetrina-title">
      <div className={styles.actList}>
        <h3 id="vetrina-title">Le 46 leggi simbolo</h3>
        <label className="sr-only" htmlFor="normativa-search">
          Cerca per titolo, codice o tipo
        </label>
        <input
          id="normativa-search"
          className={styles.actSearch}
          type="search"
          placeholder="Cerca titolo, codice, tipo…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoComplete="off"
        />
        {tipos.length > 1 ? (
          <div className={styles.actFilterRow} role="group" aria-label="Filtra per tipo">
            <button
              type="button"
              className={styles.actFilterBtn}
              aria-pressed={tipoFilter === null}
              onClick={() => setTipoFilter(null)}
            >
              Tutti
            </button>
            {tipos.map((t) => (
              <button
                key={t}
                type="button"
                className={styles.actFilterBtn}
                aria-pressed={tipoFilter === t}
                onClick={() => setTipoFilter(t)}
              >
                {t}
              </button>
            ))}
          </div>
        ) : null}
        <ul className={styles.actChoices}>
          {filtered.map((entry) => (
            <li key={entry.codice}>
              <Link
                href={`${NORMATIVA_PATH}/${encodeURIComponent(entry.codice)}`}
                className={styles.actChoice}
                aria-current={selectedCodice === entry.codice ? "true" : undefined}
              >
                <strong>{entry.titolo}</strong>
                <small>
                  {entry.codice} · {entry.tipo || "atto"} · {integer.format(entry.total_commits)} versioni
                </small>
              </Link>
            </li>
          ))}
        </ul>
        {filtered.length === 0 ? <p className={styles.note}>Nessun atto corrisponde alla ricerca.</p> : null}
      </div>

      <div>
        {act ? (
          <ActDetail act={act} />
        ) : (
          <p className={styles.prose}>Scegli un atto dall&apos;elenco per aprire timeline, testo vigente, diff e collegamenti inversi.</p>
        )}
      </div>
    </section>
  );
}