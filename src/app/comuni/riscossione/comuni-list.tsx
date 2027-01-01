"use client";

import Link from "next/link";
import { useDeferredValue, useId, useMemo, useRef, useState } from "react";

import { STATI, type RigaElenco } from "@/lib/comuni-riscossione-contract";
import { COLONNE, FASCE, FILTRI_VUOTI, filtraElenco, nomeRegione, ordinaElenco, type Colonna, type Filtri, type Ordine } from "@/lib/comuni-riscossione-elenco";

import base from "../dissesto/dissesto.module.css";
import styles from "./riscossione.module.css";
import { useItalianSearch } from "@/lib/i18n/use-italian-search";

const PAGE_SIZE = 25;
const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const rate = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const STATO_LABEL = { ordinario: "", riequilibrio: "in riequilibrio", dissesto: "in dissesto" } as const;
const HEAD: Array<[Colonna, string]> = [
  ["totale", "Totale"], ["imu", "IMU"], ["tari", "TARI"], ["multe", "Multe"], ["mancano", "Non incassato"], ["population", "Abitanti"],
];

function amount(value: number | null): string {
  if (value === null) return "n.d.";
  if (Math.abs(value) >= 1_000_000) return `${rate.format(value / 1_000_000)} mln €`;
  return `${integer.format(value)} €`;
}

/** The page sends the largest Comuni; the full list is downloaded at the first search, filter, sort or page change. */
export function ComuniRiscossioneList({ first, total, year, regions }: { first: RigaElenco[]; total: number; year: number; regions: string[] }) {
  const id = useId();
  const [rows, setRows] = useState<RigaElenco[] | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [filtri, setFiltri] = useState<Filtri>(FILTRI_VUOTI);
  const [ordine, setOrdine] = useState<Ordine>({ colonna: "population", crescente: false });
  const [page, setPage] = useState(0);
  const pending = useRef<Promise<void> | null>(null);
  const inItalian = useItalianSearch("places");
  const typed = useDeferredValue(filtri);
  const deferred = useMemo(() => ({ ...typed, cerca: inItalian(typed.cerca) }), [typed, inItalian]);

  function load() {
    if (rows || pending.current) return;
    setStatus("loading");
    pending.current = fetch("/comuni/riscossione/elenco")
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
    setOrdine((current) => (current.colonna === colonna ? { colonna, crescente: !current.crescente } : { colonna, crescente: colonna === "name" }));
    setPage(0);
    load();
  }

  const filtered = useMemo(() => (rows ? filtraElenco(rows, deferred) : first), [rows, deferred, first]);
  const sorted = useMemo(() => (rows ? ordinaElenco(filtered, ordine) : filtered), [rows, filtered, ordine]);
  const found = rows ? sorted.length : total;
  const pages = Math.max(1, Math.ceil(found / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = rows ? sorted.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE) : first;

  const sortHeader = (colonna: Colonna, label: string) => {
    const active = ordine.colonna === colonna;
    return (
      <th key={colonna} scope="col" className={colonna === "name" ? undefined : base.num} aria-sort={active ? (ordine.crescente ? "ascending" : "descending") : "none"}>
        <button type="button" className={styles.sort} onClick={() => sort(colonna)}>
          {label}<span aria-hidden="true">{active ? (ordine.crescente ? "↑" : "↓") : "↕"}</span>
        </button>
      </th>
    );
  };

  const select = (key: "regione" | "fascia" | "stato", label: string, all: string, options: Array<[string, string]>) => (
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
          <input id={`${id}-q`} type="search" value={filtri.cerca} placeholder="Es. Napoli" autoComplete="off" maxLength={60}
            onFocus={load} onChange={(event) => change({ cerca: event.target.value })} />
        </label>
        {select("regione", "Regione", "Tutte", regions.map((code) => [code, nomeRegione(code)]))}
        {select("fascia", "Abitanti", "Tutti", FASCE.map((fascia) => [fascia.id, fascia.label]))}
        {select("stato", "Conti", "Tutti", [["dissesto", "In dissesto"], ["riequilibrio", "In riequilibrio"], ["ordinario", "Nessuna procedura"]])}
      </form>
      <p className={base.note} role="status" aria-live="polite">
        {status === "loading" ? "Carico l'elenco completo…"
          : status === "error" ? "L'elenco completo non si è caricato: vedi solo i Comuni più grandi."
          : `${integer.format(found)} ${found === 1 ? "Comune" : "Comuni"}${pages > 1 ? `, pagina ${current + 1} di ${integer.format(pages)}` : ""}`}
        {status === "error" ? <> <button type="button" className={styles.retry} onClick={load}>Riprova</button></> : null}
      </p>
      {visible.length === 0 ? <p className={base.empty}>Nessun Comune corrisponde alla ricerca.</p> : (
        <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label={`Quota incassata nel ${year} per Comune`} tabIndex={0}>
          <table className={`${base.table} ${styles.listTable}`}>
            <thead><tr>{sortHeader("name", "Comune")}{HEAD.map(([key, label]) => sortHeader(key, label))}</tr></thead>
            <tbody>
              {visible.map((row) => {
                const stato = STATO_LABEL[STATI[row[4]]];
                return (
                  <tr key={row[0]} data-row-istat={row[0]}>
                    <th scope="row">
                      <Link href={`/comuni?q=${encodeURIComponent(row[1])}`} prefetch={false}>{row[1]}</Link>
                      <small>{nomeRegione(row[2])}{stato ? `, ${stato}` : ""}</small>
                    </th>
                    {row[5] ? HEAD.slice(0, 5).map(([key]) => {
                      const value = row[COLONNE[key]] as number | null;
                      return <td key={key} className={base.num}>{key === "mancano" ? amount(value) : value === null ? "n.d." : `${rate.format(value)}%`}</td>;
                    }) : <td colSpan={5} className={styles.missing}>rendiconto {year} non ancora pubblicato</td>}
                    <td className={base.num}>{integer.format(row[3])}</td>
                  </tr>
                );
              })}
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
