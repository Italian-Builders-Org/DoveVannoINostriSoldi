"use client";

import { useEffect, useId, useRef, useState } from "react";

import { ChartDataTable } from "@/components/charts/chart-data-table";
import {
  DEBT_MISSION,
  missionRanking,
  missionValue,
  readable,
  type BilancioStato,
  type Mission,
  type SpendingMeasure,
} from "@/lib/bilancio-stato";

import styles from "./state-budget-charts.module.css";

type Revenue = BilancioStato["entrate"];

const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const whole = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
// Below 50 million a billion with one decimal would read as zero.
const bn = (mn: number) => (Math.abs(mn) < 50 ? `${whole.format(mn)} mln` : `${one.format(mn / 1000)} mld`);
const pct = (value: number) => `${one.format(value)}%`;

type Line = { id: string; label: string; color: string; points: { year: number; value: number }[] };

const H = 250;
const PAD = { top: 14, bottom: 26, left: 40 };
// The SVG is drawn at the width it is shown, so 12px text stays 12px on a phone.
const MIN_W = 300;
const MAX_W = 960;

/** Width of the element in CSS pixels, between 300 and 960; 640 on the server and until the first measure. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(Math.round(Math.min(MAX_W, Math.max(MIN_W, el.clientWidth))));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function LineChart({ lines, years, year, onYear, breakYear, label }: { lines: Line[]; years: number[]; year: number; onYear: (y: number) => void; breakYear?: number; label: string }) {
  const [ref, W] = useWidth();
  // Room for the longest end label at 13px (about 7.5 units per character).
  const right = 14 + Math.max(...lines.map((l) => l.label.length)) * 7.5;
  const max = Math.max(...lines.flatMap((l) => l.points.map((p) => p.value)));
  const top = Math.ceil(max / 100000) * 100000;
  const plot = W - PAD.left - right;
  const x = (y: number) => PAD.left + ((y - years[0]) / (years.at(-1)! - years[0])) * plot;
  const yScale = (v: number) => PAD.top + (1 - v / top) * (H - PAD.top - PAD.bottom);
  const ticks = Array.from({ length: top / 100000 + 1 }, (_, i) => i * 100000);
  const step = plot / (years.length - 1);
  // Year labels about 40 units apart; the last year is always shown and its neighbour is dropped if too close.
  const every = Math.max(1, Math.ceil(40 / step));
  const yearTicks = years.filter((_, i) => i % every === 0);
  if (yearTicks.at(-1) !== years.at(-1)) {
    if (x(years.at(-1)!) - x(yearTicks.at(-1)!) < 40) yearTicks.pop();
    yearTicks.push(years.at(-1)!);
  }
  // End labels sorted by height and pushed apart so that close lines never print on top of each other.
  const labelY = new Array<number>(lines.length);
  lines.map((l, i) => ({ i, y: yScale(l.points.at(-1)!.value) + 4 })).sort((a, b) => a.y - b.y).reduce((prev, item) => {
    const y = Math.max(item.y, prev + 18);
    labelY[item.i] = y;
    return y;
  }, -Infinity);
  return (
    <div ref={ref} className={styles.chartBox}>
      <svg className={styles.chart} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line className={styles.grid} x1={PAD.left} x2={W - right} y1={yScale(t)} y2={yScale(t)} />
            <text className={styles.tick} x={PAD.left - 6} y={yScale(t) + 4} textAnchor="end">{t / 1000}</text>
          </g>
        ))}
        {yearTicks.map((y) => (
          <text key={y} className={styles.tick} x={x(y)} y={H - 6} textAnchor="middle">{y}</text>
        ))}
        {breakYear ? (
          <g>
            <line className={styles.break} x1={x(breakYear - 0.5)} x2={x(breakYear - 0.5)} y1={PAD.top} y2={H - PAD.bottom} />
            <text className={styles.tick} x={x(breakYear - 0.5) - 5} y={PAD.top + 10} textAnchor="end">nuova classificazione dal {breakYear}</text>
          </g>
        ) : null}
        <line className={styles.cursor} x1={x(year)} x2={x(year)} y1={PAD.top} y2={H - PAD.bottom} />
        {lines.map((line, index) => {
          const d = line.points.map((p, i) => `${i ? "L" : "M"}${x(p.year).toFixed(1)},${yScale(p.value).toFixed(1)}`).join(" ");
          const last = line.points.at(-1)!;
          const current = line.points.find((p) => p.year === year);
          return (
            <g key={line.id} style={{ color: line.color }}>
              <path className={styles.line} d={d} />
              {current ? <circle className={styles.dot} cx={x(current.year)} cy={yScale(current.value)} r={4.5} /> : null}
              <text className={styles.endLabel} x={x(last.year) + 8} y={labelY[index]}>{line.label}</text>
            </g>
          );
        })}
        {years.map((y) => (
          <rect key={y} className={styles.hit} x={x(y) - step / 2} width={step} y={PAD.top} height={H - PAD.top - PAD.bottom} onPointerEnter={() => onYear(y)} onClick={() => onYear(y)} />
        ))}
      </svg>
    </div>
  );
}

function YearSlider({ years, year, onYear, id }: { years: number[]; year: number; onYear: (y: number) => void; id: string }) {
  return (
    <label className={styles.slider} htmlFor={id}>
      <span>Anno</span>
      <input id={id} type="range" min={years[0]} max={years.at(-1)} step={1} value={year} onChange={(e) => onYear(Number(e.target.value))} />
      <output htmlFor={id}>{year}</output>
    </label>
  );
}

function Segmented<T extends string | number>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className={`segmented ${styles.segmented}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

/** State tax revenue 2011-2025 (Titolo I), with the IRPEF, IVA and IRES view. */
export function RevenueChart({ revenue: rev }: { revenue: Revenue }) {
  const revenueYears = rev.totals.map((t) => t.year);
  const [view, setView] = useState<"totale" | "imposte">("totale");
  const [year, setYear] = useState(rev.lastYear);
  const sliderId = useId();
  const total = rev.totals.find((t) => t.year === year)!;
  const taxColors = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];
  const lines: Line[] = view === "totale"
    ? [
        { id: "accertato", label: "Accertate", color: "var(--series-1)", points: rev.totals.map((t) => ({ year: t.year, value: t.accertato })) },
        { id: "incassato", label: "Incassate", color: "var(--series-2)", points: rev.totals.map((t) => ({ year: t.year, value: t.incassato })) },
      ]
    : rev.taxes.map((t, i) => ({ id: t.id, label: t.name, color: taxColors[i], points: t.values.map((v) => ({ year: v.year, value: v.accertato })) }));
  const firstTax = Math.min(...rev.taxes.map((t) => t.from));
  const shownYear = view === "imposte" ? Math.max(year, firstTax) : year;
  return (
    <figure className={styles.figure} aria-labelledby="entrate-caption" data-revenue-view={view}>
      <figcaption id="entrate-caption">
        <strong>{view === "totale" ? `Entrate tributarie dello Stato, ${rev.firstYear}-${rev.lastYear}` : `IRPEF, IVA e IRES accertate, ${firstTax}-${rev.lastYear}`}</strong>
        <span>
          miliardi di euro, valori correnti · Titolo I del Rendiconto generale dello Stato
          {view === "imposte" ? rev.taxes.filter((t) => t.from > firstTax).map((t) => ` · ${t.name} dal ${t.from}`).join("") : null}
        </span>
      </figcaption>
      <div className={styles.controls}>
        <Segmented label="Cosa mostrare" value={view} onChange={setView} options={[{ value: "totale", label: "Tutte le tasse" }, { value: "imposte", label: "IRPEF, IVA, IRES" }]} />
      </div>
      <div className={styles.readout} aria-live="polite" data-readout-year={shownYear}>
        <strong>{shownYear}</strong>
        {view === "totale" ? (
          <>
            <span><i style={{ background: "var(--series-1)" }} />accertate {bn(total.accertato)}</span>
            <span><i style={{ background: "var(--series-2)" }} />incassate {bn(total.incassato)}</span>
            <span>previste {bn(total.previsioni)}</span>
          </>
        ) : rev.taxes.map((t, i) => {
          const v = t.values.find((p) => p.year === shownYear);
          return <span key={t.id}><i style={{ background: taxColors[i] }} />{t.name} {v ? bn(v.accertato) : "n.d."}</span>;
        })}
      </div>
      <LineChart lines={lines} years={view === "totale" ? revenueYears : revenueYears.filter((y) => y >= firstTax)} year={shownYear} onYear={setYear}
        breakYear={view === "imposte" ? rev.classificationBreak : undefined} label={view === "totale" ? "Entrate tributarie accertate e incassate per anno" : "IRPEF, IVA e IRES accertate per anno"} />
      <YearSlider id={sliderId} years={view === "totale" ? revenueYears : revenueYears.filter((y) => y >= firstTax)} year={shownYear} onYear={setYear} />
      {view === "imposte" ? (
        <p className={styles.note}>
          Ogni serie unisce solo gli anni in cui il Rendiconto usa la stessa voce. Dal {rev.classificationBreak} le tipologie di entrata sono state
          ricodificate: la linea tratteggiata segna il cambio, che può spostare piccole voci da una tipologia all&apos;altra.
        </p>
      ) : (
        <p className={styles.note}>Accertate: somme che lo Stato ha titolo a riscuotere nell&apos;anno. Incassate: somme versate in tesoreria nell&apos;anno, anche per anni precedenti. Previste: stime della legge di bilancio assestata. Sono tre misure diverse e non si sommano.</p>
      )}
      <ChartDataTable
        label="Entrate tributarie dello Stato per anno, miliardi di euro"
        columns={["Accertate", "Incassate", "Previste", ...rev.taxes.map((t) => `${t.name} accertata`)]}
        rows={rev.totals.map((t) => ({
          label: String(t.year),
          values: [bn(t.accertato), bn(t.incassato), bn(t.previsioni), ...rev.taxes.map((tax) => { const v = tax.values.find((p) => p.year === t.year); return v ? bn(v.accertato) : "n.d."; })],
        }))}
      />
    </figure>
  );
}

