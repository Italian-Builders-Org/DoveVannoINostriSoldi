"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";

import s from "./appalti.module.css";

const Mappa = dynamic(() => import("./mappa"), { ssr: false, loading: () => <div className={s.mappaVuota} /> });

export type VoceEsplora = { k: string; nome: string; v: number; n: number; href: string | null; colore?: string; spiega?: string };
export type Dimensione = { id: string; nome: string; titolo: string; nota?: string; voci: VoceEsplora[] };
type Misura = "v" | "n";

const nf = (d: number) => new Intl.NumberFormat("it-IT", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: "always" });
const [N0, N1, N2] = [nf(0), nf(1), nf(2)];
const soldi = (v: number, rif: number) => (rif >= 1e10 ? `${N2.format(v / 1e9)} mld €` : rif >= 1e6 ? `${N1.format(v / 1e6)} mln €` : `${N0.format(v)} €`);
const PALETTE = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)", "var(--series-5)", "var(--series-6)"];

export function Esplora({ dimensioni }: { dimensioni: Dimensione[] }) {
  const [id, setId] = useState(dimensioni[0]?.id);
  const [m, setM] = useState<Misura>("v");
  const [tutte, setTutte] = useState(false);
  const [mese, setMese] = useState<string | null>(null);
  const d = dimensioni.find((x) => x.id === id) ?? dimensioni[0];
  if (!d) return null;

  const totale = d.voci.reduce((t, x) => t + x[m], 0) || 1;
  const max = Math.max(...d.voci.map((x) => x[m]), 1);
  const fmt = (x: number) => (m === "v" ? soldi(x, max) : `${N0.format(x)}`);
  const quota = (x: number) => `${N1.format((100 * x) / totale)}%`;
  const ordinate = d.id === "month" ? d.voci : [...d.voci].sort((a, b) => b[m] - a[m]);
  const visibili = tutte ? ordinate : ordinate.slice(0, 8);
  const scelto = d.voci.find((x) => x.k === mese) ?? [...d.voci].sort((a, b) => b[m] - a[m])[0];
  const fette = ordinate.filter((x) => x[m] > 0);
  const colore = (x: VoceEsplora, i: number) => x.colore ?? PALETTE[i] ?? "var(--chart-context)";
  const composta = d.id === "sector" || d.id === "procedure_class";
  // Il colore segue la voce, non la posizione: cambiare misura non lo sposta.
  const posto = (x: VoceEsplora) => d.voci.indexOf(x);

  return (
    <div className={s.esplora}>
      <div className={s.esploraComandi}>
        <div className="segmented" role="group" aria-label="Dividi per">
          {dimensioni.map((x) => <button key={x.id} type="button" aria-pressed={x.id === d.id} onClick={() => { setId(x.id); setTutte(false); }}>{x.nome}</button>)}
        </div>
        <div className="segmented" role="group" aria-label="Misura">
          <button type="button" aria-pressed={m === "v"} onClick={() => setM("v")}>Valore</button>
          <button type="button" aria-pressed={m === "n"} onClick={() => setM("n")}>Contratti</button>
        </div>
      </div>
      <p className={s.esploraTitolo} aria-live="polite"><strong>{d.titolo}</strong> <span>{m === "v" ? "Valore aggiudicato" : "Numero di contratti"}</span></p>

      {d.id === "month" ? (
        <div className={s.mesi}>
          <p className={s.meseScelto} aria-live="polite"><span>{scelto.nome}</span><strong>{fmt(scelto[m])}</strong><small>{m === "v" ? `${N0.format(scelto.n)} contratti` : soldi(scelto.v, 1e10)}</small></p>
          <div className={s.colonne} role="group" aria-label="Scegli un mese">
            {d.voci.map((x) => (
              <button key={x.k} type="button" aria-pressed={x.k === scelto.k} aria-label={`${x.nome}: ${fmt(x[m])}`} onClick={() => setMese(x.k)} onMouseEnter={() => setMese(x.k)} onFocus={() => setMese(x.k)}>
                <i style={{ height: `calc((100% - 26px) * ${(x[m] / max).toFixed(4)})` }} /><span aria-hidden="true">{x.nome.slice(0, 3)}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className={d.id === "region" ? s.conMappa : undefined}>
          {d.id === "region" ? <Mappa voci={d.voci.map((x) => ({ nome: x.k, valore: x[m], testo: fmt(x[m]), href: x.href }))} /> : null}
          {composta ? (
            <div className={s.barraUnica} aria-hidden="true">
              {fette.map((x) => <i key={x.k} style={{ flexGrow: x[m], background: colore(x, posto(x)) }} />)}
            </div>
          ) : null}
          <ol className={s.voci} aria-label={d.titolo}>
            {(composta ? ordinate : visibili).map((x) => (
              <li key={x.k}>
                <span className={s.voceNome}>
                  {composta ? <i className={s.punto} style={{ background: colore(x, posto(x)) }} aria-hidden="true" /> : null}
                  <span>{x.href ? <Link prefetch={false} href={x.href} className={s.esteso}>{x.nome}</Link> : x.nome}{x.spiega ? <small>{x.spiega}</small> : null}</span>
                </span>
                <span className={s.voceValore}><strong>{fmt(x[m])}</strong><small>{quota(x[m])}</small></span>
                <i className={s.traccia} aria-hidden="true"><b style={{ width: `${(100 * x[m]) / max}%`, background: composta ? colore(x, posto(x)) : undefined }} /></i>
              </li>
            ))}
          </ol>
        </div>
      )}
      {!composta && d.id !== "month" && ordinate.length > 8 ? (
        <button type="button" className="btn btn-secondary" aria-expanded={tutte} onClick={() => setTutte(!tutte)}>{tutte ? "Mostra meno" : `Mostra tutte (${ordinate.length})`}</button>
      ) : null}
      {d.nota ? <p className={s.nota}>{d.nota}</p> : null}
    </div>
  );
}
