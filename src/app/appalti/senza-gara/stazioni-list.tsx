"use client";

import { useDeferredValue, useId, useMemo, useRef, useState } from "react";

import type { Stazione } from "@/lib/appalti-senza-gara-contract";
import { FILTRI_VUOTI, filtraStazioni, ordinaStazioni, valore, type Colonna, type Filtri, type Ordine } from "@/lib/appalti-senza-gara-elenco";

import base from "../../comuni/dissesto/dissesto.module.css";
import styles from "./senza-gara.module.css";
import { useItalianSearch } from "@/lib/i18n/use-italian-search";

const PAGE_SIZE = 25;
const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const HEAD: Array<[Colonna, string]> = [
  ["diretti", "Diretti"], ["quotaDiretti", "% diretti"], ["senzaBando", "% senza bando"], ["procedure", "Appalti"], ["euro", "Importo diretti"], ["sopraSoglia", "Sopra soglia"],
];

function show(colonna: Colonna, value: string | number | null): string {
  if (value === null) return "n.d.";
  if (typeof value === "string") return value;
  if (colonna === "quotaDiretti" || colonna === "senzaBando") return `${one.format(value)}%`;
  if (colonna === "euro") return value >= 1_000_000 ? `${one.format(value / 1_000_000)} mln €` : `${integer.format(value)} €`;
  return integer.format(value);
}

type Props = { first: Stazione[]; total: number; minimum: number; provinces: string[]; types: Array<[string, string]> };

/** The page sends the first bodies; the full list is downloaded at the first search, filter, sort or page change. */
export function StazioniList({ first, total, minimum, provinces, types }: Props) {
  const id = useId();
  const [rows, setRows] = useState<Stazione[] | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [filtri, setFiltri] = useState<Filtri>(FILTRI_VUOTI);
  const [ordine, setOrdine] = useState<Ordine>({ colonna: "diretti", crescente: false });
  const [page, setPage] = useState(0);
  const pending = useRef<Promise<void> | null>(null);
  const inItalian = useItalianSearch("places");
  const typed = useDeferredValue(filtri);
  const deferred = useMemo(() => ({ ...typed, cerca: inItalian(typed.cerca) }), [typed, inItalian]);
  const typeName = useMemo(() => new Map(types), [types]);
  const provinceOptions = useMemo(
    () => provinces.map((name, index) => [String(index), name] as const).sort((a, b) => a[1].localeCompare(b[1], "it")),
    [provinces],
  );

  function load() {
    if (rows || pending.current) return;
    setStatus("loading");
    pending.current = fetch("/appalti/senza-gara/elenco")
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = (await response.json()) as { rows?: Stazione[] };
        if (!Array.isArray(body.rows) || body.rows.length !== total) throw new Error("elenco incompleto");
        setRows(body.rows);
        setStatus("idle");
      })
      .catch(() => setStatus("error"))
      .finally(() => { pending.current = null; });
  }

  function change(patch: Partial<Filtri>) {
    setFiltri((current) => ({ ...current, ...patch }));
    setPage(0);
    load();
  }

  function sort(colonna: Colonna) {
    setOrdine((current) => (current.colonna === colonna ? { colonna, crescente: !current.crescente } : { colonna, crescente: colonna === "nome" }));
    setPage(0);
    load();
  }

  const sorted = useMemo(
    () => (rows ? ordinaStazioni(filtraStazioni(rows, deferred), ordine, minimum) : first),
    [rows, deferred, ordine, minimum, first],
  );
  const found = rows ? sorted.length : total;
  const pages = Math.max(1, Math.ceil(found / PAGE_SIZE));
  // Until the full list is here the table shows the first page, whatever page was asked.
  const current = rows ? Math.min(page, pages - 1) : 0;
  const visible = rows ? sorted.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE) : first;

  const sortHeader = (colonna: Colonna, label: string) => {
    const active = ordine.colonna === colonna;
    return (
      <th key={colonna} scope="col" className={colonna === "nome" ? undefined : base.num} aria-sort={active ? (ordine.crescente ? "ascending" : "descending") : "none"}>
        <button type="button" className={styles.sort} onClick={() => sort(colonna)}>
          {label}<span aria-hidden="true">{active ? (ordine.crescente ? "↑" : "↓") : "↕"}</span>
        </button>
      </th>
    );
  };

  const select = (key: "provincia" | "tipo", label: string, all: string, options: ReadonlyArray<readonly [string, string]>) => (
    <label htmlFor={`${id}-${key}`}>
      {label}
      <select id={`${id}-${key}`} value={filtri[key]} onChange={(event) => change({ [key]: event.target.value })}>
        <option value="">{all}</option>
        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </label>
  );

  return (
    <div aria-busy={status === "loading"}>
      <form className={`catalog-search ${base.filters} ${styles.filters}`} role="search" aria-label="Cerca tra gli enti" onSubmit={(event) => event.preventDefault()}>
        <label htmlFor={`${id}-q`}>
          Ente
          <input id={`${id}-q`} type="search" value={filtri.cerca} placeholder="Es. Comune di Bari" autoComplete="off" maxLength={80}
            onFocus={load} onChange={(event) => change({ cerca: event.target.value })} />
        </label>
        {select("provincia", "Provincia", "Tutte", provinceOptions)}
        {select("tipo", "Tipo di ente", "Tutti", types)}
      </form>
      <p className={base.note} role="status" aria-live="polite">
        {status === "loading" ? "Carico l'elenco completo…"
          : status === "error" ? "L'elenco completo non si è caricato: vedi solo i primi enti."
          : `${integer.format(found)} ${found === 1 ? "ente" : "enti"}${pages > 1 ? `, pagina ${current + 1} di ${integer.format(pages)}` : ""}`}
        {status === "error" ? <> <button type="button" className={styles.retry} onClick={load}>Riprova</button></> : null}
      </p>
      {visible.length === 0 ? <p className={base.empty}>Nessun ente corrisponde alla ricerca.</p> : (
        <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label="Affidamenti per ente" tabIndex={0}>
          <table className={`${base.table} ${styles.listTable}`}>
            <thead><tr>{sortHeader("nome", "Ente")}{HEAD.map(([key, label]) => sortHeader(key, label))}</tr></thead>
            <tbody>
              {visible.map((row, index) => (
                <tr key={`${row[0]}-${row[2]}-${index}`}>
                  <th scope="row">
                    {row[0]}
                    <small>{typeName.get(row[1])}{row[2] === null ? "" : `, ${provinces[row[2]]}`}</small>
                  </th>
                  {HEAD.map(([key]) => <td key={key} className={base.num}>{show(key, valore(row, key, minimum))}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 ? (
        <nav className={styles.pager} aria-label="Pagine dell'elenco">
          <button type="button" className="btn btn-secondary" disabled={current === 0} onClick={() => setPage(current - 1)}>Precedente</button>
          <span>{current + 1} di {integer.format(pages)}</span>
          <button type="button" className="btn btn-secondary" disabled={current >= pages - 1 || status === "loading"} onClick={() => { load(); setPage(current + 1); }}>Successiva</button>
        </nav>
      ) : null}
    </div>
  );
}
