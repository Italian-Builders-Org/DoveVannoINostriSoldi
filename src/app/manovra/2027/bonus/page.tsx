import { Analisi, BonusTable, carica, metadati } from "../parti";
import { Unavailable } from "@/app/studi/manovra-2027-2029/shared";
import styles from "@/app/studi/manovra-2027-2029/studio.module.css";

const PATH = "/manovra/2027/bonus";
const title = "I bonus della manovra 2027";
export const metadata = metadati(PATH, title, "I 24 bonus e aiuti della legge di bilancio 2027: a chi spettano, quanto valgono, quanto costano e in quale comma sono scritti.");

// One verified snapshot per instance, read at request time.
export const dynamic = "force-dynamic";

export default async function BonusPage() {
  const data = await carica();
  if (!data) return <Unavailable title={title} />;
  const people = data.bonus.filter((b) => b.gruppo === "persone"), firms = data.bonus.filter((b) => b.gruppo === "imprese");
  return (
    <Analisi data={data} path={PATH} titolo={title} fonti={["testo"]} note={<p>Le cifre sono quelle scritte nella legge. Dove il comma non indica il valore o il costo lo segnaliamo, senza stimarlo.</p>}
      intro={<>{data.bonus.length} bonus e aiuti, dagli over 75 agli allevatori di tacchini. Per ognuno trovi chi lo può avere, quanto vale e quanto lo Stato mette da parte.</>}>
      <section className={styles.section} id="persone" aria-labelledby="persone-title">
        <h2 id="persone-title">Per persone, famiglie e associazioni</h2>
        <BonusTable data={data} rows={people} caption={`${people.length} bonus per le persone`} />
      </section>
      <section className={styles.section} id="imprese" aria-labelledby="imprese-title">
        <h2 id="imprese-title">Per le imprese</h2>
        <BonusTable data={data} rows={firms} caption={`${firms.length} aiuti alle imprese`} />
      </section>
    </Analisi>
  );
}
