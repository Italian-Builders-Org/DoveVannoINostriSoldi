import Link from "next/link";

import dossier from "@/components/dossier/dossier.module.css";
import { euro, miliardi, numero, uno } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { Annuale, Classifica } from "@/components/istituzioni/grafici";
import { RegionCrestAttribution } from "@/components/region-crest";
import { publicPageMetadata } from "@/lib/page-metadata";
import { rgsTerritorialSnapshot } from "@/lib/rgs-territorial-snapshot";
import { nationalAmount, regionsPerInhabitant } from "@/lib/rgs-territorial-summary";
import { getUniversityResearchView } from "@/lib/university-research";

// Static page: the data are read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/istruzione/universita-ricerca",
  title: "Università e Ricerca: stanziamenti dello Stato",
  description: "Quanto lo Stato mette ogni anno per università e ricerca dal 2017, il confronto con scuola, difesa e giustizia e la spesa regione per regione.",
});

const cents = (eur: number) => eur * 100;
const perAbitante = (value: number) => `${numero(value / 100)} €`;

export default function UniversityResearchPage() {
  const view = getUniversityResearchView();
  const [universita, ricerca] = view.missions.map((m) => ({ ...m, primo: m.allocations[0].amountEur, ultimo: m.allocations.at(-1)!.amountEur }));
  const [primoAnno, ultimoAnno] = [view.years[0], view.years.at(-1)!];
  const cresce = (m: typeof universita) => 100 * (m.ultimo / m.primo - 1);
  const massimo = Math.max(...view.missions.flatMap((m) => m.allocations.map((p) => p.amountEur)));
  const regioni = regionsPerInhabitant(universita.code);
  const perLaRicerca = new Map(regionsPerInhabitant(ricerca.code).map((r) => [r.code, r]));
  const italia = nationalAmount(universita.code);
  const anno = rgsTerritorialSnapshot.year;

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Quanto mette lo Stato per università e ricerca</h1>
        <p>I soldi previsti dalle leggi di bilancio dal {primoAnno} al {ultimoAnno}, il confronto con altri servizi pubblici e la spesa nelle regioni.</p>
      </header>
      <dl className="stat-strip">
        <div><dt>Università {ultimoAnno}</dt><dd>{miliardi(cents(universita.ultimo))}</dd><span className="stat-note">previsti dalla legge di bilancio</span></div>
        <div><dt>Dal {primoAnno}</dt><dd>+{uno(cresce(universita))}%</dd><span className="stat-note">per l&apos;università, inflazione inclusa</span></div>
        <div><dt>Ricerca {ultimoAnno}</dt><dd>{miliardi(cents(ricerca.ultimo))}</dd><span className="stat-note">previsti dalla legge di bilancio</span></div>
        <div><dt>Dal {primoAnno}</dt><dd>+{uno(cresce(ricerca))}%</dd><span className="stat-note">per la ricerca, inflazione inclusa</span></div>
      </dl>
      <Indice voci={[["anni", "Anno per anno"], ["confronto", "Confronto"], ["regioni", "Regioni"], ["metodo", "Fonti"]]} />

      <Sezione id="anni" titolo={`Dal ${primoAnno} al ${ultimoAnno}`}>
        <div className={dossier.due}>
          {[universita, ricerca].map((m) => (
            <Annuale key={m.code} nome={`${m.title}, miliardi di euro`} massimo={massimo} didascalia={<>{m.title}<small>{m.note}</small></>}
              colonne={m.allocations.map((p) => ({ id: String(p.year), valore: p.amountEur, testo: uno(p.amountEur / 1e9) }))} />
          ))}
        </div>
        <p className={dossier.nota}>Miliardi di euro, stessa scala per i due grafici, senza correzione per l&apos;aumento dei prezzi.</p>
        <details className="data-details">
          <summary>Tutti gli importi</summary>
          <div className="table-scroll" role="region" aria-label="Stanziamenti annuali per università e ricerca" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Anno</th><th scope="col" className="num">Università</th><th scope="col" className="num">Ricerca</th></tr></thead>
              <tbody>{view.years.map((y, i) => <tr key={y}><th scope="row">{y}</th><td className="num">{euro(cents(universita.allocations[i].amountEur))}</td><td className="num">{euro(cents(ricerca.allocations[i].amountEur))}</td></tr>).reverse()}</tbody>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="confronto" titolo="Rispetto ad altri servizi">
        <p>Per la scuola lo Stato prevede {uno(view.comparison.find((c) => c.name === "Scuola")!.amountEur / universita.ultimo)} volte i soldi dell&apos;università.</p>
        <Classifica etichetta={`Stanziamenti ${ultimoAnno} per servizio`} righe={view.comparison.map((c) => ({ id: c.name, nome: c.name, valore: c.amountEur, testo: miliardi(cents(c.amountEur)), scelta: c.label === universita.label || c.label === ricerca.label }))} />
        <p className={dossier.nota}>
          Legge di bilancio {ultimoAnno}, solo soldi dello Stato: Regioni e Comuni pagano altra spesa per questi servizi. L&apos;elenco completo è in <Link href="/spese/legge-di-bilancio" prefetch={false}>Legge di bilancio</Link>.
        </p>
      </Sezione>

      <Sezione id="regioni" titolo={`Quanto arriva in ogni regione, ${anno}`}>
        <p>Spesa dello Stato per l&apos;università divisa per tutti gli abitanti della regione. In media sono {perAbitante(italia.perInhabitantCents)} a persona.</p>
        <Classifica etichetta="Spesa statale per l'università per abitante" righe={regioni.map((r) => ({ id: r.code, nome: r.name, codice: r.code, valore: r.perInhabitantCents, testo: perAbitante(r.perInhabitantCents), scelta: r.perInhabitantCents > italia.perInhabitantCents }))} />
        <p className={dossier.nota}>In grassetto le regioni sopra la media. Il dato dipende da dove si trovano gli atenei e non comprende i soldi messi da Regioni e Province autonome.</p>
        <details className="data-details">
          <summary>Università e ricerca, tutti gli importi</summary>
          <div className="table-scroll" role="region" aria-label="Spesa statale per università e ricerca nelle regioni" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Regione</th><th scope="col" className="num">Università</th><th scope="col" className="num">Per abitante</th><th scope="col" className="num">Ricerca</th><th scope="col" className="num">Per abitante</th></tr></thead>
              <tbody>
                {regioni.map((r) => {
                  const altra = perLaRicerca.get(r.code)!;
                  return <tr key={r.code}><th scope="row">{r.name}</th><td className="num">{euro(r.totalCents)}</td><td className="num">{euro(r.perInhabitantCents)}</td><td className="num">{euro(altra.totalCents)}</td><td className="num">{euro(altra.perInhabitantCents)}</td></tr>;
                })}
              </tbody>
            </table>
          </div>
        </details>
        <RegionCrestAttribution />
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          La legge di bilancio dice quanto lo Stato può spendere: i pagamenti possono essere diversi. I dati delle regioni riguardano invece la spesa del {anno}, quindi le due serie non vanno confrontate fra loro.
          Restano fuori le tasse pagate da chi studia, i fondi europei e le altre entrate degli atenei.
        </p>
        <p>La scuola ha una pagina sua: <Link href="/istruzione" prefetch={false}>Istruzione</Link>.</p>
        <Fonti
          aggiornato={view.observedAt}
          fonti={[
            { id: "bilancio", nome: "Leggi di bilancio, spese per missione", ente: "Ragioneria Generale dello Stato", url: view.dataset.csvUrl, periodo: `${primoAnno}-${ultimoAnno}` },
            { id: "territori", nome: "Spesa dello Stato per regione", ente: "Ragioneria Generale dello Stato", url: rgsTerritorialSnapshot.source.landingUrl, periodo: String(anno) },
          ]}
        />
      </Sezione>
    </main>
  );
}
