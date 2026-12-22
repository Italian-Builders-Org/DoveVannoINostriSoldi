"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { SitePageLink } from "@/components/site-page-link";
import { loadSheet, yearFor, type Comune, type Listing, type MapFiles, type Sheet } from "@/lib/comuni-map/data";
import { formatMetric, integer, MAP_METRICS, METRIC_GROUPS, OPEN_YEAR, type MapMetric } from "@/lib/comuni-map/metrics";
import styles from "./mappa.module.css";

const BANDS = ["Fino a 0 €", "0-10.000 €", "10.000-15.000 €", "15.000-26.000 €", "26.000-55.000 €", "55.000-75.000 €", "75.000-120.000 €", "Oltre 120.000 €"];
const PILLARS = ["Resa della spesa", "Spesa non giustificata", "Capacità di investire", "Apertura degli appalti", "Puntualità nei pagamenti", "Raccolta differenziata"];

/** The years of one metric as columns; the bar in use is filled. */
export function YearBars({ metric, years, values, per, year, onYear }: Readonly<{ metric: MapMetric; years: readonly string[]; values: readonly (number | null)[]; per: boolean; year: string; onYear: (year: string) => void }>) {
  if (years.length < 2) return null;
  const known = values.filter((value): value is number => value !== null), top = Math.max(0, ...known), bottom = Math.min(0, ...known), span = top - bottom || 1;
  return (
    <div className={styles.yearBars} role="group" aria-label="Valore per anno">
      {years.map((item, index) => {
        const value = values[index] ?? null, size = value === null ? 0 : (Math.abs(value) / span) * 100;
        return (
          <button key={item} type="button" aria-pressed={item === year} onClick={() => onYear(item)} aria-label={`${item}: ${formatMetric(metric, value, per)}`} title={`${item}: ${formatMetric(metric, value, per)}`}>
            <span><i style={value === null ? { height: 0 } : { height: `${Math.max(2, size)}%`, bottom: `${((value < 0 ? value - bottom : -bottom) / span) * 100}%` }} data-open={OPEN_YEAR.metrics.has(metric.id) && item === OPEN_YEAR.year ? "" : undefined} /></span>
            <small>{years.length > 6 ? `'${item.slice(2)}` : item}</small>
          </button>
        );
      })}
    </div>
  );
}

/** Everything the site knows about one Comune, by subject. */
export function ComuneFacts({ files, listing, comune, year, metric, onMetric }: Readonly<{ files: MapFiles; listing: Listing; comune: Comune; year: string; metric: string; onMetric: (id: string) => void }>) {
  const province = listing.provinces[comune.province]!.code;
  const [state, setState] = useState<{ istat: string; sheet: Sheet | null; failed: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    loadSheet(files, province, comune.istat).then((sheet) => live && setState({ istat: comune.istat, sheet, failed: false }), () => live && setState({ istat: comune.istat, sheet: null, failed: true }));
    return () => { live = false; };
  }, [files, province, comune.istat, attempt]);
  if (state?.istat !== comune.istat) return <p className={styles.loading} role="status">Carico i dati di {comune.name}…</p>;
  if (state.failed) return <p className={styles.empty}>I dati di {comune.name} non sono arrivati. <button type="button" className={styles.textButton} onClick={() => { setState(null); setAttempt(attempt + 1); }}>Riprova</button></p>;
  const { sheet } = state;
  if (!sheet) return <p className={styles.empty}>Nessuna scheda per questo Comune.</p>;
  const people = sheet.irpef?.bande.reduce<number | null>((sum, value) => (sum === null || value === null ? null : sum + value), 0) ?? null;
  const known = sheet.irpef ? sheet.irpef.bande.filter((value): value is number => value !== null) : [];
  const widest = Math.max(1, ...known);
  const [score, band, rank, peerRank, peers, ...pillars] = sheet.indice;
  return (
    <>
      {sheet.crisi?.length ? (
        <section className={styles.crisis}>
          <h3>Procedure presso la Corte dei conti</h3>
          <ul>{sheet.crisi.map(([kind, years, status], index) => <li key={index}><strong>{kind === "D" ? "Dissesto" : "Riequilibrio"}</strong> {years.join(", ")}: {status}</li>)}</ul>
        </section>
      ) : null}
      {METRIC_GROUPS.map((group) => (
        <section key={group} className={styles.facts}>
          <h3>{group}</h3>
          <table>
            <thead className={styles.srOnly}><tr><th scope="col">Dato</th><th scope="col">Valore</th><th scope="col">Per abitante</th></tr></thead>
            <tbody>
              {MAP_METRICS.filter((item) => item.group === group).map((item) => {
                const years = files.years[item.id]!, own = yearFor(years, year), at = years.indexOf(own), row = sheet.v[item.id];
                const value = row?.[0]?.[at] ?? null, per = item.per ? row?.[1]?.[at] ?? null : null;
                return (
                  <tr key={item.id} data-active={item.id === metric ? "" : undefined}>
                    <th scope="row"><button type="button" onClick={() => onMetric(item.id)} aria-pressed={item.id === metric}>{item.label}</button>{own === year ? null : <small>{own}</small>}</th>
                    <td>{formatMetric(item, value, false)}</td>
                    <td>{item.per && per !== null ? <>{formatMetric(item, per, true)}<small>{item.per === "per abitante" ? "/ab." : "/1.000 ab."}</small></> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {group === "Gestione" && typeof score === "number" ? (
            <div className={styles.pillars}>
              <p>Indice DVNS {formatMetric(MAP_METRICS.find((item) => item.id === "indice")!, score, false)} su 100, fascia {band}{rank ? `, ${integer(Number(rank))}º tra i Comuni in classifica` : ""}{peerRank && peers ? `, ${integer(Number(peerRank))}º su ${integer(Number(peers))} simili` : ""}.</p>
              <dl>{PILLARS.map((label, index) => { const value = pillars[index]; return typeof value === "number" ? <div key={label}><dt>{label}</dt><dd><i style={{ width: `${value}%` }} /><span>{Math.round(value)}</span></dd></div> : null; })}</dl>
            </div>
          ) : null}
          {group === "Redditi" && sheet.irpef ? (
            <div className={styles.pillars}>
              <p>Dichiaranti per fascia di reddito, 2024{people !== null ? `: ${integer(people)} in tutto` : ""}.</p>
              <dl>{BANDS.map((label, index) => { const value = sheet.irpef!.bande[index] ?? null; return <div key={label}><dt>{label}</dt><dd><i style={{ width: `${value === null ? 0 : (value / widest) * 100}%` }} /><span>{value === null ? "oscurato" : integer(value)}</span></dd></div>; })}</dl>
              <p>Dichiarano redditi da lavoro dipendente {countOf(sheet.irpef.dipendente)} persone, da pensione {countOf(sheet.irpef.pensione)}, da lavoro autonomo {countOf(sheet.irpef.autonomo)}. Una persona può avere più redditi.</p>
            </div>
          ) : null}
        </section>
      ))}
      {comune.ipa ? (
        <SitePageLink className={`btn ${styles.wide}`} href={`/comuni?ente=${comune.ipa}`}>Apri il dossier completo<Icon name="arrow-right" size={18} /></SitePageLink>
      ) : null}
    </>
  );
}
const countOf = (value: number | null) => (value === null ? "n.d." : integer(value));
