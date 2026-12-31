"use client";

import { useMemo, useState, type CSSProperties } from "react";

import { categoriaAnno, missioneAnno, pagato, pagatoAnno, type Gruppo, type Totale } from "@/lib/palazzo-chigi";

import { useCapitoli } from "./capitoli-client";
import { Colonne } from "@/components/dossier/colonne";
import { euro, importo, miliardi, pct, uno } from "@/components/dossier/formato";
import dossier from "@/components/dossier/dossier.module.css";
import styles from "./palazzo-chigi.module.css";
import { squarify } from "./squarify";

type Voce = Readonly<{ id: string; nome: string; pagato: Gruppo["pagato"] }>;
export type Vista = Readonly<{ id: "strutture" | "missioni" | "categorie"; nome: string; gruppi: readonly Voce[] }>;

/** The colour follows the office, the mission or the category in every year; the smaller ones stay grey. */
const COLORI = ["blue", "orange", "teal", "amber", "magenta", "green", "purple"];

export function Esplora({ totali, viste, nota }: Readonly<{ totali: readonly Totale[]; viste: readonly Vista[]; nota: string }>) {
  const anni = totali.map((t) => t.anno);
  const [anno, setAnno] = useState(anni.at(-1)!);
  const [vista, setVista] = useState<Vista["id"]>("strutture");
  const [scelta, setScelta] = useState<string | null>(null);
  const i = anni.indexOf(anno);
  const t = totali[i];
  const max = Math.max(...totali.map((x) => x.definitivo));
  const attiva = viste.find((v) => v.id === vista)!;
  const colori = useMemo(() => new Map([...attiva.gruppi]
    .sort((a, b) => Math.max(...b.pagato.map((v) => v ?? 0)) - Math.max(...a.pagato.map((v) => v ?? 0)))
    .slice(0, COLORI.length).map((g, n) => [g.id, COLORI[n]])), [attiva]);
  const presenti = attiva.gruppi.filter((g) => (g.pagato[i] ?? 0) > 0).sort((a, b) => b.pagato[i]! - a.pagato[i]!);
  const valori = presenti.map((g) => g.pagato[i]!);
  const largo = squarify(valori, 1.9);
  const stretto = squarify(valori, 0.68);
  const gruppo = attiva.gruppi.find((g) => g.id === scelta) ?? null;
  const { dati, errore, riprova } = useCapitoli(gruppo !== null);
  const voci = gruppo && dati
    ? dati.capitoli.filter((c) => c.v[anno] && (vista === "strutture" ? c.s === gruppo.id : vista === "missioni" ? String(missioneAnno(c, anno)) === gruppo.id : categoriaAnno(c, anno) === gruppo.nome))
      .map((c) => ({ c, v: pagato(c.v[anno]) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v)
    : [];

  return (
    <div data-esplora>
      <ul className={dossier.legenda} aria-label="Legenda">
        <li><i data-parte="pagato" aria-hidden="true" />Pagati nell&apos;anno</li>
        <li><i data-parte="rimasto" aria-hidden="true" />Impegnati, da pagare</li>
        <li><i data-parte="fermo" aria-hidden="true" />Non impegnati</li>
      </ul>
      <div className={styles.anni} role="group" aria-label="Scegli l'anno">
        {totali.map((x) => (
          <button key={x.anno} type="button" aria-pressed={x.anno === anno} onClick={() => setAnno(x.anno)}
            aria-label={`${x.anno}: ${miliardi(x.definitivo)} disponibili, ${miliardi(x.pagatoCompetenza)} pagati, ${miliardi(x.rimastoCompetenza)} impegnati e da pagare, ${miliardi(x.economie)} non impegnati`}>
            <span aria-hidden="true">
              <small>{uno(x.definitivo / 1e11)}</small>
              <b data-parte="fermo" style={{ height: `${(100 * x.economie) / max}%` }} />
              <b data-parte="rimasto" style={{ height: `${(100 * x.rimastoCompetenza) / max}%` }} />
              <b data-parte="pagato" style={{ height: `${(100 * x.pagatoCompetenza) / max}%` }} />
            </span>
            <em>{x.anno}</em>
          </button>
        ))}
      </div>
      <p className={dossier.nota}>Miliardi di euro. Tocca un anno per vedere chi ha speso. {nota}</p>
      <dl className={styles.annoScelto} aria-live="polite" data-anno={anno}>
        <div><dt>Disponibili nel {anno}</dt><dd>{miliardi(t.definitivo)}</dd></div>
        <div><dt>Pagati nell&apos;anno</dt><dd>{miliardi(t.pagatoCompetenza)}</dd></div>
        <div><dt>Pagati per impegni precedenti</dt><dd>{miliardi(t.pagatoResidui)}</dd></div>
        <div><dt>Non impegnati</dt><dd>{miliardi(t.economie)}</dd></div>
      </dl>

      <div className={styles.testaMappa}>
        <h3>Come sono stati spesi {miliardi(pagatoAnno(t))} nel {anno}</h3>
        <div className="segmented" role="group" aria-label="Raggruppa la spesa">
          {viste.map((v) => <button key={v.id} type="button" aria-pressed={v.id === vista} onClick={() => { setVista(v.id); setScelta(null); }}>{v.nome}</button>)}
        </div>
      </div>
      <div className={styles.mappa} role="group" aria-label={`Spesa pagata nel ${anno}`}>
        {presenti.map((g, n) => {
          const [a, b] = [largo[n], stretto[n]];
          return (
            <button key={g.id} type="button" aria-pressed={g.id === scelta} onClick={() => setScelta(g.id === scelta ? null : g.id)} data-riquadro={g.id}
              title={`${g.nome}: ${importo(g.pagato[i]!)}`} aria-label={`${g.nome}: ${importo(g.pagato[i]!)}, ${pct(g.pagato[i]!, pagatoAnno(t))}`}
              style={{ "--tinta": `var(--chart-category-${colori.get(g.id) ?? "slate"})`, "--x": `${a[0]}%`, "--y": `${a[1]}%`, "--w": `${a[2]}%`, "--h": `${a[3]}%`, "--mx": `${b[0]}%`, "--my": `${b[1]}%`, "--mw": `${b[2]}%`, "--mh": `${b[3]}%` } as CSSProperties}>
              <span aria-hidden="true"><strong>{g.nome}</strong><small>{importo(g.pagato[i]!)}</small></span>
            </button>
          );
        })}
      </div>
      {gruppo ? (
        <div className={styles.dettaglio} data-dettaglio={gruppo.id}>
          <div>
            <h4>{gruppo.nome}</h4>
            <p><strong>{importo(gruppo.pagato[i] ?? 0)}</strong> nel {anno}, {pct(gruppo.pagato[i] ?? 0, pagatoAnno(t))} del totale</p>
            <Colonne anni={anni} valori={gruppo.pagato} nome={gruppo.nome} scelto={anno} />
          </div>
          <div aria-live="polite">
            {errore ? <p>Le voci non sono arrivate. <button type="button" className={dossier.testo} onClick={riprova}>Riprova</button></p>
              : !dati ? <p>Carico le voci di spesa…</p>
                : voci.length === 0 ? <p>Nessun pagamento nel {anno}.</p>
                  : <ol className={dossier.barre}>{voci.slice(0, 6).map(({ c, v }) => (
                    <li key={`${c.s}/${c.c}`}><span>{c.n}</span><strong>{importo(v)}</strong><i aria-hidden="true"><b style={{ width: `${(100 * v) / voci[0].v}%` }} /></i></li>
                  ))}</ol>}
            {voci.length > 6 && <p className={dossier.nota}>Le prime 6 voci su {voci.length}. Le altre si trovano con la ricerca più avanti.</p>}
          </div>
        </div>
      ) : <p className={dossier.nota}>Tocca un riquadro per vedere il suo andamento e le voci principali.</p>}
      <details className="table-details">
        <summary>Tutti gli importi del {anno}</summary>
        <div className="table-scroll" role="region" aria-label={`Importi pagati nel ${anno}`} tabIndex={0}>
          <table className="table">
            <thead><tr><th scope="col">{attiva.nome}</th><th scope="col">Pagato</th><th scope="col">Quota</th></tr></thead>
            <tbody>{presenti.map((g) => <tr key={g.id}><th scope="row">{g.nome}</th><td>{euro(g.pagato[i]!)}</td><td>{pct(g.pagato[i]!, pagatoAnno(t))}</td></tr>)}</tbody>
            <tfoot><tr><th scope="row">Totale</th><td>{euro(pagatoAnno(t))}</td><td>100%</td></tr></tfoot>
          </table>
        </div>
      </details>
    </div>
  );
}
