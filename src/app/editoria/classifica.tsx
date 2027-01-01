"use client";

import { useMemo, useState } from "react";

import { importo, pct, semplice } from "@/components/dossier/formato";
import { presenti, totale, type Categoria, type Gruppo, type Voce } from "@/lib/editoria-beneficiari";

import shared from "@/components/editoria.module.css";
import styles from "./editoria.module.css";

export type Elenco = Readonly<{
  id: Gruppo;
  nome: string;
  colonne: readonly string[];
  iniziale: number;
  categorie: readonly Categoria[];
  voci: readonly Voce[];
}>;

const PAGINA = 20;
const TESTA = 10;

function Variazione({ ora, prima }: Readonly<{ ora: number; prima: number | null }>) {
  if (prima === null) return <em className={shared.chip}>nuovo</em>;
  const delta = ora - prima;
  if (Math.abs(delta) < 100_000) return <em className={shared.chip}>stabile</em>;
  return <em className={shared.chip} data-segno={delta > 0 ? "su" : "giu"}>{delta > 0 ? "▲" : "▼"} {importo(Math.abs(delta))}</em>;
}

export function Classifica({ elenchi }: Readonly<{ elenchi: readonly Elenco[] }>) {
  const [gruppo, setGruppo] = useState(elenchi[0].id);
  const elenco = elenchi.find((e) => e.id === gruppo)!;
  const [colonna, setColonna] = useState(elenco.iniziale);
  const [categoria, setCategoria] = useState("");
  const [testo, setTesto] = useState("");
  const [tutte, setTutte] = useState(false);

  const anticipo = gruppo === "testate" && colonna === elenco.colonne.length - 1;
  const nellaCategoria = useMemo(() => presenti(elenco.voci.filter((v) => !categoria || v.categoria === categoria), colonna), [elenco, categoria, colonna]);
  const cercate = useMemo(() => {
    const query = semplice(testo.trim());
    return nellaCategoria.map((voce, i) => ({ voce, posto: i + 1 })).filter(({ voce }) => !query || semplice(`${voce.nome} ${voce.societa}`).includes(query));
  }, [nellaCategoria, testo]);

  const somma = totale(nellaCategoria, colonna);
  const testa = totale(nellaCategoria.slice(0, TESTA), colonna);
  const massimo = nellaCategoria[0]?.valori[colonna] ?? 1;
  const nomi = new Map(elenco.categorie.map((c) => [c.id, c.nome]));
  const visibili = tutte || testo ? cercate : cercate.slice(0, PAGINA);
  const confrontabile = colonna > 0 && !anticipo;

  function cambia(id: Gruppo) {
    const next = elenchi.find((e) => e.id === id)!;
    setGruppo(id);
    setColonna(next.iniziale);
    setCategoria("");
    setTesto("");
    setTutte(false);
  }

  return (
    <>
      <div className={styles.comandi}>
        <div className={styles.segmenti} role="group" aria-label="Elenco">
          {elenchi.map((e) => <button key={e.id} type="button" aria-pressed={e.id === gruppo} onClick={() => cambia(e.id)}>{e.nome}</button>)}
        </div>
        {elenco.colonne.length > 1 && (
          <div className={styles.segmenti} role="group" aria-label="Anno">
            {elenco.colonne.map((label, i) => <button key={label} type="button" aria-pressed={i === colonna} onClick={() => setColonna(i)}>{label}</button>)}
          </div>
        )}
        <input type="search" value={testo} onChange={(event) => setTesto(event.target.value)} placeholder="Cerca" aria-label="Cerca beneficiario" />
      </div>
      <div className={styles.chips} role="group" aria-label="Categoria">
        {[{ id: "", nome: "Tutte" }, ...elenco.categorie].map((c) => <button key={c.id} type="button" aria-pressed={c.id === categoria} onClick={() => { setCategoria(c.id); setTutte(false); }}>{c.nome}</button>)}
      </div>

      <dl className={styles.riepilogo} aria-live="polite">
        <div><dt>{anticipo ? "Anticipi" : "Totale"}</dt><dd>{importo(somma)}</dd></div>
        <div><dt>Beneficiari</dt><dd>{nellaCategoria.length.toLocaleString("it-IT")}</dd></div>
        {nellaCategoria.length > TESTA && (
          <div className={styles.quota}>
            <dt>Primi {TESTA}</dt>
            <dd>{pct(testa, somma)}</dd>
            <i aria-hidden="true"><b style={{ width: `${(100 * testa) / (somma || 1)}%` }} /></i>
          </div>
        )}
      </dl>

      <ol className={styles.classifica}>
        {visibili.map(({ voce, posto }) => (
          <li key={`${voce.categoria}-${voce.nome}-${voce.societa}-${posto}`}>
            <span className={styles.posto}>{posto}</span>
            <span className={styles.chi}>
              <strong translate="no">{voce.nome}</strong>
              <small><span translate="no">{voce.societa}</span>{!categoria && <> · <span>{nomi.get(voce.categoria)}</span></>}</small>
            </span>
            <span className={styles.quanto}>
              <strong>{importo(voce.valori[colonna]!)}</strong>
              {confrontabile && <Variazione ora={voce.valori[colonna]!} prima={voce.valori[colonna - 1]} />}
            </span>
            <i aria-hidden="true"><b style={{ width: `${(100 * voce.valori[colonna]!) / massimo}%` }} /></i>
          </li>
        ))}
      </ol>
      {cercate.length === 0 && <p className={styles.vuoto}>Nessun risultato</p>}
      {!testo && cercate.length > PAGINA && (
        <button type="button" className={styles.altro} onClick={() => setTutte(!tutte)}>{tutte ? "Mostra meno" : `Mostra tutti (${cercate.length.toLocaleString("it-IT")})`}</button>
      )}
    </>
  );
}
