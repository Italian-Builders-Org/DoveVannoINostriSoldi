import type { ReactNode } from "react";

import { Icon } from "@/components/icons";
import type { Quadro } from "@/lib/dvns-appalti/modello";
import { ANOMALIE, CATEGORIE, nomeRegione, PROCEDURE, REGIONE_ASSENTE, SETTORI } from "@/lib/dvns-appalti/voci";

import s from "./appalti.module.css";
import { Vai } from "./parti";

type Opzione = readonly [string, string];
const it = new Intl.Collator("it");

export const opzioniRegione = (q: Quadro): Opzione[] => [
  ...q.voci.region.filter((v) => v.chiave !== REGIONE_ASSENTE).map((v) => v.chiave).sort(it.compare).map((r) => [r, r] as const),
  ["nessuna", nomeRegione(null)],
];
export const opzioniCategoria = (): Opzione[] => Object.entries(CATEGORIE).sort((a, b) => it.compare(a[1], b[1]));
export const opzioniProcedura = (): Opzione[] => Object.entries(PROCEDURE).map(([k, p]) => [k, p.nome]);
export const opzioniAnomalia = (): Opzione[] => [
  ["esclusi", "Tutti quelli esclusi dai totali"],
  ...Object.entries(ANOMALIE).filter(([, a]) => a.esclusa).map(([k, a]) => [k, a.nome] as const),
  ["avvisi", "Tutti quelli da leggere con attenzione"],
  ...Object.entries(ANOMALIE).filter(([, a]) => !a.esclusa).map(([k, a]) => [k, a.nome] as const),
];

export function Scelta({ nome, etichetta, valore, opzioni, tutte = "Tutte" }: { nome: string; etichetta: string; valore: string | null | undefined; opzioni: readonly Opzione[]; tutte?: string | null }) {
  return (
    <label className={s.campo}>
      <span>{etichetta}</span>
      <select className="input" name={nome} defaultValue={valore ?? ""}>
        {tutte !== null ? <option value="">{tutte}</option> : null}
        {opzioni.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
}

export function Pastiglie({ nome, etichetta, valore, opzioni }: { nome: string; etichetta: string; valore: string | null | undefined; opzioni: readonly Opzione[] }) {
  return (
    <fieldset className={s.pastiglie}>
      <legend>{etichetta}</legend>
      {opzioni.map(([v, t]) => (
        <label key={v}><input type="radio" name={nome} value={v} defaultChecked={(valore ?? "") === v} /><span>{t}</span></label>
      ))}
    </fieldset>
  );
}

export const SceltaSettore = ({ valore, etichetta = "Tipo di contratto" }: { valore: string | null | undefined; etichetta?: string }) => (
  <Pastiglie nome="settore" etichetta={etichetta} valore={valore} opzioni={[["", "Tutti"], ...Object.entries(SETTORI).map(([k, v]) => [k, v.nome] as const)]} />
);

export function Intervallo({ etichetta, min, max }: { etichetta: string; min: number | null; max: number | null }) {
  return (
    <fieldset className={s.intervallo}>
      <legend>{etichetta}</legend>
      <label><span>Da</span><input className="input" name="min" inputMode="numeric" autoComplete="off" placeholder="0" defaultValue={min ?? ""} /></label>
      <label><span>A</span><input className="input" name="max" inputMode="numeric" autoComplete="off" placeholder="Senza limite" defaultValue={max ?? ""} /></label>
    </fieldset>
  );
}

export function Nascosti({ valori }: { valori: Record<string, string | null | undefined> }) {
  return <>{Object.entries(valori).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}</>;
}

export function Attivi({ voci, azzera }: { voci: readonly { nome: string; href: string }[]; azzera: string }) {
  if (!voci.length) return null;
  return (
    <ul className={s.attivi} aria-label="Filtri attivi">
      {voci.map((v) => <li key={v.href}><Vai href={v.href} aria-label={`Togli il filtro: ${v.nome}`}><span>{v.nome}</span><Icon name="close" size={16} /></Vai></li>)}
      {voci.length > 1 ? <li><Vai href={azzera} className={s.azzera}>Togli tutti</Vai></li> : null}
    </ul>
  );
}

export function Vuoto({ titolo, children, azioni }: { titolo: string; children: ReactNode; azioni?: ReactNode }) {
  return (
    <div className={s.vuoto}>
      <Icon name="search" size={28} />
      <h2>{titolo}</h2>
      <p>{children}</p>
      {azioni ? <p className={s.azioni}>{azioni}</p> : null}
    </div>
  );
}
