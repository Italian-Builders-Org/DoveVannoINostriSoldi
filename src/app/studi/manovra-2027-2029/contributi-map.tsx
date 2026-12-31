"use client";

import { useMemo, useRef, useState, type PointerEvent } from "react";

import { ITALY_REGIONS_VIEWBOX, italyRegionGeometry } from "@/data/generated/italy-regions";
import { CLASSI, COMUNE_PICCOLO, euroAbitante } from "@/lib/manovra-pro-capite";
import type { Categoria, DatiMappa } from "@/lib/manovra-triennio";

import styles from "./contributi-map.module.css";

const N0 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const N1 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1, useGrouping: "always" });
const euro = (v: number) => (v >= 1e6 ? `${N1.format(v / 1e6)} mln €` : `${N0.format(v)} €`);
const contributi = (n: number) => `${N0.format(n)} ${n === 1 ? "contributo" : "contributi"}`;
const [, , FULL_W, FULL_H] = ITALY_REGIONS_VIEWBOX.split(" ").map(Number);

/** Frame of a Region with some air around it, on the proportions of the whole drawing. */
const FRAMES = new Map<string, { x: number; y: number; width: number }>(italyRegionGeometry.map(({ code, path }) => {
  const xy = [...path.matchAll(/([\d.]+) ([\d.]+)/gu)].map((m) => [Number(m[1]), Number(m[2])]);
  const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const width = Math.max((x1 - x0) * 1.16, (((y1 - y0) * 1.16) * FULL_W) / FULL_H);
  return [code as string, { x: (x0 + x1) / 2 - width / 2, y: (y0 + y1) / 2 - (width * FULL_H) / FULL_W / 2, width }] as const;
}));
const ITALY = { x: 0, y: 0, width: FULL_W };

type Misura = "totale" | "abitante";
/** Area grows with the value: the radius follows the square root. One million euro, or 600 euro per resident, have the same circle. */
const FULL: Record<Misura, number> = { totale: 1e6, abitante: 600 };
const LEGEND: Record<Misura, readonly number[]> = { totale: [50_000, 500_000, 2_000_000], abitante: [10, 100, 1000] };
const radiusOf = (misura: Misura) => (value: number) => 2.2 + Math.sqrt(value / FULL[misura]) * 9.5;
const abitanti = (n: number) => `${N0.format(n)} abitanti`;
const NEAR = 22;

type Props = Readonly<{ dati: DatiMappa; categorie: readonly { id: Categoria; label: string }[]; regioni: readonly { code: string; name: string }[]; elenco: string; pdf: string; anno: number }>;

