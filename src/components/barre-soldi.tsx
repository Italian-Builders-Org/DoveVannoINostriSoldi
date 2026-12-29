import Link from "next/link";
import { importo, pct } from "@/components/dossier/formato";
import styles from "./barre-soldi.module.css";

export type VoceSoldi = Readonly<{ id: string; nome: string; finanziato: number; pagato: number | null; href?: string; nota?: string }>;

/** Funding from zero, on the scale of the largest one; the dark part is what has been paid. */
export function BarreSoldi({ voci, etichetta }: Readonly<{ voci: readonly VoceSoldi[]; etichetta: string }>) {
  const massimo = Math.max(...voci.map((v) => v.finanziato), 1);
  return (
    <ol className={styles.soldi} aria-label={etichetta}>
      {voci.map((v) => (
        <li key={v.id}>
          {v.href ? <Link href={v.href} prefetch={false}>{v.nome}</Link> : <span>{v.nome}</span>}
          <i aria-hidden="true"><b style={{ width: `${(100 * v.finanziato) / massimo}%` }}><s style={{ width: `${Math.min(100, (100 * (v.pagato ?? 0)) / Math.max(v.finanziato, 1))}%` }} /></b></i>
          <strong>{importo(v.finanziato)}</strong>
          <small>{v.pagato === null ? "pagamenti non presenti" : v.pagato === 0 ? "nessun pagamento registrato" : `pagati ${importo(v.pagato)}, ${pct(v.pagato, v.finanziato)}`}{v.nota ? ` · ${v.nota}` : ""}</small>
        </li>
      ))}
    </ol>
  );
}

export function Legenda({ resto = "Assegnato, ancora da pagare" }: Readonly<{ resto?: string }>) {
  return <ul className={styles.legenda}><li><i data-pagato /> Già pagato</li><li><i /> {resto}</li></ul>;
}
