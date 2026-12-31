import Link from "next/link";

import styles from "./grafici-cifre.module.css";

export type Colonna = Readonly<{ id: string | number; sotto: string; valore: number; cifra: string; parziale?: boolean; scelta?: boolean }>;

/** Labelled columns from zero. A partial period is outlined, so it does not read as a fall. */
export function ColonneCifre({ punti, etichetta }: Readonly<{ punti: readonly Colonna[]; etichetta: string }>) {
  const massimo = Math.max(...punti.map((p) => p.valore), 1);
  return (
    <div className={styles.colonne} role="img" data-fitte={punti.length > 8 || undefined} aria-label={`${etichetta}: ${punti.map((p) => `${p.sotto} ${p.cifra}${p.parziale ? ", dato parziale" : ""}`).join("; ")}`}>
      {punti.map((p) => (
        <span key={p.id} aria-hidden="true" data-parziale={p.parziale || undefined} data-scelta={p.scelta || undefined}>
          <small>{p.cifra}</small><b style={{ height: `${(78 * p.valore) / massimo}%` }} /><em>{p.sotto}{p.parziale ? "*" : ""}</em>
        </span>
      ))}
    </div>
  );
}

export type Barra = Readonly<{ id: string; nome: string; valore: number; cifra: string; nota?: string; href?: string }>;

/** Horizontal bars from zero, all on the scale of the largest one. */
export function BarreCifre({ righe, etichetta, larghe }: Readonly<{ righe: readonly Barra[]; etichetta: string; larghe?: boolean }>) {
  const massimo = Math.max(...righe.map((r) => r.valore), 1);
  return (
    <ol className={styles.barre} data-larghe={larghe || undefined} aria-label={etichetta}>
      {righe.map((r) => (
        <li key={r.id} data-riga={r.id}>
          {r.href ? <Link href={r.href} prefetch={false}>{r.nome}</Link> : <span>{r.nome}</span>}
          <i aria-hidden="true"><b style={{ width: `${(100 * r.valore) / massimo}%` }} /></i>
          <strong>{r.cifra}</strong>
          {r.nota && <small>{r.nota}</small>}
        </li>
      ))}
    </ol>
  );
}

/** One link per year: the choice stays in the address. */
export function SceltaAnno({ anni, scelto, parziale, href }: Readonly<{ anni: readonly number[]; scelto: number; parziale?: number; href: (anno: number) => string }>) {
  return (
    <nav className={styles.anni} aria-label="Anno">
      {anni.map((anno) => (
        <Link key={anno} href={href(anno)} prefetch={false} scroll={false} aria-current={anno === scelto ? "page" : undefined}>
          {anno}{anno === parziale ? " (parziale)" : ""}
        </Link>
      ))}
    </nav>
  );
}