/** Tax revenue by tipologia, 2023-2025 (the 2023 coding). */
export function Composition({ revenue: rev }: { revenue: Revenue }) {
  const years = rev.composition.map((c) => c.year);
  const [year, setYear] = useState(years.at(-1)!);
  const items = rev.composition.find((c) => c.year === year)!.items;
  const total = rev.totals.find((t) => t.year === year)!.accertato;
  const max = items[0].accertato;
  return (
    <figure className={styles.figure} aria-labelledby="composizione-caption" data-composition-year={year}>
      <figcaption id="composizione-caption">
        <strong>Da quali imposte arrivano le entrate tributarie, {year}</strong>
        <span>accertate, miliardi di euro · quota sul totale delle entrate tributarie; gli incassi sono nella tabella</span>
      </figcaption>
      <div className={styles.controls}>
        <Segmented label="Anno" value={year} onChange={setYear} options={years.map((y) => ({ value: y, label: String(y) }))} />
      </div>
      <ol className={styles.bars}>
        {items.map((item) => (
          <li key={item.code} className={styles.barRow}>
            <span>{readable(item.label)}</span>
            <strong>{bn(item.accertato)} · {pct((item.accertato / total) * 100)}</strong>
            <span className={styles.track} aria-hidden="true">
              <span className={styles.trackFill} style={{ width: `${(item.accertato / max) * 100}%` }} />
            </span>
          </li>
        ))}
      </ol>
      <ChartDataTable
        label={`Entrate tributarie per tipologia, ${year}, miliardi di euro`}
        columns={["Accertate", "Incassate", "Quota delle accertate"]}
        rows={items.map((i) => ({ label: readable(i.label), values: [bn(i.accertato), bn(i.incassato), pct((i.accertato / total) * 100)] }))}
      />
    </figure>
  );
}

