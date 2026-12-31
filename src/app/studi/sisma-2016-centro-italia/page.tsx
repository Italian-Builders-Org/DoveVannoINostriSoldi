import Link from "next/link";

import { publicPageMetadata } from "@/lib/page-metadata";
import { PUBLIC_SITE_URL } from "@/lib/site";
import { loadSisma2016Snapshot } from "@/lib/sisma-2016-centro-italia-store";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

import study from "../studies.module.css";
import styles from "./sisma-2016.module.css";

const PATH = "/studi/sisma-2016-centro-italia";
const title = "Sisma 2016 Centro Italia: dove sono i fondi e a che punto è la ricostruzione";
const description =
  "Stanziamenti, contributi concessi, opere pubbliche per fase, gare e pagamenti tracciati sul sisma del Centro Italia (Marche, Umbria, Lazio, Abruzzo), con dati Commissario, Invitalia e open data verificati al 2026.";

export const metadata = publicPageMetadata({
  path: PATH,
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

export const dynamic = "force-dynamic";

const eur = (cents: number) =>
  new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(cents / 100);
const whole = (n: number) => new Intl.NumberFormat("it-IT").format(n);
const day = (iso: string) => iso.split("-").reverse().join("/");

const REGIONE_LABEL: Record<string, string> = {
  MARCHE: "Marche",
  UMBRIA: "Umbria",
  LAZIO: "Lazio",
  ABRUZZO: "Abruzzo",
};

const MACRO_LABEL: Record<string, string> = {
  non_avviati: "Non avviati (FA_0)",
  pre_lavori: "Fasi amministrative e progettazione (FA_1-FA_6)",
  in_corso: "Lavori in corso (FA_7)",
  conclusi: "Conclusi o in collaudo (FA_8-FA_9)",
  rinunce: "Rinunce / revoche (FA_10)",
};

const DATASET_LINKS: { id: string; label: string }[] = [
  { id: "sisma-2016-quadro-fondi", label: "Quadro fondi per canale" },
  { id: "sisma-2016-privata-comune", label: "Privata per comune" },
  { id: "sisma-2016-pubblica-opere", label: "Opere pubbliche" },
  { id: "sisma-2016-gare", label: "Gare e aggiudicazioni (CIG)" },
  { id: "sisma-2016-pagamenti-cup", label: "Pagamenti SAL per CUP" },
  { id: "sisma-2016-opencup", label: "Schede OpenCUP" },
  { id: "sisma-2016-cup-cig", label: "Collegamenti CUP-CIG" },
  { id: "sisma-2016-ordinanze", label: "Ordinanze commissariali" },
];

export default function Sisma2016StudioPage() {
  const data = loadSisma2016Snapshot();
  const maxProgrammato = Math.max(...Object.values(data.pubblicaMacrofasi).map((r) => r.importoCents));

  return (
    <main className={`shell page ${study.page}`}>
      <header className={study.intro}>
        <p className={study.eyebrow}>Studio · Ricostruzione e emergenze</p>
        <h1>{title}</h1>
        <p>
          Dieci anni dopo i terremoti del 2016 e 2017, questa pagina riunisce i numeri ufficiali e gli open data
          che permettono di seguire i fondi per la ricostruzione privata e pubblica nelle quattro regioni
          coinvolte, senza mescolare stanziamenti, costi programmati, contributi concessi, aggiudicazioni e
          pagamenti.
        </p>
        <p className={study.meta}>
          Dati verificati il <time dateTime={data.updatedAt}>{day(data.updatedAt)}</time>
        </p>
      </header>

      <aside className={study.note}>
        <strong>Come leggere le cifre.</strong>{" "}
        {data.caveats[0]} I buchi ancora aperti (OpenCoesione per comune, RNA, emergenza abitativa storica)
        sono elencati in fondo: non riempiamo con stime.
      </aside>

      <section className={study.section}>
        <h2>Quadro per canale e stato del dato</h2>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Canale</th>
              <th scope="col">Stato</th>
              <th scope="col">Importo</th>
              <th scope="col">Aggiornamento</th>
            </tr>
          </thead>
          <tbody>
            {data.quadro.map((row) => (
              <tr key={`${row.canale}-${row.stato}`}>
                <td>{row.canale}</td>
                <td>{row.stato}</td>
                <td>{eur(row.importoCents)}</td>
                <td>{day(row.dataAggiornamento)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={study.section}>
        <h2>Ricostruzione privata per regione</h2>
        <p>Al 31 maggio 2026: richieste presentate, importi richiesti, concessi e liquidati dalla Cassa Depositi e Prestiti.</p>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Regione</th>
              <th scope="col">RCR approvate</th>
              <th scope="col">Concesso</th>
              <th scope="col">Liquidato CDP</th>
            </tr>
          </thead>
          <tbody>
            {data.privataRegioni.map((row) => (
              <tr key={row.regione}>
                <td>{REGIONE_LABEL[row.regione] ?? row.regione}</td>
                <td>{whole(row.rcrApprovate)}</td>
                <td>{eur(row.concessoCents)}</td>
                <td>{eur(row.liquidatoCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={study.section}>
        <h2>Opere pubbliche: fasi al 30 aprile 2026</h2>
        <p>
          Su 3.667 interventi programmati (esclusa la quota OC 126). La voce «avviato» del Commissario include
          anche le fasi solo amministrative: qui distinguiamo macrofasi.
        </p>
        <figure className={styles.figure}>
          <div className={styles.bars}>
            {Object.entries(data.pubblicaMacrofasi).map(([key, row]) => (
              <div key={key}>
                <div className={styles.barLabel}>
                  <span>{MACRO_LABEL[key] ?? key}</span>
                  <span>
                    {whole(row.interventi)} opere · {eur(row.importoCents)}
                  </span>
                </div>
                <div className={styles.track} aria-hidden="true">
                  <span
                    className={`${styles.fill}${key === "pre_lavori" ? ` ${styles.muted}` : ""}`}
                    style={{ width: `${(row.importoCents / maxProgrammato) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </figure>
      </section>

      <section className={study.section}>
        <h2>Appalti tracciati</h2>
        <p>
          Nel perimetro BDAP-MOP / ANAC collegato ai CUP del sisma risultano{" "}
          <strong>{whole(data.gare.righe)}</strong> righe gara, <strong>{whole(data.gare.cigUnici)}</strong> CIG
          unici e <strong>{whole(data.gare.cupConGara)}</strong> CUP con almeno una gara. Prima di sommare gli
          importi aggiudicati si deve deduplicare per CIG.
        </p>
        <p>
          Tabella interrogabile con CIG, CUP, stazione appaltante, aggiudicatario e importi:{" "}
          <Link href="/dati/sisma-2016-gare">dataset gare sisma 2016</Link>.
        </p>
      </section>

      {data.focusCamerino.privata && data.focusCamerino.pubblica ? (
        <section className={study.section}>
          <h2>Camerino (MC)</h2>
          <p>
            Privata: {eur(data.focusCamerino.privata.concessoCents)} concessi,{" "}
            {eur(data.focusCamerino.privata.liquidatoCents)} liquidati,{" "}
            {whole(data.focusCamerino.privata.cantieriInCorso)} cantieri ancora in corso. Pubblica:{" "}
            {whole(data.focusCamerino.pubblica.interventi)} interventi per{" "}
            {eur(data.focusCamerino.pubblica.programmatoCents)} programmati.
          </p>
        </section>
      ) : null}

      <section className={study.section}>
        <h2>Dataset aperti in DVNS</h2>
        <div className={styles.datasetLinks}>
          {DATASET_LINKS.map((link) => (
            <Link key={link.id} href={`/dati/${link.id}`}>
              {link.label}
            </Link>
          ))}
        </div>
      </section>

      <section className={study.section} id="metodo">
        <h2>Metodo, fonti e limiti</h2>
        <ul>
          <li>
            Fonti principali:{" "}
            <a href={data.sources.rapporto2026}>Rapporto Ricostruzione 2026</a>, consegna FOIA OnData del 23 luglio
            2026, relazioni della Corte dei conti per FSUE e PNC NextAppennino, BDAP-MOP e BDNCP ANAC.
          </li>
          <li>
            Ricostruzione pubblica al 30/04/2026, privata al 31/05/2026, sintesi PNC all&apos;11/11/2025: le date non
            sono allineate tra canali.
          </li>
          {data.gaps.map((gap) => (
            <li key={gap}>{gap}</li>
          ))}
        </ul>
        <p>
          Questa pagina non attribuisce responsabilità penali o amministrative: mostra cosa pubblicano le amministrazioni
          e dove i dati non consentono ancora un collegamento fino al pagamento.
        </p>
      </section>

      <StudyNewsletterCta />
    </main>
  );
}