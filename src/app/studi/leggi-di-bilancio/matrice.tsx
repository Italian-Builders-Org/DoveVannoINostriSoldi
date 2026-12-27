"use client";

import { useRef, useState, type KeyboardEvent } from "react";

import { AZIONI, cella, normattiva, type Azione, type DatiMatrice, type RichiamoCompatto } from "@/lib/leggi-di-bilancio";

import styles from "./leggi-di-bilancio.module.css";

const N0 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const commi = (n: number) => `${N0.format(n)} ${n === 1 ? "comma" : "commi"}`;
const FIRST = 8;

const VERBI: Record<Azione, string> = {
  modifica: "modifica", abroga: "abroga", aumenta: "aggiunge soldi", riduce: "toglie soldi", proroga: "proroga", deroga: "fa un'eccezione",
};
const bits = (...names: Azione[]) => names.reduce((mask, name) => mask | (1 << AZIONI.indexOf(name)), 0);
const FILTRI = [
  { id: "tutti", label: "Tutti", keep: () => true },
  { id: "testo", label: "Cambiano il testo", keep: (mask: number) => (mask & bits("modifica", "abroga")) > 0 },
  { id: "tempo", label: "Prorogano o derogano", keep: (mask: number) => (mask & bits("proroga", "deroga")) > 0 },
  { id: "soldi", label: "Spostano soldi", keep: (mask: number) => (mask & bits("aumenta", "riduce")) > 0 },
  { id: "rinvio", label: "Citano soltanto", keep: (mask: number) => mask === 0 },
] as const;
type Filtro = (typeof FILTRI)[number]["id"];

/** Four steps: the number is printed in the cell, the colour only makes the shape visible. */
export const livello = (n: number) => (n === 0 ? 0 : n < 10 ? 1 : n < 30 ? 2 : n < 50 ? 3 : 4);
const PLURALI: Record<Azione, readonly [string, string]> = {
  modifica: ["modifica", "modificano"], abroga: ["abroga", "abrogano"], aumenta: ["aggiunge soldi", "aggiungono soldi"],
  riduce: ["toglie soldi", "tolgono soldi"], proroga: ["proroga", "prorogano"], deroga: ["fa un'eccezione", "fanno un'eccezione"],
};
const riassunto = (rows: readonly RichiamoCompatto[]) => {
  const parts = AZIONI.map((a, i) => [rows.filter(([, , mask]) => mask & (1 << i)).length, PLURALI[a]] as const).filter(([n]) => n > 0);
  const soli = rows.filter(([, , mask]) => mask === 0).length;
  if (soli) parts.push([soli, ["cita soltanto", "citano soltanto"]]);
  return parts.map(([n, [one, many]]) => `${N0.format(n)} ${n === 1 ? one : many}`).join(", ");
};
const verbi = (mask: number) => AZIONI.filter((_, i) => mask & (1 << i)).map((a) => VERBI[a]).join(", ") || "cita soltanto";
const dove = ([art, comma]: RichiamoCompatto) => (art === 1 ? `Comma ${comma}` : `Art. ${art}, comma ${comma}`);

type Coppia = Readonly<{ da: number; verso: number }>;

