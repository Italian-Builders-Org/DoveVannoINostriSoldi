"use client";

import mapStyles from "@/app/comuni/mappa/mappa.module.css";
import { Icon } from "@/components/icons";
import { cellAt, colourAt, coveredDays, format, GROUPS, integer, isMonth, loadSeries, METRICS, metricOf, minimumArrivals, periodName, scaleOf, valueOf, yearOf, type Cell, type GroupId, type Station, type Theme, type TrainFiles, type View } from "@/lib/ritardi-treni/data";
import styles from "./treni.module.css";

type Series = Awaited<ReturnType<typeof loadSeries>>;

export function StationSheet({ files, station, index, region, view, when, days, cell, italy, series, months, rank, theme, onPeriod, onRoute, onClose }: Readonly<{
  files: TrainFiles; station: Station; index: number; region: string; view: View; when: string; days: number; cell: Cell | null; italy: Cell | null; series: Partial<Record<GroupId, Series>>; months: Series | null;
  rank: { place: number; of: number } | null; theme: Theme; onPeriod: (period: string) => void; onRoute: () => void; onClose: () => void;
}>) {
  const metric = metricOf(view.metric), least = minimumArrivals(view.period), value = valueOf(view.metric, cell, days, least), year = yearOf(view.period), at = files.years.indexOf(year);
  const scale = scaleOf(view.metric, view.group), tint = (item: number | null) => (item === null ? undefined : `rgb(${colourAt(scale.share(item), theme).map(Math.round).join(" ")})`);
  const yearly = files.years.map((item, i) => { const own = series[view.group]?.[i]; return own ? valueOf(view.metric, cellAt(own, index), coveredDays(files, item), 300) : null; });
  const byMonth = files.months.filter((item) => item.startsWith(year)).map((item, i) => ({ month: item, value: months?.[i] ? valueOf(view.metric, cellAt(months[i], index), coveredDays(files, item), 25) : null }));
  const tallest = (items: readonly (number | null)[]) => Math.max(1e-9, ...items.map((item) => item ?? 0)), yearTop = tallest(yearly), monthTop = tallest(byMonth.map((item) => item.value));
  const kinds = GROUPS.filter((item) => item.id !== "tutti").flatMap((item) => { const own = series[item.id]?.[at], found = own ? cellAt(own, index) : null; return found ? [{ ...item, cell: found }] : []; });
  return (
    <aside className={mapStyles.side} aria-label={station.name}>
      <header className={mapStyles.sideHead}>
        <div><h2>{station.name}</h2><p>{region}{station.lat === null ? ", posizione non disponibile" : ""}</p></div>
        <button type="button" className={mapStyles.iconButton} aria-label="Chiudi la scheda" onClick={onClose}><Icon name="close" size={20} /></button>
      </header>
      <div className={mapStyles.sideBody}>
        <div className={mapStyles.hero}>
          <span>{metric.label}, {when}{view.group === "tutti" ? "" : `, ${GROUPS.find((item) => item.id === view.group)!.label.toLowerCase()}`}</span>
          <strong>{value === null ? (cell ? "Pochi treni" : "Nessun treno") : format(view.metric, value)}</strong>
          {rank ? <small>{integer(rank.place)}º valore più alto su {integer(rank.of)} stazioni</small> : value === null && cell ? <small>Meno di {least} arrivi misurati nel periodo.</small> : null}
        </div>
        <button type="button" className={`btn btn-secondary ${mapStyles.wide}`} onClick={onRoute}>Dove si arriva da qui</button>
        <section className={styles.block}>
          <h3>Anno per anno</h3>
          <div className={mapStyles.yearBars}>
            {files.years.map((item, i) => (
              <button key={item} type="button" aria-pressed={view.period === item} aria-label={`${periodName(item, files)}: ${format(view.metric, yearly[i]!)}`} title={format(view.metric, yearly[i]!)} onClick={() => onPeriod(item)}>
                <span><i style={{ height: `${((yearly[i] ?? 0) / yearTop) * 100}%`, background: tint(yearly[i]!) }} /></span><small>{item}</small>
              </button>
            ))}
          </div>
        </section>
        {view.group === "tutti" ? (
          <section className={styles.block}>
            <h3>I mesi del {year}</h3>
            <div className={styles.monthBars}>
              {byMonth.map((item) => (
                <button key={item.month} type="button" aria-pressed={view.period === item.month} aria-label={`${periodName(item.month, files)}: ${format(view.metric, item.value)}`} title={format(view.metric, item.value)} onClick={() => onPeriod(item.month)}>
                  <span><i style={{ height: `${((item.value ?? 0) / monthTop) * 100}%`, background: tint(item.value) }} /></span><small>{periodName(item.month, files)[0]!.toUpperCase()}</small>
                </button>
              ))}
            </div>
          </section>
        ) : null}
        <table className={styles.compare}>
          <caption>Confronto con l&apos;Italia</caption>
          <thead><tr><th scope="col">{when}</th><th scope="col">Stazione</th><th scope="col">Italia</th></tr></thead>
          <tbody>
            {METRICS.filter((item) => item.id !== "fermate").map((item) => <tr key={item.id}><th scope="row">{item.label}</th><td>{format(item.id, valueOf(item.id, cell, days, least))}</td><td>{format(item.id, valueOf(item.id, italy, days))}</td></tr>)}
            <tr><th scope="row">Fermate al giorno</th><td>{format("fermate", valueOf("fermate", cell, days))}</td><td /></tr>
          </tbody>
        </table>
        {kinds.length ? (
          <table className={styles.compare}>
            <caption>Per tipo di treno, {periodName(year, files)}</caption>
            <thead><tr><th scope="col">Treni</th><th scope="col">In ritardo</th><th scope="col">Al giorno</th></tr></thead>
            <tbody>{kinds.map((item) => <tr key={item.id}><th scope="row">{item.label}</th><td>{format("ritardo", valueOf("ritardo", item.cell, 1, 100))}</td><td>{format("fermate", valueOf("fermate", item.cell, coveredDays(files, year)))}</td></tr>)}</tbody>
          </table>
        ) : null}
        {isMonth(view.period) ? <button type="button" className={`btn btn-secondary ${mapStyles.wide}`} onClick={() => onPeriod(year)}>Torna a tutto il {year}</button> : null}
      </div>
    </aside>
  );
}
