"use client";

import { memo, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { ChartDataTable } from "@/components/charts/chart-data-table";
import { AREA_LABELS, amendmentsHref, amendmentsLabel, articleOf, mln, money, pct, yearValue, type Area, type Mission, type MultiYear, type Series } from "@/lib/manovra-2027";
import type { ArticleCount } from "@/lib/manovra-emendamenti";

import styles from "./manovra-2027.module.css";

const YEARS = [2025, 2026, 2027, 2028, 2029];
const PALETTE = ["var(--chart-primary)", "var(--chart-secondary)", "var(--chart-tertiary)"];

/** A bar that grows right for an increase and left for a decrease, scaled on the largest change shown. */
const integer = new Intl.NumberFormat("it-IT", { useGrouping: "always" });

export const Diverge = memo(function Diverge({ value, max, label }: { value: number; max: number; label?: string }) {
  const width = max > 0 ? Math.min(50, (Math.abs(value) / max) * 50) : 0;
  return (
    <span className={styles.diverge} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {value !== 0 ? <span data-sign={value > 0 ? "up" : "down"} style={{ width: `${width}%` }} /> : null}
    </span>
  );
});

const VIEWS = [
  { id: "crescita", label: "Crescita", series: ["crescitaProgrammatica", "crescitaTendenziale"], note: "Variazione del PIL reale, %" },
  { id: "deficit", label: "Deficit", series: ["deficit"], note: "Indebitamento netto della PA, % del PIL; la soglia UE è il −3%" },
  { id: "debito", label: "Debito", series: ["debitoPil"], note: "Debito pubblico, % del PIL" },
  { id: "prezzi", label: "Prezzi e lavoro", series: ["inflazione", "disoccupazione"], note: "Inflazione IPCA e tasso di disoccupazione, %" },
  { id: "spesa", label: "Spesa netta", series: ["spesaNetta"], note: "Crescita della spesa netta (regole UE), senza clausola nazionale, %" },
] as const;

export const MacroChart = memo(function MacroChart({ series }: { series: Series[] }) {
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("crescita");
  const current = VIEWS.find((v) => v.id === view)!;
  const seriesById = useMemo(() => new Map(series.map((s) => [s.id, s])), [series]);
  const { picked, rows, tableColumns, tableRows } = useMemo(() => {
    const chosen = current.series.map((id) => seriesById.get(id)).filter((s): s is Series => Boolean(s));
    const builtRows = YEARS.map((year) => {
      const row: Record<string, number | string | null> = { year: String(year) };
      for (const s of chosen) row[s.id] = s.points.find((p) => p.year === year)?.value ?? null;
      return row;
    }).filter((row) => chosen.some((s) => row[s.id] !== null));
    const cols = builtRows.map((r) => String(r.year));
    const tRows = chosen.map((s) => ({
      label: s.label,
      values: builtRows.map((r) => (r[s.id] === null ? "non indicato" : pct(Number(r[s.id])))),
    }));
    return { picked: chosen, rows: builtRows, tableColumns: cols, tableRows: tRows };
  }, [current, seriesById]);
  const domain: [number | "auto", number | "auto"] = view === "debito" ? [130, 140] : view === "deficit" ? [-4, 0] : [0, "auto"];

  return (
    <figure className={styles.figure} data-chart="macro">
      <figcaption>
        <strong>Il quadro di finanza pubblica nel DPFP di ottobre 2026</strong>
        <span>{current.note}. Fonte: dossier della Camera sul ddl di bilancio 2027.</span>
      </figcaption>
      <div className={styles.toggle} role="group" aria-label="Indicatore">
        {VIEWS.map((v) => (
          <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => setView(v.id)} data-view={v.id}>{v.label}</button>
        ))}
      </div>
      <div className={styles.chart} role="img" aria-label={`Grafico: ${current.note}; i valori sono nella tabella sotto il grafico`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart accessibilityLayer data={rows} margin={{ top: 16, right: 8, bottom: 4, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--color-neutral-200)" />
            <XAxis dataKey="year" tick={{ fontSize: 12 }} />
            <YAxis tick={{ fontSize: 12 }} width={60} domain={domain} allowDataOverflow={view === "debito"} tickFormatter={(v: number) => pct(v)} />
            {view === "deficit" ? <ReferenceLine y={-3} stroke="var(--color-accent)" strokeDasharray="4 3" label={{ value: "−3%", position: "insideBottomLeft", fontSize: 11, fill: "var(--color-accent)" }} /> : null}
            <Tooltip cursor={{ fill: "var(--color-neutral-100)" }} formatter={(value, name) => [pct(Number(value)), picked.find((s) => s.id === name)?.label ?? String(name)]} labelFormatter={(label) => `Anno ${label}`} />
            {picked.length > 1 ? <Legend formatter={(name: string) => picked.find((s) => s.id === name)?.label ?? name} wrapperStyle={{ fontSize: 12 }} /> : null}
            {picked.map((s, i) => (
              <Bar key={s.id} dataKey={s.id} fill={PALETTE[i]} isAnimationActive={false} label={{ position: "top", fontSize: 11, formatter: (v: unknown) => (v === null || v === undefined ? "" : pct(Number(v))) }} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ChartDataTable
        label={current.note}
        columns={tableColumns}
        rows={tableRows}
      />
    </figure>
  );
});

type Sort = "effetto" | "spesa" | "codice";

const EMPTY_CHILDREN: Mission[] = [];

export const MissionsExplorer = memo(function MissionsExplorer({ missions }: { missions: Mission[] }) {
  const [sort, setSort] = useState<Sort>("effetto");
  const [picked, setPicked] = useState<string | null>(null);
  const { roots, childrenByParent, byId, max } = useMemo(() => {
    const rootList: Mission[] = [];
    const childMap = new Map<string, Mission[]>();
    const idMap = new Map<string, Mission>();
    let maxAbs = 0;
    for (let i = 0; i < missions.length; i++) {
      const m = missions[i]!;
      idMap.set(m.id, m);
      if (m.parent === null) {
        rootList.push(m);
        const absDdl = Math.abs(m.ddl);
        if (absDdl > maxAbs) maxAbs = absDdl;
      } else {
        const list = childMap.get(m.parent);
        if (list) list.push(m);
        else childMap.set(m.parent, [m]);
      }
    }
    return { roots: rootList, childrenByParent: childMap, byId: idMap, max: maxAbs };
  }, [missions]);
  const top = useMemo(() => {
    const byCode = (m: Mission) => Number(m.code?.slice(1) ?? 0);
    return [...roots].sort((a, b) => (sort === "effetto" ? Math.abs(b.ddl) - Math.abs(a.ddl) : sort === "spesa" ? b.lv - a.lv : byCode(a) - byCode(b)));
  }, [roots, sort]);
  const detail = picked ? byId.get(picked) ?? null : null;
  const detailChildren = detail ? (childrenByParent.get(detail.id) ?? EMPTY_CHILDREN) : EMPTY_CHILDREN;

  return (
    <div data-missions>
      <div className={styles.toggle} role="group" aria-label="Ordina le missioni">
        {([["effetto", "Per effetto della manovra"], ["spesa", "Per spesa"], ["codice", "Per numero"]] as const).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={sort === value} onClick={() => setSort(value)} data-sort={value}>{label}</button>
        ))}
      </div>
      <p className={styles.divergeLegend}><span className={styles.legendUp}>Più spesa</span><span className={styles.legendDown}>Meno spesa</span></p>
      {detail ? (
        <div className={styles.yearPanel} aria-live="polite" data-mission-panel={detail.id}>
          <h3>{detail.code} {detail.label}</h3>
          <p>
            A legislazione vigente {mln(detail.lv)} milioni nel 2027; la manovra {detail.ddl === 0 ? "non la modifica" : `${detail.ddl > 0 ? "aggiunge" : "toglie"} ${mln(Math.abs(detail.ddl))} milioni (${pct((100 * detail.ddl) / detail.lv, true)})`}.
            Totale {mln(detail.lv + detail.ddl)} milioni.
          </p>
          {detailChildren.length ? (
            <ul>
              {detailChildren.map((c) => (
                <li key={c.id}>{c.label.replace(/^di cui:\s*/u, "di cui ")}: {mln(c.lv)} milioni, effetto {mln(c.ddl, true)}</li>
              ))}
            </ul>
          ) : null}
          <button type="button" className="btn btn-secondary" onClick={() => setPicked(null)}>Chiudi</button>
        </div>
      ) : null}
      <div className={styles.tableScroll} role="region" aria-label="Le 34 missioni" tabIndex={0}>
        <table className={styles.table}>
          <caption>Le 34 missioni del bilancio dello Stato, 2027, milioni di euro. Tocca una missione per il dettaglio.</caption>
          <thead>
            <tr>
              <th scope="col">Missione</th>
              <th scope="col" className={styles.num}>Legislazione vigente</th>
              <th scope="col" className={styles.num}>Effetto manovra</th>
              <th scope="col" className={styles.barCol}><span className="sr-only">Barra dell&apos;effetto</span></th>
            </tr>
          </thead>
          <tbody>
            {top.flatMap((m) => [
              <tr key={m.id} className={picked === m.id ? styles.selected : undefined} data-mission={m.id}>
                <th scope="row">
                  <button type="button" className={styles.rowButton} onClick={() => setPicked(picked === m.id ? null : m.id)} aria-expanded={picked === m.id}>
                    {m.code} {m.label}
                  </button>
                </th>
                <td className={styles.num}>{mln(m.lv)}</td>
                <td className={styles.num}>{mln(m.ddl, true)}</td>
                <td className={styles.barCol}><Diverge value={m.ddl} max={max} /></td>
              </tr>,
              ...(childrenByParent.get(m.id) ?? EMPTY_CHILDREN).map((c) => (
                <tr key={c.id} className={styles.childRow}>
                  <th scope="row">{c.label.replace(/^di cui:\s*/u, "di cui ")}</th>
                  <td className={styles.num}>{mln(c.lv)}</td>
                  <td className={styles.num}>{mln(c.ddl, true)}</td>
                  <td className={styles.barCol}><Diverge value={c.ddl} max={max} /></td>
                </tr>
              )),
            ])}
          </tbody>
        </table>
      </div>
    </div>
  );
});

const PLUR_YEARS = [2027, 2028, 2029] as const;
const PLUR_YEAR_COLS = PLUR_YEARS.map(String);
const ALL_AREAS = Object.keys(AREA_LABELS) as Area[];

export const MultiYearExplorer = memo(function MultiYearExplorer({ rows, amendments }: { rows: MultiYear[]; amendments: Record<string, ArticleCount> | null }) {
  const [area, setArea] = useState<Area | "all">("all");
  const [year, setYear] = useState<(typeof PLUR_YEARS)[number]>(2027);
  const [picked, setPicked] = useState<string>("superbonus");
  const rowsById = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const { shown, max, tableRows } = useMemo(() => {
    const list = rows
      .filter((r) => area === "all" || r.area === area)
      .sort((a, b) => Math.abs(yearValue(b, year) ?? 0) - Math.abs(yearValue(a, year) ?? 0));
    let maxAbs = 1;
    for (let i = 0; i < list.length; i++) {
      const absV = Math.abs(yearValue(list[i]!, year) ?? 0);
      if (absV > maxAbs) maxAbs = absV;
    }
    const tRows = list.map((r) => ({
      label: r.label,
      values: r.years.map((y) => (y.mln === null ? "non indicato" : mln(y.mln, true))),
    }));
    return { shown: list, max: maxAbs, tableRows: tRows };
  }, [rows, area, year]);
  const detail = rowsById.get(picked) ?? shown[0];
  const chartRows = useMemo(
    () => (detail ? detail.years.map((y) => ({ year: String(y.year), value: y.mln })) : []),
    [detail],
  );

  return (
    <div data-multiyear>
      <div className={styles.filters}>
        <label>
          Ambito
          <select value={area} onChange={(e) => setArea(e.target.value as Area | "all")} data-area-select>
            <option value="all">Tutti gli ambiti</option>
            {ALL_AREAS.map((a) => <option key={a} value={a}>{AREA_LABELS[a]}</option>)}
          </select>
        </label>
        <div className={styles.toggle} role="group" aria-label="Anno">
          {PLUR_YEARS.map((y) => (
            <button key={y} type="button" aria-pressed={year === y} onClick={() => setYear(y)} data-year={y}>{y}</button>
          ))}
        </div>
      </div>
      <p className={styles.count}>{shown.length} misure, ordinate per importo nel {year}. Tocca una misura per vederla sui tre anni.</p>
      <p className={styles.divergeLegend}><span className={styles.legendUp}>Migliora i conti (più entrate o meno spese)</span><span className={styles.legendDown}>Costa (meno entrate o più spese)</span></p>
      <div className={styles.split}>
        <ul className={styles.measureList} data-measure-list>
          {shown.map((r) => {
            const v = yearValue(r, year);
            return (
              <li key={r.id} className={detail?.id === r.id ? styles.selected : undefined} data-measure={r.id}>
                <button type="button" className={styles.rowButton} onClick={() => setPicked(r.id)} aria-pressed={detail?.id === r.id}>{r.label}</button>
                <strong>{v === null ? <span className={styles.missing}>non indicato</span> : `${mln(v, true)} mln €`}</strong>
                {v !== null ? <Diverge value={v} max={max} /> : null}
                <small>
                  {AREA_LABELS[r.area]} · {r.ref}
                  {(() => {
                    const article = articleOf(r.ref);
                    const count = article === null ? undefined : amendments?.[String(article)];
                    return article !== null && count ? <> · <a href={amendmentsHref(article)} data-amendments-link={article}>{amendmentsLabel(count)}</a></> : null;
                  })()}
                </small>
              </li>
            );
          })}
        </ul>
        {detail ? (
          <figure className={styles.figure} data-measure-panel={detail.id} aria-live="polite">
            <figcaption>
              <strong>{detail.label}</strong>
              <span>{detail.ref} · effetto sui conti 2027-2029, milioni di euro · dossier Camera, {detail.page}</span>
            </figcaption>
            <div className={styles.chart} role="img" aria-label={`Effetto anno per anno: ${detail.years.map((y) => `${y.year} ${y.mln === null ? "non indicato" : money(y.mln, true)}`).join("; ")}`}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart accessibilityLayer data={chartRows} margin={{ top: 18, right: 8, bottom: 4, left: -4 }}>
                  <CartesianGrid vertical={false} stroke="var(--color-neutral-200)" />
                  <XAxis dataKey="year" tick={{ fontSize: 12 }} />
                                    <YAxis tick={{ fontSize: 12 }} width={64} tickFormatter={(v: number) => mln(v)} />
                  {/* extendDomain keeps zero on the axis: a bar must start from it, or a small change reads as a big one. */}
                  <ReferenceLine y={0} stroke="var(--color-neutral-500)" ifOverflow="extendDomain" />
                  <Tooltip cursor={{ fill: "var(--color-neutral-100)" }} formatter={(value) => [value === null ? "non indicato" : money(Number(value), true), "Effetto"]} labelFormatter={(label) => `Anno ${label}`} />
                  <Bar dataKey="value" isAnimationActive={false}>
                    {chartRows.map((r) => <Cell key={r.year} fill={(r.value ?? 0) >= 0 ? "var(--chart-primary)" : "var(--chart-negative)"} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <ul className={styles.yearValues} data-measure-years>
              {detail.years.map((y) => (
                <li key={y.year}><span>{y.year}</span> <strong>{y.mln === null ? <span className={styles.missing}>non indicato</span> : `${mln(y.mln, true)} mln €`}</strong></li>
              ))}
            </ul>
            <blockquote className={styles.note}>«{detail.phrase}»</blockquote>
            {detail.note ? <p className={styles.note}>{detail.note}</p> : null}
            {(() => {
              const article = articleOf(detail.ref);
              if (article === null || amendments === null) return null;
              const count = amendments[String(article)];
              if (!count) return <p className={styles.note} data-measure-amendments="none">Nessuna proposta di modifica depositata in Commissione sull&apos;articolo {article}.</p>;
              return (
                <p className={styles.note} data-measure-amendments={count.total}>
                  In Commissione Bilancio: <a href={amendmentsHref(article)}>{amendmentsLabel(count)} sull&apos;articolo {article}</a>.{" "}
                  {integer.format(count.modifying)} lo modificano, {integer.format(count.additional)} propongono articoli aggiuntivi dopo di esso; {integer.format(count.inadmissible)} dichiarati inammissibili.
                </p>
              );
            })()}
            {detail.years.some((y) => y.mln === null) ? <p className={styles.note}>Non indicato: il dossier non indica un importo per quell&apos;anno; non è uno zero.</p> : null}
          </figure>
        ) : null}
      </div>
      <ChartDataTable
        label="Misure della manovra 2027-2029, effetto sui conti in milioni di euro"
        columns={PLUR_YEAR_COLS}
        rows={tableRows}
      />
    </div>
  );
});
