"use client";

import { useMemo, useState } from "react";

import {
  formatIndicatoreValore,
  type AppaltiConcorrenzaIndicatore,
  type FasciaImportoRiga,
  type FasciaImportoSezione,
  type NaturaContrattoFascia,
  type PeriodoFasciaImporto,
} from "@/lib/appalti-concorrenza";
import { integer } from "@/lib/format";

import base from "../appalti.module.css";
import styles from "./concorrenza.module.css";

const NATURE_FILTRO: NaturaContrattoFascia[] = ["Tutti", "Lavori", "Servizi", "Forniture"];

function cell(row: AppaltiConcorrenzaIndicatore | null | undefined): string {
  if (!row) return "n.d.";
  return formatIndicatoreValore(row);
}

type MetricaFascia = keyof Omit<FasciaImportoRiga, "fascia">;

function BarRow({
  label,
  value,
  note,
  share,
}: {
  label: string;
  value: string;
  note?: string;
  share: number;
}) {
  const width = Math.max(0, Math.min(100, share));
  return (
    <li>
      <div className={base.barMeta}>
        <span>{label}</span>
        <strong>
          {value}
          {note ? <small> · {note}</small> : null}
        </strong>
      </div>
      <div className={base.barTrack} aria-hidden="true">
        <i style={{ width: `${width}%` }} />
      </div>
    </li>
  );
}

function confrontoBarre(fasce: FasciaImportoRiga[], campo: MetricaFascia, formato: (r: FasciaImportoRiga) => string) {
  const valori = fasce.map((f) => f[campo]?.valore ?? 0);
  const max = Math.max(...valori, 1);
  return fasce.map((f, i) => ({
    fascia: f.fascia,
    value: formato(f),
    share: (valori[i] / max) * 100,
  }));
}

