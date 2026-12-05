"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { ChartDataTable } from "@/components/charts/chart-data-table";
import { chartAmount, chartScale, type LeggiChart } from "@/lib/leggi";

import styles from "./leggi.module.css";

// Same colour roles as the MOP planned/actual chart: forecast in neutral ink, observed in the primary series.
const FILL = { previsto: "var(--color-neutral-700)", osservato: "var(--chart-data-primary)", negative: "var(--chart-negative)", total: "var(--color-neutral-700)" };

function axisAmount(value: number, unit: string): string {
  if (unit !== "euro") return value.toLocaleString("it-IT");
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toLocaleString("it-IT", { maximumFractionDigits: 1 })} mld`;
  if (abs >= 1e6) return `${(value / 1e6).toLocaleString("it-IT", { maximumFractionDigits: 0 })} mln`;
  return value.toLocaleString("it-IT");
}

const NOT_AVAILABLE = "non disponibile";

function TooltipBox({ title, rows }: { title: string; rows: string[] }) {
  return (
    <div className={styles.tooltip}>
      <strong>{title}</strong>
      {rows.map((row) => <span key={row}>{row}</span>)}
    </div>
  );
}

export function LeggiChartView({ chart }: { chart: LeggiChart }) {
  const label = `${chart.title}. ${chart.caveat}`;
  const values = chart.type === "years" ? chart.series.flatMap((s) => s.points.map((p) => p.value)) : [...chart.bars, ...(chart.total ? [chart.total] : [])].map((b) => b.value);
  const scale = chartScale(values, chart.unit);
  const fmt = (v: number) => chartAmount(v, chart.unit, scale);
  if (chart.type === "years") {
    const years = [...new Set(chart.series.flatMap((s) => s.points.map((p) => p.year)))].sort((a, b) => a - b);
    // A year without a figure stays missing (null), never zero: Recharts draws no bar for it.
    const data = years.map((year) => ({
      year: String(year),
      ...Object.fromEntries(chart.series.map((s) => [s.role, s.points.find((p) => p.year === year)?.value ?? null])),
    }));
    const single = chart.series.length === 1;
    return (
      <figure className={styles.chartFigure} data-chart={chart.id}>
        <figcaption className={styles.chartTitle}>{chart.title}</figcaption>
        {single ? null : (
          <ul className={styles.chartKey} aria-label="Legenda">
            {chart.series.map((s) => <li key={s.role}><span style={{ background: FILL[s.role] }} aria-hidden="true" />{s.name}</li>)}
          </ul>
        )}
        <div className={styles.chartBox} role="img" aria-label={label}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, bottom: 4, left: 4 }} barCategoryGap="22%" barGap={2} accessibilityLayer>
              <CartesianGrid vertical={false} stroke="var(--color-neutral-300)" />
              <XAxis dataKey="year" tick={{ fill: "var(--color-neutral-700)", fontSize: 12 }} axisLine={{ stroke: "var(--color-neutral-400)" }} tickLine={false} />
              <YAxis width={64} tickFormatter={(v: number) => axisAmount(v, chart.unit)} tick={{ fill: "var(--color-neutral-600)", fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: "var(--color-neutral-100)" }}
                content={({ active, label: year }) => {
                  if (!active || year === undefined) return null;
                  const rows = chart.series.map((s) => {
                    const point = s.points.find((p) => String(p.year) === String(year));
                    return `${s.name}: ${point ? fmt(point.value) : NOT_AVAILABLE}`;
                  });
                  return <TooltipBox title={String(year)} rows={rows} />;
                }}
              />
              {chart.series.map((s) => (
                <Bar key={s.role} dataKey={s.role} name={s.name} fill={FILL[s.role]} maxBarSize={28} radius={[2, 2, 0, 0]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ChartDataTable
          label={chart.title}
          columns={chart.series.map((s) => s.name)}
          rows={years.map((year) => ({
            label: String(year),
            values: chart.series.map((s) => {
              const point = s.points.find((p) => p.year === year);
              return point ? fmt(point.value) : NOT_AVAILABLE;
            }),
          }))}
        />
      </figure>
    );
  }

  const rows = [...chart.bars.map((b) => ({ ...b, total: false })), ...(chart.total ? [{ ...chart.total, total: true }] : [])];
  const signed = rows.some((r) => r.value < 0);
  // Signed components (a tax change) are coloured by sign; otherwise by role, so a forecast never looks observed.
  const fill = (r: (typeof rows)[number]) => (signed ? (r.total ? FILL.total : r.value < 0 ? FILL.negative : FILL.osservato) : FILL[r.role]);
  const roles = [...new Set(rows.map((r) => r.role))];
  const lo = Math.min(0, ...rows.map((r) => r.value));
  const span = Math.max(0, ...rows.map((r) => r.value)) - lo || 1;
  const zero = (-lo / span) * 100;
  return (
    <figure className={styles.chartFigure} data-chart={chart.id}>
      <figcaption className={styles.chartTitle}>{chart.title}</figcaption>
      {signed ? (
        <ul className={styles.chartKey} aria-label="Legenda">
          <li><span style={{ background: FILL.negative }} aria-hidden="true" />Minori entrate</li>
          <li><span style={{ background: FILL.osservato }} aria-hidden="true" />Maggiori entrate</li>
          {chart.total ? <li><span style={{ background: FILL.total }} aria-hidden="true" />{chart.total.label}</li> : null}
        </ul>
      ) : roles.length > 1 ? (
        <ul className={styles.chartKey} aria-label="Legenda">
          {roles.map((role) => <li key={role}><span style={{ background: FILL[role] }} aria-hidden="true" />{role === "previsto" ? "Previsto" : "Osservato"}</li>)}
        </ul>
      ) : null}
      {/* Few bars, each with its label and value written out: plain HTML reads at any width, and the zero line
          sits where the scale puts it, so a negative component extends left of it. */}
      <ol className={styles.hbars} role="img" aria-label={label}>
        {rows.map((r) => {
          const left = ((Math.min(r.value, 0) - lo) / span) * 100;
          const width = (Math.abs(r.value) / span) * 100;
          return (
            <li key={r.fact + r.label} data-total={r.total || undefined}>
              <span className={styles.hbarLabel}>{r.label}</span>
              <span className={styles.hbarValue}>{fmt(r.value)}</span>
              <span className={styles.hbarTrack} aria-hidden="true">
                <span className={styles.hbarFill} style={{ left: `${left}%`, width: `${Math.max(width, 0.4)}%`, background: fill(r) }} />
                {signed ? <span className={styles.hbarZero} style={{ left: `${zero}%` }} /> : null}
              </span>
            </li>
          );
        })}
      </ol>
      <ChartDataTable label={chart.title} columns={["Importo"]} rows={rows.map((r) => ({ label: r.label, values: [fmt(r.value)] }))} />
    </figure>
  );
}