/** Who recalls whom: columns are the ten laws, rows the older laws they recall. */
export function Matrice({ dati }: Readonly<{ dati: DatiMatrice }>) {
  const leggi = [...dati.leggi].reverse();
  const recalled = leggi.filter((l) => l.anno < dati.anni[dati.anni.length - 1]);
  const [filtro, setFiltro] = useState<Filtro>("tutti");
  const [scelta, setScelta] = useState<Coppia>({ da: dati.anni[dati.anni.length - 1], verso: dati.anni[dati.anni.length - 2] });
  const [aperta, setAperta] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLTableElement>(null);

  const keep = FILTRI.find((f) => f.id === filtro)!.keep;
  const righe = ({ da, verso }: Coppia) => (dati.celle[cella(da, verso)] ?? []).filter(([, , mask]) => keep(mask));
  const selected = righe(scelta);
  const law = (anno: number) => dati.leggi.find((l) => l.anno === anno)!;
  const shown = aperta ? selected : selected.slice(0, FIRST);

  const choose = (next: Coppia, follow: boolean) => {
    setScelta(next);
    setAperta(false);
    if (follow && window.matchMedia("(max-width: 960px)").matches) panel.current?.scrollIntoView({ block: "nearest" });
  };
  // One tab stop for the whole table: arrows move among the cells that exist.
  const move = (event: KeyboardEvent, { da, verso }: Coppia) => {
    const steps: Record<string, readonly [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    const target = grid.current?.querySelector<HTMLButtonElement>(`[data-cella="${cella(da + step[0], verso + step[1])}"]`);
    if (!target) return;
    choose({ da: da + step[0], verso: verso + step[1] }, false);
    target.focus();
  };

  return (
    <div className={styles.matrice} data-matrice>
      <div className={styles.filtri} role="group" aria-label="Che cosa fanno i commi">
        {FILTRI.map((f) => (
          <button key={f.id} type="button" aria-pressed={filtro === f.id} onClick={() => { setFiltro(f.id); setAperta(false); }}>{f.label}</button>
        ))}
      </div>
      <div className={styles.matriceGrid}>
        <div className={styles.tavola}>
          <table ref={grid} className={styles.griglia}>
            <caption>Quanti commi di ogni legge di bilancio (colonne) richiamano una legge precedente (righe)</caption>
            <thead>
              <tr>
                <td><span className={styles.asse}>Richiamata</span></td>
                {dati.anni.map((anno) => <th key={anno} scope="col" data-attiva={anno === scelta.da || undefined}><span className={styles.secolo}>{String(anno).slice(0, 2)}</span>{String(anno).slice(2)}</th>)}
              </tr>
            </thead>
            <tbody>
              {recalled.map(({ anno: verso, legge }) => (
                <tr key={verso}>
                  <th scope="row" data-attiva={verso === scelta.verso || undefined}>{verso}<small>{legge}</small></th>
                  {dati.anni.map((da) => {
                    if (da <= verso) return <td key={da} className={styles.vuota} />;
                    const n = righe({ da, verso }).length;
                    const on = da === scelta.da && verso === scelta.verso;
                    const text = `Legge ${da}: ${n === 0 ? "nessun comma richiama" : `${commi(n)} ${n === 1 ? "richiama" : "richiamano"}`} la legge ${verso}`;
                    return (
                      <td key={da}>
                        <button
                          type="button" data-cella={cella(da, verso)} data-livello={livello(n)} aria-pressed={on} tabIndex={on ? 0 : -1} aria-label={text} title={text}
                          onClick={() => choose({ da, verso }, true)} onKeyDown={(event) => move(event, { da, verso })}
                        >
                          {n || ""}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <ul className={styles.scala} aria-label="Commi che richiamano">
            {["1-9", "10-29", "30-49", "50 o più"].map((label, i) => <li key={label}><i data-livello={i + 1} aria-hidden="true" />{label}</li>)}
          </ul>
        </div>

        <div className={styles.pannello} ref={panel} data-pannello>
          <div aria-live="polite">
            <p className={styles.coppia}>Legge di bilancio {scelta.da} <span aria-hidden="true">→</span><span className={styles.solaLettura}> richiama la </span> {scelta.verso}</p>
            <h3>{selected.length === 0 ? "Nessun comma" : commi(selected.length)}</h3>
            {selected.length > 1 && <p className={styles.riassunto}>{riassunto(selected)}</p>}
          </div>
          {selected.length > 0 ? (
            <ul className={styles.commi}>
              {shown.map((row) => (
                <li key={`${row[0]}.${row[1]}`}>
                  <strong>{dove(row)}</strong>
                  <span>{verbi(row[2])}</span>
                  <small>{row[3] ? `Richiama: ${/^art/u.test(row[3]) ? "" : /[,-]\D*\d/u.test(row[3]) ? "commi " : "comma "}${row[3]}` : "Richiama la legge, senza indicare il comma"}</small>
                </li>
              ))}
            </ul>
          ) : <p>Con questo filtro non ci sono richiami tra le due leggi. Scegli un&apos;altra casella.</p>}
          {selected.length > FIRST && (
            <button type="button" className="btn btn-secondary" aria-expanded={aperta} onClick={() => setAperta(!aperta)}>{aperta ? "Mostra i primi otto" : `Mostra tutti i ${N0.format(selected.length)} commi`}</button>
          )}
          <p className={styles.fonti}>
            Testi su Normattiva: <a href={normattiva(law(scelta.da), 1, true)} target="_blank" rel="noreferrer">legge {law(scelta.da).legge}</a> e{" "}
            <a href={normattiva(law(scelta.verso), 1, true)} target="_blank" rel="noreferrer">legge {law(scelta.verso).legge}</a>, come pubblicate. Si aprono dal comma 1: per gli altri scegli il gruppo di cento commi nell&apos;indice.
          </p>
        </div>
      </div>
    </div>
  );
}
