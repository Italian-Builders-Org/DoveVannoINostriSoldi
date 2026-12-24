"use client";

import Link from "next/link";
import { useDeferredValue, useId, useMemo, useState } from "react";

import type { ComuniRiscossioneListRow, StatoCrisi } from "@/lib/comuni-riscossione-contract";

import styles from "../dissesto/dissesto.module.css";

const PAGE_SIZE = 50;
const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const pct = (value: number | null) =>
  value === null ? "n.d." : `${value.toLocaleString("it-IT", { minimumFractionDigits: 0, maximumFractionDigits: 1 })}%`;

type SortKey = "nome" | "imuTasso" | "tariTasso" | "multeTasso" | "popolazione";

function fold(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").replace(/[’'`]/gu, "'").toLowerCase().trim();
}

function statoLabel(value: StatoCrisi): string {
  if (value === "dissesto") return "Dissesto";
  if (value === "riequilibrio") return "Riequilibrio";
  return "Ordinario";
}

function compareRows(a: ComuniRiscossioneListRow, b: ComuniRiscossioneListRow, key: SortKey, asc: boolean): number {
  const dir = asc ? 1 : -1;
  if (key === "nome") return a.nome.localeCompare(b.nome, "it") * dir;
  if (key === "popolazione") {
    const av = a.popolazione ?? -1;
    const bv = b.popolazione ?? -1;
    return (av - bv) * dir;
  }
  const av = a[key] ?? -1;
  const bv = b[key] ?? -1;
  return (av - bv) * dir;
}

