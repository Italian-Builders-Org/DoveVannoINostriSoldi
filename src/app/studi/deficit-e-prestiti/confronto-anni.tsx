"use client";

import { useState, type MouseEvent } from "react";

import { uno } from "@/components/dossier/formato";

import styles from "./deficit-e-prestiti.module.css";

export type Colore = "deficit" | "prestiti" | "imprese" | "famiglie" | "interessi";
export type Serie = Readonly<{ nome: string; colore: Colore; valori: readonly number[] }>;
type Misura = "miliardi" | "pil";

const MISURE: readonly (readonly [Misura, string])[] = [["miliardi", "Miliardi di euro"], ["pil", "In rapporto al PIL"]];
/** Like the amounts of the text: no «,0», and no sign on a value that rounds to zero. */
const scritto = (n: number) => uno(n).replace(/,0$/u, "").replace("-", "−").replace(/^−0$/u, "0");

/** Lines of the scale: round steps, zero always among them. */
function tacche(min: number, max: number, passo: number): number[] {
  const righe: number[] = [];
  for (let n = Math.ceil(min / passo); n <= Math.floor(max / passo); n += 1) righe.push(n * passo);
  return righe;
}

/** Two columns for each year on one scale. Mouse, finger or arrows choose the year, whose figures are written above. */
export function ConfrontoAnni({ id, anni, pil, serie, nota }: Readonly<{ id: string; anni: readonly number[]; pil: readonly number[]; serie: readonly [Serie, Serie]; nota?: string }>) {
  const [scelto, setScelto] = useState(anni.length - 1);
  const [misura, setMisura] = useState<Misura>("miliardi");
  const valore = (s: Serie, i: number) => (misura === "pil" ? (100 * s.valori[i]) / pil[i] : s.valori[i] / 1000);
  const dire = (n: number) => (misura === "pil" ? `${scritto(n)}% del PIL` : `${scritto(n)} miliardi`);
  const tutti = serie.flatMap((s) => anni.map((_, i) => valore(s, i)));
  const max = Math.max(...tutti, 0), min = Math.min(...tutti, 0), ampiezza = max - min;
  const quota = (n: number) => `${(100 * (max - n)) / ampiezza}%`;
  const sopra = (event: MouseEvent<HTMLInputElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setScelto(Math.min(anni.length - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * anni.length))));
  };
  return (
    <figure className={styles.grafico} data-grafico={id}>
      <div className={styles.testa}>
        <div className={styles.lettura} data-lettura={anni[scelto]}>
          <p>{anni[scelto]}</p>
          <dl>{serie.map((s) => <div key={s.nome}><dt><i data-colore={s.colore} aria-hidden="true" />{s.nome}</dt><dd>{dire(valore(s, scelto))}</dd></div>)}</dl>
        </div>
        <div className="segmented" role="group" aria-label="Unità di misura">
          {MISURE.map(([chiave, nome]) => <button key={chiave} type="button" aria-pressed={misura === chiave} onClick={() => setMisura(chiave)}>{nome}</button>)}
        </div>
      </div>
      <div className={styles.piano}>
        <div className={styles.scala} aria-hidden="true">
          {tacche(min, max, misura === "pil" ? 2 : ampiezza > 150 ? 50 : 25).map((n) => <span key={n} data-zero={n === 0 || undefined} style={{ top: quota(n) }}><em>{String(n).replace("-", "−")}{misura === "pil" && "%"}</em></span>)}
        </div>
        <div className={styles.colonne}>
          {anni.map((anno, i) => (
            <span key={anno} aria-hidden="true" data-scelto={i === scelto || undefined}>
              {serie.map((s) => {
                const n = valore(s, i);
                return <b key={s.nome} data-colore={s.colore} style={{ top: quota(Math.max(n, 0)), height: `${(100 * Math.abs(n)) / ampiezza}%` }} />;
              })}
            </span>
          ))}
          <input type="range" min={0} max={anni.length - 1} step={1} value={scelto} aria-label="Anno"
            aria-valuetext={`${anni[scelto]}: ${serie.map((s) => `${s.nome} ${dire(valore(s, scelto))}`).join(", ")}`}
            onChange={(event) => setScelto(Number(event.target.value))} onMouseMove={sopra} />
        </div>
        <p className={styles.assi} aria-hidden="true">{anni.map((anno, i) => <span key={anno} data-scelto={i === scelto || undefined}>{anno % 5 === 0 ? anno : ""}</span>)}</p>
      </div>
      <figcaption>Scorri le colonne per cambiare anno.{nota && ` ${nota}`}</figcaption>
    </figure>
  );
}
