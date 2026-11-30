"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { ChartDataTable } from "@/components/charts/chart-data-table";
import { CATEGORY_LABELS, LEVEL_LABELS, money, type Category, type Item, type Level, type Source, type YearRow } from "@/lib/ex-ilva";

import styles from "./ex-ilva.module.css";

type Mode = "paid" | "authorized" | "both";
type LevelFilter = Level | "all";

/** Paid money is solid; ceilings set by law are lighter, so the two never read as one quantity. */
const COLORS: Partial<Record<Category, string>> = {
  loans: "var(--chart-category-blue)",
  equity: "var(--chart-category-purple)",
  guarantees: "var(--chart-category-slate)",
  workers: "var(--chart-category-teal)",
  suppliers: "var(--chart-category-amber)",
  cleanup: "var(--chart-category-green)",
  damages: "var(--color-neutral-500)",
};
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const PAID_CATEGORIES: Category[] = ["loans", "equity", "guarantees"];
const AUTH_CATEGORIES: Category[] = ["loans", "workers", "suppliers", "cleanup", "damages"];

type LevelBar = { level: Level; euro: number; caption: string };

export function ExIlvaExplorer({
  items,
  byYear,
  sources,
  observedYear,
  levelBars,
}: {
  items: Item[];
  byYear: YearRow[];
  sources: Source[];
  observedYear: number;
  levelBars: LevelBar[];
}) {
  const [mode, setMode] = useState<Mode>("paid");
  const [year, setYear] = useState<number | null>(null);
  const [level, setLevel] = useState<LevelFilter>("all");
  const [query, setQuery] = useState("");
  const sourceById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);

  const series = useMemo(() => {
    const keys: { key: string; level: "paid" | "authorized"; category: Category }[] = [];
    if (mode !== "authorized") for (const c of PAID_CATEGORIES) keys.push({ key: `paid.${c}`, level: "paid", category: c });
    if (mode !== "paid") for (const c of AUTH_CATEGORIES) keys.push({ key: `authorized.${c}`, level: "authorized", category: c });
    return keys.filter((k) => byYear.some((row) => (row[k.level][k.category] ?? 0) > 0));
  }, [mode, byYear]);

  const chartRows = useMemo(() => {
    const years = byYear.filter((row) => series.some((k) => (row[k.level][k.category] ?? 0) > 0)).map((row) => row.year);
    return years.map((y) => {
      const row = byYear.find((r) => r.year === y)!;
      const out: Record<string, number | string> = { year: String(y) };
      for (const k of series) out[k.key] = (row[k.level][k.category] ?? 0) / 1e6;
      return out;
    });
  }, [byYear, series]);

  const yearItems = useMemo(() => {
    if (year === null) return [];
    const levels: Level[] = mode === "paid" ? ["paid"] : mode === "authorized" ? ["authorized"] : ["paid", "authorized"];
    return items.filter((i) => i.year === year && levels.includes(i.level)).sort((a, b) => b.euro - a.euro);
  }, [items, year, mode]);

  const ledger = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((i) => level === "all" || i.level === level)
      .filter((i) => !q || `${i.label} ${i.legalBasis} ${i.note} ${i.yearLabel}`.toLowerCase().includes(q))
      // Items without a single year (Taranto area, Riva money) close the list.
      .sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || b.euro - a.euro);
  }, [items, level, query]);

  const futureFrom = chartRows.find((r) => Number(r.year) > observedYear)?.year as string | undefined;
  const lastYear = chartRows.at(-1)?.year as string | undefined;
  const maxLevel = Math.max(...levelBars.map((b) => b.euro));
  const seriesName = (key: string) => {
    const [lv, cat] = key.split(".") as ["paid" | "authorized", Category];
    return `${CATEGORY_LABELS[cat]}${mode === "both" ? (lv === "paid" ? ", versati" : ", stanziati") : ""}`;
  };

  return (
    <div className={styles.explorer}>
      <figure className={styles.figure} aria-labelledby="anni-caption">
        <figcaption id="anni-caption">
          <strong>Anno per anno: soldi versati e soldi stanziati per legge</strong>
          <span>milioni di euro · clicca su un anno per vedere le voci e le fonti</span>
        </figcaption>
        <div className={styles.toggle} role="group" aria-label="Che cosa mostrare">
          {([["paid", "Versati"], ["authorized", "Stanziati per legge"], ["both", "Entrambi"]] as const).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={mode === value} onClick={() => { setMode(value); setYear(null); }} data-mode={value}>
              {label}
            </button>
          ))}
        </div>
        <ul className={styles.chartLegend} aria-label="Legenda">
          {series.map((k) => (
            <li key={k.key}><span style={{ background: COLORS[k.category], opacity: k.level === "authorized" && mode === "both" ? 0.55 : 1 }} aria-hidden="true" />{seriesName(k.key)}</li>
          ))}
        </ul>
        <div className={styles.chart} role="img" aria-label="Grafico a barre impilate per anno; i dati sono nella tabella sotto il grafico" data-chart="years">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              accessibilityLayer
              data={chartRows}
              margin={{ top: 8, right: 8, bottom: 4, left: -8 }}
            >
              <CartesianGrid vertical={false} stroke="var(--color-neutral-200)" />
              {futureFrom && lastYear ? <ReferenceArea x1={futureFrom} x2={lastYear} fill="var(--color-neutral-200)" fillOpacity={0.45} ifOverflow="extendDomain" label={{ value: "anni futuri", position: "insideTopRight", fontSize: 11, fill: "var(--color-neutral-600)" }} /> : null}
              <XAxis dataKey="year" tick={{ fontSize: 12 }} interval={0} angle={chartRows.length > 9 ? -45 : 0} textAnchor={chartRows.length > 9 ? "end" : "middle"} height={chartRows.length > 9 ? 44 : 28} />
              <YAxis tick={{ fontSize: 12 }} width={52} tickFormatter={(v: number) => one.format(v).replace(/,0$/u, "")} />
              <Tooltip
                cursor={{ fill: "var(--color-neutral-100)" }}
                formatter={(value, name) => [`${one.format(Number(value))} mln €`, seriesName(String(name))]}
                labelFormatter={(label) => `Anno ${label}`}
              />
              {series.map((k) => (
                <Bar
                  key={k.key}
                  dataKey={k.key}
                  stackId="a"
                  fill={COLORS[k.category]}
                  fillOpacity={k.level === "authorized" && mode === "both" ? 0.55 : 1}
                  cursor="pointer"
                  isAnimationActive={false}
                  // On the bar itself: a chart-level click has no active label on touch screens, where there is no hover first.
                  onClick={(entry) => {
                    const label = (entry as { payload?: { year?: string } }).payload?.year;
                    if (label) setYear(Number(label));
                  }}
                >
                  {chartRows.map((row) => <Cell key={String(row.year)} stroke={Number(row.year) === year ? "var(--color-text)" : undefined} strokeWidth={Number(row.year) === year ? 1.5 : 0} />)}
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
        <label className={styles.yearPicker}>
          <span>Oppure scegli l&apos;anno</span>
          <select value={year ?? ""} onChange={(e) => setYear(e.target.value ? Number(e.target.value) : null)} data-year-select>
            <option value="">Nessun anno</option>
            {chartRows.map((r) => <option key={String(r.year)} value={String(r.year)}>{String(r.year)}</option>)}
          </select>
        </label>
        {year !== null ? (
          <div className={styles.yearPanel} aria-live="polite" data-year-panel={year}>
            <h3>{year}: {yearItems.length === 1 ? "una voce" : `${yearItems.length} voci`}, {money(yearItems.reduce((a, i) => a + i.euro, 0))}</h3>
            <ul>
              {yearItems.map((i) => {
                const s = sourceById.get(i.sourceId)!;
                return (
                  <li key={i.id} data-year-item={i.id}>
                    <strong>{money(i.euro)}</strong> {i.label}
                    <span className={styles.badge} data-level={i.level}>{LEVEL_LABELS[i.level]}</span>
                    <small><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a>{i.page ? `, ${i.page}` : ""}</small>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
        <ChartDataTable
          label="Soldi versati e stanziati per anno, milioni di euro"
          columns={chartRows.map((r) => String(r.year))}
          rows={series.map((k) => ({ label: seriesName(k.key), values: chartRows.map((r) => one.format(Number(r[k.key]))) }))}
        />
      </figure>

      <figure className={styles.figure} aria-labelledby="livelli-caption">
        <figcaption id="livelli-caption">
          <strong>I livelli che non vanno sommati</strong>
          <span>clicca su un livello per filtrare l&apos;elenco delle voci</span>
        </figcaption>
        <div className={styles.levelBars}>
          {levelBars.map((b) => (
            <button
              key={b.level}
              type="button"
              className={styles.levelBar}
              aria-pressed={level === b.level}
              onClick={() => setLevel(level === b.level ? "all" : b.level)}
              data-level-bar={b.level}
            >
              <span className={styles.levelName}>{LEVEL_LABELS[b.level]}</span>
              <span className={styles.levelValue}>{money(b.euro)}</span>
              <span className={styles.levelTrack} aria-hidden="true"><span data-level={b.level} style={{ width: `${(b.euro / maxLevel) * 100}%` }} /></span>
              <span className={styles.levelCaption}>{b.caption}</span>
            </button>
          ))}
        </div>
      </figure>

      <section className={styles.ledger} aria-labelledby="voci-title">
        <h3 id="voci-title" className={styles.subtitle}>Ogni voce con la sua fonte</h3>
        <div className={styles.filters}>
          <label>
            <span>Livello</span>
            <select value={level} onChange={(e) => setLevel(e.target.value as LevelFilter)} data-level-select>
              <option value="all">Tutti i livelli</option>
              {(Object.keys(LEVEL_LABELS) as Level[]).map((lv) => <option key={lv} value={lv}>{LEVEL_LABELS[lv]}</option>)}
            </select>
          </label>
          <label>
            <span>Cerca</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Es. Invitalia, cassa integrazione, 2024" data-ledger-search />
          </label>
          <p className={styles.count} aria-live="polite" data-ledger-count={ledger.length}>{ledger.length} voci</p>
        </div>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="voci-caption" tabIndex={0}>
          <table className={`${styles.table} ${styles.ledgerTable}`}>
            <caption id="voci-caption">Voci di spesa pubblica per l&apos;ex Ilva, con la norma e il documento che le riporta</caption>
            <thead>
              <tr>
                <th scope="col">Anno</th>
                <th scope="col">Voce</th>
                <th scope="col" className={styles.num}>Importo</th>
                <th scope="col">Fonte</th>
              </tr>
            </thead>
            <tbody>
              {ledger.map((i) => {
                const s = sourceById.get(i.sourceId)!;
                return (
                  <tr key={i.id} data-ledger-row={i.id} data-level={i.level}>
                    <td>{i.yearLabel}</td>
                    <th scope="row">
                      {i.label}
                      <span className={styles.badge} data-level={i.level}>{LEVEL_LABELS[i.level]}</span>
                      <small>{[i.legalBasis, i.note].filter(Boolean).join(". ")}</small>
                    </th>
                    <td className={styles.num} data-euro={i.euro}>{money(i.euro)}</td>
                    <td>
                      <a href={s.url} target="_blank" rel="noreferrer">{s.label}</a>{i.page ? `, ${i.page}` : ""}
                      <details className={styles.quoteDetails}>
                        <summary>Testo citato</summary>
                        <blockquote>«{i.quote}»</blockquote>
                      </details>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
