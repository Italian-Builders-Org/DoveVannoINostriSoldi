import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import dossier from "@/components/dossier/dossier.module.css";
import { euro, importo, numero, pct, uno } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { BarreCifre } from "@/components/grafici-cifre";
import { longDate } from "@/lib/format";
import { indirePnrrAssignmentsSnapshot } from "@/lib/indire-pnrr-assignments-snapshot";
import styles from "./incarichi-pnrr.module.css";

const data = indirePnrrAssignmentsSnapshot;
const quanti = data.coverage.pnrrAssignments;
const totale = data.totals.contractCompensationCents;

export const metadata = publicPageMetadata({
  path: "/pnrr/incarichi",
  title: "Incarichi esterni PNRR INDIRE",
  description:
    `${quanti} incarichi esterni pagati con fondi PNRR da INDIRE, l'istituto di ricerca della scuola: progetti, compensi, durata, selezioni e atti di nomina.`,
});

const incarichi = [...data.assignments].sort((left, right) =>
  `${left.lastName} ${left.firstName}`.localeCompare(`${right.lastName} ${right.firstName}`, "it"),
);
const fasce = [...data.tiers].sort((left, right) => right.compensationCents - left.compensationCents);
const comune = [...data.tiers].sort((left, right) => right.assignments - left.assignments)[0];

/** The source writes the province code only. */
const SEDI: Readonly<Record<string, string>> = { FI: "Firenze", RM: "Roma" };

/** "M4C1 · Investimento 3.1 · Nuove competenze…" keeps only the project name. */
const progetto = (etichetta: string) => etichetta.split(" · ").at(-1)!;
const programmi = [...data.programs].sort((a, b) => b.compensationCents - a.compensationCents).map((p) => {
  const righe = data.assignments.filter((a) => a.programId === p.id);
  const inizi = [...new Set(righe.map((a) => a.startDate))].sort();
  const fine = righe.map((a) => a.endDate).sort().at(-1)!;
  return { ...p, nome: progetto(p.label), inizi, fine, medio: Math.round(p.compensationCents / p.assignments) };
});
const nomeProgetto = new Map(programmi.map((p) => [p.id, p.nome]));

export default function PnrrAssignmentsPage() {
  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Quanto costano gli incarichi PNRR di INDIRE</h1>
        <p>L&apos;istituto pubblico che fa ricerca sulla scuola ha affidato {quanti} incarichi a persone esterne per due progetti del PNRR. Elenco di aprile 2026.</p>
      </header>
      <dl className="stat-strip">
        <div><dt>Compensi previsti</dt><dd>{importo(totale)}</dd><span className="stat-note">per tutta la durata dei contratti</span></div>
        <div><dt>Incarichi</dt><dd>{numero(quanti)}</dd><span className="stat-note">a {numero(data.coverage.uniquePeople)} persone diverse</span></div>
        <div><dt>Compenso medio</dt><dd>{euro(Math.round(totale / quanti))}</dd><span className="stat-note">per incarico</span></div>
        <div><dt>Compenso più frequente</dt><dd>{euro(comune.compensationCents)}</dd><span className="stat-note">per {numero(comune.assignments)} incarichi su {numero(quanti)}</span></div>
      </dl>
      <Indice voci={[["progetti", "Progetti"], ["compensi", "Compensi"], ["elenco", "Elenco"], ["metodo", "Fonti"]]} />

      <Sezione id="progetti" titolo="Per quali progetti">
        <div className={dossier.due}>
          {programmi.map((p) => (
            <div key={p.id} data-progetto={p.id}>
              <h3 className={styles.titoletto}>{p.nome}</h3>
              <p className={dossier.cifra}>{importo(p.compensationCents)}</p>
              <div className={styles.barra} aria-hidden="true"><b style={{ width: `${(100 * p.compensationCents) / totale}%` }} /></div>
              <p>{pct(p.compensationCents, totale)} dei compensi e {numero(p.assignments)} incarichi, con un compenso medio di {euro(p.medio)}.</p>
              <p className={dossier.nota}>Contratti iniziati il {p.inizi.map((d) => longDate(d)).join(" e il ")}, fino al {longDate(p.fine)}.</p>
            </div>
          ))}
        </div>
      </Sezione>

      <Sezione id="compensi" titolo="Quanto riceve ogni incarico">
        <p>
          I compensi sono {numero(fasce.length)}, uguali per gruppi di incarichi. Quello da {euro(comune.compensationCents)} vale per {numero(comune.assignments)} persone, il {pct(comune.assignments, quanti)} del totale. Il più alto è {uno(fasce[0].compensationCents / fasce.at(-1)!.compensationCents)} volte il più basso, ma i contratti hanno durate diverse.
        </p>
        <BarreCifre larghe etichetta="Compensi per incarico" righe={fasce.map((f) => ({ id: String(f.compensationCents), nome: `${numero(f.assignments)} incarichi`, valore: f.compensationCents, cifra: euro(f.compensationCents), nota: `${importo(f.totalCents)} in tutto` }))} />
      </Sezione>

      <Sezione id="elenco" titolo="Chi ha ricevuto gli incarichi">
        <p>INDIRE pubblica per ogni persona il compenso, il periodo, la selezione e il decreto di nomina.</p>
        <details className="data-details">
          <summary>Tutti i {numero(quanti)} incarichi</summary>
          <div className="table-scroll" role="region" aria-label="Elenco completo degli incarichi PNRR di INDIRE" tabIndex={0}>
            <table className={`table ${styles.elenco}`}>
              <thead><tr><th scope="col">Persona</th><th scope="col">Progetto</th><th scope="col">Periodo</th><th scope="col">Sede</th><th scope="col" className="num">Compenso previsto</th><th scope="col">Selezione</th><th scope="col">Decreto</th></tr></thead>
              <tbody>
                {incarichi.map((a) => (
                  <tr key={a.id}>
                    <th scope="row">{a.firstName} {a.lastName}</th>
                    <td>{nomeProgetto.get(a.programId)}</td>
                    <td>dal {longDate(a.startDate)} al {longDate(a.endDate)}</td>
                    <td>{a.location ? SEDI[a.location] ?? a.location : "Non indicata"}</td>
                    <td className="num">{euro(a.compensation.valueCents)}</td>
                    <td>{a.selection}</td>
                    <td>{a.decree}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          Gli importi sono i compensi scritti nei contratti per l&apos;intera durata. La fonte non dice quanto è già stato pagato.
          L&apos;elenco di INDIRE contiene {numero(data.coverage.workbookAssignments)} incarichi: qui ci sono i {numero(quanti)} il cui oggetto cita il PNRR.
        </p>
        <p>Altri dati: <Link href="/pnrr" prefetch={false}>PNRR</Link> e <Link href="/incarichi" prefetch={false}>incarichi di tutta la pubblica amministrazione</Link>.</p>
        <Fonti
          aggiornato={data.generatedAt}
          nota="La pagina di INDIRE non indica una licenza di riuso."
          fonti={[
            { id: "pagina", nome: "Titolari di incarichi di collaborazione o consulenza", ente: "INDIRE", url: data.source.landingUrl, periodo: data.source.referencePeriod },
            { id: "elenco", nome: "Elenco degli incarichi, foglio di calcolo", ente: "INDIRE", url: data.source.resourceUrl, periodo: data.source.referencePeriod },
          ]}
        />
      </Sezione>
    </main>
  );
}
