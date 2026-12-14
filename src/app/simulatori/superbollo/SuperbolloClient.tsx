"use client";

import { useId, useMemo, useState, type PointerEvent as ReactPointerEvent } from "react";

import type { SimulatoriParametro } from "@/lib/simulatori/contract";
import { parametroMap } from "@/lib/simulatori/contract";
import {
  REGOLA_ABOLIZIONE,
  REGOLA_SCONTO_200,
  simulaSuperbollo,
  superbolloAuto,
  type GettitoPerEnte,
} from "@/lib/simulatori/superbollo-engine";
import {
  BASI_COSTO_ABOLIZIONE,
  buildInputFromParams,
  curvaSaldo,
  type PuntoCurva,
  cosaCambia,
  SCENARIO_PRESETS,
  type BaseCostoAbolizione,
  type ScenarioPresetId,
} from "@/lib/simulatori/superbollo-scenarios";

import styles from "../simulatori.module.css";

export type FonteBreve = { titolo: string; url: string };

type Props = {
  parametri: SimulatoriParametro[];
  fonti: Record<string, FonteBreve>;
};

const ANNO_RIFERIMENTO = 2027;
const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const euro = (v: number) => `${integer.format(Math.round(v))} €`;
const two = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const decimal = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1, useGrouping: "always" });
// Below 10 million one decimal hides real amounts (0,03 mln of regional tax would read 0,0).
const mln = (v: number) => `${Math.abs(v) < 10 ? two.format(v) : one.format(v)} mln`;
const signedMln = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${one.format(Math.abs(v))} mln`;
const auto = (v: number | null) => (v === null ? "mai" : integer.format(Math.ceil(v)));

/** Which parameter each control drives, per scenario: no hardcoded number lives in the UI. */
function controlliPer(id: ScenarioPresetId): string[] {
  switch (id) {
    case "sconto_185_200":
      return ["elasticita", "quota_iva_aggiuntiva", "auto_estero_recuperate", "kw_auto_tipo_banda", "prezzo_banda_185_200", "orizzonte_anni"];
    case "abolizione_recupero_estero":
      return ["auto_estero_esempio", "kw_esempio_estero", "prezzo_esempio_estero", "orizzonte_anni"];
    default:
      return ["elasticita", "quota_iva_aggiuntiva", "auto_estero_recuperate", "kw_auto_tipo", "prezzo_tassate_proxy", "orizzonte_anni"];
  }
}

function formatValore(p: SimulatoriParametro, v: number): string {
  if (p.unita === "frazione") return `${integer.format(v * 100)}%`;
  if (p.unita === "euro") return euro(v);
  if (p.unita === "coefficiente") return one.format(v);
  if (p.unita === "anni") return `${integer.format(v)} ${v === 1 ? "anno" : "anni"}`;
  return `${decimal.format(v)}${p.unita && p.unita !== "auto/anno" ? ` ${p.unita}` : ""}`;
}

function Control({
  p,
  value,
  onChange,
  fonte,
}: {
  p: SimulatoriParametro;
  value: number;
  onChange: (v: number) => void;
  fonte?: FonteBreve;
}) {
  const id = useId();
  const noteId = `${id}-nota`;
  const min = p.valoreMin ?? 0;
  const max = p.valoreMax ?? value;
  return (
    <div className={styles.control}>
      <label htmlFor={id}>
        {p.etichetta}
        {p.natura === "ipotesi" && <span className={styles.tag}>ipotesi</span>}
      </label>
      <span className={styles.controlValue} aria-hidden="true">{formatValore(p, value)}</span>
      <input
        id={id}
        className={styles.slider}
        type="range"
        min={min}
        max={max}
        step={p.passo ?? 1}
        value={value}
        aria-valuetext={formatValore(p, value)}
        aria-describedby={p.nota ? noteId : undefined}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
      />
      <span className={styles.sliderScale} aria-hidden="true">
        <span>{formatValore(p, min)}</span>
        <span>{formatValore(p, max)}</span>
      </span>
      {p.nota && (
        <span id={noteId} className={styles.controlNote}>
          {p.nota}
          {fonte && (
            <>
              {" "}
              <a href={fonte.url} target="_blank" rel="noreferrer">Fonte</a>
            </>
          )}
        </span>
      )}
    </div>
  );
}

function SuperbolloPerAuto() {
  const kwId = useId();
  const annoId = useId();
  const [kw, setKw] = useState(250);
  const [anno, setAnno] = useState(ANNO_RIFERIMENTO);
  const anni = Array.from({ length: 22 }, (_, i) => ANNO_RIFERIMENTO - i);
  const kwValido = Number.isFinite(kw) && kw >= 0 && kw <= 1500;
  const regole = [
    { nome: "Regola attuale", valore: superbolloAuto({ kw, annoCostruzione: anno, annoPagamento: ANNO_RIFERIMENTO }) },
    {
      nome: "Con lo sconto 2027 (soglia a 200 kW)",
      valore: superbolloAuto({ kw, annoCostruzione: anno, annoPagamento: ANNO_RIFERIMENTO, regola: REGOLA_SCONTO_200 }),
    },
    {
      nome: "Con l'abolizione",
      valore: superbolloAuto({ kw, annoCostruzione: anno, annoPagamento: ANNO_RIFERIMENTO, regola: REGOLA_ABOLIZIONE }),
    },
  ];
  return (
    <div className={styles.tool}>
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
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Superbollo dovuto nel 2027" tabIndex={0} aria-live="polite">
          <table className={styles.table}>
            <caption>Superbollo dovuto nel {ANNO_RIFERIMENTO}</caption>
            <tbody>
              {regole.map((r) => (
                <tr key={r.nome}>
                  <th scope="row">{r.nome}</th>
                  <td className={styles.num}>{euro(r.valore)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={styles.note} role="status">Inserisci una potenza tra 0 e 1.500 kW.</p>
      )}
      <p className={styles.note}>
        Dopo 5 anni dalla costruzione si paga il 60%, dopo 10 il 30%, dopo 15 il 15% e dopo 20 anni non si paga più. Il bollo regionale
        è a parte.
      </p>
    </div>
  );
}

function BarreEnti({ costo, gettito }: { costo: number; gettito: GettitoPerEnte }) {
  const righe = [
    { nome: "Costo per lo Stato", valore: costo, costo: true },
    { nome: "Entrate per lo Stato (superbollo e IVA)", valore: gettito.stato },
    { nome: "Entrate per le Regioni (bollo)", valore: gettito.regioni },
    { nome: "Entrate per le Province (IPT)", valore: gettito.province },
  ];
  const max = Math.max(...righe.map((r) => r.valore), 1e-9);
  return (
    <figure className={styles.figure} aria-labelledby="enti-caption">
      <figcaption id="enti-caption">
        <strong>Il costo e le entrate generate dalle auto in più</strong>
        <span>milioni di euro nell&apos;orizzonte scelto</span>
      </figcaption>
      <div className={styles.bars}>
        {righe.map((r) => (
          <div className={styles.barRow} key={r.nome}>
            <span>{r.nome}</span>
            <strong>{mln(r.valore)}</strong>
            <span className={styles.track} aria-hidden="true">
              <span className={r.costo ? styles.trackCost : styles.trackMain} style={{ width: `${(r.valore / max) * 100}%` }} />
            </span>
          </div>
        ))}
      </div>
    </figure>
  );
}

function sintesiCurva(punti: PuntoCurva[], formatX: (v: number) => string): string {
  const primo = punti[0], ultimo = punti.at(-1)!;
  const delta = ultimo.saldoStatoMln - primo.saldoStatoMln;
  const pareggio = punti.find((p) => p.saldoStatoMln >= 0);
  const variazione =
    Math.abs(delta) < Math.max(0.5, 0.01 * Math.abs(primo.saldoStatoMln))
      ? `Da ${formatX(primo.x)} a ${formatX(ultimo.x)} il saldo dello Stato resta intorno a ${signedMln(primo.saldoStatoMln)}.`
      : `Da ${formatX(primo.x)} a ${formatX(ultimo.x)} il saldo dello Stato passa da ${signedMln(primo.saldoStatoMln)} a ${signedMln(ultimo.saldoStatoMln)}.`;
  const esito = pareggio
    ? pareggio === primo
      ? " Lo Stato copre il costo su tutta la scala."
      : ` Lo Stato copre il costo a partire da ${formatX(pareggio.x)}.`
    : " In nessun punto lo Stato copre il costo.";
  return variazione + esito;
}

function CurvaSaldo({
  punti,
  corrente,
  etichettaX,
  formatX,
}: {
  punti: PuntoCurva[];
  corrente: PuntoCurva;
  etichettaX: string;
  formatX: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const etichettaMin = etichettaX.charAt(0).toLowerCase() + etichettaX.slice(1);
  const W = 640, H = 240, L = 76, R = 16, T = 16, B = 38;
  const xs = punti.map((p) => p.x);
  const dati = punti.flatMap((p) => [p.saldoStatoMln, p.saldoPubblicoMln]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const d0 = Math.min(...dati), d1 = Math.max(...dati);
  const span = d1 - d0;
  // Scala sui dati: con lo zero sempre incluso una variazione di decine di milioni su un saldo di centinaia
  // diventa una riga piatta. Lo zero entra solo se è vicino ai dati; altrimenti lo diciamo sotto il grafico.
  const conZero = d0 - span * 0.5 <= 0 && 0 <= d1 + span * 0.5;
  const y0 = conZero ? Math.min(d0, 0) : d0;
  const y1 = conZero ? Math.max(d1, 0) : d1;
  const pad = (y1 - y0) * 0.12 || 1;
  const sx = (v: number) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
  const sy = (v: number) => T + ((y1 + pad - v) / (y1 + pad - (y0 - pad))) * (H - T - B);
  const path = (k: "saldoStatoMln" | "saldoPubblicoMln") =>
    punti.map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p[k]).toFixed(1)}`).join(" ");
  const shown = hover === null ? corrente : punti[hover];
  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const vx = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    punti.forEach((p, i) => { if (Math.abs(sx(p.x) - vx) < Math.abs(sx(punti[best].x) - vx)) best = i; });
    setHover(best);
  };
  const ticks = (conZero ? [y0, 0, y1] : [y0, y1]).filter(
    (v, i, a) => a.findIndex((w) => Math.abs(w - v) < (y1 - y0) * 0.1 + 1e-9) === i,
  );
  // Piatta se nessuna delle due serie si muove (lo scarto tra le due non conta).
  const escursione = (k: "saldoStatoMln" | "saldoPubblicoMln") =>
    Math.max(...punti.map((p) => p[k])) - Math.min(...punti.map((p) => p[k]));
  // Sotto l'1% del saldo (o mezzo milione) una scala adattata ai dati farebbe sembrare pendenza un arrotondamento.
  const soglia = Math.max(0.5, 0.01 * Math.max(...dati.map(Math.abs)));
  const piatta = escursione("saldoStatoMln") < soglia && escursione("saldoPubblicoMln") < soglia;
  return (
    <figure className={styles.figure} aria-labelledby="curva-caption" aria-live="off">
      <figcaption id="curva-caption">
        <strong>Come cambia il saldo con un&apos;ipotesi diversa</strong>
        <span>
          {piatta ? (
            <>
              In questo scenario il grafico sarebbe una linea piatta: anche cambiando questa ipotesi ({etichettaMin}) il saldo quasi non
              si muove.
            </>
          ) : (
            <>
              Asse orizzontale: {etichettaMin}. Asse verticale: milioni di euro nell&apos;orizzonte scelto. Le altre
              ipotesi restano invariate. Passa il cursore sulla curva per leggere i valori.
            </>
          )}
        </span>
      </figcaption>
      {!piatta && (
        <>
      <ul className={styles.legend}>
        <li><span className={styles.swatch} aria-hidden="true" />Saldo dello Stato</li>
        <li><span className={`${styles.swatch} ${styles.swatchLight}`} aria-hidden="true" />Saldo con Regioni e Province</li>
      </ul>
      <svg
        className={styles.curve}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Saldo dello Stato da ${signedMln(punti[0].saldoStatoMln)} con ${formatX(x0)} a ${signedMln(punti.at(-1)!.saldoStatoMln)} con ${formatX(x1)}. Con l'ipotesi scelta: ${signedMln(corrente.saldoStatoMln)}.`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} className={v === 0 ? styles.curveZero : styles.curveGrid} />
            <text x={L - 6} y={sy(v) + 4} textAnchor="end" className={styles.curveTick}>{integer.format(Math.round(v)).replace("-", "−")}</text>
          </g>
        ))}
        <text x={L} y={H - 8} className={styles.curveTick}>{formatX(x0)}</text>
        <text x={W - R} y={H - 8} textAnchor="end" className={styles.curveTick}>{formatX(x1)}</text>
        <path d={path("saldoPubblicoMln")} className={styles.curveRest} />
        <path d={path("saldoStatoMln")} className={styles.curveMain} />
        <line x1={sx(shown.x)} x2={sx(shown.x)} y1={T} y2={H - B} className={styles.curveCursor} />
        <circle cx={sx(shown.x)} cy={sy(shown.saldoPubblicoMln)} r={5} className={styles.curveDotRest} />
        <circle cx={sx(shown.x)} cy={sy(shown.saldoStatoMln)} r={6} className={styles.curveDot} />
      </svg>
      {!conZero && (
        <p className={styles.note}>
          Lo zero è fuori scala: l&apos;asse verticale va da {signedMln(y0)} a {signedMln(y1)} per rendere visibile la
          variazione.
        </p>
      )}
        </>
      )}
      <p className={styles.curveReadout}>{sintesiCurva(punti, formatX)}</p>
      <p className={styles.curveReadout}>
        {hover === null ? "Ipotesi scelta" : "Sotto il cursore"}: {etichettaMin} pari a {formatX(shown.x)}, saldo dello
        Stato <strong>{signedMln(shown.saldoStatoMln)}</strong>, con Regioni e Province {signedMln(shown.saldoPubblicoMln)}.
      </p>
    </figure>
  );
}

