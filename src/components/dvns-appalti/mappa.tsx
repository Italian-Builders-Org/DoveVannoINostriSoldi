"use client";

import { useState } from "react";

import { ITALY_REGIONS_VIEWBOX, italyRegionGeometry } from "@/data/generated/italy-regions";

import s from "./appalti.module.css";

type Voce = { nome: string; valore: number; testo: string; href: string | null };
const breve = (n: string) => n.split("/")[0];

/** Mappa di accompagnamento: gli stessi valori e gli stessi collegamenti sono nell'elenco accanto. */
export default function Mappa({ voci }: { voci: Voce[] }) {
  const [sopra, setSopra] = useState<string | null>(null);
  const per = new Map(voci.map((v) => [v.nome, v]));
  const presenti = italyRegionGeometry.map((g) => per.get(breve(g.name))).filter((v): v is Voce => !!v);
  const valori = presenti.map((v) => v.valore).sort((a, b) => a - b);
  const passo = (v: number) => Math.min(5, 1 + Math.floor((5 * valori.indexOf(v)) / Math.max(1, valori.length)));
  const attiva = (sopra && per.get(sopra)) || [...presenti].sort((a, b) => b.valore - a.valore)[0];
  return (
    <figure className={s.mappa} aria-hidden="true">
      <figcaption>{attiva ? <><span>{attiva.nome}</span><strong>{attiva.testo}</strong></> : null}</figcaption>
      <svg viewBox={ITALY_REGIONS_VIEWBOX}>
        {italyRegionGeometry.map((g) => {
          const v = per.get(breve(g.name));
          const forma = <path d={g.path} fill={v ? `var(--chart-map-${passo(v.valore)})` : "var(--color-neutral-200)"} data-attiva={v && v === attiva ? "" : undefined} />;
          return v?.href
            ? <a key={g.code} href={v.href} tabIndex={-1} onPointerEnter={(e) => { if (e.pointerType === "mouse") setSopra(v.nome); }}
              // Col dito il primo tocco mostra il valore, il secondo apre l'elenco.
              onClick={(e) => { if (v !== attiva && matchMedia("(pointer: coarse)").matches) { e.preventDefault(); setSopra(v.nome); } }}>{forma}</a>
            : <g key={g.code} onPointerEnter={() => v && setSopra(v.nome)} onClick={() => v && setSopra(v.nome)}>{forma}</g>;
        })}
      </svg>
      <p className={s.legendaMappa}><span>Meno</span>{[1, 2, 3, 4, 5].map((i) => <i key={i} style={{ background: `var(--chart-map-${i})` }} />)}<span>Di più</span></p>
    </figure>
  );
}
