import { ImmersiveBar } from "@/components/immersive-bar";
import { publicPageMetadata } from "@/lib/page-metadata";
import { buildTrainstatsBundle } from "@/lib/trainstats/aggregate-bundle";
import { parseTrainstatsCsv } from "@/lib/trainstats/csv";
import { fetchTrainstatsText, loadTrainstatsManifest, TrainstatsFetchError } from "@/lib/trainstats/fetch";
import {
  TRAINSTATS_DASHBOARD_REPO,
  TRAINSTATS_SOURCE_URL,
} from "@/lib/trainstats/constants";

import mobilitaStyles from "../mobilita/mobilita.module.css";
import { RitardiTreniDashboard } from "./ritardi-treni-dashboard";
import styles from "./ritardi-treni.module.css";

export const metadata = publicPageMetadata({
  path: "/mappe/ritardi-treni",
  title: "Mappa dei ritardi",
  description:
    "Puntualità, ritardi medi e cancellazioni sui treni italiani, con mappa delle stazioni e classifiche per tratte, dai dati TrainStats.",
});

export const dynamic = "force-dynamic";

async function loadStationIndex() {
  const manifest = await loadTrainstatsManifest();
  const text = await fetchTrainstatsText(manifest.station_names_file ?? "station_names.csv");
  return parseTrainstatsCsv(text)
    .map((row) => ({
      cod: String(row.cod_stazione ?? "").trim(),
      nome: String(row.nome_stazione ?? "").trim(),
    }))
    .filter((row) => row.cod && row.nome);
}

function Unavailable() {
  return (
    <main className={`${mobilitaStyles.immersivePage} ${styles.page}`} data-immersive-page="ritardi-treni">
      <ImmersiveBar
        map="ritardi-treni"
        sourcesTitle="Fonti e limiti"
        sources={
          <p>
            I dati non sono raggiungibili dal mirror pubblico. Senza la tabella verificata non mostriamo numeri.
          </p>
        }
      />
      <div className={styles.dashboard}>
        <h1>Mappa dei ritardi</h1>
        <p>Dati temporaneamente non disponibili.</p>
      </div>
    </main>
  );
}

export default async function RitardiTreniPage() {
  const defaultYear = "2025";
  let initial;
  let stationIndex;
  try {
    const [manifest, bundle, stations] = await Promise.all([
      loadTrainstatsManifest(),
      buildTrainstatsBundle({
        year: defaultYear,
        categoria: "",
        monthFrom: 1,
        monthTo: 12,
      }),
      loadStationIndex(),
    ]);
    stationIndex = stations;
    initial = {
      query: { year: defaultYear, categoria: "", monthFrom: 1, monthTo: 12 },
      years: manifest.years,
      bundle,
    };
  } catch (error) {
    if (error instanceof TrainstatsFetchError) return <Unavailable />;
    throw error;
  }

  return (
      <main className={`${mobilitaStyles.immersivePage} ${styles.page}`} data-immersive-page="ritardi-treni">
        <ImmersiveBar
          map="ritardi-treni"
          sourcesTitle="Fonti, metodologia e licenze"
          sources={
            <>
              <h3>Dati</h3>
              <p>
                CSV giornalieri da{" "}
                <a href={TRAINSTATS_SOURCE_URL} rel="noopener noreferrer">
                  TrainStats
                </a>
                , aggregati come nella dashboard{" "}
                <a href={TRAINSTATS_DASHBOARD_REPO} rel="noopener noreferrer">
                  DrElegantia/trainstats-dashboard
                </a>{" "}
                (GPLv3). DVNS li legge dal mirror GitHub Pages con cache server, senza copiarli nel repository.
              </p>
              <h3>Cosa misura</h3>
              <p>
                Ritardi all&apos;arrivo, cancellazioni e soppressioni per categoria di treno, stazione e tratte
                origine-destinazione. Il ritardo medio non scende sotto zero; lo scostamento medio conserva il segno.
              </p>
              <h3>Limiti</h3>
              <p>
                Le percentuali per stazione con meno di 30 corse misurate vanno lette con cautela. La copertura su
                origine e destinazione sottorappresenta molte fermate intermedie.
              </p>
            </>
          }
        />
        <div className={styles.scrollMain}>
          <RitardiTreniDashboard initial={initial} stationIndex={stationIndex} />
        </div>
      </main>
  );
}