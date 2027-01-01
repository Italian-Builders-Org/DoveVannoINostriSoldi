"use client";

import Link from "next/link";
import { useDeferredValue, useId, useMemo, useState } from "react";

import styles from "./dissesto.module.css";
import { useItalianSearch } from "@/lib/i18n/use-italian-search";

export type OfficialListRow = {
  istat: string;
  name: string;
  sourceName: string | null;
  region: string;
  province: string | null;
  status: string;
  procedure: "D" | "R";
  years: number[];
  inhabitants: number | null;
  passiveMassEuro: number | null;
  sourceRef: string;
};

const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });

function fold(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").replace(/[’'`]/gu, "'").toLowerCase().trim();
}

/** Searchable official list: only Comuni named by the Corte dei conti, nothing else reaches the browser. */
export function OfficialList({ rows, regions, notNamed }: { rows: OfficialListRow[]; regions: string[]; notNamed: number }) {
  const inItalian = useItalianSearch("places");
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("");
  const [procedure, setProcedure] = useState("");
  const deferred = useDeferredValue(query);
  const id = useId();
  const shown = useMemo(() => {
    const needle = fold(inItalian(deferred));
    return rows.filter(
      (row) =>
        (!needle || fold(row.name).includes(needle)) &&
        (!region || row.region === region) &&
        (!procedure || row.procedure === procedure),
    );
  }, [rows, deferred, region, procedure, inItalian]);

  return (
    <div className={styles.listTool}>
      <form className={`catalog-search ${styles.filters}`} role="search" aria-label="Cerca nell'elenco ufficiale" onSubmit={(event) => event.preventDefault()}>
        <label htmlFor={`${id}-q`}>
          Cerca un Comune nell’elenco ufficiale
          <input id={`${id}-q`} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nome del Comune" autoComplete="off" maxLength={80} />
        </label>
        <label htmlFor={`${id}-r`}>
          Regione
          <select id={`${id}-r`} value={region} onChange={(event) => setRegion(event.target.value)}>
            <option value="">Tutte</option>
            {regions.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label htmlFor={`${id}-p`}>
          Procedura
          <select id={`${id}-p`} value={procedure} onChange={(event) => setProcedure(event.target.value)}>
            <option value="">Tutte</option>
            <option value="D">Dissesto</option>
            <option value="R">Riequilibrio</option>
          </select>
        </label>
      </form>
      <p className={styles.note} role="status" aria-live="polite">
        {shown.length === rows.length ? `${integer.format(rows.length)} Comuni nell'elenco` : `${integer.format(shown.length)} ${shown.length === 1 ? "Comune" : "Comuni"} su ${integer.format(rows.length)}`}
      </p>
      {shown.length > 0 ? (
        <div className={`table-scroll ${styles.tableScroll} ${styles.listScroll}`} role="region" aria-label="Elenco ufficiale dei Comuni in dissesto o riequilibrio" tabIndex={0}>
          <table className={`${styles.table} ${styles.listTable}`}>
            <thead>
              <tr>
                <th scope="col">Comune</th>
                <th scope="col">Regione</th>
                <th scope="col">Stato al 31/12/2025</th>
                <th scope="col" className={styles.num}>Anno di attivazione</th>
                <th scope="col" className={styles.num}>Abitanti</th>
                <th scope="col" className={styles.num}>Massa passiva (euro)</th>
                <th scope="col">Fonte</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.istat} data-official-row={row.istat}>
                  <th scope="row">
                    <Link href={`/comuni?q=${encodeURIComponent(row.name)}`} prefetch={false}>{row.name}</Link>
                    {row.sourceName ? <small>nella fonte: «{row.sourceName}»</small> : null}
                  </th>
                  <td>{row.region}{row.province ? ` (${row.province})` : ""}</td>
                  <td>{row.status}</td>
                  <td className={styles.num}>{row.years.join(" e ")}</td>
                  <td className={styles.num}>{row.inhabitants === null ? "n.d." : integer.format(row.inhabitants)}</td>
                  <td className={styles.num}>{row.passiveMassEuro === null ? "non indicata" : integer.format(row.passiveMassEuro)}</td>
                  <td>{row.sourceRef}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={styles.empty}>Nessun Comune dell&apos;elenco corrisponde alla ricerca.{notNamed > 0 ? ` La Relazione conta anche ${notNamed} Comuni che non nomina: sono indicati nei limiti dello studio.` : null}</p>
      )}
    </div>
  );
}
