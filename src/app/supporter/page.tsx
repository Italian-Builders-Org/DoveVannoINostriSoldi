import { publicPageMetadata } from "@/lib/page-metadata";
import { BUY_ME_A_COFFEE_URL } from "@/lib/site";
import {
  INDIVIDUAL_SUPPORTERS,
  INDIVIDUAL_SUPPORTERS_OBSERVED_AT,
  SITE_SUPPORTERS,
} from "@/lib/supporters";
import styles from "../legal-page.module.css";

export const metadata = publicPageMetadata({
  path: "/supporter",
  title: "Chi ci sostiene",
  description: "Chi sostiene DoveVannoINostriSoldi con infrastruttura, tempo o community.",
});

export default function SupportersPage() {
  return (
    <main className={`shell page ${styles.page}`}>
      <div className="page-intro">
        <h1>Chi ci sostiene</h1>
        <p>
          Il sito resta indipendente e open source. Qui riconosciamo chi ci dà infrastruttura,
          tempo, una community in cui lavorare o un contributo individuale. Non sono fonti dei
          dati pubblici e non influenzano i numeri pubblicati.
        </p>
      </div>

      <section className="panel">
        <h2 className="panel-title">Donazioni individuali</h2>
        <p>
          Chi sostiene il progetto su{" "}
          <a href={BUY_ME_A_COFFEE_URL} target="_blank" rel="noreferrer">
            Buy Me a Coffee
          </a>{" "}
          aiuta a pagare compute e hosting. I numeri indicano unità compute acquistate, non importi
          in euro. Raggruppiamo i contributi quando il nome pubblico visualizzato coincide: non è
          una verifica dell&apos;identità reale. I sostegni anonimi o non attribuibili sono aggregati
          separatamente ({INDIVIDUAL_SUPPORTERS.length} voci). Il contributo resta volontario e non
          influenza i dati pubblicati.
        </p>
        <p>
          Dati pubblici osservati su Buy Me a Coffee il{" "}
          <time dateTime={INDIVIDUAL_SUPPORTERS_OBSERVED_AT}>29 agosto 2026</time>. Mostriamo solo
          nomi e messaggi pubblici.
        </p>
        <ul>
          {INDIVIDUAL_SUPPORTERS.map((supporter) => (
            <li key={supporter.name}>
              <strong>
                {supporter.href ? (
                  <a href={supporter.href} target="_blank" rel="noreferrer">
                    {supporter.name}
                  </a>
                ) : (
                  supporter.name
                )}
              </strong>
              {": "}
              {supporter.contribution}
            </li>
          ))}
        </ul>
        <p>
          <a className="btn btn-primary" href={BUY_ME_A_COFFEE_URL} target="_blank" rel="noreferrer">
            Buy me an AI compute
          </a>
        </p>
      </section>

      {SITE_SUPPORTERS.map((supporter) => (
        <section className="panel" key={supporter.href ?? supporter.name}>
          <h2 className="panel-title">{supporter.name}</h2>
          <p>{supporter.contribution}</p>
          {supporter.href ? (
            <p>
              <a className="link-external" href={supporter.href} target="_blank" rel="noreferrer">
                {new URL(supporter.href).hostname}
              </a>
            </p>
          ) : null}
        </section>
      ))}
    </main>
  );
}
