import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

import { compactEuro, integer } from "@/lib/format";
import { ANNI, CATEGORIA_LABEL, CATEGORIE, type Categoria, type Fascia } from "@/lib/partecipate";

import styles from "./partecipate.module.css";

export const euro = (v: number) => (Math.abs(v) >= 1_000_000 ? compactEuro(v) : `${integer(Math.round(v))} €`).replace(/^-/u, "−");
export const schedaHref = (cf: string) => `/partecipazioni/societa/${cf}`;

/** Rilievo: titolo, unità e grafico, sempre nello stesso ordine. */
export function Figura({ id, titolo, unita, children }: { id: string; titolo: string; unita: ReactNode; children: ReactNode }) {
  return (
    <figure className={styles.figure} aria-labelledby={`${id}-caption`} data-chart={id}>
      <figcaption id={`${id}-caption`}><strong>{titolo}</strong><span>{unita}</span></figcaption>
      {children}
    </figure>
  );
}

export function Legenda({ voci }: { voci: { tono: string; label: string }[] }) {
  return (
    <ul className={styles.legend} aria-label="Legenda">
      {voci.map((v) => <li key={v.tono} className={styles[v.tono]}><span className={styles.swatch} aria-hidden="true" />{v.label}</li>)}
    </ul>
  );
}
export const VOCI = [{ tono: "dato", label: "Consulenze gestionali, fiscali e di revisione" }, { tono: "contesto", label: "Servizi legali" }];

/** Istogramma per fasce di 5.000 euro con la soglia dell'affidamento diretto. */
export function Istogramma({ fasce, soglia, altezza, max, etichette = [], descrizione }: {
  fasce: Fascia[]; soglia: { eur: number; label: string }; altezza: number; max: number; etichette?: number[]; descrizione: string;
}) {
  const da = fasce[0].da;
  const passo = fasce[1].da - da;
  const mille = (v: number) => integer(v / 1000);
  return (
    <div role="img" aria-label={descrizione}>
      <div className={styles.columns} style={{ "--plot": `${altezza}px` } as CSSProperties}>
        {fasce.map((f) => {
          const n = f.legale + f.altro;
          return (
            <div key={f.da} className={styles.column} title={`Da ${mille(f.da)} a ${mille(f.da + passo)} mila €: ${n} contratti (${f.legale} legali, ${f.altro} altre consulenze)`}>
              {etichette.includes(f.da) ? <b>{n}</b> : null}
              {f.altro ? <i className={styles.dato} style={{ height: `${(f.altro / max) * 88}%` }} /> : null}
              {f.legale ? <i className={styles.contesto} style={{ height: `${(f.legale / max) * 88}%` }} /> : null}
            </div>
          );
        })}
        <div className={styles.threshold} style={{ left: `${((soglia.eur - da) / (passo * fasce.length)) * 100}%` }}><span>{soglia.label}</span></div>
      </div>
      <div className={styles.columnLabels} data-align="start" aria-hidden="true">
        {fasce.map((f, i) => <span key={f.da}>{i % 4 === 0 ? `${mille(f.da)} mila` : ""}</span>)}
      </div>
    </div>
  );
}

export type Colonna = { label: string; valore?: string; titolo: string; parti: { tono: string; v: number }[] };
export function Colonne({ righe, altezza, descrizione }: { righe: Colonna[]; altezza: number; descrizione: string }) {
  const max = Math.max(1, ...righe.map((r) => r.parti.reduce((a, p) => a + p.v, 0)));
  return (
    <div role="img" aria-label={descrizione}>
      <div className={styles.columns} style={{ "--plot": `${altezza}px`, gap: "8px" } as CSSProperties}>
        {righe.map((r) => (
          <div key={r.label} className={styles.column} title={r.titolo}>
            {r.valore ? <b>{r.valore}</b> : null}
            {r.parti.filter((p) => p.v > 0).map((p) => <i key={p.tono} className={styles[p.tono]} style={{ height: `${(p.v / max) * 88}%` }} />)}
          </div>
        ))}
      </div>
      <div className={styles.columnLabels} data-align="center" style={{ gap: "8px" }} aria-hidden="true">{righe.map((r) => <span key={r.label}>{r.label}</span>)}</div>
    </div>
  );
}

export type Barra = { key: string; nome: ReactNode; meta?: string; valore: string; parti: { tono?: string; v: number; titolo?: string }[] };
export function Barre({ righe, max }: { righe: Barra[]; max?: number }) {
  const top = max ?? Math.max(1, ...righe.map((r) => r.parti.reduce((a, p) => a + p.v, 0)));
  return (
    <ol className={styles.bars}>
      {righe.map((r) => (
        <li key={r.key}>
          <span>{r.nome}{r.meta ? <span className={styles.meta}> · {r.meta}</span> : null}</span>
          <strong>{r.valore}</strong>
          <span className={styles.track}>
            {r.parti.filter((p) => p.v > 0).map((p, i) => (
              <i key={i} className={p.tono ? styles[p.tono] : undefined} style={{ width: `${(p.v / top) * 100}%` }} title={p.titolo} />
            ))}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Due segmenti come nel resto della pagina; il dettaglio delle quattro categorie è nel suggerimento. */
export function partiCategorie(valori: Record<Categoria, number>) {
  const altre = CATEGORIE.filter((c) => c !== "legale");
  return [
    { tono: "dato", v: altre.reduce((a, c) => a + valori[c], 0), titolo: altre.map((c) => `${CATEGORIA_LABEL[c]}: ${euro(valori[c])}`).join("; ") },
    { tono: "contesto", v: valori.legale, titolo: `${CATEGORIA_LABEL.legale}: ${euro(valori.legale)}` },
  ];
}

export function SocietaLink({ cf, children }: { cf: string; children: ReactNode }) {
  return <Link href={schedaHref(cf)} prefetch={false}>{children}</Link>;
}

/** Utili sopra lo zero, perdite sotto; un anno non dichiarato resta vuoto e lo dice. */
export function Risultati({ valori, altezza, compatto = false }: { valori: (number | null)[]; altezza: number; compatto?: boolean }) {
  const noti = valori.filter((v): v is number => v !== null);
  const su = Math.max(0, ...noti);
  const giu = Math.max(0, ...noti.map((v) => -v));
  const tot = su + giu || 1;
  const up = noti.length ? Math.round((su / tot) * altezza) : altezza;
  const descrizione = valori.map((v, i) => `${ANNI[i]}: ${v === null ? "non dichiarato" : euro(v)}`).join("; ");
  return (
    <div role="img" aria-label={`Risultato d'esercizio. ${descrizione}`}>
      <div className={styles.diverging} style={{ "--plot": `${altezza}px`, "--up": `${up}px`, "--down": `${altezza - up}px`, "--gap": compatto ? "4px" : "14px" } as CSSProperties}>
        {valori.map((v, i) => (
          <div key={ANNI[i]} title={`${ANNI[i]}: ${v === null ? "non dichiarato" : euro(v)}`}>
            {v === null ? <span className={styles.nd}>{compatto ? "" : "non dichiarato"}</span> : (
              <span className={v < 0 ? styles.neg : styles.pos} style={{ height: `${v === 0 ? 0 : Math.max(2, (Math.abs(v) / tot) * altezza)}px` }} />
            )}
            <span className={styles.zero} />
          </div>
        ))}
      </div>
      {compatto ? null : (
        <div className={styles.yearValues}>
          {valori.map((v, i) => <div key={ANNI[i]}><strong>{v === null ? "n.d." : euro(v)}</strong><span>{ANNI[i]}</span></div>)}
        </div>
      )}
    </div>
  );
}