export function ComuniRiscossioneList({
  rows,
  regions,
  macroAreas,
  fasce,
}: {
  rows: ComuniRiscossioneListRow[];
  regions: string[];
  macroAreas: string[];
  fasce: string[];
}) {
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("");
  const [macro, setMacro] = useState("");
  const [fascia, setFascia] = useState("");
  const [stato, setStato] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("tariTasso");
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(0);
  const deferred = useDeferredValue(query);
  const id = useId();

  const filtered = useMemo(() => {
    const needle = fold(deferred);
    return rows.filter(
      (row) =>
        (!needle ||
          fold(row.nome).includes(needle) ||
          fold(row.provincia ?? "").includes(needle) ||
          row.istat.includes(needle)) &&
        (!region || row.regione === region) &&
        (!macro || row.macroArea === macro) &&
        (!fascia || row.fasciaPop === fascia) &&
        (!stato || row.statoCrisi === stato),
    );
  }, [rows, deferred, region, macro, fascia, stato]);

  const sorted = useMemo(() => {
    const copy = [...filtered];
    copy.sort((a, b) => compareRows(a, b, sortKey, sortAsc));
    return copy;
  }, [filtered, sortKey, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = sorted.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  function setSort(next: SortKey) {
    if (next === sortKey) setSortAsc((value) => !value);
    else {
      setSortKey(next);
      setSortAsc(next === "nome");
    }
    setPage(0);
  }

  return (
    <div className={styles.listTool}>
      <form
        className={`catalog-search ${styles.filters} ${styles.filtersWide}`}
        role="search"
        aria-label="Cerca tra i Comuni"
        onSubmit={(event) => event.preventDefault()}
      >
        <label htmlFor={`${id}-q`}>
          Cerca Comune, provincia o codice ISTAT
          <input
            id={`${id}-q`}
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(0);
            }}
            placeholder="Es. Napoli o 063049"
            autoComplete="off"
            maxLength={80}
          />
        </label>
        <label htmlFor={`${id}-r`}>
          Regione
          <select id={`${id}-r`} value={region} onChange={(event) => { setRegion(event.target.value); setPage(0); }}>
            <option value="">Tutte</option>
            {regions.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        </label>
        <label htmlFor={`${id}-m`}>
          Macro-area
          <select id={`${id}-m`} value={macro} onChange={(event) => { setMacro(event.target.value); setPage(0); }}>
            <option value="">Tutte</option>
            {macroAreas.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        </label>
        <label htmlFor={`${id}-f`}>
          Fascia demografica
          <select id={`${id}-f`} value={fascia} onChange={(event) => { setFascia(event.target.value); setPage(0); }}>
            <option value="">Tutte</option>
            {fasce.map((item) => (
              <option key={item} value={item}>{item} abitanti</option>
            ))}
          </select>
        </label>
        <label htmlFor={`${id}-s`}>
          Stato di crisi
          <select id={`${id}-s`} value={stato} onChange={(event) => { setStato(event.target.value); setPage(0); }}>
            <option value="">Tutti</option>
            <option value="ordinario">Ordinario</option>
            <option value="riequilibrio">Riequilibrio</option>
            <option value="dissesto">Dissesto</option>
          </select>
        </label>
      </form>
      <p className={styles.note} role="status" aria-live="polite">
        {filtered.length === rows.length
          ? `${integer.format(rows.length)} Comuni nel rendiconto`
          : `${integer.format(filtered.length)} ${filtered.length === 1 ? "Comune" : "Comuni"} su ${integer.format(rows.length)}`}
        {filtered.length > PAGE_SIZE ? ` · pagina ${safePage + 1} di ${totalPages}` : ""}
      </p>
      {pageRows.length > 0 ? (
        <>
          <div className={`table-scroll ${styles.tableScroll} ${styles.listScroll}`} role="region" aria-label="Riscossione IMU, TARI e multe per Comune" tabIndex={0}>
            <table className={`${styles.table} ${styles.listTable}`}>
              <thead>
                <tr>
                  <th scope="col">
                    <button type="button" className={styles.sortButton} onClick={() => setSort("nome")}>
                      Comune {sortKey === "nome" ? (sortAsc ? "↑" : "↓") : ""}
                    </button>
                  </th>
                  <th scope="col">Regione</th>
                  <th scope="col">Stato</th>
                  <th scope="col" className={styles.num}>
                    <button type="button" className={styles.sortButton} onClick={() => setSort("imuTasso")}>
                      IMU {sortKey === "imuTasso" ? (sortAsc ? "↑" : "↓") : ""}
                    </button>
                  </th>
                  <th scope="col" className={styles.num}>
                    <button type="button" className={styles.sortButton} onClick={() => setSort("tariTasso")}>
                      TARI {sortKey === "tariTasso" ? (sortAsc ? "↑" : "↓") : ""}
                    </button>
                  </th>
                  <th scope="col" className={styles.num}>
                    <button type="button" className={styles.sortButton} onClick={() => setSort("multeTasso")}>
                      Multe {sortKey === "multeTasso" ? (sortAsc ? "↑" : "↓") : ""}
                    </button>
                  </th>
                  <th scope="col" className={styles.num}>
                    <button type="button" className={styles.sortButton} onClick={() => setSort("popolazione")}>
                      Abitanti {sortKey === "popolazione" ? (sortAsc ? "↑" : "↓") : ""}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => (
                  <tr key={row.istat} data-row-istat={row.istat}>
                    <th scope="row">
                      <Link href={`/comuni?q=${encodeURIComponent(row.nome)}`} prefetch={false}>{row.nome}</Link>
                      <small>{row.provincia ? `${row.provincia} · ` : ""}ISTAT {row.istat}</small>
                    </th>
                    <td>{row.regione}</td>
                    <td>{statoLabel(row.statoCrisi)}</td>
                    <td className={styles.num}>{pct(row.imuTasso)}</td>
                    <td className={styles.num}>{pct(row.tariTasso)}</td>
                    <td className={styles.num}>{pct(row.multeTasso)}</td>
                    <td className={styles.num}>{row.popolazione === null ? "n.d." : integer.format(row.popolazione)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 ? (
            <nav className={styles.pager} aria-label="Paginazione elenco Comuni">
              <button type="button" className="btn btn-secondary" disabled={safePage === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                Precedente
              </button>
              <span>
                {safePage + 1} / {totalPages}
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={safePage >= totalPages - 1}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              >
                Successiva
              </button>
            </nav>
          ) : null}
        </>
      ) : (
        <p className={styles.empty}>Nessun Comune corrisponde ai filtri.</p>
      )}
    </div>
  );
}