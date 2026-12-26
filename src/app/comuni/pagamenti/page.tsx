import flows from "@/data/generated/comuni-map-flows.json";
import manifest from "@/data/generated/comuni-map.json";
import { ImmersiveBar, ImmersiveCrumb } from "@/components/immersive-bar";
import { SitePageLink } from "@/components/site-page-link";
import type { MapFiles } from "@/lib/comuni-map/data";
import type { FlowFiles } from "@/lib/comuni-map/flows";
import { integer } from "@/lib/comuni-map/metrics";
import { publicPageMetadata } from "@/lib/page-metadata";
import { ComuniMap } from "../mappa/comuni-map";
import styles from "../mappa/mappa.module.css";

export const metadata = publicPageMetadata({
  path: "/comuni/pagamenti",
  title: "Mappa dei pagamenti dei Comuni",
  description: "Da chi arrivano e a chi vanno i soldi dei 7.894 Comuni italiani: Stato, Regioni, Unione europea e fornitori, mese per mese dal 2024.",
});

const files: MapFiles = { geometry: manifest.geometry.file, listing: manifest.listing.file, values: {}, sheets: {}, years: manifest.years, openYearUntil: "" };
const flowFiles: FlowFiles = {
  summary: flows.summary.file, sheets: Object.fromEntries(Object.entries(flows.sheets).map(([code, entry]) => [code, entry.file])), years: flows.years, contractYears: flows.contractYears, dot: flows.dotEuro,
  openYearUntil: new Date(flows.observedAt).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
};

export default function ComuniPaymentsPage() {
  return (
    <main className={styles.page} data-immersive-page="comuni">
      <h1 className={styles.srOnly}>Mappa dei pagamenti dei Comuni</h1>
      <ImmersiveBar map="comuni" crumb={<ImmersiveCrumb>Pagamenti</ImmersiveCrumb>}
        actions={<SitePageLink className="header-action" href="/comuni/mappa">Torna alla mappa</SitePageLink>}
        sourcesTitle="Fonti e limiti della mappa"
        sources={
          <>
            <p>Incassi e pagamenti sono movimenti di cassa SIOPE, divisi per il tipo di controparte indicato dal codice di ogni movimento. Stato, Regioni ed estero si muovono sulla mappa; le altre voci restano nell&apos;elenco, perché la fonte non dice dove si trova chi paga o chi riceve. I dati SIOPE sono quelli del 19 dicembre 2026. Per 2024 e 2025 la mappa dei Comuni usa l&apos;edizione del 17 settembre: cambiano gli importi di Falconara Albanese, Rocchetta Nervina, Trapani, Ventimiglia di Sicilia, Bidonì e Mombercelli.</p>
            <p>Per i fornitori usiamo i contratti aggiudicati pubblicati da ANAC e la sede legale indicata da Consip. Contiamo la base di gara quando l&apos;importo aggiudicato la supera. Escludiamo gli importi più alti di tutti i pagamenti annuali del Comune e quelli che ripetono il valore di un intero accordo quadro: nel 2025 sono {integer(flows.coverage["anac-2025"].rules["oltre-bilancio"] + flows.coverage["anac-2025"].rules["valore-dell-accordo"])} aggiudicazioni.</p>
            <p>Nella vista nazionale ogni punto vale {integer(flows.dotEuro / 1e6)} milioni di euro. Lo Stato paga da Roma, ogni Regione dal suo capoluogo. I fondi europei e dall&apos;estero entrano da nord. Le linee sommano i Comuni di una provincia e arrivano a quello più popoloso. I soldi delle Regioni e i contratti dentro la stessa provincia sono punti senza linea.</p>
            <p>Confini amministrativi a fini statistici: ISTAT, 1 gennaio 2026, CC BY 4.0; geometria semplificata da DoveVannoINostriSoldi.</p>
          </>
        }
      />
      <ComuniMap files={files} flowFiles={flowFiles} />
      <noscript><p className={styles.noscript}>La mappa ha bisogno di JavaScript. Le spese di ogni Comune sono anche nel suo dossier: <a href="/comuni">cerca il tuo</a>.</p></noscript>
    </main>
  );
}
