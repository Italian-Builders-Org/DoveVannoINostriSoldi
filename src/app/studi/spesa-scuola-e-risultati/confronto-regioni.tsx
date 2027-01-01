"use client";

import { useState, type MouseEvent } from "react";

import { numero, uno } from "@/components/dossier/formato";

import styles from "./spesa-scuola-e-risultati.module.css";

export type Zona = "nord" | "centro" | "mezzogiorno";
type Spesa = "totale" | "stato" | "locali" | "statali";
type Prova = "8-matematica" | "8-italiano" | "13-matematica" | "13-italiano";
export type Punto = Readonly<{ id: string; nome: string; zona: Zona; spesa: Readonly<Record<Spesa, number>>; quota: Readonly<Record<Prova, number>> }>;
export type Legami = Readonly<Record<`${Spesa}-${Prova}`, number>>;

const SPESE: readonly (readonly [Spesa, string])[] = [["totale", "Totale"], ["stato", "Stato"], ["locali", "Comuni e Province"], ["statali", "Solo scuole statali"]];
const MATERIE = [["matematica", "Matematica"], ["italiano", "Italiano"]] as const;
const GRADI = [["8", "Terza media"], ["13", "Ultimo anno delle superiori"]] as const;
const ZONE: readonly (readonly [Zona, string])[] = [["nord", "Nord"], ["centro", "Centro"], ["mezzogiorno", "Sud e isole"]];

/** Round limits around the values, so that no dot sits on the edge. */
function asse(valori: readonly number[], passo: number) {
  const min = Math.floor((Math.min(...valori) - passo / 5) / passo) * passo, max = Math.ceil((Math.max(...valori) + passo / 5) / passo) * passo;
  const tacche: number[] = [];
  for (let n = min; n <= max; n += passo) tacche.push(n);
  return { tacche, quota: (n: number) => (100 * (n - min)) / (max - min) };
}

/** One dot for each region: spending across, results up. A tap, the mouse or the menu choose the region written above. */
export function ConfrontoRegioni({ punti, legami, iniziale }: Readonly<{ punti: readonly Punto[]; legami: Legami; iniziale: string }>) {
  const [spesa, setSpesa] = useState<Spesa>("totale");
  const [materia, setMateria] = useState<"matematica" | "italiano">("matematica");
  const [grado, setGrado] = useState<"8" | "13">("8");
  const [scelta, setScelta] = useState(iniziale);
  const prova: Prova = `${grado}-${materia}`;
  const x = asse(punti.map((p) => p.spesa[spesa]), spesa === "locali" ? 200 : 500), y = asse(punti.map((p) => p.quota[prova]), 10);
  const ora = punti.find((p) => p.id === scelta)!;
  const vicina = (event: MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const distanza = (p: Punto) => Math.hypot(box.left + (box.width * x.quota(p.spesa[spesa])) / 100 - event.clientX, box.bottom - (box.height * y.quota(p.quota[prova])) / 100 - event.clientY);
    const nuova = punti.reduce((a, b) => (distanza(b) < distanza(a) ? b : a));
    if (distanza(nuova) < 60) setScelta(nuova.id);
  };
  const destra = x.quota(ora.spesa[spesa]) > 65;
  return (
    <figure className={styles.grafico} data-grafico="regioni">
      <div className={styles.comandi}>
        <div className="segmented" role="group" aria-label="Chi spende">{SPESE.map(([id, nome]) => <button key={id} type="button" aria-pressed={spesa === id} onClick={() => setSpesa(id)}>{nome}</button>)}</div>
        <div className="segmented" role="group" aria-label="Materia">{MATERIE.map(([id, nome]) => <button key={id} type="button" aria-pressed={materia === id} onClick={() => setMateria(id)}>{nome}</button>)}</div>
        <div className="segmented" role="group" aria-label="Classe della prova">{GRADI.map(([id, nome]) => <button key={id} type="button" aria-pressed={grado === id} onClick={() => setGrado(id)}>{nome}</button>)}</div>
      </div>
      <div className={styles.lettura} data-lettura={ora.id}>
        <p><label htmlFor="regione-scelta">Regione</label><select id="regione-scelta" value={scelta} onChange={(event) => setScelta(event.target.value)}>{[...punti].sort((a, b) => a.nome.localeCompare(b.nome, "it")).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></p>
        <dl>
          <div><dt>Spesa per alunno</dt><dd>{numero(ora.spesa[spesa])} €</dd></div>
          <div><dt>Studenti al livello adeguato</dt><dd>{uno(ora.quota[prova])}%</dd></div>
        </dl>
      </div>
      <p className={styles.verticale}>Studenti al livello adeguato</p>
      <div className={styles.piano}>
        <div className={styles.campo} onMouseMove={vicina} onClick={vicina} aria-hidden="true">
          {y.tacche.map((n) => <span key={n} className={styles.riga} style={{ bottom: `${y.quota(n)}%` }}><em>{n}%</em></span>)}
          {x.tacche.map((n, i) => <span key={n} className={styles.colonna} data-pari={i % 2 === 0 || undefined} style={{ left: `${x.quota(n)}%` }}><em>{numero(n)}</em></span>)}
          {punti.map((p) => <b key={p.id} data-punto={p.id} data-zona={p.zona} data-scelto={p.id === scelta || undefined} style={{ left: `${x.quota(p.spesa[spesa])}%`, bottom: `${y.quota(p.quota[prova])}%` }} />)}
          <strong className={styles.nome} data-destra={destra || undefined} style={{ left: `${x.quota(ora.spesa[spesa])}%`, bottom: `${y.quota(ora.quota[prova])}%` }}>{ora.nome}</strong>
        </div>
        <p className={styles.orizzontale}>Euro per alunno</p>
      </div>
      <ul className={styles.legenda}>{ZONE.map(([id, nome]) => <li key={id}><i data-zona={id} aria-hidden="true" />{nome}</li>)}</ul>
      <figcaption><span data-legame>Legame fra le due misure: {segno(legami[`${spesa}-${prova}`])}, su una scala da −1 a 1.</span> Gli assi non partono da zero.</figcaption>
    </figure>
  );
}

const DUE = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const segno = (n: number) => DUE.format(n).replace("-", "−").replace(/^−0,00$/u, "0,00");
