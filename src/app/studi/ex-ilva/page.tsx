import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import { levelItems, money, type ExIlvaSnapshot } from "@/lib/ex-ilva";
import { ExIlvaUnavailableError, loadExIlva } from "@/lib/ex-ilva-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import { ExIlvaExplorer } from "./ex-ilva-explorer";
import styles from "./ex-ilva.module.css";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

const PATH = "/studi/ex-ilva";
const title = "Quanti soldi pubblici sono andati all'ex Ilva di Taranto";
const description =
  "Prestiti dello Stato, capitale e finanziamenti di Invitalia, garanzie pagate, cassa integrazione e bonifiche per l'ex Ilva dal 2012 al 2026. Ogni importo con la legge e il documento ufficiale che lo riporta; soldi versati, soldi stanziati e fondi dei Riva tenuti separati.";

export const metadata = publicPageMetadata({
  path: "/studi/ex-ilva",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

// One verified snapshot per instance, read at request time from dvns_snapshots.
export const dynamic = "force-dynamic";

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <p className="eyebrow">Studio · Imprese e partecipazioni pubbliche</p>
        <h1>Soldi pubblici per l&apos;ex Ilva</h1>
        <p>Dati temporaneamente non disponibili: senza lo snapshot verificato non mostriamo numeri.</p>
      </div>
    </main>
  );
}

