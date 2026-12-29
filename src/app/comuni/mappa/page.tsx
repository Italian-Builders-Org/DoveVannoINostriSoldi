import manifest from "@/data/generated/comuni-map.json";
import { ImmersiveBar, ImmersiveCrumb } from "@/components/immersive-bar";
import { SitePageLink } from "@/components/site-page-link";
import type { MapFiles } from "@/lib/comuni-map/data";
import { MAP_METRICS, METRIC_GROUPS } from "@/lib/comuni-map/metrics";
import { publicPageMetadata } from "@/lib/page-metadata";
import { ComuniMap } from "./comuni-map";
import styles from "./mappa.module.css";

export const metadata = publicPageMetadata({
  path: "/comuni/mappa",
  image: "/og/mappa-dei-comuni.jpg",
  title: "Mappa dei Comuni italiani",
  description: "I 7.894 Comuni italiani su una mappa in 2D e 3D: spese, entrate, servizi, appalti, PNRR, personale, redditi e popolazione, con 53 dati a confronto.",
});

const pick = (entries: Record<string, { file: string }>) => Object.fromEntries(Object.entries(entries).map(([id, entry]) => [id, entry.file]));
const files: MapFiles = {
  geometry: manifest.geometry.file, listing: manifest.listing.file, values: pick(manifest.values), sheets: pick(manifest.sheets), years: manifest.years,
  openYearUntil: new Date(manifest.coverage["siope-pay-2026"].observedAt).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
};
export default function ComuniMapPage() {
  return (
    <main className={styles.page} data-immersive-page="comuni">
      <h1 className={styles.srOnly}>Mappa dei Comuni italiani</h1>
      <ImmersiveBar map="comuni" crumb={<ImmersiveCrumb>Mappa d&apos;Italia</ImmersiveCrumb>}
        actions={<SitePageLink className="header-action" href="/comuni">Cerca un Comune</SitePageLink>}
        sourcesTitle="Fonti e limiti della mappa"
        sources={
          <>
            <p>I valori sono gli stessi del dossier di ogni Comune. Un Comune senza dato resta grigio e piatto: il dato manca, non è zero.</p>
            <h3>Come si legge</h3>
            <p>Il colore segue la posizione in classifica: ogni sfumatura copre circa lo stesso numero di Comuni. L&apos;altezza segue il valore. Per i totali cresce con la radice quadrata, altrimenti le grandi città coprirebbero tutto il resto.</p>
            <p>Per province e Regioni gli importi sono somme, le quote sono ricalcolate sulle somme. Indice, ritardi, servizi offerti, raccolta differenziata, quote ANAC, altitudine e indici demografici usano il Comune mediano.</p>
            <h3>Fonti</h3>
            <ul>{METRIC_GROUPS.map((group) => <li key={group}><strong>{group}</strong><p>{[...new Set(MAP_METRICS.filter((item) => item.group === group).map((item) => item.source))].join(". ")}.</p></li>)}</ul>
            <p>Gli importi per abitante usano i residenti ISTAT, quelli SIOPE la popolazione indicata dalla stessa banca dati. Per i Comuni nati da fusioni recenti gli importi dei Comuni di origine sono sommati.</p>
            <p>Confini amministrativi a fini statistici: ISTAT, 1 gennaio 2026, CC BY 4.0; geometria semplificata da DoveVannoINostriSoldi.</p>
          </>
        }
      />
      <ComuniMap files={files} />
      <noscript><p className={styles.noscript}>La mappa ha bisogno di JavaScript. Gli stessi dati sono nel dossier di ogni Comune: <a href="/comuni">cerca il tuo</a>.</p></noscript>
    </main>
  );
}
