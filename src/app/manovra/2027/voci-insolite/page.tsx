import Link from "next/link";

import { Analisi, carica, metadati, People } from "../parti";
import { biennio, elencoCommi, mln, pdfPage } from "@/lib/manovra-triennio";
import { Unavailable } from "@/app/studi/manovra-2027-2029/shared";
import styles from "@/app/studi/manovra-2027-2029/studio.module.css";

const PATH = "/manovra/2027/voci-insolite";
const title = "Le voci più insolite della manovra 2027";
export const metadata = metadati(PATH, title, "Le spese più insolite della legge di bilancio 2027 e degli ordini del giorno dei deputati: importo, a che cosa servono, comma e pagina dell’atto.");

// One verified snapshot per instance, read at request time.
export const dynamic = "force-dynamic";

export default async function VociInsolitePage() {
  const data = await carica();
  if (!data) return <Unavailable title={title} />;
  const byId = new Map(data.beneficiari.map((b) => [b.id, b]));
  const evidence = (group: string) => data.evidenza.filter((e) => e.gruppo === group).flatMap((e) => e.righe).map((id) => byId.get(id)!);
  const generic = data.beneficiari.filter((b) => b.generica);

  return (
    <Analisi data={data} path={PATH} titolo={title} fonti={["testo", "ordini"]}
      intro={<>Una voce insolita non è per forza uno spreco. Accanto a ognuna c&apos;è il comma o la pagina, così puoi leggere il testo e farti un&apos;idea.</>}>
      <section className={styles.section} id="curiosita" aria-labelledby="curiosita-title">
        <h2 id="curiosita-title">Scritte nella legge</h2>
        <ul className={styles.cards}>
          {data.curiosita.map((c) => (
            <li key={c.id}>
              <strong className={styles.cardFigure}>{c.importo}</strong>
              <h3>{c.titolo}</h3>
              <p>{c.testo}</p>
              <a href={pdfPage(data, "testo", c.pagina)} target="_blank" rel="noreferrer">{elencoCommi(c.commi)}, p. {c.pagina}</a>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.section} id="deputati" aria-labelledby="deputati-title">
        <h2 id="deputati-title">Scelte dai deputati</h2>
        <p className={styles.prose}>Dal fondo degli ordini del giorno: feste, chiese, acquisti e opere. L’importo è la somma di 2027 e 2028.</p>
        <div className={styles.columns}>
          <section aria-labelledby="feste-title"><h3 id="feste-title">Feste, eventi e prodotti tipici</h3><People data={data} rows={evidence("feste")} /></section>
          <div>
            <section aria-labelledby="chiese-title"><h3 id="chiese-title">Intorno alle chiese</h3><People data={data} rows={evidence("chiese")} /></section>
            <section aria-labelledby="acquisti-title"><h3 id="acquisti-title">Acquisti, corsi e opere</h3><People data={data} rows={evidence("acquisti")} /></section>
          </div>
        </div>
        <div className={styles.callout}>
          <h3>{generic.length} contributi non dicono per che cosa</h3>
          <p>Valgono {mln(Math.round(generic.reduce((a, b) => a + biennio(b), 0) / 1e7) / 10)} milioni in due anni. L&apos;atto indica solo formule come «attività proprie» o «attività istituzionali», senza un progetto. <Link href="/manovra/2027/contributi?categoria=generica#elenco" prefetch={false}>Vedi quali sono</Link>.</p>
        </div>
      </section>
      <p className={styles.links}><Link className="btn btn-primary" href="/manovra/2027/contributi" prefetch={false}>Esplora la mappa dei contributi</Link></p>
    </Analisi>
  );
}