export default async function ExIlvaStudy() {
  let data: ExIlvaSnapshot;
  try {
    data = await loadExIlva();
  } catch (error) {
    if (error instanceof ExIlvaUnavailableError) return <Unavailable />;
    throw error;
  }
  const t = data.totals;
  const find = (id: string) => data.items.find((i) => i.id === id)!;
  const source = (id: string) => data.sources.find((s) => s.id === id)!;
  const cite = (id: string, label: string) => <a href={source(id).url} target="_blank" rel="noreferrer">{label}</a>;
  const paid = levelItems(data, "paid");
  const invitalia = paid.filter((i) => i.category === "equity" || i.category === "guarantees").reduce((a, i) => a + i.euro, 0);
  const loans = paid.filter((i) => i.category === "loans").reduce((a, i) => a + i.euro, 0);
  const future = t.authorizedEuro - t.authorizedThroughEuro;
  const workersThrough = levelItems(data, "authorized").filter((i) => i.category === "workers" && (i.year ?? 0) <= data.observedYear).reduce((a, i) => a + i.euro, 0);
  const territoryPaid = find("territorio-liquidato");
  const territoryFinanced = find("territorio-finanziato");
  const rivaIn = find("riva-incasso");
  const rivaAdi = find("riva-adi-2025");
  const rivaAdi2024 = find("riva-adi-2024");
  const envLoan = find("prestito-ambientale-2016");
  const rivaLeft = find("riva-saldo-2026");
  const fintecna = find("fintecna-2015");
  const r = data.reconciliation;

  const levelBars = [
    { level: "paid" as const, euro: t.paidEuro, caption: "Prestiti, capitale, finanziamenti e garanzie pagati, con un documento che lo conferma" },
    { level: "repaid" as const, euro: t.repaidEuro, caption: "Parte del prestito per il piano ambientale, restituita nel 2017-2018 con risorse dei Riva" },
    { level: "authorized" as const, euro: t.authorizedThroughEuro, caption: `Tetti di spesa fissati dalle leggi fino al ${data.observedYear}; altri ${money(future)} per gli anni successivi` },
    { level: "territory" as const, euro: territoryPaid.euro, caption: `Pagati dal commissario per le bonifiche dell'area di Taranto fino al 2018, su ${money(territoryFinanced.euro)} finanziati` },
    { level: "otherPublic" as const, euro: t.otherPublicEuro, caption: "Liquidazione fissata per legge a carico di Fintecna, erede dell'IRI" },
    { level: "riva" as const, euro: rivaIn.euro, caption: "Risorse di origine privata, sequestrate alla famiglia Riva" },
  ];

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/studi">Studi</Link> <span aria-hidden="true">/</span> <span>Ex Ilva</span>
      </nav>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Imprese e partecipazioni pubbliche · dati al {data.observedAt.split("-").reverse().join("/")}</p>
        <h1>{title}</h1>
        <p className={styles.dek}>
          Dal 2015 lo Stato e Invitalia hanno versato al gruppo ex Ilva (Ilva, Acciaierie d&apos;Italia e le loro società) {money(t.paidEuro)}, al
          lordo, secondo i documenti ufficiali che abbiamo verificato uno per uno; {money(t.repaidEuro)} sono stati poi restituiti. Altri {money(t.authorizedThroughEuro)} sono stati stanziati per
          legge fino al {data.observedYear}, soprattutto per prestiti e lavoratori: per queste misure non abbiamo trovato una rendicontazione pubblica
          completa delle somme erogate. Non abbiamo trovato nemmeno un rendiconto pubblico unico e completo: qui le cifre restano divise per livello,
          perché sommarle darebbe un numero senza significato.
        </p>
        <dl className={styles.stats}>
          <div data-stat="paid"><dt>Versati</dt><dd>{money(t.paidEuro)}</dd><span>2015-2026, erogazioni lorde documentate</span></div>
          <div data-stat="authorized"><dt>Stanziati per legge</dt><dd>{money(t.authorizedThroughEuro)}</dd><span>fino al {data.observedYear}, erogazioni non rendicontate</span></div>
          <div data-stat="repaid"><dt>Prestati e restituiti</dt><dd>{money(t.repaidEuro)}</dd><span>già compresi nei versati, restituiti nel 2017-2018</span></div>
          <div data-stat="riva"><dt>Fondi dei Riva</dt><dd>{money(rivaIn.euro)}</dd><span>risorse di origine privata sequestrate</span></div>
        </dl>
      </header>

      <section className={styles.section} id="numeri" aria-labelledby="numeri-title">
        <p className={styles.eyebrow}>01 · I numeri</p>
        <h2 id="numeri-title">Dove sono andati i soldi, anno per anno</h2>
        <div className={styles.prose}>
          <p>
            I soldi versati sono {money(loans)} di prestiti dello Stato e {money(invitalia)} di Invitalia, la società del Ministero
            dell&apos;economia entrata in Acciaierie d&apos;Italia nel 2021. Un prestito non è una spesa persa, ma i prestiti più recenti sono
            andati a società in amministrazione straordinaria e il loro rimborso non è documentato. Il capitale versato da Invitalia nel 2021 è
            stato azzerato nel suo bilancio 2023.
          </p>
          <p>
            Gli stanziamenti sono tetti fissati dalle leggi: dicono quanto si può spendere, non quanto è stato speso. Per i lavoratori, tra
            integrazioni salariali e sostegni all&apos;indotto, le leggi hanno fissato {money(workersThrough)} fino al {data.observedYear}. L&apos;INPS
            non pubblica quanto ha pagato davvero per singola azienda.
          </p>
        </div>
        <ExIlvaExplorer items={data.items} byYear={data.byYear} sources={data.sources} observedYear={data.observedYear} levelBars={levelBars} />
      </section>

      <section className={styles.section} id="livelli" aria-labelledby="livelli-title">
        <p className={styles.eyebrow}>02 · Perché non c&apos;è un totale unico</p>
        <h2 id="livelli-title">Sei tipi di soldi diversi</h2>
        <div className={styles.prose}>
          <ul>
            <li>
              Versati: soldi usciti dalle casse pubbliche, con un documento che lo conferma. Ne fanno parte il prestito ponte da 320 milioni del 2024,
              che il Governo alla Camera ha definito «un finanziamento erogato a condizioni di mercato» ({cite("dossier3", "dossier della Camera")}), e
              il finanziamento soci di Invitalia da 680 milioni del 2023.
            </li>
            <li>
              Prestati e restituiti: del prestito fino a 800 milioni per il piano ambientale, la Corte dei conti registra {money(envLoan.euro)} erogati
              nel 2016 ({cite("rend2018", "rendiconto 2018")}), che sono tra i versati. I conti dei commissari registrano {money(t.repaidEuro)} restituiti
              allo Stato nel 2017 e nel 2018 con le risorse sequestrate ai Riva ({cite("doc10", "conti dei commissari")}). Al netto di questa
              restituzione i versati scendono a {money(t.paidEuro - t.repaidEuro)}.
            </li>
            <li>Stanziati per legge: tetti di spesa per prestiti, lavoratori, indotto, bonifiche e indennizzi. Un aumento di un prestito già esistente conta una sola volta.</li>
            <li>
              Area di Taranto: il commissario per le bonifiche ha avuto {money(territoryFinanced.euro)} per interventi su scuole, Mar Piccolo, porto
              e quartiere Tamburi, e ne aveva pagati {money(territoryPaid.euro)} a fine 2018 ({cite("commissario2018", "relazione del commissario")}).
              Riguardano la città, non lo stabilimento.
            </li>
            <li>Altre società pubbliche: la legge ha fissato in {money(fintecna.euro)} la liquidazione dovuta da Fintecna, erede dell&apos;IRI, per i danni ambientali anteriori alla privatizzazione del 1995. È la liquidazione di un obbligo contrattuale, non un finanziamento, e la teniamo separata.</li>
            <li>
              Fondi dei Riva: {money(rivaIn.euro)} sequestrati alla famiglia che possedeva l&apos;impianto. Tra il 2024 e il 2025 {money(rivaAdi.euro + rivaAdi2024.euro)} sono stati
              girati ad Acciaierie d&apos;Italia per farlo funzionare; al 30 giugno 2026 ne restavano {money(rivaLeft.euro)}. Sono risorse di origine privata,
              non dei contribuenti.
            </li>
          </ul>
        </div>
      </section>

      <section className={styles.section} id="cifre" aria-labelledby="cifre-title">
        <p className={styles.eyebrow}>03 · Le cifre che circolano</p>
        <h2 id="cifre-title">Perché altri arrivano a {(r.claimEuro / 1e9).toLocaleString("it-IT", { maximumFractionDigits: 2 })} o a {(r.wideClaimEuro / 1e9).toLocaleString("it-IT", { maximumFractionDigits: 2 })} miliardi</h2>
        <div className={styles.prose}>
          <p>
            Sui giornali circolano totali più alti. Quello degli interventi pubblici diretti, {money(r.claimEuro)}, si ricostruisce esattamente
            partendo dai nostri {money(r.baseEuro)} versati: la differenza sta in voci che noi non possiamo considerare pagate e in altre che
            quelle ricostruzioni non contano.
          </p>
        </div>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="cifre-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.reconTable}`}>
            <caption id="cifre-tabella">{r.claimLabel}: come si passa dal nostro totale al loro</caption>
            <tbody>
              <tr data-recon="base"><th scope="row">Versati secondo i documenti ufficiali, in questo studio</th><td className={styles.num}>{money(r.baseEuro)}</td></tr>
              {r.steps.map((step) => (
                <tr key={step.id} data-recon={step.id} data-euro={step.euro}>
                  <th scope="row">{step.label}</th>
                  <td className={styles.num}>{step.euro > 0 ? "+ " : "− "}{money(Math.abs(step.euro))}</td>
                </tr>
              ))}
              <tr data-recon="claim" className={styles.reconTotal}><th scope="row">Totale delle ricostruzioni giornalistiche</th><td className={styles.num}>{money(r.claimEuro)}</td></tr>
            </tbody>
          </table>
        </div>
        <h3 className={styles.subtitle} id="cinque-miliardi">E i 5 miliardi?</h3>
        <div className={styles.prose}><p>{r.wideNote}</p></div>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="ampia-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.wideTable}`}>
            <caption id="ampia-tabella">Dalle ricostruzioni dirette a circa 5 miliardi: cosa si aggiunge e perché noi non lo contiamo</caption>
            <thead><tr><th scope="col">Voce</th><th scope="col" className={styles.num}>Importo</th><th scope="col">Perché non è nei nostri versati</th></tr></thead>
            <tbody>
              <tr data-wide="base"><th scope="row">Interventi diretti secondo le ricostruzioni giornalistiche</th><td className={styles.num}>{money(r.claimEuro)}</td><td>Vedi la tabella sopra.</td></tr>
              {r.wideSteps.map((step) => (
                <tr key={step.id} data-wide={step.id}>
                  <th scope="row">{step.label}</th>
                  <td className={styles.num}>+ {money(step.euro)}</td>
                  <td>{step.why}</td>
                </tr>
              ))}
              <tr data-wide="total" className={styles.reconTotal}><th scope="row">Somma</th><td className={styles.num}>{money(r.wideRebuiltEuro)}</td><td>Circa i 5 miliardi citati.</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.section} id="esclusi" aria-labelledby="esclusi-title">
        <p className={styles.eyebrow}>04 · Cosa abbiamo lasciato fuori</p>
        <h2 id="esclusi-title">Le cifre che non abbiamo potuto confermare</h2>
        <div className={styles.prose}>
          <p>
            Lo studio parte dalla tabella pubblicata da chi ha proposto questo lavoro ({<a href={data.upstream.url} target="_blank" rel="noreferrer">ilva-timeline</a>}). Abbiamo tenuto solo
            gli importi che si leggono in un documento ufficiale. Queste voci restano fuori, con il motivo:
          </p>
        </div>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="esclusi-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.excludedTable}`}>
            <caption id="esclusi-tabella">Voci escluse e motivo</caption>
            <thead><tr><th scope="col">Voce</th><th scope="col" className={styles.num}>Importo indicato</th><th scope="col">Perché è fuori</th></tr></thead>
            <tbody>
              {data.excluded.map((row) => (
                <tr key={row.id} data-excluded={row.id}>
                  <th scope="row">{row.label}</th>
                  <td className={styles.num}>{row.euro === null ? "non indicato" : money(row.euro)}</td>
                  <td>{row.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.section} id="metodo" aria-labelledby="metodo-title">
        <p className={styles.eyebrow}>Metodo e limiti</p>
        <h2 id="metodo-title">Come abbiamo lavorato</h2>
        <div className={styles.prose}>
          <ul>
            <li>Ogni documento è scaricato dal sito ufficiale e bloccato con la sua impronta SHA-256. Per ogni importo il programma cerca nel documento la frase citata e controlla che l&apos;importo scritto nella frase sia quello pubblicato: se un documento cambia, il calcolo si ferma.</li>
            <li>Le somme versate valgono solo se un documento ne conferma il pagamento: una relazione dei commissari, un dossier della Camera, una determinazione della Corte dei conti, il bilancio di Invitalia. Una legge che autorizza un prestito non basta.</li>
            <li>Perimetro: il gruppo ex Ilva, cioè Ilva in amministrazione straordinaria, Acciaierie d&apos;Italia e le loro holding, non solo lo stabilimento di Taranto. Periodo: 2012-2026, con i tetti di spesa già fissati per gli anni successivi. Dati aggiornati al {data.observedAt.split("-").reverse().join("/")}: nuovi decreti cambiano spesso il quadro.</li>
            <li>Le cifre sono in euro correnti, senza rivalutazione. Gli anni sono quelli del pagamento o, per gli stanziamenti, quelli di competenza indicati dalla legge.</li>
            <li>Non c&apos;è il costo effettivo della cassa integrazione, che l&apos;INPS non pubblica per azienda, né la perdita di prodotto interno lordo, che non è spesa pubblica.</li>
          </ul>
        </div>
        <h3 className={styles.subtitle}>Fonti</h3>
        <ul className={styles.sources}>
          {data.sources.map((s) => (
            <li key={s.id}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></li>
          ))}
        </ul>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