const MEASURES: { value: SpendingMeasure; label: string }[] = [
  { value: "pagamenti", label: "Pagati" },
  { value: "impegni", label: "Impegnati" },
  { value: "stanziamenti", label: "Stanziati" },
];
const MEASURE_NOTE: Record<SpendingMeasure, string> = {
  pagamenti: "pagamenti dell'anno, in conto competenza e in conto residui",
  impegni: "impegni sugli stanziamenti dell'anno",
  stanziamenti: "stanziamenti definitivi di competenza, a fine anno",
};
const SHOWN = 12;

/** The 34 missions in the RGS reclassified series: 2015 and 2022-2024, on the 2024 classification. */
export function Missions({ missions, years }: { missions: Mission[]; years: number[] }) {
  const [year, setYear] = useState(years.at(-1)!);
  const [measure, setMeasure] = useState<SpendingMeasure>("pagamenti");
  const [withoutDebt, setWithoutDebt] = useState(false);
  const [all, setAll] = useState(false);
  const [selected, setSelected] = useState<string>("003");
  const ranking = missionRanking(missions, year, measure, withoutDebt);
  const max = ranking[0]?.value ?? 1;
  const shown = all ? ranking : ranking.slice(0, SHOWN);
  const mission = missions.find((m) => m.code === selected)!;
  const debtId = useId();
  const label = (code: string) => readable(missions.find((x) => x.code === code)!.label);
  return (
    <figure className={styles.figure} aria-labelledby="missioni-caption" data-missions-year={year} data-missions-measure={measure}>
      <figcaption id="missioni-caption">
        <strong>Le 34 missioni del bilancio dello Stato, {year}</strong>
        <span>{MEASURE_NOTE[measure]}, miliardi di euro · serie ricostruita dalla RGS sulla classificazione del bilancio 2024</span>
      </figcaption>
      <div className={styles.controls}>
        <Segmented label="Anno" value={year} onChange={setYear} options={years.map((y) => ({ value: y, label: String(y) }))} />
        <Segmented label="Misura" value={measure} onChange={setMeasure} options={MEASURES} />
        <label className={styles.check} htmlFor={debtId}>
          <input id={debtId} type="checkbox" checked={withoutDebt} onChange={(e) => setWithoutDebt(e.target.checked)} />
          Senza la missione Debito pubblico
        </label>
      </div>
      <ol className={styles.bars} data-mission-count={ranking.length}>
        {shown.map((row) => (
          <li key={row.code} className={styles.barRow} data-selected={row.code === selected}>
            <button type="button" className={styles.rowButton} aria-pressed={row.code === selected} onClick={() => setSelected(row.code)}>
              <span>{label(row.code)}</span>
              <strong>{bn(row.value)} · {pct(row.share)}</strong>
              <span className={styles.track} aria-hidden="true">
                <span className={row.code === DEBT_MISSION ? styles.trackDebt : styles.trackFill} style={{ width: `${(row.value / max) * 100}%` }} />
              </span>
            </button>
          </li>
        ))}
      </ol>
      {ranking.length > SHOWN ? (
        <button type="button" className={styles.more} onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? "Mostra solo le prime 12" : `Mostra tutte le ${ranking.length} missioni`}
        </button>
      ) : null}
      <section className={styles.detail} aria-live="polite" data-mission-detail={mission.code}>
        <h3>{readable(mission.label)}</h3>
        <table className={styles.miniTable}>
          <caption className="sr-only">{readable(mission.label)}: stanziati, impegnati e pagati per anno, miliardi di euro</caption>
          <thead><tr><th scope="col">Anno</th><th scope="col" className={styles.num}>Stanziati</th><th scope="col" className={styles.num}>Impegnati</th><th scope="col" className={styles.num}>Pagati</th></tr></thead>
          <tbody>
            {years.map((y) => (
              <tr key={y} data-current={y === year}>
                <th scope="row">{y}</th>
                {(["stanziamenti", "impegni", "pagamenti"] as const).map((m) => <td key={m} className={styles.num}>{bn(missionValue(mission, y, m) ?? 0)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <ChartDataTable
        label={`Spesa dello Stato per missione, ${year}, miliardi di euro`}
        columns={["Stanziati", "Impegnati", "Pagati"]}
        rows={missions.map((m) => ({ label: `${m.code} ${readable(m.label)}`, values: (["stanziamenti", "impegni", "pagamenti"] as const).map((x) => bn(missionValue(m, year, x) ?? 0)) }))}
      />
    </figure>
  );
}
