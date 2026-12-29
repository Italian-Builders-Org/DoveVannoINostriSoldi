import Link from "next/link";

import { Colonne } from "@/components/dossier/colonne";
import dossier from "@/components/dossier/dossier.module.css";
import { importo, miliardi, uno } from "@/components/dossier/formato";
import { Sezione } from "@/components/dossier/parti";
import { getCachedSsnNationalHistory } from "@/lib/data/cached-ssn-history";
import type { SsnCceMetricId } from "@/lib/data/ssn-cce-contract";
import { compactEuroFromCents, longDate } from "@/lib/format";
import { publicPageMetadata } from "@/lib/page-metadata";
import type { SsnNationalHistory } from "@/lib/ssn-national-history";

// OpenBDAP is read at most every six hours, never once per visit.
export const revalidate = 21_600;
export const maxDuration = 60;

export const metadata = publicPageMetadata({
  path: "/spese/sanita/storico",
  title: "Quanto costano ASL e ospedali: la serie storica",
  description: "I costi delle aziende sanitarie pubbliche dal 2012 al 2024: personale, servizi acquistati, consulenze, collaborazioni e lavoro interinale.",
});

const VOCI: readonly (readonly [SsnCceMetricId, string, string])[] = [
  ["productionCosts", "Costi totali", "Tutti i costi della produzione."],
  ["purchasedServices", "Servizi acquistati", "Prestazioni sanitarie, farmaci in farmacia, medici di famiglia, pulizie e altri servizi."],
  ["personnelCost", "Personale dipendente", "Medici, infermieri, tecnici e amministrativi assunti."],
  ["healthcareWorkServices", "Lavoro sanitario esterno", "Consulenze, collaborazioni e interinali per attività sanitarie."],
  ["nonHealthcareWorkServices", "Altro lavoro esterno", "Consulenze, collaborazioni e interinali per attività non sanitarie."],
];

const variazione = (da: number, a: number) => `${a >= da ? "+" : "−"}${uno(Math.abs((100 * a) / da - 100))}%`;

function Serie({ history }: Readonly<{ history: SsnNationalHistory }>) {
  const righe = history.years;
  const [prima, ultima] = [righe[0], righe.at(-1)!];
  const anni = righe.map((r) => r.year);
  const serie = (v: SsnCceMetricId) => righe.map((r) => r.values[v]);
  const esterno = serie("healthcareWorkServices");
  const picco = esterno.indexOf(Math.max(...esterno));
  return (
    <>
      <dl className="stat-strip">
        {VOCI.slice(0, 4).map(([id, nome]) => <div key={id}><dt>{nome}, {ultima.year}</dt><dd>{miliardi(ultima.values[id])}</dd><span className="stat-note">{variazione(prima.values[id], ultima.values[id])} dal {prima.year}</span></div>)}
      </dl>
      <Sezione id="voci" titolo="Come sono cambiati i costi">
        <p>
          Dal {prima.year} al {ultima.year} i costi totali sono passati da {miliardi(prima.values.productionCosts)} a {miliardi(ultima.values.productionCosts)}.
          Il lavoro sanitario esterno ha toccato il massimo nel {anni[picco]}, con {miliardi(esterno[picco])}.
        </p>
        <div className={dossier.due} data-storico>
          {VOCI.slice(0, 4).map(([id, nome, spiega]) => (
            <figure key={id} data-voce={id}>
              <figcaption>{nome}</figcaption>
              <p className={dossier.cifra}>{importo(ultima.values[id])}</p>
              <Colonne anni={anni} valori={serie(id)} nome={nome} />
              <p className={dossier.nota}>{spiega} Erano {importo(prima.values[id])} nel {prima.year}.</p>
            </figure>
          ))}
        </div>
        <p className={dossier.nota}>Importi a prezzi correnti: una parte dell&apos;aumento dipende dall&apos;inflazione. Ogni grafico ha la propria scala. Le voci non coprono tutti i costi e non sommano al totale.</p>
      </Sezione>
      <Sezione id="tabella" titolo="Anno per anno">
        <div className="table-scroll" role="region" aria-label="Costi nazionali degli enti sanitari per anno" tabIndex={0}>
          <table className="table">
            <thead><tr><th scope="col">Anno</th>{VOCI.map(([id, nome]) => <th key={id} scope="col" className="num">{nome}</th>)}</tr></thead>
            <tbody>{[...righe].reverse().map((r) => <tr key={r.year}><th scope="row">{r.year}</th>{VOCI.map(([id]) => <td key={id} className="num">{compactEuroFromCents(r.values[id])}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </Sezione>
      <Sezione id="fonti" titolo="Fonti">
        <p>
          Conto economico consuntivo degli enti del Servizio sanitario nazionale, <a href={history.source.landingUrl} target="_blank" rel="noreferrer">{history.source.platform}</a>, licenza {history.source.license}.
          Sono costi di competenza: contano quando nascono, anche se il pagamento arriva dopo.
          {history.dataMode === "snapshot" && ` In questo momento la fonte non risponde: questi dati sono stati controllati il ${longDate(history.source.observedAt)}.`}
        </p>
        <ul className={dossier.fonti}>
          {[...righe].reverse().map((r) => <li key={r.year}><a className="link-external" href={r.provenance.csvUrl} target="_blank" rel="noreferrer">Dati {r.year}</a><small>Aggiornati dalla fonte il {longDate(r.provenance.dataUpdatedAt)}</small></li>)}
        </ul>
      </Sezione>
    </>
  );
}

export default async function StoricoPage() {
  let history: SsnNationalHistory | null = null;
  try {
    history = await getCachedSsnNationalHistory();
  } catch (error) {
    console.error("Serie storica SSN non disponibile", error);
  }
  return (
    <main className={`shell page ${dossier.pagina}`}>
      <div className="page-intro">
        <h1>Quanto costano ASL e ospedali: la serie storica</h1>
        <p>I conti nazionali delle aziende sanitarie pubbliche, anno per anno. I dati per Regione e per ospedale sono nella pagina <Link href="/spese/sanita">Sanità</Link>.</p>
      </div>
      {history ? <Serie history={history} /> : <p role="alert">I dati non sono arrivati. Riprova tra qualche minuto.</p>}
    </main>
  );
}