export function SuperbolloClient({ parametri, fonti }: Props) {
  const scenarioGroup = useId();
  const map = useMemo(() => parametroMap(parametri), [parametri]);
  const [scenarioId, setScenarioId] = useState<ScenarioPresetId>("sconto_185_200");
  const [valori, setValori] = useState<Record<string, number>>({});
  const [base, setBase] = useState<BaseCostoAbolizione>("previsione_2027");
  const baseGroup = useId();

  const preset = SCENARIO_PRESETS.find((s) => s.id === scenarioId) ?? SCENARIO_PRESETS[0];
  const input = useMemo(
    () => buildInputFromParams(parametri, { ...preset, override: valori }, base),
    [parametri, preset, valori, base],
  );
  const out = useMemo(() => simulaSuperbollo(input), [input]);
  // Ogni scenario fa variare l'ipotesi che lo muove di più: nell'abolizione un'auto in più non paga superbollo,
  // quindi conta solo la quota di IVA davvero aggiuntiva.
  const chiaveCurva =
    preset.id === "abolizione_recupero_estero"
      ? "auto_estero_esempio"
      : preset.id === "abolizione"
        ? "quota_iva_aggiuntiva"
        : "elasticita";
  const curva = useMemo(
    () => curvaSaldo(parametri, preset, valori, base, chiaveCurva),
    [parametri, preset, valori, base, chiaveCurva],
  );
  const controlli = controlliPer(scenarioId).flatMap((k) => {
    const p = map.get(k);
    return p && p.valoreDefault !== null ? [p] : [];
  });
  const canaleEstero = scenarioId === "abolizione_recupero_estero";

  return (
    <section className={styles.section} aria-labelledby="simulatore">
      <p className={styles.eyebrow}>Prova tu</p>
      <h2 id="simulatore">Quanto paga un&apos;auto e quante vendite in più servono a coprire il costo</h2>

      <h3>Il superbollo di una singola auto</h3>
      <SuperbolloPerAuto />

      <h3>Il conto per lo Stato</h3>
      <div className={styles.tool}>
        <div className={styles.choice}>
          <span className={styles.choiceLabel} id={scenarioGroup}>1. Scegli lo scenario</span>
          <div className={styles.scenarioGrid} role="group" aria-labelledby={scenarioGroup}>
            {SCENARIO_PRESETS.map((s) => (
              <button
                key={s.id}
                type="button"
                className={styles.scenarioCard}
                aria-pressed={s.id === scenarioId}
                onClick={() => setScenarioId(s.id)}
              >
                <strong>{s.etichetta}</strong>
                <span>{s.descrizione}</span>
              </button>
            ))}
          </div>
          {preset.costoStaticoAnno0 === "abolizione" && (
            <div className={styles.baseChoice}>
              <span className={styles.choiceLabel} id={baseGroup}>Quale gettito perde lo Stato</span>
              <div className={styles.pills} role="group" aria-labelledby={baseGroup}>
                {BASI_COSTO_ABOLIZIONE.map((b) => (
                  <button key={b.id} type="button" aria-pressed={b.id === base} onClick={() => setBase(b.id)}>
                    {b.etichetta}
                  </button>
                ))}
              </div>
            </div>
          )}
          <h4 className={styles.cambiaTitle}>Cosa cambia rispetto a oggi</h4>
          <dl className={styles.cambia}>
            {cosaCambia(scenarioId, parametri, base).map((r) => (
              <div key={r.voce} className={styles.cambiaRow}>
                <dt>{r.voce}</dt>
                <dd>{r.testo}</dd>
              </div>
            ))}
          </dl>
        </div>
        <span className={styles.choiceLabel}>2. Cambia le ipotesi</span>
        <div className={styles.controls}>
          {controlli.map((p) => (
            <Control
              key={p.chiave}
              p={p}
              value={valori[p.chiave] ?? (p.valoreDefault as number)}
              onChange={(v) => setValori((prev) => ({ ...prev, [p.chiave]: v }))}
              fonte={p.fonteId ? fonti[p.fonteId] : undefined}
            />
          ))}
        </div>
        <p>
          <button type="button" className={styles.reset} onClick={() => setValori({})}>Ripristina i valori iniziali</button>
        </p>
      </div>

      <div className={styles.results} aria-live="polite">
        <span className={styles.choiceLabel}>3. Il risultato</span>
        <p className={styles.verdict}>
          {out.saldoStatoMln < 0 ? (
            <>Con queste ipotesi lo Stato <strong>perde {mln(-out.saldoStatoMln)}</strong> in {input.orizzonteAnni} {input.orizzonteAnni === 1 ? "anno" : "anni"}.</>
          ) : (
            out.saldoStatoMln > 0 ? (
              <>Con queste ipotesi lo Stato <strong>guadagna {mln(out.saldoStatoMln)}</strong> in {input.orizzonteAnni} {input.orizzonteAnni === 1 ? "anno" : "anni"}.</>
            ) : (
              <>Con queste ipotesi il saldo dello Stato <strong>è in pareggio</strong>.</>
            )
          )}{" "}
          Contando anche Regioni e Province il saldo è {signedMln(out.saldoPubblicoMln)}.
        </p>
        <dl className={styles.stats}>
          <div>
            <dt>Costo per lo Stato</dt>
            <dd>{mln(out.costoStatoMln)}</dd>
            <span>in {input.orizzonteAnni} {input.orizzonteAnni === 1 ? "anno" : "anni"}</span>
          </div>
          <div>
            <dt>Auto in più all&apos;anno</dt>
            <dd>{integer.format(Math.round(out.autoAggiuntiveAnno))}</dd>
            <span>
              {integer.format(Math.round(out.autoDaElasticita))} vendute in Italia, {integer.format(out.autoDaEstero)} dall&apos;estero
            </span>
          </div>
          <div>
            <dt>Saldo dello Stato</dt>
            <dd>{signedMln(out.saldoStatoMln)}</dd>
            <span>superbollo e IVA, al netto del costo</span>
          </div>
          <div>
            <dt>Saldo pubblico</dt>
            <dd>{signedMln(out.saldoPubblicoMln)}</dd>
            <span>con bollo e IPT di Regioni e Province</span>
          </div>
        </dl>

        {curva.length > 1 && map.get(chiaveCurva) && (
          <CurvaSaldo
            punti={curva}
            corrente={{
              x: valori[chiaveCurva] ?? map.get(chiaveCurva)!.valoreDefault ?? 0,
              saldoStatoMln: out.saldoStatoMln,
              saldoPubblicoMln: out.saldoPubblicoMln,
            }}
            etichettaX={map.get(chiaveCurva)!.etichetta}
            formatX={(v) => formatValore(map.get(chiaveCurva)!, v)}
          />
        )}

        <BarreEnti costo={out.costoStatoMln} gettito={out.gettitoIndottoMln} />

        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Auto in più necessarie per coprire il costo" tabIndex={0}>
          <table className={`${styles.table} ${styles.wideTable}`}>
            <caption>Auto in più all&apos;anno necessarie per coprire il costo</caption>
            <thead>
              <tr>
                <th scope="col">Da dove arriva l&apos;auto</th>
                <th scope="col" className={styles.num}>Euro allo Stato per auto</th>
                <th scope="col" className={styles.num}>Pareggio per lo Stato</th>
                <th scope="col" className={styles.num}>Pareggio con Regioni e Province</th>
              </tr>
            </thead>
            <tbody>
              {(canaleEstero ? (["estero"] as const) : (["italia", "estero"] as const)).map((canale) => (
                <tr key={canale}>
                  <th scope="row">{canale === "italia" ? "Venduta in Italia" : "Torna dall'estero"}</th>
                  <td className={styles.num}>{euro(out.valorePerAuto[canale].stato)}</td>
                  <td className={styles.num}>{auto(out.pareggio[canale].stato)}</td>
                  <td className={styles.num}>{auto(out.pareggio[canale].pubblico)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.note}>
          {Object.values(out.pareggio).some((p) => p.stato === null || p.pubblico === null) && (
            <>
              «Mai» significa che ogni auto in più non porta allo Stato alcuna entrata: con l&apos;abolizione non paga il
              superbollo e, se la quota di IVA aggiuntiva è zero, non genera nemmeno IVA nuova.{" "}
            </>
          )}
          Gli euro per auto sono sommati su tutti gli anni dell&apos;orizzonte.
        </p>
        {out.note.length > 0 && (
          <ul className={styles.note}>
            {out.note.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
