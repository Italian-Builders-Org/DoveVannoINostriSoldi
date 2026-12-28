import base from "@/data/generated/ritardi-treni-base.json";
import manifest from "@/data/generated/ritardi-treni.json";
import mapStyles from "@/app/comuni/mappa/mappa.module.css";
import { BrandIcon } from "@/components/brand-icons";
import { ImmersiveBar } from "@/components/immersive-bar";
import { publicPageMetadata } from "@/lib/page-metadata";
import { GROUPS, integer, type Cell, type GroupId, type TrainFiles } from "@/lib/ritardi-treni/data";
import { TrainMap } from "./train-map";
import styles from "./treni.module.css";

export const dynamic = "force-static";
export const metadata = publicPageMetadata({
  path: "/mappe/ritardi-treni",
  image: "/og/mappa-ritardi-treni.jpg",
  title: "Mappa dei ritardi dei treni",
  description: "Ritardi e fermate soppresse in 2.250 stazioni italiane dal 2020 al luglio 2026, su una mappa in 2D e 3D: anno per anno, mese per mese, stazione per stazione.",
});

const { coverage, source } = manifest;
const files: TrainFiles = {
  ground: base.file, stations: manifest.stations.file,
  series: Object.fromEntries(GROUPS.map(({ id }) => [id, manifest.series[id].file])) as Record<GroupId, string>,
  monthly: Object.fromEntries(Object.entries(manifest.monthly).map(([year, entry]) => [year, entry.file])),
  routes: manifest.routes.files.map((entry) => [entry.from, entry.file]),
  years: Object.keys(manifest.monthly), months: manifest.months, days: manifest.days as [number, number][],
  italy: manifest.italy as unknown as TrainFiles["italy"], italyMonths: manifest.italyMonths as unknown as Cell[],
};
const missingDays = manifest.days.reduce((sum, [covered, expected]) => sum + expected! - covered!, 0);

export default function TrainDelaysPage() {
  return (
    <main className={mapStyles.page} data-immersive-page="ritardi-treni">
      <h1 className={mapStyles.srOnly}>Mappa dei ritardi dei treni</h1>
      <ImmersiveBar map="ritardi-treni" sourcesTitle="Fonti e limiti della mappa"
        sources={
          <>
            <h3>Da dove vengono i dati</h3>
            <p>I ritardi sono raccolti ogni giorno da <a href={source.original} rel="noopener">TrainStats</a>. Le tabelle per stazione sono del progetto <a href={source.repository} rel="noopener">trainstats-dashboard</a> di DrElegantia, pubblicato con licenza GNU GPL v3: da lì viene anche l&apos;idea di questa mappa. La versione usata è <a href={`${source.repository}/tree/${source.commit}`} rel="noopener">{source.commit.slice(0, 7)}</a>.</p>
            <p>Né TrainStats né trainstats-dashboard sono affiliati a Trenitalia, RFI o a questo sito.</p>
            <h3>Che cosa è contato</h3>
            <p>{integer(coverage.stops)} fermate previste, dall&apos;11 gennaio 2020 al 26 luglio 2026. Un arrivo è in ritardo quando supera i 4 minuti. Le percentuali sono calcolate sugli arrivi con un orario registrato, le fermate soppresse su tutte le fermate previste.</p>
            <p>Un treno in ritardo conta in ogni stazione dove arriva tardi. I ritardi ufficiali delle imprese usano soglie diverse, quindi non sono confrontabili con questi.</p>
            <p>Una tratta comprende tutti i treni diretti che fermano nelle due stazioni, anche se iniziano o finiscono la corsa altrove. Il ritardo è quello all&apos;arrivo nella seconda. Le tratte sono {integer(manifest.routes.pairs)}, una per ogni direzione.</p>
            <h3>Che cosa manca</h3>
            <p>Dal primo all&apos;ultimo mese mancano {missingDays} giorni, quasi tutti a gennaio 2020, a dicembre 2025 e alla fine di luglio 2026. Le categorie della fonte non comprendono Italo.</p>
            <p>Una stazione è grigia quando ha meno di 300 arrivi misurati nell&apos;anno, o 25 nel mese. {coverage.stations - coverage.located} stazioni non hanno una posizione certa: sono nella ricerca e nelle classifiche, non sulla mappa. Bivi e posti di movimento sono contati solo nel totale nazionale.</p>
            <p>La fonte pubblica una tratta solo nei mesi con almeno 30 treni, e per anno la mostriamo da 100 arrivi misurati. I viaggi con cambio non ci sono.</p>
            <p>La fonte cambia i nomi di alcune stazioni nel tempo. Abbiamo ricondotto {integer(coverage.sourceNames)} grafie alle stazioni corrispondenti confrontando nomi, date e treni.</p>
            <h3>Mappa</h3>
            <p>Posizione delle stazioni e tracciato delle linee: <a href="https://www.openstreetmap.org/copyright" rel="noopener">© OpenStreetMap contributors</a>, ODbL. Regioni: ISTAT, 1 gennaio 2026, CC BY 4.0, geometria semplificata.</p>
            <h3>Fondi pubblici</h3>
            <p>Finanziamenti e pagamenti PNRR della componente «Investimenti sulla rete ferroviaria»: ReGiS, Italia Domani, 13 giugno 2026, CC BY 4.0. Sono fondi per la rete nazionale e non spiegano da soli i ritardi di una stazione.</p>
          </>
        }
      />
      <TrainMap files={files} />
      <footer className={styles.partner}>
        <span>In collaborazione con</span>
        <a href={source.repository} rel="noopener"><BrandIcon name="github" /><strong>DrElegantia/trainstats-dashboard</strong></a>
        <span className={styles.partnerData}>Dati: <a href={source.original} rel="noopener">TrainStats</a></span>
      </footer>
      <noscript><p className={mapStyles.noscript}>La mappa ha bisogno di JavaScript.</p></noscript>
    </main>
  );
}
