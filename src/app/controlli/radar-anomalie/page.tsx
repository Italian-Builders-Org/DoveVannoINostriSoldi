import Link from "next/link";

import { tryLoadAppaltiConcorrenza } from "@/lib/appalti-concorrenza-store";
import { buildControlliRadar, type ControlliRadarModel } from "@/lib/controlli-radar-anomalie";
import { integer } from "@/lib/format";
import { publicPageMetadata } from "@/lib/page-metadata";

import { CasiMappa } from "./casi-mappa";
import styles from "./radar-anomalie.module.css";

export const metadata = publicPageMetadata({
  path: "/controlli/radar-anomalie",
  title: "Da quasi zero a milioni, e poi di nuovo quasi zero",
  description:
    "Le imprese che hanno vinto milioni di euro di contratti pubblici in uno o due anni, e quasi niente prima e dopo: chi sono, dove hanno sede, chi compra e cosa.",
});

export const dynamic = "force-dynamic";

const ALTRI_CONTROLLI = [
  { href: "/appalti/concorrenza#senza-gara-title", titolo: "Affidamenti senza gara", testo: "Importi appena sotto la soglia, contratti spezzati, cifre impossibili nel registro." },
  { href: "/appalti/concorrenza#offerta-unica-title", titolo: "Gare con una sola offerta", testo: "Chi vince senza concorrenti e presso quali enti." },
  { href: "/spese/sanita/dispositivi", titolo: "Dispositivi medici", testo: "Quanto spende ogni azienda sanitaria e per cosa." },
  { href: "/pnrr", titolo: "Progetti PNRR", testo: "Dal progetto al finanziamento." },
] as const;

const SERIE = [
  { chiave: "soli", nome: "Senza concorrenti" },
  { chiave: "conConcorrenti", nome: "Con concorrenti" },
  { chiave: "covid", nome: "Contratti Covid" },
] as const;

