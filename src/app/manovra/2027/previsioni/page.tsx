import Link from "next/link";

import { Analisi, carica, fonte, metadati } from "../parti";
import type { Manovra2027Snapshot } from "@/lib/manovra-2027";
import { loadManovra2027, Manovra2027UnavailableError } from "@/lib/manovra-2027-store";
import { mln, segno } from "@/lib/manovra-triennio";
import { Colonne, Unavailable } from "@/app/studi/manovra-2027-2029/shared";
import styles from "@/app/studi/manovra-2027-2029/studio.module.css";

const PATH = "/manovra/2027/previsioni";
const title = "Manovra 2027: che cosa si prevede fino al 2029";
export const metadata = metadati(PATH, title, "Crescita, inflazione, lavoro, deficit e debito secondo le previsioni del Governo, e i conti di tutta la pubblica amministrazione dal 2025 al 2029: pensioni, sanità, stipendi, interessi.");

// One verified snapshot per instance, read at request time.
export const dynamic = "force-dynamic";

const VOCI: readonly [string, string][] = [
  ["pensioni", "Pensioni"], ["personale", "Stipendi pubblici"], ["consumi", "Acquisti di beni e servizi"], ["sanita", "Sanità (compresa nelle altre voci)"],
  ["altrePrestazioni", "Altri aiuti alle persone"], ["interessi", "Interessi sul debito"], ["investimenti", "Investimenti"],
];
const N1 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const perc = (v: number) => `${N1.format(v)}%`;

