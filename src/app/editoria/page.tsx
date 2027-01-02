import Link from "next/link";

import { importo, numero } from "@/components/dossier/formato";
import { totale, vociClassifica } from "@/lib/editoria-beneficiari";
import { loadBeneficiari } from "@/lib/editoria-beneficiari-store";
import { publicPageMetadata } from "@/lib/page-metadata";
import { PUBLIC_SITE_URL } from "@/lib/site";

import { Classifica, type Elenco } from "./classifica";
import report from "@/app/studi/manovra-2027-2029/studio.module.css";
import shared from "@/components/editoria.module.css";
import styles from "./editoria.module.css";

const PATH = "/editoria";
const title = "Contributi a giornali, radio e TV: chi li riceve";
const description = "Testata per testata, i contributi pubblici a giornali, radio e TV locali e le compensazioni a Poste Italiane, dagli elenchi ufficiali.";
export const metadata = publicPageMetadata({
  path: PATH, title, description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

export default function ChiRicevePage() {
  const data = loadBeneficiari();
  const testate = vociClassifica(data, "testate");
  const locali = vociClassifica(data, "locali");
  const { anni, annoAnticipo } = data.diretti;
  const ultimo = anni.length - 1;
  const poste = data.poste.at(-1)!;
  const massimoPoste = Math.max(...data.poste.map((p) => p.pagatoCent));
  const elenchi: Elenco[] = [
    { id: "testate", nome: "Giornali e radio", colonne: [...anni.map(String), `${annoAnticipo} anticipo`], iniziale: ultimo, categorie: data.diretti.categorie.map(({ id, nome }) => ({ id, nome })), voci: testate },
    { id: "locali", nome: "Radio e TV locali", colonne: [String(data.locali.annualita)], iniziale: 0, categorie: data.locali.categorie.map(({ id, nome }) => ({ id, nome })), voci: locali },
  ];

  return (
    <main className={`shell ${report.report}`}>
      <header className={report.hero}>
        <p className={report.eyebrow}>Giornali, radio e TV</p>
        <h1>Chi riceve i contributi</h1>
        <dl className={shared.numeri}>
          <div><dt>Giornali e radio</dt><dd>{importo(totale(testate, ultimo))}</dd><small>Anno {anni[ultimo]}</small></div>
          <div><dt>Radio e TV locali</dt><dd>{importo(totale(locali, 0))}</dd><small>Assegnati {data.locali.annualita}</small></div>
          <div><dt>Poste Italiane</dt><dd>{importo(poste.pagatoCent)}</dd><small>Pagati nel {poste.anno}</small></div>
        </dl>
      </header>

      <section className={report.section} id="classifica" aria-labelledby="classifica-title">
        <h2 id="classifica-title">Classifica</h2>
        <Classifica elenchi={elenchi} />
        <p className={report.note}>Giornali: anno di competenza, pagato l’anno dopo. Radio e TV locali: importi assegnati in graduatoria.</p>
      </section>

      <section className={report.section} id="poste" aria-labelledby="poste-title">
        <h2 id="poste-title">Poste Italiane</h2>
        <p className={report.note}>Sconti postali agli editori, per anno di pagamento. Un anno può saldare trimestri precedenti.</p>
        <ol className={styles.colonne}>
          {data.poste.map((p) => (
            <li key={p.anno}>
              <strong>{importo(p.pagatoCent)}</strong>
              <span aria-hidden="true"><b style={{ height: `${(100 * p.pagatoCent) / massimoPoste}%` }} /></span>
              <small>{p.anno}</small>
            </li>
          ))}
        </ol>
      </section>

      <section className={report.section} id="stanziato" aria-labelledby="stanziato-title">
        <h2 id="stanziato-title">Quanto si stanzia</h2>
        <Link className={shared.rinvio} href="/manovra/2027/editoria" prefetch={false}><strong>Manovra 2027</strong><span>Editoria e Rai, dal 2022</span><b aria-hidden="true">→</b></Link>
      </section>

      <section className={report.section} id="fonti" aria-labelledby="fonti-title">
        <h2 id="fonti-title">Fonti</h2>
        <details className={shared.piega}>
          <summary>{numero(data.fonti.length)} elenchi ufficiali</summary>
          <ul className={report.sources}>
            {data.fonti.map((f) => <li key={f.id}><a href={f.url} target="_blank" rel="noreferrer">{f.label}</a></li>)}
          </ul>
        </details>
      </section>
    </main>
  );
}
