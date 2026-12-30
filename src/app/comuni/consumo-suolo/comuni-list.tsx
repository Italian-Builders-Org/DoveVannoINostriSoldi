"use client";

import { useDeferredValue, useId, useMemo, useRef, useState } from "react";

import type { RigaElenco } from "@/lib/comuni-consumo-suolo-contract";
import { FILTRI_VUOTI, filtraElenco, ordinaElenco, valore, type Colonna, type Filtri, type Ordine } from "@/lib/comuni-consumo-suolo-elenco";

import base from "../dissesto/dissesto.module.css";
import styles from "./consumo-suolo.module.css";
import { useItalianSearch } from "@/lib/i18n/use-italian-search";

const PAGE_SIZE = 25;
const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const two = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const HEAD: Array<[Colonna, string]> = [
  ["abitanti", "Abitanti"], ["variazione", "Variazione"], ["ettari", "Nuovi ettari"], ["suolo", "Suolo consumato"], ["permessi", "Permessi, € per ab."],
];

function show(colonna: Colonna, value: string | number | null): string {
  if (value === null) return "n.d.";
  if (typeof value === "string") return value;
  if (colonna === "abitanti") return integer.format(value);
  // A few residents less in a large city would read "-0,0%".
  if (colonna === "variazione") return `${value > 0 ? "+" : ""}${(value !== 0 && Math.abs(value) < 0.05 ? two : one).format(value)}%`;
  if (colonna === "suolo") return `${one.format(value)}%`;
  return one.format(value);
}

type Option = readonly [value: string, label: string];
type Props = { first: RigaElenco[]; total: number; regions: Option[]; groups: Option[] };

/** The page sends the largest Comuni; the full list is downloaded at the first search, filter, sort or page change. */
export function ConsumoSuoloList({ first, total, regions, groups }: Props) {
  const id = useId();
  const [rows, setRows] = useState<RigaElenco[] | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [filtri, setFiltri] = useState<Filtri>(FILTRI_VUOTI);
  const [ordine, setOrdine] = useState<Ordine>({ colonna: "abitanti", crescente: false });
  const [page, setPage] = useState(0);
  const pending = useRef<Promise<void> | null>(null);
  const inItalian = useItalianSearch("places");
  const typed = useDeferredValue(filtri);
  const deferred = useMemo(() => ({ ...typed, cerca: inItalian(typed.cerca) }), [typed, inItalian]);
  const regionName = useMemo(() => new Map(regions), [regions]);

  function load() {
    if (rows || pending.current) return;
    setStatus("loading");
    pending.current = fetch("/comuni/consumo-suolo/elenco")
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = (await response.json()) as { rows?: RigaElenco[] };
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
    () => (rows ? ordinaElenco(filtraElenco(rows, deferred), ordine) : first),
    [rows, deferred, ordine, first],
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

  const select = (key: "regione" | "gruppo", label: string, all: string, options: Option[]) => (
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
      <form className={`catalog-search ${base.filters} ${styles.filters}`} role="search" aria-label="Cerca tra i Comuni" onSubmit={(event) => event.preventDefault()}>
        <label htmlFor={`${id}-q`}>
          Comune
          <input id={`${id}-q`} type="search" value={filtri.cerca} placeholder="Es. Ravenna" autoComplete="off" maxLength={80}
            onFocus={load} onChange={(event) => change({ cerca: event.target.value })} />
        </label>
        {select("regione", "Regione", "Tutte", regions)}
        {select("gruppo", "Abitanti e suolo", "Tutti", groups)}
      </form>
      <p className={base.note} role="status" aria-live="polite">
        {status === "loading" ? "Carico l'elenco completo…"
          : status === "error" ? "L'elenco completo non si è caricato: vedi solo i Comuni più grandi."
          : `${integer.format(found)} ${found === 1 ? "Comune" : "Comuni"}${pages > 1 ? `, pagina ${current + 1} di ${integer.format(pages)}` : ""}`}
        {status === "error" ? <> <button type="button" className={styles.retry} onClick={load}>Riprova</button></> : null}
      </p>
      {visible.length === 0 ? <p className={base.empty}>Nessun Comune corrisponde alla ricerca.</p> : (
        <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label="Abitanti, suolo e permessi per Comune" tabIndex={0}>
          <table className={`${base.table} ${styles.listTable}`}>
            <thead><tr>{sortHeader("nome", "Comune")}{HEAD.map(([key, label]) => sortHeader(key, label))}</tr></thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row[0]} data-istat={row[0]}>
                  <th scope="row">{row[1]}<small>{regionName.get(row[2])}</small></th>
                  {HEAD.map(([key]) => <td key={key} className={base.num}>{show(key, valore(row, key))}</td>)}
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
