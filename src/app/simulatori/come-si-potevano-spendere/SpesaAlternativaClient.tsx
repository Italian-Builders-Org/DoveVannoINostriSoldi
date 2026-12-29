"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";

import type { Natura, SpesaAlternativaFonte, SpesaAlternativaRiferimento, SpesaAlternativaVoce } from "@/lib/simulatori/spesa-alternativa-contract";
import { calcolaEquivalenza, importoBreve, parseImportoEuro, type Equivalenza } from "@/lib/simulatori/spesa-alternativa-engine";

import { Pictogram } from "./pictogram";
import styles from "./spesa.module.css";

const euro = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const RAPIDI = [1_000_000, 10_000_000, 100_000_000, 1_000_000_000] as const;
const GRUPPI: Array<{ natura: Natura; titolo: string; testo: string }> = [
  { natura: "investimento", titolo: "Opere e mezzi", testo: "Si pagano una volta." },
  { natura: "ogni-anno", titolo: "Persone e aiuti", testo: "Si pagano ogni anno. Qui il costo è di un anno solo." },
];

type Riga = { voce: SpesaAlternativaVoce; risultato: Equivalenza };

function Scheda({ voce, risultato, fonti }: Riga & { fonti: Map<string, SpesaAlternativaFonte> }) {
  return (
    <li className={styles.card} data-voce={voce.id}>
      <span className={styles.picto}><Pictogram name={voce.icona} /></span>
      <p className={styles.result}>
        <strong>{risultato.numero}</strong> <span>{voceUnita(risultato)}</span>
      </p>
      {risultato.intervallo ? <p className={styles.range}>{risultato.intervallo}</p> : null}
      <details className={styles.how}>
        <summary>Costo usato: {euro.format(voce.costo)} €</summary>
        <p>{voce.come}</p>
        <p>{voce.attenzione}</p>
        <p>
          Dato {voce.anno}. {voce.fonti.length > 1 ? "Fonti" : "Fonte"}:{" "}
          {voce.fonti.map((id, index) => (
            <span key={id}>
              {index ? "; " : ""}
              <a href={fonti.get(id)?.url} target="_blank" rel="noreferrer">{fonti.get(id)?.titolo}</a>
            </span>
          ))}.
        </p>
      </details>
    </li>
  );
}

function voceUnita(risultato: Equivalenza): string {
  return / milion[ei]$| miliard[oi]$/u.test(risultato.numero) ? `di ${risultato.unita}` : risultato.unita;
}

export function SpesaAlternativaClient({ voci, riferimenti, fonti, iniziale }: {
  voci: SpesaAlternativaVoce[];
  riferimenti: SpesaAlternativaRiferimento[];
  fonti: SpesaAlternativaFonte[];
  iniziale: string;
}) {
  const id = useId();
  const [testo, setTesto] = useState(iniziale);
  const scelto = parseImportoEuro(testo);
  const fontiById = useMemo(() => new Map(fonti.map((fonte) => [fonte.id, fonte])), [fonti]);
  const righe = useMemo<Riga[]>(
    () => (scelto === null ? [] : voci.map((voce) => ({ voce, risultato: calcolaEquivalenza(scelto, voce) }))),
    [voci, scelto],
  );
  const parziali = righe.filter((riga) => riga.risultato.parte);
  const esempio = riferimenti.find((row) => Math.round(row.euro) === scelto);

  function choose(value: number) {
    setTesto(euro.format(value));
  }

  return (
    <div>
      <div className={styles.tool}>
        <div className={styles.field}>
          <label htmlFor={id}>Quanti euro?</label>
          <div className={styles.inputRow}>
            <input id={id} type="text" autoComplete="off" spellCheck={false} maxLength={40} value={testo} aria-invalid={scelto === null}
              aria-describedby={`${id}-hint`} onChange={(event) => setTesto(event.currentTarget.value)} />
            <span aria-hidden="true">€</span>
          </div>
          <p id={`${id}-hint`} className={styles.hint} role="status">
            {scelto === null ? "Scrivi una cifra, per esempio 1.000.000 oppure 10 milioni." : `Hai scelto ${importoBreve(scelto)}${importoBreve(scelto).endsWith("euro") ? "" : " di euro"}.`}
          </p>
        </div>
        <div className={styles.quick} role="group" aria-label="Cifre rapide">
          {RAPIDI.map((value) => (
            <button key={value} type="button" className={styles.chip} aria-pressed={scelto === value} onClick={() => choose(value)}>{importoBreve(value)}</button>
          ))}
        </div>
        <div className={styles.examples} role="group" aria-labelledby={`${id}-examples`}>
          <p id={`${id}-examples`}>Oppure scegli una spesa pubblica</p>
          <ul>
            {riferimenti.map((row) => (
              <li key={row.id}>
                <button type="button" className={styles.example} aria-pressed={scelto === Math.round(row.euro)} onClick={() => choose(row.euro)}>
                  <strong>{importoBreve(row.euro)}</strong>
                  <span>{row.titolo}, {row.anno}</span>
                </button>
              </li>
            ))}
          </ul>
          {esempio?.pagina ? <p className={styles.hint}><Link href={esempio.pagina} prefetch={false}>Da dove viene questa cifra</Link></p> : null}
        </div>
      </div>

      {scelto === null ? null : GRUPPI.map((gruppo) => {
        const intere = righe.filter((riga) => riga.voce.natura === gruppo.natura && !riga.risultato.parte);
        if (intere.length === 0) return null;
        return (
          <section key={gruppo.natura} className={styles.group} aria-labelledby={`${id}-${gruppo.natura}`}>
            <h2 id={`${id}-${gruppo.natura}`}>{gruppo.titolo}</h2>
            <p>{gruppo.testo}</p>
            <ul className={styles.cards}>
              {intere.map((riga) => <Scheda key={riga.voce.id} {...riga} fonti={fontiById} />)}
            </ul>
          </section>
        );
      })}
      {parziali.length > 0 ? (
        <section className={styles.group} aria-labelledby={`${id}-parziali`}>
          <h2 id={`${id}-parziali`}>Non basta per intero</h2>
          <ul className={styles.partial}>
            {parziali.map(({ voce, risultato }) => (
              <li key={voce.id} data-voce={voce.id}><strong>{risultato.numero}</strong> {risultato.unita} <span>({euro.format(voce.costo)} €)</span></li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
