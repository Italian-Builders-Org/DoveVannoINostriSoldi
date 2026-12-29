import Link from "next/link";
import type { ReactNode } from "react";

import { longDate } from "@/lib/format";

import dossier from "./dossier.module.css";

export function Sezione({ id, titolo, children }: Readonly<{ id: string; titolo: string; children: ReactNode }>) {
  return <section id={id} className={dossier.sezione} aria-labelledby={`${id}-t`}><h2 id={`${id}-t`}>{titolo}</h2>{children}</section>;
}

export function Indice({ voci }: Readonly<{ voci: readonly (readonly [string, string])[] }>) {
  return <nav className={dossier.indice} aria-label="Sezioni della pagina">{voci.map(([id, nome]) => <a key={id} href={`#${id}`}>{nome}</a>)}</nav>;
}

export type Fonte = Readonly<{ id: string; nome: string; ente: string; url: string; periodo: string }>;
export function Fonti({ fonti, aggiornato, nota }: Readonly<{ fonti: readonly Fonte[]; aggiornato?: string; nota?: string }>) {
  return (
    <>
      <ul className={dossier.fonti}>
        {fonti.map((f) => <li key={f.id}><a className="link-external" href={f.url} target="_blank" rel="noreferrer">{f.nome}</a><small>{f.ente} · {f.periodo}</small></li>)}
      </ul>
      <p className={dossier.nota}>{[aggiornato && `Dati scaricati il ${longDate(aggiornato)}.`, nota].filter(Boolean).join(" ")}</p>
    </>
  );
}

/** Pages of the site that continue the subject. */
export function Collegamenti({ voci }: Readonly<{ voci: readonly Readonly<{ href: string; nome: string; testo: string }>[] }>) {
  return <ul className={dossier.fonti}>{voci.map((v) => <li key={v.href}><Link prefetch={false} href={v.href}>{v.nome}</Link><small>{v.testo}</small></li>)}</ul>;
}
