import Link from "next/link";
import type { ReactNode } from "react";

import dossier from "@/components/dossier/dossier.module.css";
import { miliardi, uno } from "@/components/dossier/formato";
import { type Fonte, Fonti, Indice, Sezione } from "@/components/dossier/parti";
import type { EurostatCofogDetailParent } from "@/lib/data/eurostat-cofog-contract";
import { FONTI_FUNZIONE, leggiFunzione, type Testo } from "@/lib/funzione-spesa";

import { EsploraFunzione } from "./esplora";

/** Shared page of one function of public spending: defence, public order, culture, general services. */
export function PaginaFunzione({ codice, titolo, sommario, inBreve, voci, nota, altra, extra, bilancio, metodo, fonti = [] }: Readonly<{
  codice: EurostatCofogDetailParent; titolo: string; sommario: string; inBreve: string; voci: Readonly<Record<string, Testo>>; nota?: string;
  /** Fourth figure at the top of the page. */
  altra: Readonly<{ nome: string; valore: string; nota: string }>;
  /** Section between Europe and the State budget, for data only this function has. */
  extra?: Readonly<{ id: string; indice: string; titolo: string; contenuto: ReactNode }>;
  bilancio: ReactNode; metodo: ReactNode; fonti?: readonly Fonte[];
}>) {
  const dati = leggiFunzione(codice, voci);
  const u = dati.anni.length - 1;
  const anno = dati.anni[u];
  const europa = dati.europa.filter((p) => p.id !== "EU27_2020");
  const media = dati.europa.find((p) => p.id === "EU27_2020")!;
  const davanti = europa.filter((p) => p.pil[u] > dati.pil[u]).length;
  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro"><h1>{titolo}</h1><p>{sommario}</p></header>
      <dl className="stat-strip">
        <div><dt>Spesa nel {anno}</dt><dd>{miliardi(dati.spesa[u])}</dd><span className="stat-note">Stato, Regioni, Comuni e altri enti pubblici</span></div>
        <div><dt>In rapporto al PIL</dt><dd>{uno(dati.pil[u] / 100)}%</dd><span className="stat-note">media Ue {uno(media.pil[u] / 100)}%</span></div>
        <div><dt>Paesi Ue che spendono di più</dt><dd>{davanti} su {europa.length - 1}</dd><span className="stat-note">in rapporto al PIL, {anno}</span></div>
        <div><dt>{altra.nome}</dt><dd>{altra.valore}</dd><span className="stat-note">{altra.nota}</span></div>
      </dl>
      <Indice voci={[["anni", "Anno per anno"], ["voci", "Voci di spesa"], ["europa", "Europa"], ...(extra ? [[extra.id, extra.indice] as const] : []), ["bilancio", "Bilancio dello Stato"], ["metodo", "Fonti"]]} />
      <EsploraFunzione dati={dati} inBreve={inBreve} nota={nota} />
      {extra && <Sezione id={extra.id} titolo={extra.titolo}>{extra.contenuto}</Sezione>}
      <Sezione id="bilancio" titolo="Quanto mette lo Stato">{bilancio}</Sezione>
      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          La spesa per funzione è un dato di contabilità nazionale: somma tutte le amministrazioni pubbliche e registra le spese nell&apos;anno in cui maturano.
          La legge di bilancio riguarda il solo Stato e indica le somme autorizzate a inizio anno. Le due cifre misurano cose diverse e non si sommano.
        </p>
        {metodo}
        <Fonti fonti={[...FONTI_FUNZIONE, ...fonti]} nota="Per l'Unione europea il dato 2025 non è ancora completo." />
        <p className={dossier.nota}>
          <a href={`/api/spese/cofog?paese=IT&funzione=${codice}`}>Scarica la serie italiana</a>.
          {" "}<Link href="/spese/panoramica" prefetch={false}>Tutte le funzioni della spesa pubblica</Link>.
        </p>
      </Sezione>
    </main>
  );
}
