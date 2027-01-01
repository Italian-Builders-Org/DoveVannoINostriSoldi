import Link from "next/link";

import dossier from "@/components/dossier/dossier.module.css";
import { numero, uno } from "@/components/dossier/formato";
import { Collegamenti, Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { prestiti, riassunto, type Anno } from "@/lib/deficit-prestiti-contract";
import { loadDeficitPrestiti } from "@/lib/deficit-prestiti-store";
import { publicPageMetadata } from "@/lib/page-metadata";
import { PUBLIC_SITE_URL } from "@/lib/site";
import { somma } from "@/lib/unione-europea-formato";

import { ConfrontoAnni, type Colore, type Serie } from "./confronto-anni";
import styles from "./deficit-e-prestiti.module.css";

// Static page: the snapshot is read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

const PATH = "/studi/deficit-e-prestiti";
const title = "Deficit pubblico e prestiti delle banche, anno per anno";
const description =
  "Il deficit dell'Italia e i prestiti delle banche a famiglie e imprese, tolti i rimborsi, dal 2004 al 2025. Con gli interessi sul debito, la tabella completa e le fonti Eurostat e BCE.";

export const metadata = publicPageMetadata({
  path: PATH,
  image: "/og/deficit-e-prestiti.jpg",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

const meno = (n: number) => numero(n).replace("-", "−");
const quota = (n: number, pil: number) => `${uno((100 * n) / pil).replace("-", "−")}% del PIL`;

export default function DeficitPrestitiPage() {
  const dati = loadDeficitPrestiti();
  const { anni, inCorso } = dati;
  const r = riassunto(dati), primo = anni[0], ora = anni.at(-1)!;
  const anno = (n: number) => anni.find((a) => a.anno === n)!;
  const picco = anno(2007), ultimoCalo = anno(r.prestitiNegativi.at(-2)!);
  const conInteressiSopra = anni.length - r.interessiSotto.length;
  const serie = (nome: string, colore: Colore, leggi: (a: Anno) => number): Serie => ({ nome, colore, valori: anni.map(leggi) });
  const comuni = { anni: anni.map((a) => a.anno), pil: anni.map((a) => a.pil) };

  return (
    <main className={`shell page ${dossier.pagina} ${styles.pagina}`}>
      <header className="page-intro">
        <h1>{title}</h1>
        <p>Nel {ora.anno} il deficit è stato di {somma(ora.deficit)} di euro. Nello stesso anno le banche hanno dato a famiglie e imprese {somma(prestiti(ora))} di prestiti in più di quanto hanno ricevuto in rimborsi.</p>
      </header>
      <dl className="stat-strip" aria-label={`I numeri principali del ${ora.anno}`}>
        <div><dt>Deficit nel {ora.anno}</dt><dd data-stat="deficit">{somma(ora.deficit)}</dd><span className="stat-note">{quota(ora.deficit, ora.pil)}</span></div>
        <div><dt>Prestiti netti nel {ora.anno}</dt><dd data-stat="prestiti">{somma(prestiti(ora))}</dd><span className="stat-note">{quota(prestiti(ora), ora.pil)}</span></div>
        <div><dt>Di cui alle imprese</dt><dd data-stat="imprese">{somma(ora.imprese)}</dd><span className="stat-note">nuovi prestiti meno rimborsi</span></div>
        <div><dt>Di cui alle famiglie</dt><dd data-stat="famiglie">{somma(ora.famiglie)}</dd><span className="stat-note">nuovi prestiti meno rimborsi</span></div>
      </dl>
      <Indice voci={[["confronto", "Il confronto"], ["chi", "Imprese e famiglie"], ["interessi", "Deficit e interessi"], ["tabella", "Tutti i numeri"], ["leggere", "Come leggere i dati"], ["fonti", "Fonti"]]} />

      <Sezione id="confronto" titolo={`Dal ${r.svolta + 1} il deficit supera i nuovi prestiti`}>
        <p>Dal {primo.anno} al {r.svolta} i prestiti netti a famiglie e imprese sono stati ogni anno più alti del deficit. Nel {picco.anno} valevano {somma(prestiti(picco))}, contro {uno(picco.deficit / 1000)} di deficit.</p>
        <p>Dal {r.svolta + 1} è sempre il contrario. In {r.prestitiNegativi.length} anni i prestiti netti sono stati negativi: i rimborsi hanno superato i nuovi prestiti. Nel {ultimoCalo.anno} la differenza è stata di {somma(-prestiti(ultimoCalo))}, mentre il deficit era di {somma(ultimoCalo.deficit)}.</p>
        <ConfrontoAnni id="confronto" {...comuni} serie={[serie("Deficit", "deficit", (a) => a.deficit), serie("Prestiti netti", "prestiti", prestiti)]} nota="Sotto lo zero i rimborsi superano i nuovi prestiti. Importi dell'epoca, senza correggere l'inflazione." />
      </Sezione>

      <Sezione id="chi" titolo={`Alle imprese, dal ${r.svolta + 1}, più rimborsi che prestiti`}>
        <p>Dal {primo.anno} al {r.svolta} le imprese hanno ricevuto {somma(r.prima.imprese)} di prestiti netti. Dal {r.svolta + 1} al {ora.anno} il conto è negativo per {somma(-r.dopo.imprese)}.</p>
        <p>Alle famiglie sono andati {somma(r.prima.famiglie)} nel primo periodo e {somma(r.dopo.famiglie)} nel secondo, che dura {ora.anno - r.svolta} anni invece di {r.svolta - primo.anno + 1}.</p>
        <ConfrontoAnni id="chi" {...comuni} serie={[serie("Imprese", "imprese", (a) => a.imprese), serie("Famiglie", "famiglie", (a) => a.famiglie)]} nota="Prestiti netti: nuovi prestiti meno rimborsi." />
      </Sezione>

      <Sezione id="interessi" titolo={`In ${conInteressiSopra} anni su ${anni.length} gli interessi superano il deficit`}>
        <p>Il deficit comprende gli interessi pagati sul debito pubblico. Quando gli interessi sono più alti del deficit, le entrate bastano a coprire tutte le altre spese e si prende a prestito solo per pagare una parte degli interessi.</p>
        <p>È così anche nel {ora.anno}: {somma(ora.interessi)} di interessi e {uno(ora.deficit / 1000)} di deficit. Non è stato così nel {r.interessiSotto[0]} e dal {r.interessiSotto[1]} al {r.interessiSotto.at(-1)}.</p>
        <ConfrontoAnni id="interessi" {...comuni} serie={[serie("Deficit", "deficit", (a) => a.deficit), serie("Interessi sul debito", "interessi", (a) => a.interessi)]} />
        <p>Quanto debito c&apos;è, chi lo detiene e quando scade: <Link href="/debito">il debito pubblico italiano</Link>.</p>
      </Sezione>

      <Sezione id="tabella" titolo="Tutti i numeri">
        <div className={`table-scroll ${dossier.tabella}`} role="region" aria-label="Deficit, interessi e prestiti netti per anno" tabIndex={0}>
          <table className="table">
            <thead><tr><th scope="col">Anno</th><th scope="col" className="num">Deficit</th><th scope="col" className="num">Interessi</th><th scope="col" className="num">Prestiti netti</th><th scope="col" className="num">Imprese</th><th scope="col" className="num">Famiglie</th></tr></thead>
            <tbody>{[...anni].reverse().map((a) => <tr key={a.anno}><th scope="row">{a.anno}</th><td className="num">{meno(a.deficit)}</td><td className="num">{meno(a.interessi)}</td><td className="num">{meno(prestiti(a))}</td><td className="num">{meno(a.imprese)}</td><td className="num">{meno(a.famiglie)}</td></tr>)}</tbody>
          </table>
        </div>
        <p className={dossier.nota}>Milioni di euro, valori dell&apos;epoca.</p>
      </Sezione>

      <Sezione id="leggere" titolo="Come leggere i dati">
        <ul className={styles.metodo}>
          <li><strong>Le due cifre non si sommano.</strong> Il deficit è la differenza fra le uscite e le entrate pubbliche di un anno. I prestiti netti dicono di quanto crescono i debiti di famiglie e imprese verso le banche. Metterli vicini descrive due andamenti e non dimostra che uno dipenda dall&apos;altro.</li>
          <li><strong>Deficit.</strong> È l&apos;indebitamento netto di Stato, Regioni, Comuni ed enti previdenziali, lo stesso usato per le regole europee. Spese ed entrate contano nell&apos;anno a cui si riferiscono, anche se il pagamento avviene in un altro: per questo il deficit è diverso dall&apos;aumento del debito.</li>
          <li><strong>Prestiti netti.</strong> Nuovi prestiti meno rimborsi, nei dodici mesi dell&apos;anno. La BCE corregge la serie per i prestiti che le banche vendono ad altri: senza la correzione una vendita sembrerebbe un rimborso.</li>
          <li><strong>Chi presta.</strong> Le banche che operano in Italia, nella definizione della BCE: le istituzioni finanziarie monetarie, esclusa la banca centrale. Restano fuori le obbligazioni emesse dalle imprese e i prestiti di finanziarie o di banche all&apos;estero.</li>
          <li><strong>Famiglie.</strong> Comprendono le imprese individuali e le associazioni senza scopo di lucro al servizio delle famiglie.</li>
          <li><strong>Periodo.</strong> Il {primo.anno} è il primo anno con tutti i mesi dei prestiti.{inCorso && ` Nei primi ${inCorso.mesi} mesi del ${inCorso.anno} i prestiti netti sono ${somma(prestiti(inCorso))}, di cui ${uno(inCorso.imprese / 1000)} alle imprese e ${uno(inCorso.famiglie / 1000)} alle famiglie; l'ultimo mese è provvisorio e il deficit dell'anno non è ancora pubblicato.`}</li>
        </ul>
      </Sezione>

      <Sezione id="fonti" titolo="Fonti">
        <Fonti fonti={dati.fonti} aggiornato={dati.observedAt} nota="Per ogni anno la crescita dei prestiti ricalcolata dai flussi coincide con quella pubblicata dalla BCE, e il rapporto fra deficit e PIL con quello di Eurostat." />
      </Sezione>

      <Collegamenti voci={[
        { href: "/debito", nome: "Debito pubblico", testo: "Quanto è, chi lo detiene, quando scade e quanto costa." },
        { href: "/pil", nome: "PIL", testo: "L'andamento dell'economia italiana, a prezzi correnti e al netto dell'inflazione." },
        { href: "/entrate", nome: "Entrate dello Stato", testo: "Le imposte incassate, voce per voce." },
      ]} />
      <StudyNewsletterCta />
    </main>
  );
}
