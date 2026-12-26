import Link from "next/link";

import { Analisi, carica, metadati, People } from "../parti";
import { biennio, mln, pdfPage, raggruppa, TIPO_LABELS, type TipoBeneficiario } from "@/lib/manovra-triennio";
import { Bars, Unavailable } from "@/app/studi/manovra-2027-2029/shared";
import styles from "@/app/studi/manovra-2027-2029/studio.module.css";

const PATH = "/manovra/2027/finanziamenti";
const title = "I soldi della manovra assegnati per nome";
export const metadata = metadati(PATH, title, "Enti, città ed eventi indicati per nome nella legge di bilancio 2027, e il fondo dei deputati: 798 contributi, per gruppo politico e per tipo di beneficiario.");

// One verified snapshot per instance, read at request time.
export const dynamic = "force-dynamic";

export default async function FinanziamentiPage() {
  const data = await carica();
  if (!data) return <Unavailable title={title} />;
  const fund = data.fondi.find((f) => f.comma === "875")!;
  const small = data.fondi.find((f) => f.comma === "877")!;
  const fundTotal = fund.dotazioneCent[0] + fund.dotazioneCent[1] + small.dotazioneCent[0] + small.dotazioneCent[1];
  const assigned = data.beneficiari.reduce((a, b) => a + biennio(b), 0);
  const types = raggruppa(data.beneficiari, (b) => b.tipo);
  const orders = [...data.ordini].sort((a, b) => b.cent[0] + b.cent[1] - a.cent[0] - a.cent[1]);
  const top = [...data.beneficiari].sort((a, b) => biennio(b) - biennio(a)).slice(0, 12);

  return (
    <Analisi data={data} path={PATH} titolo={title} fonti={["testo", "ordini", "deputati"]}
      note={<p>Gli atti della seduta riportano solo il cognome del primo firmatario. Nome e gruppo vengono dagli Open Data della Camera (17 settembre 2026).</p>}
      intro={<>Di solito una legge crea un fondo e poi si decide chi lo prende. Qui no: il nome è già scritto, nella legge o negli ordini del giorno accolti insieme alla manovra.</>}>
      <section className={styles.section} id="nominati" aria-labelledby="nominati-title">
        <p className={styles.eyebrow}>Dentro la legge</p>
        <h2 id="nominati-title">I soldi con il nome scritto accanto</h2>
        <p className={styles.prose}>In {data.nominati.length} casi il testo indica già l’ente, la città o l’evento che riceve i soldi.</p>
        <ul className={`${styles.people} ${styles.named}`}>
          {data.nominati.map((n) => (
            <li key={n.nome}>
              <span><strong>{n.nome}</strong><small>{n.scopo} · <a href={pdfPage(data, "testo", n.pagina)} target="_blank" rel="noreferrer">comma {n.comma}, p. {n.pagina}</a></small></span>
              <span>{n.spesa}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.section} id="fondo" aria-labelledby="fondo-title">
        <p className={styles.eyebrow}>Commi 875-877</p>
        <h2 id="fondo-title">Il fondo dei deputati: {data.beneficiari.length} contributi in {data.ordini.length} ordini del giorno</h2>
        <p className={styles.prose}>
          La manovra crea due fondi per 2027 e 2028, in tutto {mln(Math.round(fundTotal / 1e8 * 10) / 10)} milioni. Come spenderli lo indicano dieci ordini del giorno, accolti alla Camera il 22 dicembre con il parere favorevole del Governo. Contengono nomi e importi per
          {" "}{mln(Math.round(assigned / 1e8 * 10) / 10)} milioni. Sono indicazioni: i soldi arrivano solo dopo i decreti dei ministeri, attesi entro 60 giorni dalla legge.
        </p>
        <div className={styles.columns}>
          <section aria-labelledby="gruppi-title">
            <h3 id="gruppi-title">Per ordine del giorno</h3>
            <Bars label="Importo 2027 e 2028 per ordine del giorno" rows={orders.map((o) => ({ id: String(o.numero), label: `${o.gruppo}, n. ${o.numero}`, detail: <>primo firmatario <a href={o.scheda} target="_blank" rel="noreferrer">{o.firma}</a> · {o.righe} {o.righe === 1 ? "contributo" : "contributi"}</>, value: o.cent[0] + o.cent[1], text: `${mln(Math.round((o.cent[0] + o.cent[1]) / 1e7) / 10)} mln` }))} />
          </section>
          <section aria-labelledby="tipi-title">
            <h3 id="tipi-title">Per tipo di beneficiario</h3>
            <Bars label="Importo 2027 e 2028 per tipo di beneficiario" rows={types.map((t) => ({ id: t.key, label: TIPO_LABELS[t.key as TipoBeneficiario], detail: `${t.righe} contributi`, value: t.cent, text: `${mln(Math.round(t.cent / 1e7) / 10)} mln` }))} />
          </section>
        </div>

        <h3>Gli importi più alti</h3>
        <People data={data} rows={top} />
        <p className={styles.links}><Link className="btn btn-primary" href="/manovra/2027/contributi" prefetch={false}>Cerca tra tutti i {data.beneficiari.length} contributi</Link></p>
      </section>
    </Analisi>
  );
}
