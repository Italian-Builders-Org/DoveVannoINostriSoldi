import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import dossier from "@/components/dossier/dossier.module.css";
import { pct } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { BarreCifre } from "@/components/grafici-cifre";
import { longDate } from "@/lib/format";
import { buildEurodeputatiPageView } from "@/lib/politici-eurodeputati";
import local from "./europa.module.css";

export const metadata = publicPageMetadata({
  path: "/politici/europa",
  title: "Eurodeputati eletti in Italia",
  description:
    "Chi rappresenta l’Italia al Parlamento europeo: l’elenco completo degli eurodeputati, divisi per gruppo politico, con il collegamento alla scheda ufficiale di ognuno.",
});

/** Names used by the European Parliament on its Italian pages. */
const GRUPPI: Readonly<Record<string, string>> = {
  PPE: "Partito popolare europeo",
  "S&D": "Socialisti e democratici",
  PfE: "Patrioti per l’Europa",
  ECR: "Conservatori e riformisti europei",
  Renew: "Renew Europe",
  "Verts/ALE": "Verdi e Alleanza libera europea",
  "The Left": "La Sinistra",
  ESN: "Europa delle nazioni sovrane",
  NI: "Non iscritti",
};
const nome = (codice: string) => GRUPPI[codice] ?? codice;
const ancora = (codice: string) => `gruppo-${codice.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
const persone = (n: number) => `${n} ${n === 1 ? "persona" : "persone"}`;

export default function PoliticiEuropaPage() {
  const view = buildEurodeputatiPageView();
  const gruppi = [...view.groups].sort((a, b) => b.memberCount - a.memberCount);
  const totale = view.coverage.memberCount;
  const data = longDate(view.period.observedDate);

  return (
    <main className={`shell page ${dossier.pagina}`} id="eurodeputati-italia">
      <header className="page-intro">
        <h1>Eurodeputati eletti in Italia</h1>
        <p>Chi rappresenta l’Italia al Parlamento europeo e in quale gruppo politico siede. Elenco aggiornato al {data}.</p>
      </header>
      <dl className="stat-strip">
        <div><dt>Eurodeputati</dt><dd>{totale}</dd><span className="stat-note">in carica al {data}</span></div>
        <div><dt>Gruppi politici</dt><dd>{view.coverage.groupCount}</dd><span className="stat-note">con almeno una persona eletta in Italia</span></div>
        <div><dt>Gruppo più numeroso</dt><dd>{gruppi[0].memberCount}</dd><span className="stat-note">{nome(gruppi[0].code)}</span></div>
      </dl>
      <Indice voci={[["gruppi", "Gruppi"], ["persone", "Persone"], ["metodo", "Fonti"]]} />

      <Sezione id="gruppi" titolo="In quali gruppi siedono">
        <BarreCifre larghe etichetta="Eurodeputati eletti in Italia per gruppo politico" righe={gruppi.map((g) => ({ id: g.code, nome: nome(g.code), valore: g.memberCount, cifra: String(g.memberCount), nota: `${pct(g.memberCount, totale)} del totale` }))} />
        <p className={dossier.nota}>I gruppi riuniscono partiti di paesi diversi. Il Parlamento europeo pubblica il gruppo di ogni persona; il partito italiano non è in questi dati.</p>
      </Sezione>

      <Sezione id="persone" titolo="Tutte le persone, gruppo per gruppo">
        <p>Ogni nome apre la scheda ufficiale sul sito del Parlamento europeo, con incarichi, commissioni e attività.</p>
        {gruppi.map((g) => (
          <section key={g.code} className={local.gruppo} aria-labelledby={ancora(g.code)}>
            <h3 id={ancora(g.code)}>{nome(g.code)}<small>{nome(g.code) === g.code ? "" : `${g.code}, `}{persone(g.memberCount)}</small></h3>
            <ul>
              {g.meps.map((mep) => (
                <li key={mep.id}><a href={mep.officialPage} target="_blank" rel="noopener noreferrer">{mep.displayName}<span className="sr-only"> (nuova scheda)</span></a></li>
              ))}
            </ul>
          </section>
        ))}
        <details className="data-details">
          <summary>Elenco unico in ordine alfabetico</summary>
          <div className="table-scroll" role="region" aria-label="Eurodeputati eletti in Italia in ordine alfabetico" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Cognome</th><th scope="col">Nome</th><th scope="col">Gruppo</th></tr></thead>
              <tbody>
                {gruppi.flatMap((g) => g.meps).sort((a, b) => a.familyName.localeCompare(b.familyName, "it") || a.givenName.localeCompare(b.givenName, "it")).map((mep) => (
                  <tr key={mep.id}><th scope="row">{mep.familyName}</th><td>{mep.givenName}</td><td>{nome(mep.groupCode)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i dati">
        <p>L’elenco fotografa un giorno preciso: dimissioni e sostituzioni successive non compaiono. Qui non ci sono stipendi né rimborsi.</p>
        <p>
          Deputati, senatori e Governo sono nell’<Link href="/politici" prefetch={false}>Atlante nazionale</Link>. I costi di Camera e Senato sono nella pagina sul <Link href="/parlamento" prefetch={false}>Parlamento</Link>.
        </p>
        <Fonti
          aggiornato={view.source.observedDate}
          nota="Licenza CC BY 4.0."
          fonti={[
            { id: "elenco", nome: "Elenco dei deputati europei", ente: "Parlamento europeo", url: view.source.landingUrl, periodo: `al ${data}` },
            { id: "dati", nome: "Portale dei dati aperti", ente: "Parlamento europeo", url: view.source.apiDocsUrl, periodo: `al ${data}` },
          ]}
        />
      </Sezione>
    </main>
  );
}