function Anni({ anni }: { anni: ControlliRadarModel["anni"] }) {
  const max = Math.max(...anni.map((a) => a.soli + a.conConcorrenti + a.covid));
  return (
    <>
      <ul className={styles.legenda}>
        {SERIE.map((s) => (
          <li key={s.chiave}>
            <i data-serie={s.chiave} aria-hidden="true" />
            {s.nome}
          </li>
        ))}
      </ul>
      <div className={styles.anni} aria-hidden="true">
        {anni.map((a) => (
          <div key={a.anno} title={`${a.anno}: ${SERIE.map((s) => `${s.nome.toLowerCase()} ${a[s.chiave]}`).join(", ")}`}>
            <b>{a.soli + a.conConcorrenti + a.covid}</b>
            <span style={{ height: `calc((100% - 44px) * ${(a.soli + a.conConcorrenti + a.covid) / max})` }}>
              {[...SERIE].reverse().map((s) => (a[s.chiave] > 0 ? <i key={s.chiave} data-serie={s.chiave} style={{ flexGrow: a[s.chiave] }} /> : null))}
            </span>
            <small>
              <span>20</span>{a.anno.slice(2)}
            </small>
          </div>
        ))}
      </div>
      <details className="data-details">
        <summary>I numeri anno per anno</summary>
        <div className="table-scroll" role="region" aria-label="Salti per anno" tabIndex={0}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Anno</th>
                {SERIE.map((s) => (
                  <th key={s.chiave} scope="col" className="num">{s.nome}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {anni.map((a) => (
                <tr key={a.anno}>
                  <th scope="row">{a.anno}</th>
                  {SERIE.map((s) => (
                    <td key={s.chiave} className="num">{integer(a[s.chiave])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

export default async function RadarAnomaliePage() {
  const model = buildControlliRadar(await tryLoadAppaltiConcorrenza());
  const anno2020 = model?.anni.find((a) => a.anno === "2020");

  return (
    <main className={`shell page ${styles.page}`}>
      <div className="page-intro">
        <p className="eyebrow">Cosa controllare · Radar anomalie</p>
        <h1>Da quasi zero a milioni, e poi di nuovo quasi zero</h1>
        <p>
          Imprese che hanno vinto milioni di euro di contratti pubblici in uno o due anni, e quasi niente prima e dopo. Chi
          sono, dove hanno sede, che cosa hanno venduto e a chi.
        </p>
      </div>

      {!model || !anno2020 ? (
        <section className="notice" role="alert">
          <h2 className="panel-title">Dati non disponibili</h2>
          <p>I numeri non sono leggibili in questo momento. Riprova più tardi.</p>
        </section>
      ) : (
        <>
          <dl className={styles.numeri}>
            <div>
              <dt>imprese dal 2010 al 2024: almeno 3 milioni in uno o due anni, mai più di 300.000 euro l&apos;anno prima e dopo</dt>
              <dd>{integer(model.totale)}</dd>
            </div>
            <div>
              <dt>quelle che hanno vinto senza concorrenti: senza bando o con una sola offerta</dt>
              <dd>{integer(model.totaleSoli)}</dd>
            </div>
            <div>
              <dt>altre imprese, fuori dalle {integer(model.totale)}: il loro salto si spiega con il Covid</dt>
              <dd>{integer(model.totaleCovid)}</dd>
            </div>
          </dl>

          <section className="panel" aria-labelledby="casi-title">
            <h2 id="casi-title" className="panel-title">
              {integer(model.casi.length)} imprese, milioni in poco tempo e una sola offerta
            </h2>
            <p className={styles.testo}>
              Scegline una per vedere che cosa ha venduto, i suoi contratti dal 2007 al 2025 e dove si trova. Nome e importo
              sono confermati da due registri ufficiali, con scarti sotto lo 0,1%. Comparire qui non indica
              un&apos;irregolarità.
            </p>
            <CasiMappa casi={model.casi} />
            <p className={styles.nota}>
              L&apos;anno è quello della gara: il contratto può essere assegnato l&apos;anno dopo. Chi ha fatto il salto nel 2024 ha avuto solo un anno per vincere altri contratti: il dato può cambiare.
            </p>
          </section>

          <section className="notice scope-notice" aria-labelledby="leggere-title">
            <h2 id="leggere-title" className="panel-title">
              Un salto non è una colpa
            </h2>
            <ul className={styles.note}>
              <li>Un contratto può durare anni: chi lo ha vinto lavora ancora, anche se non ne ha vinti altri.</li>
              <li>Un&apos;azienda solida può aver sempre venduto ai privati e vincere la sua prima gara pubblica.</li>
              <li>Per costruire una ferrovia o un ospedale nasce spesso un consorzio nuovo, che poi si scioglie.</li>
              <li>Le cifre sono quelle dei contratti vinti, spesso su più anni. Non sono i soldi già pagati.</li>
            </ul>
          </section>

          <section className="panel" aria-labelledby="anni-title">
            <h2 id="anni-title" className="panel-title">
              Anno per anno
            </h2>
            <p className={styles.testo}>
              Quante imprese hanno fatto il salto. Nel 2020 sono {integer(anno2020.covid + anno2020.soli + anno2020.conConcorrenti)}:{" "}
              {integer(anno2020.covid)} hanno venduto per il Covid, con mascherine,
              tamponi, sanificazioni. L&apos;emergenza spiega quei contratti, quindi li contiamo a parte in ogni anno.
            </p>
            <Anni anni={model.anni} />
            <p className={styles.nota}>
              Il registro comincia nel 2007: nei primi anni alcune imprese sembrano nuove solo perché mancano i contratti più
              vecchi. Chi compare in due anni di fila è contato nel primo.
            </p>
          </section>

          <section className="panel" aria-labelledby="settori-title">
            <h2 id="settori-title" className="panel-title">
              In quali settori succede
            </h2>
            <ol className={styles.settori}>
              {model.settori.map((s) => (
                <li key={s.nome}>
                  <span>{s.nome}</span>
                  <i aria-hidden="true">
                    <b style={{ width: `${(100 * s.imprese) / Math.max(...model.settori.map((x) => x.imprese))}%` }} />
                  </i>
                  <strong>{integer(s.imprese)}</strong>
                </li>
              ))}
            </ol>
            <p className={styles.nota}>Numero di salti dal 2010 al 2024, senza il Covid.</p>
          </section>

          <section className="panel" aria-labelledby="altri-title">
            <h2 id="altri-title" className="panel-title">
              Altri controlli
            </h2>
            <ul className={styles.altri}>
              {ALTRI_CONTROLLI.map((c) => (
                <li key={c.href}>
                  <Link href={c.href} prefetch={false}>
                    <strong>{c.titolo}</strong>
                    <span>{c.testo}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <details className="data-details">
            <summary>Come sono scelti i casi e da dove vengono i dati</summary>
            <ul className={styles.note}>
              <li>{model.fonte.copertura}</li>
              <li>
                Per nome compaiono solo società e fondazioni italiane con una sola offerta e una sede trovata in una fonte
                aperta. Restano senza nome i grandi gruppi già noti, i consorzi nati per una gara e le imprese che portano il
                nome di una persona.
              </li>
              <li>
                Chi ha vinto in gruppo con altre imprese ha nella scheda l&apos;importo di tutto il gruppo: il registro non
                dice quanto spetta a ciascuna.
              </li>
              <li>{model.fonte.lacune}</li>
              <li>
                <a href={model.fonte.url} rel="noopener noreferrer">
                  {model.fonte.ente}, {model.fonte.nome}
                </a>
                , {model.fonte.licenza}. Conferme dalla{" "}
                <a href="https://ted.europa.eu/" rel="noopener noreferrer">Gazzetta europea degli appalti</a>, indirizzi dal
                registro IVA europeo, posizioni da OpenStreetMap.
              </li>
            </ul>
          </details>
        </>
      )}
    </main>
  );
}
