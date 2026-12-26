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
  GRAVITA_LABEL,
  TIPO_LABEL,
  TIPO_SHORT,
  type StudyChartData,
} from "@/lib/corte-dei-conti";

import styles from "./study.module.css";
import { integer, one, pct1 as pct } from "@/components/corte-dei-conti/format";

const PRSE = chartColor(0);
const PRSP = chartColor(1);
const PRSS = chartColor(2);

export function YearTypeChart({ data }: { data: StudyChartData }) {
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
        <span>enti locali (sigle PRSE e PRSP) ed enti sanitari (PRSS)</span>
      </figcaption>
      <div className={styles.chart} style={{ height: 320 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="anno" interval={0} />
            <YAxis allowDecimals={false} />
            <Tooltip formatter={(v) => integer.format(Number(v))} />
            <Legend />
            <Bar dataKey="PRSE" name={TIPO_LABEL.PRSE} stackId="a" fill={PRSE} />
            <Bar dataKey="PRSP" name={TIPO_LABEL.PRSP} stackId="a" fill={PRSP} />
            <Bar dataKey="PRSS" name={TIPO_LABEL.PRSS} stackId="a" fill={PRSS} />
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

export function GravitaChart({ data }: { data: StudyChartData }) {
  const totals = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as Record<number, number>;
  for (const r of data.summary.byAnno) {
    for (const g of [0, 1, 2, 3, 4, 5] as const) totals[g] += r.gravita[g];
  }
  const rows = ([0, 1, 2, 3, 4, 5] as const).map((g) => ({ label: GRAVITA_LABEL[g], value: totals[g] }));
  const crit = totals[4] + totals[5];
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>Esito delle delibere primarie per livello</strong>
        <span>
          {integer.format(crit)} atti di livello 4 o 5 ({pct((100 * crit) / data.summary.totals.primarie)}), di cui{" "}
          {integer.format(totals[5])} di livello 5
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
        label="Delibere primarie 2020-2026 per livello di esito"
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

export function CriticitaTrendChart({ data, tags }: { data: StudyChartData; tags: string[] }) {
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
        <strong>Quota di delibere primarie che citano alcuni temi</strong>
        <span>percentuale sulle primarie di ciascun anno; una citazione non equivale a una criticità accertata</span>
      </figcaption>
      <div className={styles.chart} style={{ height: 340 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="anno" interval={0} />
            <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v) => `${v}%`} />
            <Tooltip formatter={(v) => `${one.format(Number(v))}%`} />
            <Legend formatter={(v) => CRITICITA_LABEL[v as keyof typeof CRITICITA_LABEL] ?? v} />
            {tags.map((tag, i) => (
              <Line key={tag} type="monotone" dataKey={tag} stroke={chartColor(i)} strokeWidth={2} dot={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ChartDataTable
        label="Quota di delibere primarie che citano ciascun tema, per anno"
        columns={tags.map((tag) => CRITICITA_LABEL[tag as keyof typeof CRITICITA_LABEL] ?? tag)}
        rows={rows.map((r) => ({ label: String(r.anno), values: tags.map((tag) => `${one.format(Number(r[tag]))}%`) }))}
      />
    </figure>
  );
}

export function RegioniTable({ data }: { data: StudyChartData }) {
  return (
    <div className={styles.tableWrap}>
      <table className={`${styles.table} ${styles.stickyFirst}`}>
        <caption>Sezioni regionali di controllo, delibere primarie 2020-2026</caption>
        <thead>
          <tr>
            <th scope="col">Sezione</th>
            <th scope="col">Primarie</th>
            <th scope="col">{TIPO_SHORT.PRSE}</th>
            <th scope="col">{TIPO_SHORT.PRSP}</th>
            <th scope="col">{TIPO_SHORT.PRSS}</th>
            <th scope="col">Livello 4 o 5</th>
            <th scope="col">Quota livello 4 o 5</th>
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

export function ComuniBucketsChart({ data }: { data: StudyChartData }) {
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>Quante delibere primarie per Comune</strong>
        <span>Comuni con codice ISTAT presenti in archivio</span>
      </figcaption>
      <div className={styles.bars}>
        {data.summary.enteBuckets.map((b) => (
          <div key={b.label}>
            <div className={styles.barLabel}>
              <span>{b.label === "1" ? "1 delibera" : `${b.label} delibere`}</span>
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
      <ChartDataTable
        label="Comuni per numero di delibere primarie"
        columns={["Comuni"]}
        rows={data.summary.enteBuckets.map((b) => ({ label: b.label === "1" ? "1 delibera" : `${b.label} delibere`, values: [integer.format(b.count)] }))}
      />
    </figure>
  );
}

export function SanitaYearChart({ data }: { data: StudyChartData }) {
  const rows = data.sanita.byAnno.map((r) => ({ anno: String(r.anno), primarie: r.primarie }));
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>Delibere sugli enti sanitari per anno</strong>
        <span>
          da {integer.format(rows[0]?.primarie ?? 0)} nel {rows[0]?.anno} a {integer.format(rows.at(-1)?.primarie ?? 0)} nel{" "}
          {rows.at(-1)?.anno}
        </span>
      </figcaption>
      <div className={styles.chart} style={{ height: 260 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="anno" interval={0} />
            <YAxis allowDecimals={false} />
            <Tooltip formatter={(v) => integer.format(Number(v))} />
            <Bar dataKey="primarie" fill={PRSS} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ChartDataTable
        label="Delibere sugli enti sanitari (PRSS) per anno"
        columns={["Delibere primarie"]}
        rows={rows.map((r) => ({ label: r.anno, values: [integer.format(r.primarie)] }))}
      />
    </figure>
  );
}
const ESITI_GRAVI = [
  { key: "diniego_riequilibrio_o_dissesto", label: "Piano respinto o dissesto" },
  { key: "blocco_spesa_148bis", label: "Blocco della spesa" },
  { key: "istruttoria_o_deferimento", label: "Richiesta di documenti o rinvio" },
] as const;

export function EsitiGraviChart({ data }: { data: StudyChartData }) {
  const rows = data.summary.byAnno.map((r) => {
    const row: Record<string, string | number> = { anno: String(r.anno) };
    for (const e of ESITI_GRAVI) row[e.key] = r.esiti[e.key] ?? 0;
    return row;
  });
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>Piani respinti, blocchi della spesa e istruttorie per anno</strong>
        <span>delibere primarie; le istruttorie chiedono documenti o rinviano la decisione</span>
      </figcaption>
      <div className={styles.chart} style={{ height: 300 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="anno" interval={0} />
            <YAxis allowDecimals={false} />
            <Tooltip formatter={(v, name) => [integer.format(Number(v)), ESITI_GRAVI.find((e) => e.key === name)?.label ?? name]} />
            <Legend formatter={(v) => ESITI_GRAVI.find((e) => e.key === v)?.label ?? v} />
            {ESITI_GRAVI.map((e, i) => (
              <Bar key={e.key} dataKey={e.key} stackId="a" fill={chartColor(i)} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ChartDataTable
        label="Piani respinti, blocchi della spesa e istruttorie per anno"
        columns={ESITI_GRAVI.map((e) => e.label)}
        rows={rows.map((r) => ({ label: String(r.anno), values: ESITI_GRAVI.map((e) => integer.format(Number(r[e.key]))) }))}
      />
    </figure>
  );
}

export function TemiHeatmap({ data }: { data: StudyChartData }) {
  const anni = data.summary.byAnno.map((r) => r.anno);
  const tags = [...new Set(data.criticita.map((c) => c.tag))];
  const value = (tag: string, anno: number) =>
    data.criticita.find((c) => c.tag === tag && c.anno === anno)?.pctPrimarie ?? 0;
  const ultimo = anni.at(-1) ?? 0;
  tags.sort((a, b) => value(b, ultimo) - value(a, ultimo));
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>Tutti i temi, anno per anno</strong>
        <span>quota di delibere primarie che citano il tema; colore più intenso, quota più alta</span>
      </figcaption>
      <div className={styles.tableWrap}>
        <table className={`${styles.table} ${styles.heatmap}`}>
          <caption className={styles.srOnly}>Quota di delibere primarie che citano ciascun tema, per anno</caption>
          <thead>
            <tr>
              <th scope="col">Tema</th>
              {anni.map((a) => (
                <th scope="col" key={a}>
                  {a}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tags.map((tag) => (
              <tr key={tag}>
                <th scope="row">{CRITICITA_LABEL[tag as keyof typeof CRITICITA_LABEL] ?? tag}</th>
                {anni.map((a) => {
                  const v = value(tag, a);
                  return (
                    <td key={a} style={{ background: `color-mix(in srgb, var(--chart-data-primary) ${Math.round(v * 0.7)}%, transparent)` }}>
                      {Math.round(v)}%
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

export function CoperturaChart({ data }: { data: StudyChartData }) {
  const rows = data.regioni
    .filter((r) => r.comuniTotaliIstat > 0)
    .map((r) => ({ label: r.sezioneRegionale, value: r.coperturaComuniPct, controllati: r.comuniControllati, totali: r.comuniTotaliIstat }))
    .sort((a, b) => b.value - a.value);
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>Quanti Comuni ha esaminato ogni Sezione</strong>
        <span>Comuni con almeno una delibera 2020-2026 sul totale dei Comuni della regione</span>
      </figcaption>
      <div className={styles.bars}>
        {rows.map((row) => (
          <div key={row.label}>
            <div className={styles.barLabel}>
              <span>{row.label}</span>
              <strong>
                {pct(row.value)} ({integer.format(row.controllati)} su {integer.format(row.totali)})
              </strong>
            </div>
            <TrackBar width={row.value} />
          </div>
        ))}
      </div>
      <ChartDataTable
        label="Copertura dei Comuni per Sezione regionale"
        columns={["Comuni esaminati", "Comuni ISTAT", "Copertura"]}
        rows={rows.map((r) => ({ label: r.label, values: [integer.format(r.controllati), integer.format(r.totali), pct(r.value)] }))}
      />
    </figure>
  );
}

export function DissestoConfronto({ data }: { data: StudyChartData }) {
  const d = data.summary.dissesto;
  if (d.mediaPrimarieDissesto === null || d.mediaPrimarieAltri === null) return null;
  const max = Math.max(d.mediaPrimarieDissesto, d.mediaPrimarieAltri);
  const medie = [
    { label: "Comuni in dissesto o riequilibrio", value: d.mediaPrimarieDissesto },
    { label: "Altri Comuni in archivio", value: d.mediaPrimarieAltri },
  ];
  const quotaPrima = (100 * d.comuniAvvisoPrimaDissesto) / d.comuniUfficiali;
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>I Comuni in difficoltà ricevono più controlli</strong>
        <span>media di delibere primarie per Comune, 2020-2026</span>
      </figcaption>
      <div className={styles.bars}>
        {medie.map((m) => (
          <div key={m.label}>
            <div className={styles.barLabel}>
              <span>{m.label}</span>
              <strong>{one.format(m.value)}</strong>
            </div>
            <TrackBar width={(100 * m.value) / max} />
          </div>
        ))}
        <div>
          <div className={styles.barLabel}>
            <span>Comuni con una delibera nell&apos;anno della procedura o prima</span>
            <strong>
              {integer.format(d.comuniAvvisoPrimaDissesto)} su {integer.format(d.comuniUfficiali)}
            </strong>
          </div>
          <TrackBar width={quotaPrima} />
        </div>
      </div>
      <ChartDataTable
        label="Delibere per Comune e controlli prima della procedura"
        columns={["Valore"]}
        rows={[
          ...medie.map((m) => ({ label: `Media delibere: ${m.label}`, values: [one.format(m.value)] })),
          { label: "Comuni con delibera nell'anno della procedura o prima", values: [`${integer.format(d.comuniAvvisoPrimaDissesto)} su ${integer.format(d.comuniUfficiali)}`] },
        ]}
      />
    </figure>
  );
}