/** Every contribution on the Comune that receives it. Hover or tap a circle, or use the list beside the map. */
export function ContributiMap({ dati, categorie, regioni, elenco, pdf, anno }: Props) {
  const [categoria, setCategoria] = useState<Categoria | "">("");
  const [regione, setRegione] = useState("");
  const [misura, setMisura] = useState<Misura>("totale");
  const [classe, setClasse] = useState("");
  const [scelto, setScelto] = useState<number | null>(null);
  const [vicino, setVicino] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const luoghi = useMemo(() => {
    const totals = new Map<number, { i: number; euro: number; righe: number }>();
    const range = CLASSI.find((c) => c.id === classe);
    for (const [i, cat, value] of dati.righe) {
      const residents = dati.luoghi[i].abitanti;
      if (range && (residents < range.min || residents >= range.max)) continue;
      if ((categoria && cat !== categoria) || (regione && dati.luoghi[i].regione !== regione)) continue;
      const t = totals.get(i) ?? { i, euro: 0, righe: 0 };
      t.euro += value;
      t.righe += 1;
      totals.set(i, t);
    }
    return [...totals.values()]
      .map((t) => ({ ...t, valore: misura === "abitante" ? t.euro / dati.luoghi[t.i].abitanti : t.euro }))
      .sort((a, b) => b.valore - a.valore || a.i - b.i);
  }, [dati, categoria, regione, classe, misura]);
  const radius = radiusOf(misura);
  const testo = misura === "abitante" ? euroAbitante : euro;
  const total = luoghi.reduce((a, l) => ({ euro: a.euro + l.euro, righe: a.righe + l.righe, abitanti: a.abitanti + dati.luoghi[l.i].abitanti }), { euro: 0, righe: 0, abitanti: 0 });
  const frame = FRAMES.get(regione) ?? ITALY;
  const zoom = frame.width / FULL_W;
  // A chosen place that the new filter leaves empty gives way to the first of the list.
  const attivo = luoghi.find((l) => l.i === scelto) ?? luoghi[0] ?? null;
  const righe = attivo ? dati.righe.filter(([i, cat]) => i === attivo.i && (!categoria || cat === categoria)) : [];
  const segnalato = luoghi.find((l) => l.i === vicino) ?? null;
  const labels = new Map(categorie.map((c) => [c.id, c.label]));

  /** Circles can be a few pixels wide: the nearest one within reach answers. */
  const nearest = (event: PointerEvent<SVGSVGElement>) => {
    const box = svg.current!.getBoundingClientRect();
    const scale = Math.min(box.width / frame.width, box.height / ((frame.width * FULL_H) / FULL_W));
    const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    const mid = { x: frame.x + frame.width / 2, y: frame.y + (frame.width * FULL_H) / FULL_W / 2 };
    let best: number | null = null, distance = NEAR;
    for (const l of luoghi) {
      const p = dati.luoghi[l.i];
      const d = Math.hypot(cx + (p.x - mid.x) * scale - event.clientX, cy + (p.y - mid.y) * scale - event.clientY);
      const reach = d - Math.min(radius(l.valore) * zoom * scale, 12) * 0.5;
      if (reach < distance) { distance = reach; best = l.i; }
    }
    return best;
  };
  const choose = (i: number) => {
    setScelto(i);
    if (window.matchMedia("(max-width: 960px)").matches) panel.current?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div className={styles.block} data-contributi-map>
      <div className={styles.chips} role="group" aria-label="Per che cosa">
        <button type="button" aria-pressed={categoria === ""} onClick={() => setCategoria("")}>Tutto</button>
        {categorie.map((c) => <button key={c.id} type="button" aria-pressed={categoria === c.id} onClick={() => setCategoria(c.id)}>{c.label}</button>)}
      </div>
      <div className={styles.bar}>
        <div>
          <div className="segmented" role="group" aria-label="Come leggere gli importi">
            <button type="button" aria-pressed={misura === "totale"} onClick={() => setMisura("totale")}>Totale (€)</button>
            <button type="button" aria-pressed={misura === "abitante"} onClick={() => setMisura("abitante")}>Per abitante (€/ab.)</button>
          </div>
        </div>
        <label>Zoom su<select className="input" value={regione} onChange={(e) => setRegione(e.target.value)}><option value="">Tutta Italia</option>{regioni.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}</select></label>
        <label>Abitanti del Comune<select className="input" value={classe} onChange={(e) => setClasse(e.target.value)} data-classe><option value="">Tutti</option>{CLASSI.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <p aria-live="polite" data-map-total><strong>{euro(total.euro)}</strong> per {contributi(total.righe)} in {N0.format(luoghi.length)} {luoghi.length === 1 ? "Comune" : "Comuni"}, 2027 e 2028{misura === "abitante" && total.abitanti > 0 && <>. In media <strong>{euroAbitante(total.euro / total.abitanti)}</strong> per abitante</>}</p>
      </div>
      <div className={styles.grid}>
        <figure className={styles.figure}>
          <svg
            ref={svg} viewBox={`${frame.x} ${frame.y} ${frame.width} ${(frame.width * FULL_H) / FULL_W}`} aria-hidden="true"
            onPointerMove={(e) => { if (e.pointerType === "mouse") setVicino(nearest(e)); }}
            onPointerLeave={() => setVicino(null)}
            onClick={(e) => { const i = nearest(e as unknown as PointerEvent<SVGSVGElement>); if (i !== null) choose(i); }}
          >
            {italyRegionGeometry.map(({ code, path }) => <path key={code} d={path} className={styles.region} data-off={(regione && code !== regione) || undefined} />)}
            {luoghi.map((l) => <circle key={l.i} cx={dati.luoghi[l.i].x} cy={dati.luoghi[l.i].y} r={radius(l.valore) * zoom} className={styles.dot} />)}
            {[attivo, segnalato].map((l, n) => l && <circle key={n ? "near" : "on"} cx={dati.luoghi[l.i].x} cy={dati.luoghi[l.i].y} r={radius(l.valore) * zoom} className={n ? styles.near : styles.on} />)}
          </svg>
          {segnalato && (
            <p className={styles.tip} style={{ left: `${((dati.luoghi[segnalato.i].x - frame.x) / frame.width) * 100}%`, top: `${((dati.luoghi[segnalato.i].y - frame.y) / ((frame.width * FULL_H) / FULL_W)) * 100}%` }} data-side={dati.luoghi[segnalato.i].x > frame.x + frame.width / 2 ? "left" : "right"}>
              <strong>{dati.luoghi[segnalato.i].nome}</strong>{testo(segnalato.valore)}{misura === "abitante" && <span>{abitanti(dati.luoghi[segnalato.i].abitanti)}</span>}
            </p>
          )}
          <figcaption className={styles.legend}>
            {LEGEND[misura].map((v) => <span key={v}><svg width={radius(v) * 2 + 2} height={radius(v) * 2 + 2} aria-hidden="true"><circle cx="50%" cy="50%" r={radius(v)} className={styles.dot} /></svg>{v >= 1e6 ? `${v / 1e6} mln €` : `${N0.format(v)} €`}</span>)}{misura === "abitante" && <span>per abitante, 2027 e 2028 insieme</span>}
          </figcaption>
        </figure>
        <div className={styles.side}>
          <div className={styles.panel} ref={panel} aria-live="polite" data-map-panel>
            {attivo ? (
              <>
                <h3>{dati.luoghi[attivo.i].nome} <small>({dati.luoghi[attivo.i].provincia})</small></h3>
                <p><strong>{euro(attivo.euro)}</strong> per {contributi(attivo.righe)}</p>
                <p className={styles.capite} data-pro-capite><strong>{euroAbitante(attivo.euro / dati.luoghi[attivo.i].abitanti)}</strong> per abitante ({abitanti(dati.luoghi[attivo.i].abitanti)})</p>
                {dati.luoghi[attivo.i].abitanti < COMUNE_PICCOLO && <p className={styles.piccolo} data-piccolo>Ha meno di {N0.format(COMUNE_PICCOLO)} abitanti: basta un contributo per avere una media alta.</p>}
                <ul>
                  {righe.slice(0, 5).map(([, cat, value, nome, scopo, pagina], n) => (
                    <li key={n}>
                      <span><strong>{nome}</strong><small>{scopo} · <a href={`${pdf}#page=${pagina}`} target="_blank" rel="noreferrer">p. {pagina}</a>{!categoria && ` · ${labels.get(cat)}`}</small></span>
                      <strong>{euro(value)}</strong>
                    </li>
                  ))}
                </ul>
                {righe.length > 5 && <p><a href={`${elenco}?comune=${dati.luoghi[attivo.i].istat}${categoria ? `&categoria=${categoria}` : ""}#elenco`}>Vedi tutti i {righe.length} contributi</a></p>}
              </>
            ) : <p>Nessun contributo di questo tipo in questa Regione. Prova un’altra scelta.</p>}
          </div>
          <h3 className={styles.rankTitle}>{misura === "abitante" ? "Dove ne arrivano di più per abitante" : "Dove ne arrivano di più"}</h3>
          <ol className={styles.rank}>
            {luoghi.slice(0, 8).map((l) => (
              <li key={l.i}><button type="button" aria-pressed={l.i === attivo?.i} onClick={() => setScelto(l.i)}><span>{dati.luoghi[l.i].nome}{misura === "abitante" && <small>{abitanti(dati.luoghi[l.i].abitanti)}</small>}</span><strong>{testo(l.valore)}</strong></button></li>
            ))}
          </ol>
        </div>
      </div>
      <p className={styles.note}>Ogni cerchio è un Comune. Per associazioni, parrocchie e società sportive il punto è la loro sede: per questo Roma e Milano raccolgono anche progetti di altre città. Restano fuori {contributi(dati.fuori.righe)} per {euro(dati.fuori.euro)}: ministeri, enti nazionali e atti che non indicano il Comune.</p>
      <p className={styles.note}>Per abitante vuol dire importo diviso per i residenti del Comune (ISTAT, {anno}). È una media per confrontare Comuni di grandezza diversa, non quello che riceve ogni persona.</p>
    </div>
  );
}
