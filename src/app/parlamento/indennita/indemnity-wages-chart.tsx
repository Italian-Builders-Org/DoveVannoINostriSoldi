"use client";

import { useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { ChartDataTable } from "@/components/charts/chart-data-table";

import styles from "./indennita.module.css";

export type IndexChartRow = { year: number } & Record<string, number>;
export type IndexChartLine = { key: string; label: string; color: string; dash?: string; isMain?: boolean };

type Mode = "nominal" | "real";

const index = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

export function IndemnityWagesChart({
  rows,
  baseYear,
  series: lines,
}: {
  rows: readonly IndexChartRow[];
  baseYear: number;
  series: Record<Mode, readonly IndexChartLine[]>;
}) {
  // Real terms first: nominal growth alone would read as a raise that prices already took back.
  const [mode, setMode] = useState<Mode>("real");
  const series = lines[mode];
  const last = rows.at(-1)!;
  const values = series.map((line) => `${line.label[0]!.toLowerCase()}${line.label.slice(1)} ${index.format(last[line.key]!)}`).join(", ");
  const summary = mode === "nominal"
    ? `Dal ${baseYear} al ${last.year}, con ${baseYear} uguale a 100: ${values}.`
    : `Dal ${baseYear} al ${last.year}, al netto dei prezzi e con ${baseYear} uguale a 100: ${values}.`;

  return (
    <figure className={styles.figure}>
      <div className={styles.modeControl} role="group" aria-label="Valori del grafico">
        <button type="button" aria-pressed={mode === "real"} onClick={() => setMode("real")}>Al netto dei prezzi</button>
        <button type="button" aria-pressed={mode === "nominal"} onClick={() => setMode("nominal")}>Valori nominali</button>
      </div>
      <div className={styles.chart} role="img" aria-label={summary} data-chart-mode={mode}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows as IndexChartRow[]} margin={{ top: 12, right: 16, left: 0, bottom: 4 }} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--color-neutral-300)" />
            <XAxis dataKey="year" axisLine={false} tickLine={false} tick={{ fill: "var(--color-neutral-600)", fontSize: 11 }} interval="preserveStartEnd" minTickGap={18} />
            <YAxis domain={["auto", "auto"]} width={40} axisLine={false} tickLine={false} tick={{ fill: "var(--color-neutral-600)", fontSize: 11 }} tickFormatter={(value) => String(Math.round(Number(value)))} />
            <ReferenceLine y={100} stroke="var(--color-neutral-600)" strokeWidth={1} />
            <Tooltip
              isAnimationActive={false}
              formatter={(value, name) => [index.format(Number(value)), String(name)]}
              labelFormatter={(label) => `Anno ${label}`}
            />
            <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
            {series.map((line) => (
              <Line
                key={line.key}
                type="linear"
                dataKey={line.key}
                name={line.label}
                stroke={line.color}
                strokeWidth={line.isMain ? 2.5 : 2}
                strokeDasharray={line.dash}
                dot={false}
                activeDot={{ r: 4 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <figcaption>
        {mode === "nominal"
          ? `Indici con ${baseYear} = 100. La linea a 100 è il livello del ${baseYear}: sopra è cresciuto, sotto è sceso.`
          : `Indici con ${baseYear} = 100, divisi per l'andamento dei prezzi FOI: misurano il potere d'acquisto rispetto al ${baseYear}.`}
      </figcaption>
      <ChartDataTable
        label={mode === "nominal" ? `Indici nominali, ${baseYear} = 100` : `Indici al netto dei prezzi FOI, ${baseYear} = 100`}
        columns={series.map((line) => line.label)}
        rows={rows.map((row) => ({ label: String(row.year), values: series.map((line) => index.format(row[line.key]!)) }))}
      />
    </figure>
  );
}
