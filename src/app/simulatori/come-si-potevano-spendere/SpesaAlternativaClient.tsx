"use client";

import { useId, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";

import type { SpesaAlternativaFonte, SpesaAlternativaRiferimento, SpesaAlternativaVoce, NaturaSpesa } from "@/lib/simulatori/spesa-alternativa-contract";
import { calcolaEquivalenza, parseImportoEuro } from "@/lib/simulatori/spesa-alternativa-engine";

import styles from "../simulatori.module.css";

const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const euro = (value: number) => `${integer.format(Math.round(value))} €`;

const RAPIDI = [
  { label: "1 mln", value: 1_000_000 },
  { label: "10 mln", value: 10_000_000 },
  { label: "50 mln", value: 50_000_000 },
  { label: "100 mln", value: 100_000_000 },
  { label: "500 mln", value: 500_000_000 },
  { label: "1 mld", value: 1_000_000_000 },
] as const;

function naturaLabel(value: NaturaSpesa): string {
  return value === "capitale" ? "Conto capitale (una tantum)" : "Spesa corrente (annua)";
}

export function SpesaAlternativaClient({
  voci,
  riferimenti,
  fonti,
  nota,
}: {
  voci: SpesaAlternativaVoce[];
  riferimenti: SpesaAlternativaRiferimento[];
  fonti: SpesaAlternativaFonte[];
  nota: string;
}) {
  const params = useSearchParams();
  const initial = parseImportoEuro(params.get("importo") ?? "") ?? 10_000_000;
  const inputId = useId();
  const [importoTesto, setImportoTesto] = useState(String(initial));
  const [natura, setNatura] = useState<"tutte" | NaturaSpesa>("tutte");
  const [categoria, setCategoria] = useState("");
  const importo = parseImportoEuro(importoTesto);
  const fontiById = useMemo(() => new Map(fonti.map((f) => [f.id, f])), [fonti]);
  const categorie = useMemo(() => [...new Set(voci.map((v) => v.categoria))].sort((a, b) => a.localeCompare(b, "it")), [voci]);

  const filtrate = useMemo(
    () =>
      voci.filter(
        (voce) => (natura === "tutte" || voce.naturaSpesa === natura) && (!categoria || voce.categoria === categoria),
      ),
    [voci, natura, categoria],
  );

  const risultati = useMemo(() => {
    if (importo === null || importo <= 0) return [];
    return filtrate.map((voce) => ({ voce, calc: calcolaEquivalenza(importo, voce) }));
  }, [filtrate, importo]);

  return (
    <div className={styles.carTool}>
      <div className={styles.callout}>
        <p>{nota}</p>
        <p>
          Le equivalenze sono <strong>ordini di grandezza</strong> per rendere concreto un importo pubblico. Non implicano che la spesa
          originale fosse sbagliata. Distinguiamo tra investimento <strong>una tantum</strong> e spesa <strong>corrente per un anno</strong>.
        </p>
      </div>
      <ImportoField id={inputId} importoTesto={importoTesto} setImportoTesto={setImportoTesto} />
      <div className={styles.chipRow}>
        {RAPIDI.map((item) => (
          <button key={item.value} type="button" className="btn btn-secondary" onClick={() => setImportoTesto(String(item.value))}>
            {item.label}
          </button>
        ))}
      </div>
      <fieldset className={styles.fieldset}>
        <legend>Importi di riferimento ufficiali</legend>
        <div className={styles.chipRow}>
          {riferimenti.map((rif) => (
            <button key={rif.id} type="button" className="btn btn-secondary" onClick={() => setImportoTesto(String(rif.importoEuro))} title={rif.descrizione}>
              {rif.titolo}: {euro(rif.importoEuro)}
            </button>
          ))}
        </div>
      </fieldset>
      <div className={styles.fieldRow}>
        <div className={styles.field}>
          <label htmlFor={`${inputId}-natura`}>Natura della spesa</label>
          <select id={`${inputId}-natura`} value={natura} onChange={(e) => setNatura(e.currentTarget.value as typeof natura)}>
            <option value="tutte">Tutte</option>
            <option value="capitale">Conto capitale (una tantum)</option>
            <option value="corrente_annua">Spesa corrente (annua)</option>
          </select>
        </div>
        <div className={styles.field}>
          <label htmlFor={`${inputId}-cat`}>Categoria</label>
          <select id={`${inputId}-cat`} value={categoria} onChange={(e) => setCategoria(e.currentTarget.value)}>
            <option value="">Tutte</option>
            {categorie.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>
      </div>
      {importo === null || importo <= 0 ? (
        <p className={styles.note} role="status">Inserisci un importo in euro maggiore di zero.</p>
      ) : (
        <ul className={styles.equivList}>
          {risultati.map(({ voce, calc }) => {
            const fonte = fontiById.get(voce.fonteId);
            return (
              <li key={voce.id} className={styles.equivCard}>
                <h3>{voce.titolo}</h3>
                <p className={styles.equivHeadline}>
                  {calc.testoCentrale}
                  {calc.testoIntervallo ? `, ${calc.testoIntervallo}` : ""}
                </p>
                <dl className={styles.equivMeta}>
                  <div>
                    <dt>Costo unitario</dt>
                    <dd>{euro(voce.costoUnitarioEuro)}</dd>
                  </div>
                  <div>
                    <dt>Natura</dt>
                    <dd>{naturaLabel(voce.naturaSpesa)}</dd>
                  </div>
                  <div>
                    <dt>Anno riferimento</dt>
                    <dd>{voce.annoRiferimento}</dd>
                  </div>
                </dl>
                <p className={styles.note}>{voce.metodo}</p>
                <p className={styles.note}>{voce.avvertenza}</p>
                {fonte ? (
                  <p>
                    <a href={fonte.url} target="_blank" rel="noreferrer">{fonte.titolo}</a>
                    {fonte.editore ? ` · ${fonte.editore}` : ""}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function ImportoField({
  id,
  importoTesto,
  setImportoTesto,
}: {
  id: string;
  importoTesto: string;
  setImportoTesto: (value: string) => void;
}) {
  return (
    <div className={styles.field}>
      <label htmlFor={id}>Importo da confrontare (euro)</label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={importoTesto}
        onChange={(e) => setImportoTesto(e.currentTarget.value)}
        aria-describedby={`${id}-hint`}
      />
      <p id={`${id}-hint`} className={styles.note}>
        Puoi usare anche il parametro URL <code>?importo=10000000</code>.
      </p>
    </div>
  );
}