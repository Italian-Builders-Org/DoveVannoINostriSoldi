"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { ChartDataTable } from "@/components/charts/chart-data-table";
import { chartColor } from "@/lib/chart-colors";
import {
  CRITICITA_LABEL,
  TIPO_SHORT,
  type StudySnapshot,
} from "@/lib/corte-dei-conti";

import styles from "./study.module.css";
import { integer, one, pct } from "@/components/corte-dei-conti/format";

const PRSE = chartColor(0);
const PRSP = chartColor(1);
const PRSS = chartColor(2);

export function YearTypeChart({ data }: { data: StudySnapshot }) {
  const rows = data.summary.byAnno.map((r) => ({
    anno: String(r.anno),
    PRSE: r.prse,
    PRSP: r.prsp,
    PRSS: r.prss,
  }));
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>Delibere primarie per anno e tipologia</strong>
        <span>PRSE, PRSP e PRSS, 2020-2026</span>
      </figcaption>
      <div className={styles.chart} style={{ height: 320 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="anno" />
            <YAxis allowDecimals={false} />
            <Tooltip formatter={(v) => integer.format(Number(v))} />
            <Legend />
            <Bar dataKey="PRSE" stackId="a" fill={PRSE} />
            <Bar dataKey="PRSP" stackId="a" fill={PRSP} />
            <Bar dataKey="PRSS" stackId="a" fill={PRSS} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ChartDataTable
        label="Delibere primarie per anno e tipologia"
        columns={["PRSE", "PRSP", "PRSS"]}
        rows={rows.map((r) => ({ label: r.anno, values: [integer.format(r.PRSE), integer.format(r.PRSP), integer.format(r.PRSS)] }))}
      />
    </figure>
  );
}

export function GravitaChart({ data }: { data: StudySnapshot }) {
  const totals = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as Record<number, number>;
  for (const r of data.summary.byAnno) {
    for (const g of [0, 1, 2, 3, 4, 5] as const) totals[g] += r.gravita[g];
  }
  const rows = [0, 1, 2, 3, 4, 5].map((g) => ({ label: `g${g}`, value: totals[g] }));
  const crit = totals[4] + totals[5];
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>Distribuzione della gravità (tutte le primarie)</strong>
        <span>
          {integer.format(crit)} atti con g≥4 ({pct((100 * crit) / data.summary.totals.primarie)}), di cui{" "}
          {integer.format(totals[5])} a g5
        </span>
      </figcaption>
      <div className={styles.bars}>
        {rows.map((row) => (
          <div key={row.label}>
            <div className={styles.barLabel}>
              <span>{row.label}</span>
              <strong>{integer.format(row.value)}</strong>
            </div>
            <TrackBar width={(100 * row.value) / data.summary.totals.primarie} />
          </div>
        ))}
      </div>
      <ChartDataTable
        label="Gravità sulle delibere primarie 2020-2026"
        columns={["Atti"]}
        rows={rows.map((r) => ({ label: r.label, values: [integer.format(r.value)] }))}
      />
    </figure>
  );
}

function TrackBar({ width }: { width: number }) {
  return (
    <span className={styles.track} aria-hidden="true">
      <span className={styles.fill} style={{ width: `${Math.max(2, width)}%` }} />
    </span>
  );
}

export function CriticitaTrendChart({ data, tags }: { data: StudySnapshot; tags: string[] }) {
  const anni = data.summary.byAnno.map((r) => r.anno);
  const rows = anni.map((anno) => {
    const row: Record<string, string | number> = { anno: String(anno) };
    for (const tag of tags) {
      const hit = data.criticita.find((c) => c.tag === tag && c.anno === anno);
      row[tag] = hit?.pctPrimarie ?? 0;
    }
    return row;
  });
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>Quota di primarie che citano alcuni filoni critici</strong>
        <span>percentuale sulle primarie di ciascun anno</span>
      </figcaption>
      <div className={styles.chart} style={{ height: 340 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="anno" />
            <YAxis domain={[0, 80]} tickFormatter={(v) => `${v}%`} />
            <Tooltip formatter={(v) => `${one.format(Number(v))}%`} />
            <Legend formatter={(v) => CRITICITA_LABEL[v as keyof typeof CRITICITA_LABEL] ?? v} />
            {tags.map((tag, i) => (
              <Line key={tag} type="monotone" dataKey={tag} stroke={chartColor(i)} strokeWidth={2} dot={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

export function RegioniTable({ data }: { data: StudySnapshot }) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption>Sezioni regionali di controllo, delibere primarie 2020-2026</caption>
        <thead>
          <tr>
            <th scope="col">Sezione</th>
            <th scope="col">Primarie</th>
            <th scope="col">{TIPO_SHORT.PRSE}</th>
            <th scope="col">{TIPO_SHORT.PRSP}</th>
            <th scope="col">{TIPO_SHORT.PRSS}</th>
            <th scope="col">Critiche g≥4</th>
            <th scope="col">Tasso critiche</th>
            <th scope="col">Comuni / ISTAT</th>
            <th scope="col">Copertura</th>
          </tr>
        </thead>
        <tbody>
          {data.regioni.map((r) => (
            <tr key={r.sezioneRegionale}>
              <th scope="row">{r.sezioneRegionale}</th>
              <td>{integer.format(r.totalePrimarie)}</td>
              <td>{integer.format(r.prse)}</td>
              <td>{integer.format(r.prsp)}</td>
              <td>{integer.format(r.prss)}</td>
              <td>{integer.format(r.criticheG4Plus)}</td>
              <td>{pct(r.tassoCritichePct)}</td>
              <td>
                {integer.format(r.comuniControllati)} / {integer.format(r.comuniTotaliIstat)}
              </td>
              <td>{pct(r.coperturaComuniPct)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ComuniBucketsChart({ data }: { data: StudySnapshot }) {
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>Quante delibere primarie per Comune</strong>
        <span>distribuzione dei Comuni presenti in archivio</span>
      </figcaption>
      <div className={styles.bars}>
        {data.summary.enteBuckets.map((b) => (
          <div key={b.label}>
            <div className={styles.barLabel}>
              <span>{b.label} delibere</span>
              <strong>{integer.format(b.count)} Comuni</strong>
            </div>
            <TrackBar
              width={
                (100 * b.count) /
                data.summary.enteBuckets.reduce((s, x) => s + x.count, 0)
              }
            />
          </div>
        ))}
      </div>
    </figure>
  );
}

export function SanitaYearChart({ data }: { data: StudySnapshot }) {
  const rows = data.sanita.byAnno.map((r) => ({ anno: String(r.anno), primarie: r.primarie }));
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>Pareri sanitari PRSS primari per anno</strong>
        <span>da {integer.format(rows[0]?.primarie ?? 0)} nel 2020 a {integer.format(rows.at(-1)?.primarie ?? 0)} nel 2026</span>
      </figcaption>
      <div className={styles.chart} style={{ height: 260 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="anno" />
            <YAxis allowDecimals={false} />
            <Tooltip formatter={(v) => integer.format(Number(v))} />
            <Bar dataKey="primarie" fill={PRSS} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}