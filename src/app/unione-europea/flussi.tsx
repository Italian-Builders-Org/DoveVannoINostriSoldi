"use client";

import { useState } from "react";

import { somma, saldoScritto } from "@/lib/unione-europea-formato";

import styles from "./unione-europea.module.css";

export type AnnoFlussi = Readonly<{ anno: number; versato: number; ricevuto: number; ngeu: number | null }>;

/** Received above the line, paid below it. The transparent slider over the columns chooses the year with finger, mouse or arrows. */
export function Flussi({ anni }: Readonly<{ anni: readonly AnnoFlussi[] }>) {
  const [scelto, setScelto] = useState(anni.length - 1);
  const a = anni[scelto], saldo = a.ricevuto - a.versato;
  const su = Math.max(...anni.map((x) => x.ricevuto + (x.ngeu ?? 0))), giu = Math.max(...anni.map((x) => x.versato)), totale = su + giu;
  const alto = (n: number) => `${(100 * n) / totale}%`;
  return (
    <figure className={styles.flussi} data-flussi>
      <div className={styles.lettura} data-lettura={a.anno}>
        <p className={styles.annoGrande}>{a.anno}</p>
        <dl>
          <div data-voce="ricevuto"><dt><i data-colore="ricevuto" aria-hidden="true" />Ricevuti</dt><dd>{somma(a.ricevuto)}</dd></div>
          <div data-voce="ngeu"><dt><i data-colore="ngeu" aria-hidden="true" />Next Generation EU</dt><dd>{a.ngeu === null ? <span>non c&apos;era</span> : somma(a.ngeu)}</dd></div>
          <div data-voce="versato"><dt><i data-colore="versato" aria-hidden="true" />Versati</dt><dd>{somma(a.versato)}</dd></div>
          <div data-voce="saldo"><dt>Saldo</dt><dd>{saldoScritto(saldo)}{a.ngeu !== null && <small>{saldoScritto(saldo + a.ngeu)} con Next Generation EU</small>}</dd></div>
        </dl>
      </div>
      <div className={styles.colonne}>
        {anni.map((x, i) => (
          <span key={x.anno} aria-hidden="true" data-scelto={i === scelto || undefined} onMouseEnter={() => setScelto(i)}>
            {x.ngeu !== null && <b data-colore="ngeu" style={{ bottom: `calc(${alto(giu + x.ricevuto)} + 2px)`, height: `calc(${alto(x.ngeu)} - 2px)` }} />}
            <b data-colore="ricevuto" style={{ bottom: alto(giu), height: alto(x.ricevuto) }} />
            <b data-colore="versato" style={{ top: `calc(${alto(su)} + 2px)`, height: `calc(${alto(x.versato)} - 2px)` }} />
          </span>
        ))}
        <input type="range" min={0} max={anni.length - 1} step={1} value={scelto} aria-label="Anno"
          aria-valuetext={`${a.anno}: versati ${somma(a.versato)}, ricevuti ${somma(a.ricevuto)}${a.ngeu === null ? "" : `, Next Generation EU ${somma(a.ngeu)}`}, saldo ${saldoScritto(saldo)}`}
          onChange={(event) => setScelto(Number(event.target.value))} />
      </div>
      <p className={styles.assi} aria-hidden="true">{anni.map((x, i) => <span key={x.anno} data-scelto={i === scelto || undefined}>{x.anno % 5 === 0 ? x.anno : ""}</span>)}</p>
      <figcaption>Scorri le colonne per cambiare anno. Importi dell&apos;epoca, senza correggere l&apos;inflazione.</figcaption>
    </figure>
  );
}
