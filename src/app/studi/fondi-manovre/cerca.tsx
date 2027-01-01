"use client";

import { useDeferredValue, useEffect, useRef, useState } from "react";

import { cercaFondi, LETTURE, type FondoCompatto, type Lettura } from "@/lib/fondi-manovre";

import base from "../manovra-2027-2029/studio.module.css";
import styles from "./fondi-manovre.module.css";

const N0 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const N1 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const N3 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 3, useGrouping: "always" });
/** One decimal, unless that would print a payment as zero. */
const mln = (n: number) => (n > 0 && n < 0.05 ? N3.format(n) : N1.format(n));
const N2 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
const euro = (n: number) => `${N2.format(n * 1e6)} euro`;
const STEP = 20;
const nomeLettura = (value: Lettura) => (value === "leggibile" ? "Si segue fino al pagamento" : maiuscola(value));
const maiuscola = (value: string) => value[0].toUpperCase() + value.slice(1);

function Importi({ row }: Readonly<{ row: FondoCompatto }>) {
  if (row.pagatoMln !== null && row.stanziatoMln !== null) {
    return <><strong>{mln(row.pagatoMln)}</strong> pagati su {mln(row.stanziatoMln)} mln<i aria-hidden="true"><b style={{ width: `${Math.min(100, (100 * row.pagatoMln) / row.stanziatoMln)}%` }} /></i></>;
  }
  if (row.trasferitoPresidenzaMln !== null) {
    return <><strong>{mln(row.trasferitoPresidenzaMln)}</strong> mln trasferiti alla Presidenza del Consiglio{row.pagatoPresidenzaMln !== null && <>, che ne ha pagati {mln(row.pagatoPresidenzaMln)}</>}</>;
  }
  if (row.pagatoMinimoMln !== null && row.pagatoMassimoMln !== null) {
    return row.pagatoMinimoMln === row.pagatoMassimoMln
      ? <><strong>{mln(row.pagatoMinimoMln)}</strong> mln pagati</>
      : <>Tra <strong>{mln(row.pagatoMinimoMln)}</strong> e <strong>{mln(row.pagatoMassimoMln)}</strong> mln pagati</>;
  }
  return <>Pagato non leggibile</>;
}

export function CercaFondi({ fondi, manovre }: Readonly<{ fondi: readonly FondoCompatto[]; manovre: readonly number[] }>) {
  const [q, setQ] = useState("");
  const [manovra, setManovra] = useState("");
  const [lettura, setLettura] = useState("");
  const [quanti, setQuanti] = useState(STEP);
  const query = useDeferredValue(q);
  const list = useRef<HTMLUListElement>(null);
  const next = useRef<number | null>(null);
  // The button may disappear with the last rows: the focus goes to the first fund just added.
  useEffect(() => {
    if (next.current === null) return;
    list.current?.children[next.current]?.querySelector<HTMLElement>("a")?.focus();
    next.current = null;
  }, [quanti]);
  const rows = cercaFondi(fondi, { q: query, manovra, lettura });
  const shown = rows.slice(0, quanti);
  const change = (set: (value: string) => void) => (value: string) => { set(value); setQuanti(STEP); };

  return (
    <div data-cerca="">
      <div className={base.filters} role="search">
        <label className={base.wide}>Cerca un fondo<input className="input" type="search" maxLength={80} value={q} onChange={(e) => change(setQ)(e.target.value)} placeholder="Asili, sicurezza, comma 59" /></label>
        <label>Manovra<select className="input" value={manovra} onChange={(e) => change(setManovra)(e.target.value)}><option value="">Tutte</option>{manovre.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
        <label>Come si legge<select className="input" value={lettura} onChange={(e) => change(setLettura)(e.target.value)}><option value="">Tutti</option>{LETTURE.map((l) => <option key={l} value={l}>{nomeLettura(l)}</option>)}</select></label>
      </div>
      <p className={base.note}>Nelle prove DLB vuol dire disegno di legge di bilancio, ID e VQ sono sigle dei dossier parlamentari, DMT è un decreto del ministero dell&apos;Economia che sposta soldi tra capitoli. I link a Normattiva aprono l&apos;articolo: il comma va cercato nel testo.</p>
      <p className={base.count} role="status"><strong>{N0.format(rows.length)}</strong> {rows.length === 1 ? "fondo" : "fondi"}{rows.length > quanti && `, i primi ${quanti} in elenco`}</p>
      {rows.length === 0 && <p>Nessun fondo corrisponde alla ricerca. Prova con meno parole o togli un filtro.</p>}
      <ul className={styles.elenco} ref={list}>
        {shown.map((row) => (
          <li key={row.id} data-fondo={row.id}>
            <div>
              <h3 lang="it" translate="no">{row.fondo}</h3>
              <p className={styles.rif}><a href={row.norma} target="_blank" rel="noreferrer">Manovra {row.manovra}</a>, {row.articolo !== "1" && `articolo ${row.articolo}, `}comma {row.comma}</p>
            </div>
            <div>
              <p className={styles.importi}><Importi row={row} /></p>
              <p className={styles.rif}>{nomeLettura(row.lettura)}{row.esito && `: ${row.esito}`}{row.certezzaEsito && row.certezzaEsito !== "alta" && ` (certezza ${row.certezzaEsito})`}</p>
            </div>
            <details>
              <summary>{row.legame === "nessuno" ? "Perché manca il capitolo" : `Legame con il capitolo: ${row.legame}`}{row.nota && ". C'è una nota"}</summary>
              <p lang="it" translate="no">{row.prova}</p>
              {row.capitolo && <p><strong>Capitolo:</strong> <span translate="no">{row.capitolo.replace("~", ", ")}</span>{row.capitoliSuccessivi && <>, poi <span translate="no">{row.capitoliSuccessivi.replace(/~/gu, ", ")}</span></>}</p>}
              {row.pagatoMln !== null && row.stanziatoMln !== null && <p><strong>Importi esatti:</strong> {euro(row.pagatoMln)} pagati su {euro(row.stanziatoMln)}</p>}
              {row.nota && <p><strong>Nota:</strong> <span lang="it" translate="no">{row.nota}</span></p>}
              {row.fontiEsito.length > 0 && <p>{row.fontiEsito.map((url, i) => <span key={url}>{i > 0 && ", "}<a href={url} target="_blank" rel="noreferrer">Fonte dell&apos;esito{row.fontiEsito.length > 1 && ` ${i + 1}`}</a></span>)}</p>}
            </details>
          </li>
        ))}
      </ul>
      {rows.length > quanti && <button type="button" className="btn btn-secondary" onClick={() => { next.current = quanti; setQuanti(quanti + STEP); }}>Mostra altri {Math.min(STEP, rows.length - quanti)}</button>}
    </div>
  );
}
