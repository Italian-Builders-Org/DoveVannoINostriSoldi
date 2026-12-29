import Link from "next/link";

import dossier from "@/components/dossier/dossier.module.css";
import { euro, importo, pct } from "@/components/dossier/formato";
import { Missione } from "@/components/funzione/bilancio";
import { PaginaFunzione } from "@/components/funzione/pagina";
import { DEFENCE_MISSION } from "@/lib/defence-budget-macroaggregates";
import { leggiDifesa } from "@/lib/funzione-spesa";
import { publicPageMetadata } from "@/lib/page-metadata";

// Static page: the data are read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/spese/difesa",
  title: "Quanto spende l'Italia per la difesa",
  description: "Spesa pubblica per la difesa dal 2014 al 2024, voci di spesa, confronto con i paesi europei, bilancio dello Stato e investimenti militari fino al 2026.",
  alternates: { canonical: "/spese/difesa" },
});

const VOCI = {
  GF0201: { nome: "Difesa militare", spiega: "Forze armate: personale, basi, mezzi, addestramento." },
  GF0202: { nome: "Difesa civile", spiega: "Piani ed esercitazioni che coinvolgono la popolazione." },
  GF0203: { nome: "Aiuti militari all'estero", spiega: "Aiuti ad altri paesi e contributi alle forze di pace internazionali." },
  GF0204: { nome: "Ricerca e sviluppo", spiega: "Ricerca applicata alla difesa." },
  GF0205: { nome: "Altre spese", spiega: "Amministrazione e attività che non rientrano nelle altre voci." },
};
const MACRO: Readonly<Record<string, string>> = { FUNZIONAMENTO: "Funzionamento", INVESTIMENTI: "Investimenti", INTERVENTI: "Trasferimenti e contributi", "ONERI COMUNI DI PARTE CORRENTE": "Altre spese correnti", "ONERI COMUNI DI CONTO CAPITALE": "Altre spese in conto capitale" };

export default function DifesaPage() {
  const annuali = leggiDifesa();
  const [primo, ultimo] = [annuali[0], annuali[annuali.length - 1]];
  return (
    <PaginaFunzione
      codice="GF02"
      titolo="Quanto spendiamo per la difesa"
      sommario="La spesa di tutte le amministrazioni pubbliche dal 2014 al 2024, il confronto con gli altri paesi europei e gli stanziamenti dello Stato fino al 2026."
      inBreve="la difesa"
      voci={VOCI}
      altra={{ nome: `Investimenti dello Stato ${ultimo.anno}`, valore: importo(ultimo.investimenti), nota: `erano ${importo(primo.investimenti)} nel ${primo.anno}` }}
      bilancio={<>
        <p>
          La legge di bilancio {ultimo.anno} assegna alla missione Difesa e sicurezza del territorio {importo(ultimo.totale)}. Gli investimenti, cioè l&apos;acquisto di mezzi, armamenti e
          infrastrutture, sono il {pct(ultimo.investimenti, ultimo.totale)}; nel {primo.anno} erano il {pct(primo.investimenti, primo.totale)}.
        </p>
        <Missione missione={DEFENCE_MISSION} nome="Stanziamenti per la missione Difesa" parte={{ nome: "Investimenti", valori: annuali.map((r) => r.investimenti) }} />
        <p className={dossier.nota}>Miliardi di euro autorizzati a inizio anno.</p>
        <details className="data-details" id="tabella-bilancio">
          <summary>Tutti gli importi della missione</summary>
          <div className="table-scroll" role="region" aria-label="Missione Difesa per tipo di spesa e anno" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Anno</th>{Object.values(MACRO).map((m) => <th key={m} scope="col" className="num">{m}</th>)}<th scope="col" className="num">Totale</th></tr></thead>
              <tbody>{[...annuali].reverse().map((r) => <tr key={r.anno}><th scope="row">{r.anno}</th>{Object.keys(MACRO).map((m) => <td key={m} className="num">{euro(r.voci[m])}</td>)}<td className="num">{euro(r.totale)}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
        <p>
          Per vedere a chi vanno gli appalti: <Link href="/dati/procurement-difesa-direzioni" prefetch={false}>gare delle direzioni della Difesa</Link> e
          {" "}<Link href="/dati/procurement-difesa-procedimenti" prefetch={false}>procedimenti sugli armamenti terrestri</Link>.
        </p>
      </>}
      metodo={<p>
        Questo non è il dato usato dalla NATO, che segue criteri propri: conta anche spese classificate altrove, come le pensioni dei militari, e può registrarle in un altro momento.
        Qui le pensioni stanno nella protezione sociale e le forze di polizia nella <Link href="/spese/sicurezza" prefetch={false}>sicurezza</Link>.
      </p>}
    />
  );
}
