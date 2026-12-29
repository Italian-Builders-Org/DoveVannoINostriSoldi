import dossier from "@/components/dossier/dossier.module.css";
import { euro, importo, numero, uno } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { leggiConsulenze } from "@/lib/consulenze-voci";
import { publicPageMetadata } from "@/lib/page-metadata";
import { rgsConsultingSnapshot } from "@/lib/rgs-consulting-snapshot";

import styles from "./consulenze.module.css";
import { VociConsulenza } from "./voci";

// Static page: the data are read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/spese/consulenze",
  title: "Quanto spendono i ministeri in consulenze",
  description: "Consulenze, studi e collaborazioni pagati dai ministeri nel 2024 e nel 2025, ministero per ministero e voce per voce, dal Rendiconto generale dello Stato.",
  alternates: { canonical: "/spese/consulenze" },
});

export default function ConsulenzePage() {
  const { anni, voci, ministeri, totale, studi, collaborazioni } = leggiConsulenze();
  const [prima, dopo] = anni;
  const massimo = Math.max(...ministeri.flatMap((m) => m.pagato));
  const pagate = voci.filter((v) => v.pagato[1]).length;
  const variazione = 100 * (totale[1] / totale[0] - 1);
  const { source } = rgsConsultingSnapshot;
  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Quanto spendono i ministeri in consulenze</h1>
        <p>Studi, consulenze e collaborazioni pagati dai ministeri nel {prima} e nel {dopo}, dal Rendiconto generale dello Stato.</p>
      </header>
      <dl className="stat-strip">
        <div><dt>Pagati nel {dopo}</dt><dd>{importo(totale[1])}</dd><span className="stat-note">erano {importo(totale[0])} nel {prima}</span></div>
        <div><dt>In un anno</dt><dd>{variazione > 0 ? "+" : "−"}{uno(Math.abs(variazione))}%</dd><span className="stat-note">{euro(Math.abs(totale[1] - totale[0]))} in {variazione > 0 ? "più" : "meno"}</span></div>
        <div><dt>Consulenze e studi</dt><dd>{importo(studi[1])}</dd><span className="stat-note">{dopo}, erano {importo(studi[0])}</span></div>
        <div><dt>Collaborazioni</dt><dd>{importo(collaborazioni[1])}</dd><span className="stat-note">{dopo}, erano {importo(collaborazioni[0])}</span></div>
      </dl>
      <Indice voci={[["ministeri", "Ministeri"], ["voci", "Voci di spesa"], ["metodo", "Fonti"]]} />

      <Sezione id="ministeri" titolo="Ministero per ministero">
        <p>I primi due ministeri, {ministeri[0].nome} ed {ministeri[1].nome}, pagano insieme {importo(ministeri[0].pagato[1] + ministeri[1].pagato[1])}, il {uno((100 * (ministeri[0].pagato[1] + ministeri[1].pagato[1])) / totale[1])}% del totale {dopo}.</p>
        <ul className={dossier.legenda} aria-label="Legenda"><li><i className={styles.dopo} aria-hidden="true" />{dopo}</li><li><i className={styles.prima} aria-hidden="true" />{prima}</li></ul>
        <ol className={styles.ministeri}>
          {ministeri.map((m) => (
            <li key={m.nome} data-ministero={m.nome}>
              <span>{m.nome}</span>
              <i aria-hidden="true"><b className={styles.dopo} style={{ width: `${(100 * m.pagato[1]) / massimo}%` }} /><b className={styles.prima} style={{ width: `${(100 * m.pagato[0]) / massimo}%` }} /></i>
              <strong>{importo(m.pagato[1])}<small>{importo(m.pagato[0])} nel {prima}</small></strong>
            </li>
          ))}
        </ol>
      </Sezione>

      <Sezione id="voci" titolo="Per che cosa pagano">
        <p>Il bilancio ha {numero(voci.length)} voci di questo tipo. Nel {dopo} i ministeri hanno pagato qualcosa su {numero(pagate)}.</p>
        <VociConsulenza anni={anni} voci={voci} ministeri={ministeri.map((m) => m.nome).sort((a, b) => a.localeCompare(b, "it"))} />
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          Sono i pagamenti fatti nell&apos;anno dai ministeri, anche per impegni presi negli anni precedenti. Regioni, Comuni e altri enti non sono compresi.
          Il conto tiene insieme due categorie ufficiali: consulenze, analisi e studi, e lavoro parasubordinato, cioè le collaborazioni e alcuni contratti a termine.
        </p>
        <p>Il Rendiconto riporta il totale di ogni voce: non dice chi ha ricevuto i soldi né quanti sono i contratti. Alcune voci comprendono anche spese di altro genere, come indica il loro nome.</p>
        <Fonti
          aggiornato={source.observedAt.slice(0, 10)}
          fonti={source.resources.map((r) => ({ id: String(r.year), nome: `Rendiconto generale dello Stato ${r.year}`, ente: "Ragioneria generale dello Stato", url: r.landingUrl, periodo: "dettaglio per piano di gestione" }))}
        />
      </Sezione>
    </main>
  );
}
