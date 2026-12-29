"use client";

import { Icon } from "@/components/icons";
import { SitePageLink } from "@/components/site-page-link";
import type { Listing } from "@/lib/comuni-map/data";
import { flowRows, type Contracts, type Direction, type FlowSummary, type Lane } from "@/lib/comuni-map/flows";
import { integer, shortEuro } from "@/lib/comuni-map/metrics";
import { LANE_COLOURS } from "./flow-painter";
import styles from "./mappa.module.css";

const share = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 });

/** What a place received or paid in the year. The rows drawn on the map come first and work as its legend. */
export function FlowPanel(props: Readonly<{
  summary: FlowSummary | null; name: string; isPlace: boolean; direction: Direction; onDirection: (direction: Direction) => void;
  years: readonly string[]; year: string; onYear: (year: string) => void; openYearUntil: string; values: readonly number[] | null; missing: boolean;
  contracts: Contracts | null; contractTotals: readonly number[] | null; hasContracts: boolean; listing: Listing | null; dot: number | null;
  lane: Lane | null; onLane: (lane: Lane | null) => void; theme: "dark" | "light";
  region: string | null; onRegion: (code: string | null) => void; istat: string | null; onBack: () => void; onPlace: (index: number) => void;
}>) {
  const { summary, direction, values, contracts, contractTotals, listing, lane } = props, inbound = direction === "entrano", colours = LANE_COLOURS[props.theme];
  const rows = summary && values ? flowRows(summary, direction, values) : [], total = rows.reduce((sum, row) => sum + row.euro, 0);
  const drawn = rows.filter((row) => row.lane && row.euro > 0), others = rows.filter((row) => !drawn.includes(row));
  const awarded = contractTotals ? contractTotals[1]! + contractTotals[2]! + contractTotals[3]! + contractTotals[4]! : 0;
  const line = (id: Lane, label: string, euro: number, note: string) => (
    <li key={id}><button type="button" aria-pressed={lane === id} data-off={lane && lane !== id ? "" : undefined} onClick={() => props.onLane(lane === id ? null : id)}>
      <i style={{ background: colours[id] }} /><span>{label}</span><b>{shortEuro(euro)}</b><small>{note}</small>
    </button></li>
  );
  return (
    <>
      <header className={styles.flowHead}>
        <h2>{props.name}</h2>
        {props.isPlace ? <button type="button" className={styles.iconButton} aria-label="Torna a tutta Italia" onClick={props.onBack}><Icon name="close" size={20} /></button> : null}
      </header>
      <div className={`segmented ${styles.choice}`} role="group" aria-label="Direzione dei pagamenti">
        <button type="button" aria-pressed={inbound} onClick={() => props.onDirection("entrano")}>Da chi arrivano</button>
        <button type="button" aria-pressed={!inbound} onClick={() => props.onDirection("escono")}>A chi vanno</button>
      </div>
      {rows.length ? <p className={styles.flowTotal}><strong>{shortEuro(total)}</strong><span>{inbound ? "incassati" : "pagati"} nel {props.year}</span></p>
        : props.missing ? <p className={styles.empty}>Nessun movimento SIOPE per il {props.year}.</p> : <p className={styles.loading} role="status">Carico i pagamenti</p>}
      <div className={styles.flowFilters}>
        <div className={`segmented ${styles.choice}`} role="group" aria-label="Anno">{props.years.map((item) => <button key={item} type="button" aria-pressed={item === props.year} onClick={() => props.onYear(item)}>{item}</button>)}</div>
        {props.isPlace ? null : (
          <select aria-label="Regione" value={props.region ?? ""} onChange={(event) => props.onRegion(event.target.value || null)}>
            <option value="">Tutta Italia</option>
            {listing ? [...listing.regions].sort((a, b) => a.name.localeCompare(b.name, "it")).map((item) => <option key={item.code} value={item.code}>{item.name}</option>) : null}
          </select>
        )}
      </div>
      {rows.length ? (
        <>
          <section className={styles.flowLanes}>
            <h3>Sulla mappa</h3>
            <ul>
              {drawn.map((row) => line(row.lane!, row.label, row.euro, `${share.format((row.euro / total) * 100)}%`))}
              {!inbound && props.hasContracts && awarded ? line("contratti", "Contratti ai fornitori", awarded, "ANAC") : null}
            </ul>
            <p className={styles.small}>{props.dot ? `Un punto, ${shortEuro(props.dot)}. ` : ""}Linea più spessa, più soldi.{!inbound && props.hasContracts && awarded ? " I contratti sono importi aggiudicati, anche su più anni: non fanno parte dei pagamenti." : ""}{!inbound && !props.hasContracts ? ` I contratti del ${props.year} non sono ancora completi.` : ""}</p>
          </section>
          <section className={styles.flowRows}>
            <h3>{inbound ? "Le altre entrate" : "Gli altri pagamenti"}</h3>
            <ul>{others.map((row) => <li key={row.id}><span>{row.label}</span><b>{shortEuro(row.euro)}</b><small>{share.format((row.euro / total) * 100)}%</small></li>)}</ul>
          </section>
        </>
      ) : null}
      {!inbound && props.hasContracts && awarded && contractTotals ? (
        <section className={styles.flowRows}>
          <h3>Dove hanno sede i fornitori</h3>
          <p className={styles.small}>{integer(contractTotals[0]!)} contratti aggiudicati nel {props.year}, per Comune della sede legale.</p>
          <ul>
            {contracts?.top.map(([index, euro, count]) => <li key={index}><button type="button" onClick={() => props.onPlace(index)}>{listing?.comuni[index]?.name}</button><b>{shortEuro(euro)}</b><small>{integer(count)}</small></li>)}
            {contracts?.rest[0] ? <li><span>Altri {integer(contracts.rest[0])} Comuni</span><b>{shortEuro(contracts.rest[1])}</b><small>{integer(contracts.rest[2])}</small></li> : null}
            {contracts ? null : <li><span>In Italia</span><b>{shortEuro(contractTotals[1]!)}</b><small /></li>}
            {contractTotals[2] ? <li><span>All&apos;estero</span><b>{shortEuro(contractTotals[2])}</b><small /></li> : null}
            {contractTotals[4] ? <li><span>Più vincitori insieme</span><b>{shortEuro(contractTotals[4])}</b><small /></li> : null}
            {contractTotals[3] ? <li><span>Sede non trovata</span><b>{shortEuro(contractTotals[3])}</b><small /></li> : null}
          </ul>
        </section>
      ) : null}
      <p className={styles.small}>Fonte: SIOPE{props.year === "2026" ? `, dati al ${props.openYearUntil}` : ""}{!inbound && props.hasContracts ? "; ANAC e Consip per i contratti" : ""}.</p>
      {props.isPlace ? <SitePageLink className={`btn btn-secondary ${styles.start}`} href={`/comuni/mappa?scelto=${props.istat}`}>Scheda del Comune</SitePageLink> : null}
    </>
  );
}
