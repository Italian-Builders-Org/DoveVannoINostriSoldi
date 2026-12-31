"use client";

import { useId, useMemo, useState } from "react";

import type { SimulatoriParametro } from "@/lib/simulatori/contract";
import { parametroMap, parametroNumeric } from "@/lib/simulatori/contract";
import {
  REGOLA_ABOLIZIONE,
  REGOLA_SCONTO_200,
  simulaSuperbollo,
  superbolloAuto,
} from "@/lib/simulatori/superbollo-engine";
import {
  buildInputFromParams,
  contoAbolizione,
  ipotesiAbolizione,
  SCENARIO_PRESETS,
  type IpotesiAbolizione,
  type NomeIpotesi,
  type ScenarioPresetId,
} from "@/lib/simulatori/superbollo-scenarios";

import styles from "../simulatori.module.css";

const ANNO_RIFERIMENTO = 2027;
const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const euro = (v: number) => `${integer.format(Math.round(v))} €`;

export function SuperbolloPerAuto() {
  const kwId = useId();
  const annoId = useId();
  const [kw, setKw] = useState(250);
  const [anno, setAnno] = useState(ANNO_RIFERIMENTO);
  const anni = Array.from({ length: 22 }, (_, i) => ANNO_RIFERIMENTO - i);
  const kwValido = Number.isFinite(kw) && kw >= 0 && kw <= 1500;
  const calcola = (regola?: typeof REGOLA_SCONTO_200) =>
    superbolloAuto({ kw, annoCostruzione: anno, annoPagamento: ANNO_RIFERIMENTO, regola });
  const regole = [
    { nome: "Con la regola ordinaria", valore: calcola() },
    { nome: "Con lo sconto in vigore nel 2027", valore: calcola(REGOLA_SCONTO_200) },
    { nome: "Con l'abolizione", valore: calcola(REGOLA_ABOLIZIONE) },
  ];
  return (
    <div className={styles.carTool}>
      <div className={styles.fieldRow}>
        <div className={styles.field}>
          <label htmlFor={kwId}>Potenza (kW)</label>
          <input
            id={kwId}
            type="number"
            inputMode="numeric"
            min={0}
            max={1500}
            value={Number.isFinite(kw) ? kw : ""}
            onChange={(e) => setKw(e.currentTarget.valueAsNumber)}
          />
        </div>
        <div className={styles.field}>
          <label htmlFor={annoId}>Anno di costruzione</label>
          <select id={annoId} value={anno} onChange={(e) => setAnno(Number(e.currentTarget.value))}>
            {anni.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
      </div>
      {kwValido ? (
        <>
          <p className={styles.choiceLabel}>Superbollo da pagare nel {ANNO_RIFERIMENTO}</p>
          <dl className={styles.carResults} aria-live="polite">
            {regole.map((r) => (
              <div key={r.nome}>
                <dt>{r.nome}</dt>
                <dd>{euro(r.valore)}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <p className={styles.note} role="status">Inserisci una potenza tra 0 e 1.500 kW.</p>
      )}
      <p className={styles.note}>
        Dopo 5 anni dalla costruzione si paga il 60%, dopo 10 il 30%, dopo 15 il 15%, dopo 20 niente. Il bollo regionale
        è a parte.
      </p>
    </div>
  );
}

type Misura = Extract<ScenarioPresetId, "sconto_185_200" | "abolizione">;

/**
 * Orizzonte per misura: lo sconto vale solo nel 2027 e la relazione tecnica lo conta su tre anni;
 * l'abolizione è permanente, quindi il conto è per anno.
 */
const ORIZZONTE: Record<Misura, number> = { sconto_185_200: 3, abolizione: 1 };

export function SiRipaga({ parametri }: { parametri: SimulatoriParametro[] }) {
  const misuraGroup = useId();
  const ivaId = useId();
  const map = useMemo(() => parametroMap(parametri), [parametri]);
  const n = (k: string) => parametroNumeric(map, k);
  const [misura, setMisura] = useState<Misura>("abolizione");
  const [iva, setIva] = useState(0);

  const preset = SCENARIO_PRESETS.find((s) => s.id === misura)!;
  const out = useMemo(
    () =>
      simulaSuperbollo(
        buildInputFromParams(
          parametri,
          { ...preset, override: { quota_iva_aggiuntiva: iva, orizzonte_anni: ORIZZONTE[misura], auto_estero_recuperate: 0 } },
          "previsione_2027",
        ),
      ),
    [parametri, preset, iva, misura],
  );

  const servono = out.pareggio.italia.stato;
  const oggi = misura === "abolizione" ? n("immatricolazioni_nuove_soggette") : n("immatricolazioni_nuove_banda_185_200");
  const fascia = misura === "abolizione" ? "sopra i 185 kW" : "tra 185 e 200 kW";
  const stimate = out.autoDaElasticita;
  const scala = Math.max(servono ?? 0, oggi, stimate);
  const barre = [
    { nome: "Auto in più necessarie", valore: servono, chiave: true },
    { nome: `Vendute oggi ${fascia}`, valore: oggi },
    { nome: "Auto in più stimate", valore: stimate },
  ];
  const costo = misura === "abolizione" ? `${one.format(out.costoStatoMln)} milioni l'anno` : `${one.format(out.costoStatoMln)} milioni`;

  return (
    <div className={styles.tool}>
      <span className={styles.choiceLabel} id={misuraGroup}>Misura</span>
      <div className={styles.segmented} role="group" aria-labelledby={misuraGroup}>
        <button type="button" aria-pressed={misura === "abolizione"} onClick={() => setMisura("abolizione")}>
          Abolizione
        </button>
        <button type="button" aria-pressed={misura === "sconto_185_200"} onClick={() => setMisura("sconto_185_200")}>
          Sconto 2027
        </button>
      </div>

      <div className={styles.control}>
        <label htmlFor={ivaId}>Quanta IVA delle auto in più è un incasso nuovo</label>
        <span id={`${ivaId}-hint`} className={styles.controlNote}>
          0% se chi compra avrebbe speso comunque quei soldi, 100% se è una spesa tutta nuova.
        </span>
        <span className={styles.controlValue} aria-hidden="true">{integer.format(iva * 100)}%</span>
        <input
          id={ivaId}
          className={styles.slider}
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={iva}
          aria-valuetext={`${integer.format(iva * 100)}%`}
          aria-describedby={`${ivaId}-hint`}
          onChange={(e) => setIva(Number(e.currentTarget.value))}
        />
        <span className={styles.sliderScale} aria-hidden="true">
          <span>0%</span>
          <span>100%</span>
        </span>
      </div>

      <div aria-live="polite">
        <p className={styles.verdict}>
          {servono === null ? (
            <>
              Costa allo Stato {costo} e <strong>nessun numero di auto in più lo ripaga</strong>: senza superbollo e senza IVA
              nuova, un&apos;auto in più non porta nulla allo Stato.
            </>
          ) : (
            <>
              Costa allo Stato {costo}. Per ripagarlo servirebbero{" "}
              <strong>{integer.format(Math.ceil(servono))} auto in più all&apos;anno</strong>
              {servono > oggi
                ? `, più di tutte quelle ${fascia} vendute oggi (${integer.format(oggi)}).`
                : `, su ${integer.format(oggi)} auto ${fascia} vendute oggi.`}
            </>
          )}
        </p>
        <figure className={styles.figure} aria-labelledby="ripaga-caption">
          <figcaption id="ripaga-caption">
            <strong>Auto all&apos;anno</strong>
            <span>auto nuove immatricolate in Italia</span>
          </figcaption>
          <div className={styles.bars}>
            {barre.map((b) => (
              <div className={styles.barRow} key={b.nome}>
                <span>{b.nome}</span>
                <strong>{b.valore === null ? "nessuna basta" : integer.format(b.chiave ? Math.ceil(b.valore) : Math.round(b.valore))}</strong>
                {b.valore !== null && (
                  <span className={styles.track} aria-hidden="true">
                    <span
                      className={b.chiave ? styles.trackCost : styles.trackMain}
                      style={{ width: `${(b.valore / scala) * 100}%` }}
                    />
                  </span>
                )}
              </div>
            ))}
          </div>
        </figure>
        <p className={styles.note}>
          Auto in più stimate: le vendite salgono{" "}
          {n("elasticita") === 1
            ? "della stessa percentuale"
            : `di ${one.format(n("elasticita"))} volte la percentuale`}{" "}
          che il superbollo risparmiato nei primi {integer.format(n("periodo_detenzione_anni"))} anni rappresenta sul prezzo
          dell&apos;auto.
          {misura === "sconto_185_200" &&
            " Lo sconto vale un anno solo: chi compra risparmia una volta, poi paga con le regole ordinarie."}
        </p>
      </div>
    </div>
  );
}

const NOMI_IPOTESI: { id: NomeIpotesi; etichetta: string }[] = [
  { id: "prudente", etichetta: "Prudente" },
  { id: "intermedia", etichetta: "Intermedia" },
  { id: "ottimista", etichetta: "Ottimista" },
];

const milioni = (v: number) => {
  const tondo = Math.round(v);
  return `${tondo > 0 ? "+" : tondo < 0 ? "−" : ""}${integer.format(Math.abs(tondo))} mln`;
};

export function ContoPerEnte({ parametri, autoUsateMax }: { parametri: SimulatoriParametro[]; autoUsateMax: number }) {
  const id = useId();
  const preset = useMemo(() => ipotesiAbolizione(parametri, autoUsateMax), [parametri, autoUsateMax]);
  const [ipotesi, setIpotesi] = useState<IpotesiAbolizione>(preset.ottimista);
  const conto = useMemo(() => contoAbolizione(parametri, ipotesi), [parametri, ipotesi]);
  const massimi = preset.ottimista;
  const attiva = (nome: NomeIpotesi) =>
    (Object.keys(massimi) as (keyof IpotesiAbolizione)[]).every((k) => preset[nome][k] === ipotesi[k]);

  const leve: { chiave: keyof IpotesiAbolizione; etichetta: string; nota: string; passo: number; formato: (v: number) => string }[] = [
    {
      chiave: "elasticita",
      etichetta: "Quanto salgono le vendite di auto nuove",
      nota: "Aumento in percentuale per ogni 1% di risparmio sul prezzo.",
      passo: 0.1,
      formato: (v) => `${one.format(v)}%`,
    },
    {
      chiave: "quotaIva",
      etichetta: "Quanta IVA è un incasso nuovo",
      nota: "0% se chi compra avrebbe speso comunque quei soldi.",
      passo: 0.05,
      formato: (v) => `${integer.format(v * 100)}%`,
    },
    {
      chiave: "autoEstero",
      etichetta: "Auto che tornano da targa estera",
      nota: "All'anno. Non esistono dati ufficiali.",
      passo: 100,
      formato: (v) => integer.format(v),
    },
    {
      chiave: "autoUsate",
      etichetta: "Auto usate non più vendute all'estero",
      nota: "All'anno. Restano in Italia e cambiano proprietario.",
      passo: 100,
      formato: (v) => integer.format(v),
    },
  ];
  const righe = [
    { nome: "Stato", voce: "superbollo perso, IVA nuova", valore: conto.statoMln },
    { nome: "Regioni", voce: "bollo", valore: conto.regioniMln },
    { nome: "Province", voce: "imposta di trascrizione", valore: conto.provinceMln },
  ];
  const scala = Math.max(...righe.map((r) => Math.abs(r.valore)), 1);

  return (
    <div className={styles.tool}>
      <span className={styles.choiceLabel} id={`${id}-ipotesi`}>Ipotesi</span>
      <div className={`${styles.segmented} ${styles.segmentedThree}`} role="group" aria-labelledby={`${id}-ipotesi`}>
        {NOMI_IPOTESI.map((n) => (
          <button key={n.id} type="button" aria-pressed={attiva(n.id)} onClick={() => setIpotesi(preset[n.id])}>
            {n.etichetta}
          </button>
        ))}
      </div>

      <div aria-live="polite">
        <p className={styles.verdict}>
          In {integer.format(conto.anni)} anni i conti pubblici {conto.totaleMln < 0 ? "perdono" : "guadagnano"}{" "}
          <strong>{integer.format(Math.abs(Math.round(conto.totaleMln)))} milioni</strong>.
        </p>
        <figure className={styles.figure} aria-labelledby={`${id}-caption`}>
          <figcaption id={`${id}-caption`}>
            <strong>Chi perde e chi guadagna</strong>
            <span>milioni di euro, totale di {integer.format(conto.anni)} anni, valori arrotondati</span>
          </figcaption>
          <div className={styles.bars}>
            {righe.map((r) => (
              <div className={styles.barRow} key={r.nome}>
                <span>{r.nome}: {r.voce}</span>
                <strong>{milioni(r.valore)}</strong>
                <span className={styles.track} aria-hidden="true">
                  <span
                    className={r.valore < 0 ? styles.trackCost : styles.trackMain}
                    style={{ width: `${(Math.abs(r.valore) / scala) * 100}%` }}
                  />
                </span>
              </div>
            ))}
          </div>
        </figure>
      </div>

      <details className={styles.details}>
        <summary>Cambia le ipotesi</summary>
        <div className={styles.controls}>
          {leve.map((l) => (
            <div className={styles.control} key={l.chiave}>
              <label htmlFor={`${id}-${l.chiave}`}>{l.etichetta}</label>
              <span id={`${id}-${l.chiave}-nota`} className={styles.controlNote}>{l.nota}</span>
              <span className={styles.controlValue} aria-hidden="true">{l.formato(ipotesi[l.chiave])}</span>
              <input
                id={`${id}-${l.chiave}`}
                className={styles.slider}
                type="range"
                min={0}
                max={massimi[l.chiave]}
                step={l.passo}
                value={ipotesi[l.chiave]}
                aria-valuetext={l.formato(ipotesi[l.chiave])}
                aria-describedby={`${id}-${l.chiave}-nota`}
                onChange={(e) => setIpotesi({ ...ipotesi, [l.chiave]: Number(e.currentTarget.value) })}
              />
              <span className={styles.sliderScale} aria-hidden="true">
                <span>{l.formato(0)}</span>
                <span>{l.formato(massimi[l.chiave])}</span>
              </span>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}
