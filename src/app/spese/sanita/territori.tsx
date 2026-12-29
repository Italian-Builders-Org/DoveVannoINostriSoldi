"use client";

import { useState } from "react";

import dossier from "@/components/dossier/dossier.module.css";
import { Colonne } from "@/components/dossier/colonne";
import { ITALY_REGIONS_VIEWBOX, italyRegionGeometry } from "@/data/generated/italy-regions";
import province from "@/data/generated/trento-bolzano.json";

import styles from "./sanita.module.css";

export type Indicatore = Readonly<{
  id: string; gruppo: string; nome: string; unita: string; cifre: number; nota: string;
  /** Zero is a boundary, with losses and surpluses in two colours. */
  saldo?: boolean;
  valori: readonly (number | null)[]; italia: number;
}>;
export type Territorio = Readonly<{ mappa: string; nome: string; spesa: readonly number[] }>;

const PATHS = new Map<string, string>([...italyRegionGeometry.map((g) => [g.code, g.path] as const), ["041", province.bolzano], ["042", province.trento]]);
const formato = (n: number, cifre: number, segno = false) =>
  new Intl.NumberFormat("it-IT", { minimumFractionDigits: cifre, maximumFractionDigits: cifre, useGrouping: "always", signDisplay: segno ? "exceptZero" : "auto" }).format(n).replace("-", "−");

/** Five classes with about the same number of territories; for balances, three classes of loss and two of surplus. */
function classi(i: Indicatore): { limiti: number[]; classe: (v: number) => number } {
  if (i.saldo) return { limiti: [-300, -100, -1, 1], classe: (v) => (v < -300 ? 0 : v < -100 ? 1 : v < -1 ? 2 : v <= 1 ? 3 : 4) };
  const ordinati = i.valori.filter((v): v is number => v !== null).sort((a, b) => a - b);
  const limiti = [1, 2, 3, 4].map((q) => ordinati[Math.floor((ordinati.length * q) / 5)]);
  return { limiti, classe: (v) => limiti.filter((l) => v >= l).length };
}

export function Territori({ indicatori, territori, anni }: Readonly<{ indicatori: readonly Indicatore[]; territori: readonly Territorio[]; anni: readonly number[] }>) {
  const [scelto, setScelto] = useState(indicatori[0].id);
  const [regione, setRegione] = useState(territori.findIndex((t) => t.nome === "Lombardia"));
  const [sopra, setSopra] = useState<number | null>(null);
  const i = indicatori.find((x) => x.id === scelto)!;
  const { limiti, classe } = classi(i);
  const mostra = (v: number | null, x = i) => (v === null ? "Non disponibile" : `${formato(v, x.cifre, x.saldo)}${x.unita === "%" ? "%" : ` ${x.unita}`}`);
  const ordine = territori.map((t, n) => ({ t, n, v: i.valori[n] })).filter((x) => x.v !== null).sort((a, b) => b.v! - a.v!);
  const massimo = Math.max(...ordine.map((x) => Math.abs(x.v!)));
  const posto = (x: Indicatore) => 1 + x.valori.filter((v) => v !== null && x.valori[regione] !== null && v > x.valori[regione]!).length;
  const legenda = i.saldo
    ? ["perdita oltre 300 €", "da 100 a 300 €", "fino a 100 €", "in pareggio", "avanzo"]
    : [`meno di ${formato(limiti[0], i.cifre)}`, ...[0, 1, 2].map((k) => `da ${formato(limiti[k], i.cifre)}`), `da ${formato(limiti[3], i.cifre)} in su`];
  const attivo = sopra ?? regione;
  const t = territori[regione];

  return (
    <div data-territori data-saldo={i.saldo || undefined} className={styles.territori}>
      <div className={styles.scelte}>
        {[...new Set(indicatori.map((x) => x.gruppo))].map((g) => (
          <fieldset key={g}><legend>{g}</legend>
            {indicatori.filter((x) => x.gruppo === g).map((x) => <button key={x.id} type="button" aria-pressed={x.id === scelto} onClick={() => setScelto(x.id)}>{x.nome}</button>)}
          </fieldset>
        ))}
      </div>
      <div className={styles.carta}>
        <div>
          <p className={styles.letto} aria-live="polite"><strong>{territori[attivo].nome}</strong><span>{mostra(i.valori[attivo])}</span><small>Italia {mostra(i.italia)}</small></p>
          <svg viewBox={ITALY_REGIONS_VIEWBOX} role="img" aria-label={`${i.nome}: mappa dell'Italia. I valori sono nell'elenco accanto.`}>
            {territori.map((x, n) => (
              <path key={x.mappa} d={PATHS.get(x.mappa)} data-territorio={x.mappa} data-classe={i.valori[n] === null ? "vuota" : classe(i.valori[n]!)}
                onPointerEnter={(e) => { if (e.pointerType === "mouse") setSopra(n); }} onPointerLeave={() => setSopra(null)} onClick={() => setRegione(n)} />
            ))}
            {[...new Set([regione, attivo])].map((n) => <path key={`c${n}`} d={PATHS.get(territori[n].mappa)} data-contorno="" />)}
          </svg>
          <ul className={styles.scala} aria-label="Colori della mappa">{legenda.map((testo, k) => <li key={testo}><i data-classe={k} aria-hidden="true" />{testo}</li>)}</ul>
        </div>
        <div>
          <h3>{i.nome}</h3>
          <p className={dossier.nota}>{i.nota}</p>
          <ol className={styles.classifica}>
            {ordine.map(({ t: x, n, v }) => (
              <li key={x.mappa}>
                <button type="button" aria-pressed={n === regione} onClick={() => setRegione(n)} onPointerEnter={(e) => { if (e.pointerType === "mouse") setSopra(n); }} onPointerLeave={() => setSopra(null)}>
                  <span>{x.nome}</span><i aria-hidden="true"><b data-classe={i.saldo ? classe(v!) : undefined} style={{ width: `${(100 * Math.abs(v!)) / massimo}%` }} /></i><strong>{formato(v!, i.cifre, i.saldo)}</strong>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <section className={styles.scheda} aria-label={`Scheda: ${t.nome}`} data-scheda>
        <div>
          <h3>{t.nome}</h3>
          <p>Spesa pubblica per abitante: {formato(t.spesa.at(-1)!, 0)} € nel {anni.at(-1)}, {formato(t.spesa[0], 0)} € nel {anni[0]}.</p>
          <Colonne anni={anni} valori={t.spesa} nome={`${t.nome}, spesa pubblica per abitante`} formato={(n) => `${formato(n, 0)} €`} />
        </div>
        <dl>
          {indicatori.filter((x) => x.id !== "spesa").map((x) => (
            <div key={x.id}><dt>{x.nome}</dt><dd>{mostra(x.valori[regione], x)}</dd><small>Italia {mostra(x.italia, x)}{!x.saldo && x.valori[regione] !== null && `, ${posto(x)}° su 21`}</small></div>
          ))}
        </dl>
      </section>
    </div>
  );
}
