"use client";

import { Icon } from "@/components/icons";
import { format, isMonth, METRICS, periodName, valueOf, type MetricId, type TrainFiles } from "@/lib/ritardi-treni/data";
import styles from "./treni.module.css";

/** Every month since 2020 as a bar, for all trains in Italy: it shows the trend and chooses the period at the same time. */
export function Timeline({ files, metric, period, when, playing, narrow, onPlay, onPeriod }: Readonly<{
  files: TrainFiles; metric: MetricId; period: string; when: string; playing: boolean; narrow: boolean; onPlay: () => void; onPeriod: (period: string) => void;
}>) {
  const values = files.italyMonths.map((cell, i) => valueOf(metric, cell, files.days[i]![0]) ?? 0), largest = Math.max(...values, 1e-9);
  const month = isMonth(period) ? files.months.indexOf(period) : -1, [covered, expected] = month >= 0 ? files.days[month]! : [0, 0];
  const at = month >= 0 ? month : files.months.findIndex((item) => item.startsWith(period));
  return (
    <div className={styles.timeline} data-narrow={narrow ? "" : undefined}>
      <button type="button" className={`btn btn-primary ${styles.play}`} aria-label={playing ? "Metti in pausa" : "Scorri i mesi"} onClick={onPlay}><Icon name={playing ? "pause" : "play"} size={20} /></button>
      <div>
        <p className={styles.timeHead}><strong>{when}</strong><span>{month >= 0 && covered < expected ? `${covered} giorni su ${expected}` : `${METRICS.find((item) => item.id === metric)!.label} in Italia, mese per mese`}</span></p>
        <div className={styles.bars}>
          {values.map((value, i) => <i key={i} aria-hidden="true" data-on={i === month ? "" : undefined} data-year={month < 0 && files.months[i]!.startsWith(period) ? "" : undefined} style={{ height: `${Math.max(4, (value / largest) * 100)}%` }} />)}
          <input type="range" min={0} max={files.months.length - 1} step={1} value={at} aria-label="Mese" aria-valuetext={`${periodName(files.months[at]!, files)}, ${format(metric, values[at]!)}`}
            onChange={(event) => onPeriod(files.months[Number(event.target.value)]!)} onClick={(event) => { if (month < 0 && Number(event.currentTarget.value) === at) onPeriod(files.months[at]!); }} />
        </div>
        <div className={styles.yearRow} role="group" aria-label="Anno intero" style={{ gridTemplateColumns: files.years.map((item) => `${files.months.filter((name) => name.startsWith(item)).length}fr`).join(" ") }}>
          {files.years.map((item) => <button key={item} type="button" aria-pressed={period === item} onClick={() => onPeriod(item)}>{item}</button>)}
        </div>
      </div>
    </div>
  );
}
