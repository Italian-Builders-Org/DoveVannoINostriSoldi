import Link from "next/link";

import dossier from "@/components/dossier/dossier.module.css";
import { Sezione } from "@/components/dossier/parti";
import { BarreCifre, ColonneCifre } from "@/components/grafici-cifre";
import type { Blocco, SezioneTema } from "@/lib/temi/base";

function BloccoTema({ blocco, titolo }: Readonly<{ blocco: Blocco; titolo: string }>) {
  if (blocco.tipo === "colonne") {
    const figure = blocco.serie.map((s) => {
      // Years end on the most recent column. Any other split points at its largest group.
      const anni = /^\D?\d{2,4}$/u.test(s.voci.at(-1)!.nome);
      const massimo = Math.max(...s.voci.map((v) => v.valore));
      return (<figure key={s.titolo}>
        <figcaption>{s.titolo}</figcaption>
        <ColonneCifre etichetta={s.titolo} punti={s.voci.map((v) => ({ id: v.nome, sotto: v.nome, valore: v.valore, cifra: v.cifra, parziale: v.parziale, scelta: !anni && v.valore === massimo }))} />
      </figure>);
    });
    return <div className={blocco.serie.length > 1 ? dossier.due : dossier.sola}>{figure}</div>;
  }
  if (blocco.tipo === "barre") {
    const nome = blocco.titolo ?? titolo;
    return (
      <>
        {blocco.titolo && <h3>{blocco.titolo}</h3>}
        <BarreCifre larghe etichetta={nome} righe={blocco.voci.map((v, i) => ({ id: `${i}`, nome: v.nome, valore: v.valore, cifra: v.cifra, nota: v.nota, href: v.href }))} />
      </>
    );
  }
  return (
    <details className="data-details">
      <summary>{blocco.titolo}</summary>
      <div className={`table-scroll ${dossier.tabella}`} role="region" aria-label={blocco.titolo} tabIndex={0}>
        <table className="table">
          <thead><tr>{blocco.colonne.map((c) => <th key={c.nome} scope="col" className={c.num ? "num" : undefined}>{c.nome}</th>)}</tr></thead>
          <tbody>
            {blocco.righe.map((riga, i) => (
              <tr key={i}>{riga.map((cella, j) => (j === 0 ? <th key={j} scope="row">{cella}</th> : <td key={j} className={blocco.colonne[j].num ? "num" : undefined}>{cella}</td>))}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** One subject of a topic page: what it says, the charts, the exact numbers, the limits. */
export function SezioneGrafica({ sezione }: Readonly<{ sezione: SezioneTema }>) {
  return (
    <Sezione id={sezione.id} titolo={sezione.titolo}>
      {sezione.testo?.map((testo) => <p key={testo}>{testo}</p>)}
      {sezione.blocchi.map((blocco, i) => <BloccoTema key={i} blocco={blocco} titolo={sezione.titolo} />)}
      {sezione.nota && <p className={dossier.nota}>{sezione.nota}</p>}
      {sezione.vedi && <p><Link href={sezione.vedi.href} prefetch={false}>{sezione.vedi.nome}</Link></p>}
    </Sezione>
  );
}
