"use client";

import mapStyles from "@/app/comuni/mappa/mappa.module.css";
import { Icon } from "@/components/icons";
import { colourAt, coveredDays, format, GROUPS, integer, metricOf, periodName, routeTotal, ROUTE_LEAST, scaleOf, valueOf, type MetricId, type RouteTotal, type RouteYear, type Station, type Theme, type TrainFiles, type View } from "@/lib/ritardi-treni/data";
import styles from "./treni.module.css";

const hundred = (part: number, whole: number) => Math.round((100 * part) / whole);

/** One route, both ways. `back` is null while the other direction travels. */
export function RouteSheet({ files, from, to, view, there, back, theme, onPeriod, onTurn, onClose }: Readonly<{
  files: TrainFiles; from: Station; to: Station; view: View; there: readonly RouteYear[]; back: readonly RouteYear[] | null; theme: Theme; onPeriod: (period: string) => void; onTurn: () => void; onClose: () => void;
}>) {
  const metric = metricOf(view.metric), at = files.years.indexOf(view.period), days = coveredDays(files, view.period), when = periodName(view.period, files);
  const kind = view.group === "tutti" ? "" : `, ${GROUPS.find((item) => item.id === view.group)!.label.toLowerCase()}`;
  const value = (id: MetricId, total: RouteTotal | null, over = days) => valueOf(id, total?.cell ?? null, over, ROUTE_LEAST);
  const own = routeTotal(there, at, view.group), other = back && routeTotal(back, at, view.group), main = value(view.metric, own);
  const scale = scaleOf(view.metric, view.group, true), tint = (item: number | null) => (item === null ? undefined : `rgb(${colourAt(scale.share(item), theme).map(Math.round).join(" ")})`);
  const yearly = files.years.map((year, i) => value(view.metric, routeTotal(there, i, view.group), coveredDays(files, year))), top = Math.max(1e-9, ...yearly.map((item) => item ?? 0));
  const over15 = (total: RouteTotal | null) => (total && total.cell[1] >= ROUTE_LEAST ? format("ritardo", (100 * total.over15) / total.cell[1]) : "n.d.");
  const rows: [string, (total: RouteTotal | null) => string][] = [
    ["Arrivi in ritardo", (total) => format("ritardo", value("ritardo", total))], ["15 minuti o più", over15], ["Ritardo medio", (total) => format("minuti", value("minuti", total))],
    ["Arrivi soppressi", (total) => format("soppresse", value("soppresse", total))], ["Treni", (total) => (total ? integer(total.cell[0]) : "0")],
  ];
  const kinds = GROUPS.filter((item) => item.id !== "tutti").flatMap((item) => { const total = routeTotal(there, at, item.id); return total ? [{ ...item, total }] : []; });
  return (
    <aside className={mapStyles.side} aria-label={`Da ${from.name} a ${to.name}`}>
      <header className={mapStyles.sideHead}>
        <div><h2 className={styles.routeName}><span>{from.name}</span> <span><Icon name="arrow-right" size={18} label="verso" /> {to.name}</span></h2><p>Treni diretti, {when}{kind}</p></div>
        <div className={styles.headTools}>
          <button type="button" className={mapStyles.iconButton} aria-label="Guarda il ritorno" onClick={onTurn}><Icon name="swap" size={20} /></button>
          <button type="button" className={mapStyles.iconButton} aria-label="Chiudi la scheda" onClick={onClose}><Icon name="close" size={20} /></button>
        </div>
      </header>
      <div className={mapStyles.sideBody}>
        <div className={mapStyles.hero}>
          <span>{view.metric === "fermate" ? "Treni al giorno" : view.metric === "soppresse" ? "Arrivi soppressi" : metric.label}, {when}</span>
          <strong>{main === null ? (own ? "Pochi treni" : "Nessun treno") : format(view.metric, main)}</strong>
          {own && own.cell[1] >= ROUTE_LEAST ? <small>Su 100 treni misurati, {hundred(own.cell[2], own.cell[1])} arrivano a {to.name} con più di 4 minuti di ritardo, {hundred(own.over15, own.cell[1])} con almeno 15.</small> : own ? <small>Meno di {ROUTE_LEAST} arrivi misurati nel periodo.</small> : null}
        </div>
        <section className={styles.block}>
          <h3>Anno per anno</h3>
          <div className={mapStyles.yearBars}>
            {files.years.map((year, i) => (
              <button key={year} type="button" aria-pressed={view.period === year} aria-label={`${periodName(year, files)}: ${format(view.metric, yearly[i]!)}`} title={format(view.metric, yearly[i]!)} onClick={() => onPeriod(year)}>
                <span><i style={{ height: `${((yearly[i] ?? 0) / top) * 100}%`, background: tint(yearly[i]!) }} /></span><small>{year}</small>
              </button>
            ))}
          </div>
        </section>
        <table className={styles.compare}>
          <caption>Andata e ritorno, {when}</caption>
          <thead><tr><td /><th scope="col">Andata</th><th scope="col">Ritorno</th></tr></thead>
          <tbody>{rows.map(([label, show]) => <tr key={label}><th scope="row">{label}</th><td>{show(own)}</td><td>{back ? show(other) : "…"}</td></tr>)}</tbody>
        </table>
        {kinds.length > 1 ? (
          <table className={styles.compare}>
            <caption>Andata per tipo di treno, {when}</caption>
            <thead><tr><th scope="col">Treni</th><th scope="col">In ritardo</th><th scope="col">Numero</th></tr></thead>
            <tbody>{kinds.map((item) => <tr key={item.id}><th scope="row">{item.label}</th><td>{format("ritardo", value("ritardo", item.total))}</td><td>{integer(item.total.cell[0])}</td></tr>)}</tbody>
          </table>
        ) : null}
        <p className={mapStyles.small}>Comprende i treni diretti che fermano in entrambe le stazioni.{own ? ` Mesi con almeno 30 treni, gli unici pubblicati dalla fonte: ${own.months} su ${files.months.filter((month) => month.startsWith(view.period)).length}.` : ""}</p>
      </div>
    </aside>
  );
}
