import { connection } from "next/server";
import Link from "next/link";

import dossier from "@/components/dossier/dossier.module.css";
import { numero, uno } from "@/components/dossier/formato";
import { Collegamenti, Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { publicPageMetadata } from "@/lib/page-metadata";
import { DocumentUnavailableError } from "@/lib/receipt-document-store";
import { GRUPPI, seriePaesi, type BilancioUe, type Conto, type Gruppo, type VoceVersata } from "@/lib/unione-europea-contract";
import { inMiliardi, saldoScritto, somma } from "@/lib/unione-europea-formato";
import { loadBilancioUe } from "@/lib/unione-europea-store";

import { Confronto } from "./confronto";
import { Flussi } from "./flussi";
import styles from "./unione-europea.module.css";

const TITOLO = "Italia e Unione europea: quanto versiamo e quanto riceviamo";
export const metadata = {
  ...publicPageMetadata({
    path: "/unione-europea",
    title: TITOLO,
    description: "I soldi che l'Italia versa al bilancio dell'Unione europea e quelli che riceve, anno per anno dal 2000. Con Next Generation EU e il confronto fra tutti i Paesi.",
    image: "/og/unione-europea.jpg",
  }),
  title: { absolute: TITOLO },
};
// The accounts are a stored document: a build must never freeze them.
export const dynamic = "force-dynamic";

/** Grants and loans of the Italian recovery plan, from the same report of the Corte dei conti used for the cross-check. */
const PRESTITI_PNRR = 122.6, SOVVENZIONI_PNRR = 71.8;

const VOCI: readonly (readonly [VoceVersata, string, string])[] = [
  ["rnl", "Quota sul reddito nazionale", "Ogni Paese versa la stessa percentuale del proprio reddito nazionale. È la voce che copre ciò che manca dopo tutte le altre."],
  ["iva", "Quota sull'IVA", "Una piccola parte dell'IVA, calcolata con regole uguali per tutti i Paesi."],
  ["sconti", "Sconti concessi ad altri Paesi", "La quota che ricade sull'Italia delle riduzioni riconosciute ad altri Stati."],
  ["plastica", "Contributo sulla plastica", "Dal 2021: 80 centesimi per ogni chilo di imballaggi di plastica che il Paese non ricicla."],
  ["conguagli", "Conguagli di anni passati", "Correzioni sui versamenti già fatti, quando i dati definitivi cambiano."],
];
const SPESE: Readonly<Record<Gruppo, string>> = {
  agricoltura: "Soprattutto i pagamenti diretti agli agricoltori e lo sviluppo rurale.",
  coesione: "Fondi per le Regioni in ritardo, per il lavoro e per l'inclusione sociale.",
  ricerca: "Horizon Europe, Erasmus+, reti di trasporto, spazio, salute e cultura.",
  sicurezza: "Migrazione, controllo delle frontiere, difesa e aiuti dopo le calamità.",
  amministrazione: "Stipendi, sedi, scuole europee e pensioni del personale dell'Unione.",
  altro: "",
};

const totale = (conti: readonly Conto[], voce: "versato" | "ricevuto" | "sconti" | "plastica" | "dazi") => conti.reduce((sum, c) => sum + c[voce], 0);

export default async function UnioneEuropeaPage() {
  await connection();
  let dati: BilancioUe;
  try {
    dati = await loadBilancioUe();
  } catch (error) {
    if (!(error instanceof DocumentUnavailableError)) throw error;
    return (
      <main className="shell page">
        <header className="page-intro"><h1>{TITOLO}</h1><p role="status">I dati non sono disponibili in questo momento. Riprova tra qualche minuto.</p></header>
      </main>
    );
  }
  const italia = dati.paese("IT"), ora = italia.at(-1)!, primo = italia[0];
  const saldo = totale(italia, "ricevuto") - totale(italia, "versato");
  const conNgeu = italia.filter((c) => c.ngeu !== null), ngeu = conNgeu.reduce((sum, c) => sum + c.ngeu!, 0);
  const positivi = italia.filter((c) => c.saldo > 0).map((c) => c.anno);
  const ultimi = dati.conti.filter((c) => c.anno === ora.anno).sort((a, b) => a.saldo - b.saldo);
  const posto = ultimi.findIndex((c) => c.paese === "IT") + 1;
  const testa = (n: number) => Math.round((Math.abs(n) * 1e6) / ora.popolazione);
  const programmi = dati.programmi("IT").filter((p) => Math.abs(p.importo) >= 0.05).sort((a, b) => b.importo - a.importo);
  const spese = GRUPPI.map((id) => ({ id, importo: ora[id] })).sort((a, b) => (a.id === "altro" ? 1 : b.id === "altro" ? -1 : b.importo - a.importo));
  const annoPlastica = italia.find((c) => c.plastica > 0)!.anno;

  return (
    <main className={`shell page ${dossier.pagina} ${styles.pagina}`}>
      <header className="page-intro">
        <h1>{TITOLO}</h1>
        <p>Nel {ora.anno} l&apos;Italia ha versato {somma(ora.versato)} di euro al bilancio dell&apos;Unione europea e ne ha ricevuti {somma(ora.ricevuto).replace(/ miliard[io]$/u, "")}. Nello stesso anno sono arrivati {somma(ora.ngeu!)} di sovvenzioni da Next Generation EU, il programma straordinario che finanzia il PNRR.</p>
      </header>
      <dl className="stat-strip" aria-label={`I numeri principali del ${ora.anno}`}>
        <div><dt>Versati nel {ora.anno}</dt><dd data-stat="versato">{somma(ora.versato)}</dd><span className="stat-note">{testa(ora.versato)} € per abitante</span></div>
        <div><dt>Ricevuti nel {ora.anno}</dt><dd data-stat="ricevuto">{somma(ora.ricevuto)}</dd><span className="stat-note">{testa(ora.ricevuto)} € per abitante</span></div>
        <div><dt>Saldo</dt><dd data-stat="saldo">{saldoScritto(ora.saldo)}</dd><span className="stat-note">{testa(ora.saldo)} € a testa versati in più</span></div>
        <div><dt>Con Next Generation EU</dt><dd data-stat="con-ngeu">{saldoScritto(ora.saldo + ora.ngeu!)}</dd><span className="stat-note">contando {somma(ora.ngeu!)} di sovvenzioni</span></div>
      </dl>
      <Indice voci={[["anni", "Dal 2000 a oggi"], ["versiamo", "Che cosa versiamo"], ["riceviamo", "Che cosa riceviamo"], ["ngeu", "Next Generation EU"], ["paesi", "Il confronto fra Paesi"], ["metodo", "Metodo e fonti"]]} />

      <Sezione id="anni" titolo="Dal 2000 a oggi">
        <p>Tra il {primo.anno} e il {ora.anno} l&apos;Italia ha versato {somma(totale(italia, "versato"))} di euro e ne ha ricevuti {inMiliardi(totale(italia, "ricevuto"))}: la differenza è di {somma(Math.abs(saldo))}. {positivi.length === 1 ? `Solo nel ${positivi[0]} ha ricevuto più di quanto ha versato.` : `Ha ricevuto più di quanto ha versato in ${positivi.length} anni.`} Con le sovvenzioni di Next Generation EU, dal {conNgeu[0].anno} sono arrivati altri {somma(ngeu)}.</p>
        <Flussi anni={italia.map(({ anno, versato, ricevuto, ngeu: n }) => ({ anno, versato, ricevuto, ngeu: n }))} />
        <details className="data-details">
          <summary>Vedi i numeri in tabella</summary>
          <div className={`table-scroll ${dossier.tabella}`} role="region" aria-label="Versamenti e incassi dell'Italia per anno" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Anno</th><th scope="col" className="num">Versati</th><th scope="col" className="num">Ricevuti</th><th scope="col" className="num">Saldo</th><th scope="col" className="num">Next Generation EU</th></tr></thead>
              <tbody>{[...italia].reverse().map((c) => <tr key={c.anno}><th scope="row">{c.anno}</th><td className="num">{numero(c.versato)}</td><td className="num">{numero(c.ricevuto)}</td><td className="num">{numero(c.saldo).replace("-", "−")}</td><td className="num">{c.ngeu === null ? "non c'era" : numero(c.ngeu)}</td></tr>)}</tbody>
            </table>
          </div>
          <p className={dossier.nota}>Milioni di euro, valori dell&apos;epoca.</p>
        </details>
      </Sezione>

      <Sezione id="versiamo" titolo={`Che cosa versiamo: ${somma(ora.versato)} nel ${ora.anno}`}>
        <p>Il versamento vale lo {uno((100 * ora.versato) / ora.redditoNazionale)}% del reddito nazionale. La quota più grande dipende dalla ricchezza del Paese.</p>
        <div className={styles.accanto}>
        <ul className={styles.voci}>
          {VOCI.map(([id, nome, testo]) => <li key={id} data-voce={id}><span>{nome}</span><strong>{somma(ora[id])}</strong><i aria-hidden="true"><b data-colore="versato" style={{ width: `${(100 * ora[id]) / ora.versato}%` }} /></i><small>{testo}</small></li>)}
        </ul>
        <div>
        <h3>Gli sconti degli altri Paesi: {somma(totale(italia, "sconti"))} dal {primo.anno}</h3>
        <p>Alcuni Stati pagano meno di quanto prevede la regola comune, e la differenza è divisa fra gli altri. Il Regno Unito ha avuto il suo sconto fino al 2020. Oggi lo hanno Germania, Paesi Bassi, Svezia, Austria e Danimarca. L&apos;Italia non è fra questi: nel {ora.anno} ha versato per loro {somma(ora.sconti)}, {uno((100 * ora.sconti) / ora.versato)} euro ogni 100 versati.</p>
        <h3>La plastica non riciclata: {somma(totale(italia, "plastica"))} dal {annoPlastica}</h3>
        <p>È un contributo che lo Stato paga con il proprio bilancio. Più imballaggi di plastica si riciclano, più scende.</p>
        </div>
        </div>
      </Sezione>

      <Sezione id="riceviamo" titolo={`Che cosa riceviamo: ${somma(ora.ricevuto)} nel ${ora.anno}`}>
        <p>Sono i pagamenti fatti in Italia dal bilancio ordinario dell&apos;Unione, a enti pubblici, imprese, università, agricoltori e persone.</p>
        <ul className={`${styles.voci} ${styles.due}`}>
          {spese.map(({ id, importo }) => <li key={id} data-gruppo={id}><span>{dati.gruppi[id]}</span><strong>{somma(importo)}</strong><i aria-hidden="true"><b data-colore="ricevuto" style={{ width: `${(100 * importo) / ora.ricevuto}%` }} /></i>{SPESE[id] && <small>{SPESE[id]}</small>}</li>)}
        </ul>
        <details className="data-details">
          <summary>Vedi i {programmi.length} programmi</summary>
          <div className={`table-scroll ${dossier.tabella}`} role="region" aria-label={`Programmi europei pagati in Italia nel ${ora.anno}`} tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Programma, con il nome usato dalla Commissione</th><th scope="col" className="num">Milioni di euro</th></tr></thead>
              <tbody>{programmi.map((p) => <tr key={`${p.codice} ${p.nome}`}><th scope="row" lang="en" translate="no">{p.nome}</th><td className="num">{uno(p.importo).replace("-", "−")}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="ngeu" titolo="Next Generation EU: soldi in più, da ripagare insieme">
        <p>È il programma nato dopo la pandemia, che finanzia il PNRR. L&apos;Unione ha preso i soldi in prestito sui mercati e li ha dati ai Paesi, in parte come sovvenzioni e in parte come prestiti. Per questo è fuori dal bilancio ordinario e qui è sempre contato a parte.</p>
        <div className={styles.prestiti}>
          <div><h3>Sovvenzioni</h3><strong>{somma(ngeu)}</strong><p>Arrivati in Italia dal {conNgeu[0].anno} al {ora.anno}. L&apos;Italia non li restituisce direttamente: il debito è comune e sarà ripagato entro il 2058 dal bilancio dell&apos;Unione, a cui contribuiscono tutti i Paesi. Al solo PNRR italiano ne sono assegnati {uno(SOVVENZIONI_PNRR)} miliardi.</p></div>
          <div><h3>Prestiti</h3><strong>{uno(PRESTITI_PNRR)} miliardi</strong><p>Assegnati al PNRR italiano. Sono un debito dell&apos;Italia verso l&apos;Unione e vanno restituiti, perciò non entrano nel saldo di questa pagina.</p></div>
        </div>
        <p>In {conNgeu.length} anni sono arrivati {somma(ngeu)} di sovvenzioni. In {italia.length} anni di bilancio ordinario l&apos;Italia ha versato {somma(Math.abs(saldo))} più di quanto ha ricevuto.</p>
      </Sezione>

      <Sezione id="paesi" titolo="Il confronto fra Paesi">
        <p>Nel {ora.anno} l&apos;Italia è il {ORDINALI[posto - 1] ?? `${posto}°`} Paese per differenza fra soldi versati e ricevuti. Scegli un Paese sulla mappa o nell&apos;elenco per vedere i suoi conti.</p>
        <Confronto anni={dati.anni} serie={seriePaesi(dati)} />
      </Sezione>

      <Sezione id="metodo" titolo="Metodo e fonti">
        <ul className={styles.metodo}>
          <li><strong>Saldo.</strong> Soldi ricevuti dal bilancio ordinario meno contributo nazionale. Il meno indica che un Paese versa più di quanto riceve.</li>
          <li><strong>Che cosa resta fuori dal saldo.</strong> Il commercio senza dogane, le regole comuni e gli altri effetti dell&apos;appartenenza all&apos;Unione: questi numeri misurano solo i passaggi di denaro.</li>
          <li><strong>Dazi.</strong> Non sono contati fra i soldi versati, perché appartengono all&apos;Unione e gli Stati li riscuotono per suo conto. L&apos;Italia ne ha trasferiti {somma(ora.dazi)} nel {ora.anno}.</li>
          <li><strong>Saldo operativo.</strong> La Commissione pubblica anche un saldo che esclude gli uffici e ricalcola i contributi in proporzione alla spesa. Per l&apos;Italia nel {ora.anno} è {saldoScritto(ora.saldoOperativo)}.</li>
          <li><strong>Paesi.</strong> Ogni Paese compare negli anni in cui ha fatto parte dell&apos;Unione. Il Regno Unito è presente fino al 2020.</li>
          <li><strong>Per abitante.</strong> La popolazione è quella del 1° gennaio di ogni anno.</li>
          <li><strong>Confronto con la Corte dei conti.</strong> Per l&apos;Italia, i valori dal 2021 al 2024 coincidono con quelli della sua relazione annuale. La Corte conta però anche i dazi fra i versamenti: per questo il suo saldo è più basso.</li>
          <li><strong>Importi.</strong> Valori dell&apos;epoca, senza correggere l&apos;inflazione.</li>
        </ul>
        <Fonti fonti={dati.fonti} aggiornato={dati.observedAt} />
        <p className={dossier.nota}>I dati della Commissione europea si possono riusare citando la fonte, con licenza <a href={dati.condizioni} target="_blank" rel="noreferrer">CC BY 4.0</a>. Le regole comuni a tutto il sito sono in <Link href="/metodologia" prefetch={false}>Metodologia</Link>.</p>
      </Sezione>

      <Collegamenti voci={[
        { href: "/pnrr", nome: "PNRR", testo: "I progetti finanziati e quanto è già stato pagato." },
        { href: "/coesione", nome: "Fondi di coesione", testo: "Come l'Italia spende i fondi europei per le Regioni." },
        { href: "/manovra/2027/spesa", nome: "La spesa dello Stato", testo: "Missioni e programmi del bilancio, risorse per l'Unione comprese." },
      ]} />
    </main>
  );
}

const ORDINALI = ["primo", "secondo", "terzo", "quarto", "quinto"];
