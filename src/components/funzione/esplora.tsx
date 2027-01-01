"use client";

import { useState, useSyncExternalStore } from "react";

import { Colonne } from "@/components/dossier/colonne";
import dossier from "@/components/dossier/dossier.module.css";
import { importo, uno } from "@/components/dossier/formato";
import { Sezione } from "@/components/dossier/parti";
import type { Funzione } from "@/lib/funzione-spesa";

import styles from "./funzione.module.css";

const DUE = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const variazione = (ora: number, prima: number) => `${ora >= prima ? "+" : "−"}${uno(Math.abs((100 * ora) / prima - 100))}%`;
const ascolta = (avvisa: () => void) => { window.addEventListener("popstate", avvisa); return () => window.removeEventListener("popstate", avvisa); };

/** Years, items and European comparison share one chosen year, also readable from ?anno= in the address. */
export function EsploraFunzione({ dati, inBreve, nota }: Readonly<{ dati: Funzione; inBreve: string; nota?: string }>) {
  const cerca = useSyncExternalStore(ascolta, () => window.location.search, () => "");
  const [scelto, setScelto] = useState<number | null>(null);
  const daIndirizzo = dati.anni.indexOf(Number(new URLSearchParams(cerca).get("anno")));
  const i = scelto ?? (daIndirizzo < 0 ? dati.anni.length - 1 : daIndirizzo);
  const anno = dati.anni[i];
  const scegli = (k: number) => {
    setScelto(k);
    const url = new URL(window.location.href);
    url.searchParams.set("anno", String(dati.anni[k]));
    window.history.replaceState(null, "", url);
  };
  const massimo = Math.max(...dati.spesa);
  const paesi = [...dati.europa].sort((a, b) => b.pil[i] - a.pil[i] || a.nome.localeCompare(b.nome, "it"));
  const media = dati.europa.find((p) => p.id === "EU27_2020")!;
  const scala = paesi[0].pil[i];
  return (
    <div data-funzione>
      <Sezione id="anni" titolo={`Dal ${dati.anni[0]} al ${dati.anni.at(-1)}`}>
        <div className={styles.anni} role="group" aria-label="Scegli l'anno">
          {dati.anni.map((y, k) => (
            <button key={y} type="button" aria-pressed={k === i} aria-label={`${y}: ${importo(dati.spesa[k])}, ${uno(dati.pil[k] / 100)}% del PIL`} onClick={() => scegli(k)}>
              <span><small>{uno(dati.spesa[k] / 1e11)}</small><b style={{ height: `${(82 * dati.spesa[k]) / massimo}%` }} /></span><em>{y}</em>
            </button>
          ))}
        </div>
        <p className={dossier.nota}>Miliardi di euro, senza correzione per l&apos;aumento dei prezzi. Scegli un anno: cambiano anche le voci e il confronto europeo.</p>
        <dl className={styles.riquadri} aria-live="polite">
          <div><dt>Spesa nel {anno}</dt><dd>{importo(dati.spesa[i])}</dd></div>
          <div><dt>In rapporto al PIL</dt><dd>{uno(dati.pil[i] / 100)}%</dd></div>
          <div><dt>Su 100 euro di spesa pubblica</dt><dd>{DUE.format((100 * dati.spesa[i]) / dati.totale[i])} €</dd></div>
          <div><dt>{i ? `Rispetto al ${dati.anni[0]}` : "Primo anno della serie"}</dt><dd>{i ? variazione(dati.spesa[i], dati.spesa[0]) : dati.anni[0]}</dd></div>
        </dl>
      </Sezione>

      <Sezione id="voci" titolo={`Per che cosa si spende, ${anno}`}>
        <ol className={styles.voci}>
          {dati.voci.map((v) => (
            <li key={v.id} data-voce={v.id}>
              <div><h3>{v.nome}</h3><p>{v.spiega}</p></div>
              <div><strong>{v.valori[i] ? importo(v.valori[i]) : "0 €"}</strong><small>{uno((100 * v.valori[i]) / dati.spesa[i])}% del totale</small>
                <i aria-hidden="true"><b style={{ width: `${(100 * v.valori[i]) / dati.spesa[i]}%` }} /></i></div>
              <Colonne anni={dati.anni} valori={v.valori} nome={v.nome} scelto={anno} />
            </li>
          ))}
        </ol>
        <p className={dossier.nota}>Ogni grafico annuale ha la propria scala.{nota ? ` ${nota}` : ""}{dati.zero.length ? ` Per l'Italia è zero in tutti gli anni la voce "${dati.zero.join('", "')}".` : ""}</p>
      </Sezione>

      <Sezione id="europa" titolo="L'Italia e gli altri paesi">
        <p data-confronto>Nel {anno} l&apos;Italia ha speso per {inBreve} il {uno(dati.pil[i] / 100)}% del PIL. La media dell&apos;Unione europea è il {uno(media.pil[i] / 100)}%.</p>
        <ol className={styles.paesi}>
          {paesi.map((p) => <li key={p.id} data-paese={p.id}><span>{p.nome}</span><i aria-hidden="true"><b style={{ width: `${(100 * p.pil[i]) / scala}%` }} /></i><strong>{uno(p.pil[i] / 100)}%</strong></li>)}
        </ol>
      </Sezione>
    </div>
  );
}
