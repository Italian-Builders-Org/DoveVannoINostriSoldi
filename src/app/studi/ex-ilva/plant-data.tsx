"use client";

import { ChartDataTable } from "@/components/charts/chart-data-table";
import { EX_ILVA_AMBIENTE as data } from "@/lib/ex-ilva-ambiente";

import study from "./ex-ilva.module.css";
import styles from "./plant-data.module.css";

type Bar = { year: number; value: number; hollow?: boolean; text: string; sourceId: string; page?: string };
type Row = { id: string; label: string; about: string; bars: Bar[]; limit?: number; scale: number; gaps?: Map<number, string> };

const FIRST = 1965;
const HEIGHT = 40;

function formatter(digits: number): (value: number) => string {
  const format = new Intl.NumberFormat("it-IT", { maximumFractionDigits: digits, useGrouping: "always" });
  return (value) => format.format(value);
}
const two = formatter(2);
const one = formatter(1);

function rowsOf(): Row[] {
  const limit = data.pm10.limit.value;
  const pm10Scale = Math.max(limit * 1.1, ...data.pm10.stations.flatMap((s) => s.values.map((v) => v.mean)));
  return [
    {
      id: "steel", label: "Acciaio prodotto", about: "milioni di tonnellate",
      bars: data.steel.values.map((v) => ({ year: v.year, value: v.mt, hollow: v.basis === "cited", text: `${two(v.mt)} Mt (${v.measure})`, sourceId: v.sourceId, page: v.page })),
      scale: Math.max(...data.steel.values.map((v) => v.mt)),
    },
    ...data.pm10.stations.map((s) => ({
      id: `pm10-${s.id}`, label: `PM10 a ${s.name}`, about: `media annua, µg/m³; limite di legge ${limit}`,
      bars: s.values.map((v) => ({ year: v.year, value: v.mean, text: `${one(v.mean)} µg/m³ (limite ${limit}; ${v.days} giorni)`, sourceId: data.pm10.sourceId })),
      limit, scale: pm10Scale,
      gaps: new Map(s.short.map((g) => [g.year, g.reason ?? `${g.days} giorni validi, ne serve il 90%`])),
    })),
    ...data.emissions.series.map((s) => ({
      id: `emission-${s.id}`, label: `${s.label} in aria, dichiarate dal gestore`, about: `${s.unit} l'anno`,
      bars: s.values.map((v) => ({ year: v.year, value: v.value, text: `${two(v.value)} ${s.unit}${v.method ? ` (${v.method})` : ""}`, sourceId: data.emissions.sourceId })),
      scale: Math.max(...s.values.map((v) => v.value)),
    })),
  ];
}

const rows = rowsOf();
const sourceById = new Map(data.sources.map((s) => [s.id, s]));
const tableYears = [...new Set(rows.flatMap((r) => r.bars.map((b) => b.year)))].sort((a, b) => a - b);

/** Three measures that share only the year: each has its own scale and source, gaps stay empty. */
export function PlantData({ year, lastYear, onYear }: { year: number; lastYear: number; onYear: (year: number) => void }) {
  const limitSource = sourceById.get(data.pm10.limit.sourceId)!;
  const years = Array.from({ length: lastYear - FIRST + 1 }, (_, i) => FIRST + i);
  const step = 1000 / years.length;

  return (
    <figure className={study.figure} aria-labelledby="ambiente-caption" data-plant-data={year}>
      <figcaption id="ambiente-caption">
        <strong>Acciaio, aria ed emissioni nel {year}</strong>
        <span>misure diverse dagli importi e tra loro: stanno insieme solo per anno, non dicono che una causi l&apos;altra</span>
      </figcaption>
      <ul className={styles.rows}>
        {rows.map((row) => {
          const now = row.bars.find((b) => b.year === year);
          const source = now ? sourceById.get(now.sourceId)! : null;
          return (
            <li key={row.id} data-plant-row={row.id}>
              <div className={styles.head}>
                <strong>{row.label}</strong>
                <small>{row.about}</small>
              </div>
              <p className={styles.value} data-plant-value>
                {now ? <>{now.text}{now.hollow ? ", da un documento citato in una tesi" : ""} · <a href={source!.url} target="_blank" rel="noreferrer">{source!.label}{now.page ? `, ${now.page}` : ""}</a></> : `nessun dato${row.gaps?.has(year) ? `: ${row.gaps.get(year)}` : ""}`}
              </p>
              <svg className={styles.strip} viewBox={`0 0 1000 ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
                <line x1="0" x2="1000" y1={HEIGHT - 0.5} y2={HEIGHT - 0.5} className={styles.axis} />
                {row.bars.filter((b) => b.year >= FIRST).map((b) => {
                  const height = Math.max(1.5, (b.value / row.scale) * (HEIGHT - 2));
                  return (
                    <rect key={b.year} x={(b.year - FIRST) * step + step * 0.12} y={HEIGHT - height} width={step * 0.76} height={height}
                      className={b.hollow ? styles.hollow : styles.bar} data-selected={b.year === year} onClick={() => onYear(b.year)}>
                      <title>{`${b.year}: ${b.text}`}</title>
                    </rect>
                  );
                })}
                {row.limit ? <line x1="0" x2="1000" y1={HEIGHT - (row.limit / row.scale) * (HEIGHT - 2)} y2={HEIGHT - (row.limit / row.scale) * (HEIGHT - 2)} className={styles.limit} /> : null}
              </svg>
            </li>
          );
        })}
      </ul>
      <div className={styles.axisLabels} aria-hidden="true"><span>{FIRST}</span><span>1985</span><span>2005</span><span>{lastYear}</span></div>
      <p className={styles.note}>
        Gli anni senza un documento sono vuoti e niente è interpolato. <strong>Acciaio:</strong> solo documenti istituzionali o aziendali; le barre vuote
        sono documenti Finsider, Italsider e Ilva letti attraverso una tesi di dottorato che li cita. Le misure non sono del tutto omogenee (acciaio
        grezzo, solido, bramme). <strong>PM10:</strong> medie dei valori giornalieri di ARPA Puglia in due stazioni, con almeno il 90% dei giorni validi; la linea
        tratteggiata è il limite annuale di {data.pm10.limit.value} µg/m³ (<a href={limitSource.url} target="_blank" rel="noreferrer">{limitSource.label}</a>). La guida di ARPA documenta gli anni dal 2021; il servizio risponde dal 2007.{" "}
        <strong>Emissioni:</strong> quantità dichiarate dal gestore al registro europeo, stimate o misurate come indicato.
      </p>
      <ChartDataTable
        label="Acciaio, PM10 ed emissioni dichiarate per anno"
        columns={tableYears.map(String)}
        rows={rows.map((row) => ({ label: `${row.label} (${row.about})`, values: tableYears.map((y) => { const bar = row.bars.find((b) => b.year === y); return bar ? two(bar.value) : "nessun dato"; }) }))}
      />
    </figure>
  );
}