export function FasceImportoPanel({
  sezioni,
  sintesi2025,
  sintesi2026Q1,
}: {
  sezioni: FasciaImportoSezione[];
  sintesi2025: string | null;
  sintesi2026Q1: string | null;
}) {
  const [natura, setNatura] = useState<NaturaContrattoFascia>("Tutti");
  const [periodo, setPeriodo] = useState<PeriodoFasciaImporto>("2025");

  const attiva = useMemo(
    () => sezioni.find((s) => s.natura === natura && s.periodo === periodo) ?? null,
    [sezioni, natura, periodo],
  );

  const sintesi = periodo === "2025" ? sintesi2025 : sintesi2026Q1;
  const fasce = attiva?.fasce ?? [];
  const totProcedure = fasce.reduce((acc, r) => acc + (r.procedureNelPerimetro?.valore ?? 0), 0);

  const barreUnPart = confrontoBarre(fasce, "quotaUnSoloPartecipante", (f) => cell(f.quotaUnSoloPartecipante));
  const barreOfferta = confrontoBarre(fasce, "quotaOffertaSingola", (f) => cell(f.quotaOffertaSingola));

  return (
    <section className={`panel ${base.subsetPanel}`} aria-labelledby="fasce-importo-title">
      <div className={base.sectionHeading}>
        <div>
          <h2 id="fasce-importo-title" className="panel-title">
            Concorrenza per fascia di importo
          </h2>
          <p>
            Stesso perimetro del rapporto ANAC (procedure da 40.000 euro in su, esclusi gli affidamenti diretti),
            ricostruito sui dati aperti BDNCP e confrontato per fasce di importo a base d&apos;asta.
          </p>
        </div>
        <span className="tag tag-neutral">ANAC BDNCP · open data</span>
      </div>

      <div className={styles.fasceControls}>
        <div className="segmented" role="tablist" aria-label="Tipo di contratto">
          {NATURE_FILTRO.map((n) => (
            <button
              key={n}
              type="button"
              role="tab"
              aria-selected={natura === n}
              onClick={() => setNatura(n)}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="segmented" role="group" aria-label="Periodo di riferimento">
          <button
            type="button"
            aria-pressed={periodo === "2025"}
            onClick={() => setPeriodo("2025")}
          >
            2025
          </button>
          <button
            type="button"
            aria-pressed={periodo === "2026-Q1"}
            onClick={() => setPeriodo("2026-Q1")}
          >
            Gen-apr 2026
          </button>
        </div>
      </div>

      {periodo === "2026-Q1" ? (
        <p className={base.note}>
          Subappalti e varianti sono calcolati solo sul 2025: molti contratti sono ancora in esecuzione e le quote possono
          crescere.
        </p>
      ) : null}

      {!attiva?.haDati ? (
        <p className={base.note}>Dati per fascia di importo non ancora disponibili per questa combinazione.</p>
      ) : (
        <>
          <p className={base.note}>
            {integer(Math.round(totProcedure))} procedure nel perimetro, somma delle cinque fasce (
            {natura === "Tutti" ? "tutte le nature" : natura.toLowerCase()}).
          </p>

          <h3 className={styles.subTitle}>% procedure con un solo partecipante</h3>
          <ol className={base.barList} aria-label="Quota un solo partecipante per fascia di importo">
            {barreUnPart.map(({ fascia, value, share }) => (
              <BarRow key={fascia} label={fascia} value={value} share={share} />
            ))}
          </ol>

          <h3 className={styles.subTitle}>% gare aggiudicate con un&apos;unica offerta</h3>
          <ol className={base.barList} aria-label="Quota offerta singola per fascia di importo">
            {barreOfferta.map(({ fascia, value, share }) => (
              <BarRow key={`off-${fascia}`} label={fascia} value={value} share={share} />
            ))}
          </ol>

          <details className={base.detailTable} open>
            <summary>Tabella completa per fascia</summary>
            <div className="table-scroll" role="region" aria-label="Indicatori per fascia di importo" tabIndex={0}>
              <p className={base.tableHint}>Scorri la tabella verso destra →</p>
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Fascia importo</th>
                    <th scope="col" className="num">Gare (CIG)</th>
                    <th scope="col" className="num">Valore base d&apos;asta</th>
                    <th scope="col" className="num">% un solo partecipante</th>
                    <th scope="col" className="num">Partecipanti (med. / media)</th>
                    <th scope="col" className="num">% offerta singola</th>
                    <th scope="col" className="num">Ribasso mediano</th>
                    <th scope="col" className="num">% con subappalto</th>
                    <th scope="col" className="num">Subappalti (media)</th>
                    <th scope="col" className="num">% con variante</th>
                    <th scope="col" className="num">Varianti (media)</th>
                  </tr>
                </thead>
                <tbody>
                  {fasce.map((r) => (
                    <tr key={r.fascia}>
                      <th scope="row">{r.fascia}</th>
                      <td className="num">{cell(r.procedureNelPerimetro)}</td>
                      <td className="num">{cell(r.valoreBaseAsta)}</td>
                      <td className="num">{cell(r.quotaUnSoloPartecipante)}</td>
                      <td className="num">
                        {cell(r.partecipantiMediana)} / {cell(r.partecipantiMedia)}
                      </td>
                      <td className="num">{cell(r.quotaOffertaSingola)}</td>
                      <td className="num">{cell(r.ribassoMediano)}</td>
                      <td className="num">
                        {periodo === "2025" ? cell(r.quotaContrattiConSubappalto) : "n.d."}
                      </td>
                      <td className="num">{periodo === "2025" ? cell(r.subappaltiPerContratto) : "n.d."}</td>
                      <td className="num">
                        {periodo === "2025" ? cell(r.quotaContrattiConVariante) : "n.d."}
                      </td>
                      <td className="num">{periodo === "2025" ? cell(r.variantiPerContratto) : "n.d."}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}

      {sintesi && natura === "Tutti" ? (
        <p className={`${base.note} ${styles.fasceTakeaway}`}>
          <strong>Cosa emerge.</strong> {sintesi}
        </p>
      ) : null}

      <details className={base.methodDetails}>
        <summary>Metodo e limiti</summary>
        <ul className={styles.caveats}>
          <li>
            <strong>Perimetro.</strong> Procedure pubblicate da 40.000 euro in su, esclusi affidamenti diretti,
            adesioni ad accordi quadro o convenzioni senza confronto competitivo, servizi finanziari e assicurativi
            (CPV 66*), concorsi, contraente generale e CIG cancellati. Stesso filtro usato per i totali riconciliati
            con gli open data ANAC.
          </li>
          <li>
            <strong>Soglie UE.</strong> La fascia &quot;&gt;= 5 mln&quot; si avvicina alla soglia europea per i lavori
            (circa 5,54 milioni di euro); per servizi e forniture le soglie sono più basse (tra circa 143 mila e 221
            mila euro a seconda del settore).
          </li>
          <li>
            <strong>Subappalti e varianti (solo 2025).</strong> I contratti pubblicati nel 2025 sono spesso ancora in
            esecuzione: le quote con subappalto o variante possono aumentare. Nei dati aperti non c&apos;è il valore
            subappaltato né l&apos;incremento di costo o di tempo dovuto alle varianti.
          </li>
          <li>
            <strong>Partecipanti.</strong> Gli operatori sono contati per codice fiscale nei dataset Partecipanti; i
            totali sono vicini al rapporto ANAC ma non identici.
          </li>
        </ul>
      </details>
    </section>
  );
}