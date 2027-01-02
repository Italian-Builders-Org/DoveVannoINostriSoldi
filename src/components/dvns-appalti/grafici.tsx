import type { ReactNode } from "react";

import type { Punto } from "@/lib/dvns-appalti/selettori";
import { pct } from "@/lib/dvns-appalti/testo";

import s from "./appalti.module.css";

/** Cento quadratini: quanti su cento. */
export function Cento({ quota, colore = "var(--chart-data-primary)", label }: { quota: number; colore?: string; label: string }) {
  const pieni = Math.round(quota);
  return (
    <svg className={s.cento} viewBox="0 0 198 48" role="img" aria-label={label}>
      {Array.from({ length: 100 }, (_, i) => (
        <rect key={i} x={Math.floor(i / 5) * 10} y={(i % 5) * 10} width="8" height="8" fill={i < pieni ? colore : "var(--chart-data-track)"} />
      ))}
    </svg>
  );
}

export function Confronto({ righe }: { righe: readonly { nome: string; quota: number; testo?: string; colore?: string }[] }) {
  return (
    <ul className={s.confronto}>
      {righe.map((r) => (
        <li key={r.nome}>
          <span>{r.nome}</span><strong>{r.testo ?? pct(r.quota)}</strong>
          <i aria-hidden="true"><b style={{ width: `${Math.min(100, Math.max(0, r.quota))}%`, background: r.colore }} /></i>
        </li>
      ))}
    </ul>
  );
}

export function Barre({ titolo, punti, scala = 100, nota, riferimento }: { titolo: string; punti: readonly Punto[]; scala?: number; nota?: ReactNode; riferimento?: number | null }) {
  if (!punti.length) return null;
  return (
    <figure className={s.grafico}>
      <figcaption>{titolo}</figcaption>
      <ul className={s.confronto}>
        {punti.map((p) => (
          <li key={p.nome}>
            <span>{p.nome}</span><strong>{pct(p.valore)}</strong>
            <i aria-hidden="true"><b style={{ width: `${Math.min(100, (100 * p.valore) / scala)}%` }} />{riferimento ? <em style={{ left: `${(100 * riferimento) / scala}%` }} /> : null}</i>
          </li>
        ))}
      </ul>
      {nota ? <p className={s.nota}>{nota}</p> : null}
    </figure>
  );
}

export function Scheda({ titolo, cifra, children, piede }: { titolo: string; cifra?: string; children: ReactNode; piede?: ReactNode }) {
  return (
    <article className={s.scheda}>
      <h3>{titolo}</h3>
      {cifra ? <p className={s.schedaCifra}>{cifra}</p> : null}
      <div className={s.schedaCorpo}>{children}</div>
      {piede ? <p className={s.schedaPiede}>{piede}</p> : null}
    </article>
  );
}

/** Cifra d'apertura di un'analisi, con la frase che la spiega. */
export function Apertura({ cifra, children, lato }: { cifra: ReactNode; children: ReactNode; lato?: ReactNode }) {
  return (
    <div className={s.apertura}>
      <div><p className={s.gigante}>{cifra}</p><p className={s.aperturaTesto}>{children}</p></div>
      {lato ? <div className={s.lato}>{lato}</div> : null}
    </div>
  );
}

/** Distribuzione in poche fasce ordinate. */
export function Istogramma({ titolo, fasce, evidenzia = [] }: { titolo: string; fasce: readonly { nome: string; valore: number; testo: string }[]; evidenzia?: readonly number[] }) {
  const max = Math.max(...fasce.map((f) => f.valore), 1);
  return (
    <figure className={s.grafico}>
      <figcaption>{titolo}</figcaption>
      <ol className={s.istogramma}>
        {fasce.map((f, i) => (
          <li key={f.nome} data-acceso={evidenzia.includes(i) ? "" : undefined}>
            <span className={s.istogrammaColonna}><strong>{f.testo}</strong><i aria-hidden="true" style={{ height: `calc((100% - 28px) * ${(f.valore / max).toFixed(4)})` }} /></span>
            <span>{f.nome}</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}