export default async function PrevisioniPage() {
  const data = await carica();
  let quadro: Manovra2027Snapshot;
  try {
    quadro = await loadManovra2027();
  } catch (error) {
    if (error instanceof Manovra2027UnavailableError) return <Unavailable title={title} />;
    throw error;
  }
  if (!data) return <Unavailable title={title} />;
  const serie = (id: string) => quadro.series.find((s) => s.id === id)!;
  const valore = (id: string, year: number) => serie(id).points.find((p) => p.year === year)!.value;
  const grafico = (id: string, sign = 1) => ({ anni: serie(id).points.map((p) => p.year), valori: serie(id).points.map((p) => sign * p.value), testo: perc });
  const pa = data.contoPa.mln;
  const billions = (v: number) => mln(Math.round(v / 100) / 10);
  const delta = (key: string) => pa[key][4] - pa[key][1];
  const pagina = <a href={`${fonte(data, "dpfp").url}#page=52`} target="_blank" rel="noreferrer">dossier di ottobre, p. 52</a>;
  const dossier = (id: string) => quadro.sources.find((s) => s.id === id)!;

  return (
    <Analisi data={data} path={PATH} titolo={title} occhiello="Manovra 2027 · previsioni del Governo di ottobre 2026" fonti={["dpfp"]}
      note={<><p>Sono previsioni del Governo di ottobre 2026: non tengono conto delle modifiche della Camera. Deficit e debito riguardano tutta la pubblica amministrazione, non solo lo Stato.</p>
        <p>Crescita, deficit, debito e lavoro: <a href={dossier("sintesi").url} target="_blank" rel="noreferrer">dossier di sintesi, pp. 6-7</a> e <a href={dossier("misure").url} target="_blank" rel="noreferrer">dossier sulle misure, p. 1</a>.</p></>}
      intro={<>Il Governo si aspetta una crescita bassa, dello {perc(valore("crescitaProgrammatica", 2027))} nel 2027, e un debito che, rispetto al PIL, comincia a scendere solo dal 2028.</>}>
      <section className={styles.section} id="economia" aria-labelledby="economia-title">
        <p className={styles.eyebrow}>L&apos;economia</p>
        <h2 id="economia-title">Dal 2027 crescita sotto l&apos;1%, con o senza manovra</h2>
        <p className={styles.prose}>Senza la manovra il PIL crescerebbe dello {perc(valore("crescitaTendenziale", 2027))} nel 2027. Con la manovra il Governo stima lo {perc(valore("crescitaProgrammatica", 2027))}.</p>
        <div className={styles.grafici}>
          <Colonne titolo="Crescita del PIL" label="Crescita del PIL reale con la manovra" {...grafico("crescitaProgrammatica")} />
          <Colonne titolo="Aumento dei prezzi" label="Inflazione" {...grafico("inflazione")} />
          <Colonne titolo="Disoccupazione" label="Tasso di disoccupazione" {...grafico("disoccupazione")} />
        </div>
        <p className={styles.note}>Per la disoccupazione il dossier non riporta il 2028.</p>
      </section>

      <section className={styles.section} id="conti" aria-labelledby="conti-title">
        <p className={styles.eyebrow}>Deficit e debito</p>
        <h2 id="conti-title">Il deficit sale al {perc(-valore("deficit", 2027))}, sopra la soglia europea del 3%</h2>
        <p className={styles.prose}>Il deficit è quanto la pubblica amministrazione spende più di quanto incassa in un anno. Senza la clausola che permette spese in più per difesa ed energia sarebbe al {perc(-valore("deficitSenzaClausola", 2027))}. Il debito è la somma di tutti i prestiti ancora da restituire.</p>
        <div className={styles.grafici}>
          <Colonne titolo="Deficit, in percentuale del PIL" label="Deficit in percentuale del PIL" {...grafico("deficit", -1)} />
          <Colonne titolo="Debito, in percentuale del PIL" label="Debito in percentuale del PIL" {...grafico("debitoPil")} />
          <Colonne titolo="Interessi, miliardi di euro" label="Interessi pagati da tutta la pubblica amministrazione, miliardi di euro" anni={data.contoPa.anni} valori={pa.interessi.map((v) => v / 1000)} testo={(v) => N1.format(v)} />
        </div>
        <p className={styles.prose}>Gli interessi passano da {N1.format(pa.interessi[1] / 1000)} miliardi nel 2026 a {N1.format(pa.interessi[4] / 1000)} nel 2029: {segno(delta("interessi"), billions(delta("interessi")))} miliardi in tre anni.</p>
      </section>

      <section className={styles.section} id="amministrazione" aria-labelledby="amministrazione-title">
        <p className={styles.eyebrow}>Tutta la pubblica amministrazione</p>
        <h2 id="amministrazione-title">Nel 2029 le pensioni costeranno {billions(delta("pensioni"))} miliardi più che nel 2026</h2>
        <p className={styles.prose}>Stato, INPS, Regioni, Comuni e ospedali insieme spendono {billions(pa.spese[2])} miliardi nel 2027. Sono i conti a leggi invariate, cioè prima della manovra.</p>
        <div className={styles.tableScroll} role="region" aria-label="Conti della pubblica amministrazione" tabIndex={0}>
          <table className={styles.table}>
            <caption>Miliardi di euro, prima della manovra</caption>
            <thead><tr><th scope="col">Voce</th>{data.contoPa.anni.map((y) => <th key={y} scope="col" className={styles.num}>{y}</th>)}<th scope="col" className={styles.num}>Dal 2026 al 2029</th></tr></thead>
            <tbody>
              {VOCI.map(([key, label]) => <tr key={key}><th scope="row">{label}</th>{pa[key].map((v, i) => <td key={data.contoPa.anni[i]} className={styles.num}>{N1.format(v / 1000)}</td>)}<td className={styles.num}>{segno(delta(key), N1.format(Math.abs(delta(key)) / 1000))}</td></tr>)}
              {[["spese", "Tutte le spese"], ["entrate", "Tutte le entrate"], ["saldo", "Differenza"]].map(([key, label]) => <tr key={key}><th scope="row"><strong>{label}</strong></th>{pa[key].map((v, i) => <td key={data.contoPa.anni[i]} className={styles.num}><strong>{N1.format(v / 1000).replace("-", "−")}</strong></td>)}<td className={styles.num}><strong>{segno(delta(key), N1.format(Math.abs(delta(key)) / 1000))}</strong></td></tr>)}
            </tbody>
          </table>
        </div>
        <p className={styles.note}>Le righe principali non sommano al totale: mancano le voci minori. Fonte: {pagina}.</p>
        <p className={styles.links}><Link href="/pil" prefetch={false}>Il PIL anno per anno</Link><Link href="/inflazione" prefetch={false}>L&apos;inflazione</Link></p>
      </section>
    </Analisi>
  );
}
