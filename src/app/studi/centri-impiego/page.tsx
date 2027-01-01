import type { ReactNode } from "react";

import dossier from "@/components/dossier/dossier.module.css";
import { importo, numero, pct, uno } from "@/components/dossier/formato";
import { Collegamenti, Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { BarreCifre, ColonneCifre } from "@/components/grafici-cifre";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { centesimi, potenziamentoSenzaDoppioni, type Riga } from "@/lib/centri-impiego-contract";
import { loadCentriImpiego } from "@/lib/centri-impiego-store";
import { longDate } from "@/lib/format";
import { publicPageMetadata } from "@/lib/page-metadata";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "./centri-impiego.module.css";
import { SchedaRegione, type Scheda } from "./scheda-regione";

// Static page: the snapshot is read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

const PATH = "/studi/centri-impiego";
const title = "Centri per l'Impiego: fondi, personale e risultati di GOL";
const description =
  "Quanti soldi sono stati stanziati e spesi per rafforzare i Centri per l'Impiego, quante persone sono state assunte e che cosa dicono i monitoraggi del programma GOL, Regione per Regione.";

export const metadata = publicPageMetadata({
  path: PATH,
  image: "/og/centri-impiego.jpg",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

const ASSENTE = "n.d.";
/** Trento and Bolzano are outside the PNRR measure: a fact, different from a missing figure. */
const ESCLUSA = "esclusa";
/** Table cells in millions of euro, one decimal. */
const mln = (cents: number | null) => (cents === null ? ASSENTE : uno(cents / 1e8).replace("-", "−"));
const n = (valore: number | null) => (valore === null ? ASSENTE : numero(valore));
const quota = (parte: number | null, tutto: number | null) => (parte === null || tutto === null ? ASSENTE : pct(parte, tutto));
const soldi = (cents: number | null) => (cents === null ? ASSENTE : importo(cents));
const personale = (r: Riga) => r.personaleD! + r.personaleE!;

function Tabella({ etichetta, colonne, righe }: Readonly<{ etichetta: string; colonne: readonly string[]; righe: readonly (readonly [string, ...string[]])[] }>): ReactNode {
  return (
    <div className={`table-scroll ${dossier.tabella} ${styles.tabella}`} role="region" aria-label={etichetta} tabIndex={0}>
      <table className="table">
        <thead><tr><th scope="col">Regione</th>{colonne.map((c) => <th key={c} scope="col" className="num">{c}</th>)}</tr></thead>
        <tbody>{righe.map(([regione, ...celle]) => <tr key={regione}><th scope="row">{regione}</th>{celle.map((cella, i) => <td key={colonne[i]} className="num">{cella}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export default function CentriImpiegoPage() {
  const { regioni, italia, nazionali, fonti, observedAt, pagamentiPnrrAl } = loadCentriImpiego();
  const tutte = [italia, ...regioni];
  const potenziamento = italia.potNazionali! + italia.potPnrr!;
  const primaDelTaglio = potenziamentoSenzaDoppioni(nazionali);
  const spesaCentri = centesimi(nazionali.potenziamentoSpesaDichiarata.euro);
  const { stanziato, impegnato, pagato } = nazionali.potenziamento2019;
  const [gol2021, gol2023, gol2025] = nazionali.golDotazione.map((d) => centesimi(d.euro));
  const province = italia.provinceIndeterminato! + italia.provinceDeterminato!;
  const obiettivo = (id: string) => nazionali.obiettivi.find((o) => o.id === id)!;
  const [trasversali, sedi, beneficiari] = ["M5C1-7", "M5C1-7bis", "M5C1-3"].map(obiettivo);
  const autonoma = (r: Riga) => r.regione.startsWith("P.A.");

  const schede: Scheda[] = regioni.map((r) => ({
    regione: r.regione,
    gruppi: [
      { titolo: "Centri per l'Impiego", voci: autonoma(r)
        ? [{ nome: "Potenziamento dei Centri", valore: "Non partecipa", nota: "Le quote nazionali calcolate per le due Province autonome restano allo Stato" }]
        : [
          { nome: "Potenziamento, fondi nazionali", valore: soldi(r.potNazionali) },
          { nome: "Potenziamento, fondi PNRR", valore: soldi(r.potPnrr), nota: `pagati ${soldi(r.potPnrrPagato)} al ${longDate(pagamentiPnrrAl)}` },
          { nome: "Fondi statali per le nuove assunzioni", valore: `${soldi(personale(r))} l'anno`, nota: "riparto valido dal 2025" },
          { nome: "Assunti a tempo indeterminato", valore: `${n(r.assunti2023)} su ${n(r.posti)} posti`, nota: "al 30 settembre 2023" },
        ] },
      { titolo: "Programma GOL, i soldi", voci: [
        { nome: "Assegnati dai decreti", valore: soldi(r.golAssegnate) },
        { nome: "Impegnati", valore: soldi(r.golImpegni), nota: "al 5 ottobre 2026" },
        { nome: "Spesi", valore: soldi(r.golSpesa), nota: `${quota(r.golSpesa, r.golAssegnate)} delle risorse assegnate, secondo ReGiS al 5 ottobre 2026` },
      ] },
      { titolo: "Programma GOL, le persone", voci: [
        { nome: "Prese in carico", valore: n(r.presiInCarico), nota: "al 31 agosto 2026" },
        { nome: "Con almeno una politica avviata o conclusa", valore: quota(r.conPolitica, r.raggiunti), nota: `${n(r.conPolitica)} su ${n(r.raggiunti)} al 30 aprile 2026` },
        { nome: "Con un lavoro dipendente al 30 aprile 2026", valore: quota(r.occupati, r.baseOccupati), nota: "non misura l'effetto di GOL" },
      ] },
    ],
  }));

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>{title}</h1>
        <p>I Centri per l&apos;Impiego sono gli uffici pubblici che aiutano chi cerca lavoro. Dal 2019 lo Stato e l&apos;Unione europea hanno stanziato fondi per rafforzarli e per pagare corsi e servizi con il programma GOL, Garanzia di occupabilità dei lavoratori.</p>
      </header>
      <dl className="stat-strip" aria-label="I numeri principali">
        <div><dt>Per rafforzare i Centri</dt><dd data-stat="potenziamento">{importo(potenziamento)}</dd><span className="stat-note">{importo(italia.potNazionali!)} nazionali, {importo(italia.potPnrr!)} del PNRR</span></div>
        <div><dt>Per le nuove assunzioni</dt><dd data-stat="personale">{importo(personale(italia))}</dd><span className="stat-note">di fondi statali ogni anno</span></div>
        <div><dt>Per il programma GOL</dt><dd data-stat="gol">{importo(gol2025)}</dd><span className="stat-note">spesi {importo(italia.golSpesa!)} dei {importo(italia.golAssegnate!)} delle Regioni</span></div>
        <div><dt>Persone prese in carico da GOL</dt><dd data-stat="persone">{uno(italia.presiInCarico! / 1e6)} milioni</dd><span className="stat-note">al 31 agosto 2026</span></div>
      </dl>
      <Indice voci={[["regione", "Regione per Regione"], ["centri", "I fondi per i Centri"], ["personale", "Le assunzioni"], ["gol", "I fondi di GOL"], ["risultati", "Le persone seguite"], ["ordinaria", "La spesa ordinaria"], ["leggere", "Come leggere i dati"], ["fonti", "Fonti"]]} />

      <Sezione id="regione" titolo="Regione per Regione">
        <p>I soldi per i Centri, quelli per il personale e quelli di GOL hanno regole e decreti diversi, quindi qui restano separati.</p>
        <SchedaRegione schede={schede} iniziale="Lazio" />
      </Sezione>

      <Sezione id="centri" titolo="I fondi per rafforzare i Centri">
        <p>Servono per sedi, computer, sistemi informativi e formazione degli operatori. Nel 2019 e nel 2020 lo Stato ha stanziato {importo(centesimi(nazionali.potenziamentoNazionale.euro))}. Poi il PNRR ha previsto {importo(centesimi(nazionali.potenziamentoPnrrIniziale))} per lo stesso scopo, ma {importo(centesimi(nazionali.potenziamentoPnrrInEssere))} erano già in quella somma: lo scrivono i decreti del Ministero del Lavoro.</p>
        <p>Contando quei soldi una volta sola il totale era di {importo(primaDelTaglio)}. A fine 2025 la quota del PNRR è scesa a {importo(italia.potPnrr!)} e il totale a {importo(potenziamento)}.</p>
        <p>Al 20 ottobre 2026 le Regioni avevano dichiarato {importo(spesaCentri)} di spesa sui fondi PNRR, il {pct(spesaCentri, italia.potPnrr!)}. Il Ministero conta {numero(trasversali.raggiunto)} Centri che hanno completato i lavori su sistemi informativi, formazione e comunicazione, contro i {numero(trasversali.previsto)} richiesti, e {numero(sedi.raggiunto)} che hanno completato quelli sulle sedi, contro {numero(sedi.previsto)}. Prima della revisione di fine 2025 l&apos;obiettivo era di 500 Centri in entrambi i casi.</p>
        <p>Sui fondi nazionali i dati sono vecchi. Dei {importo(centesimi(stanziato))} del 2019, entro quell&apos;anno ne erano stati impegnati {importo(centesimi(impegnato))} e pagati {importo(centesimi(pagato))}, secondo la Corte dei conti. A marzo 2023 il Ministero ha detto alla Camera di aver versato il 75% dei fondi del 2019 e del 2020.</p>
        <Tabella etichetta="Fondi per rafforzare i Centri, per Regione" colonne={["Fondi nazionali", "Fondi PNRR", "Totale", "PNRR già pagato"]}
          righe={tutte.map((r) => [r.regione, mln(r.potNazionali), ...(autonoma(r) ? [ESCLUSA, mln(r.potNazionali), ESCLUSA] : [mln(r.potPnrr), mln(r.potNazionali! + r.potPnrr!), mln(r.potPnrrPagato)])])} />
        <p className={dossier.nota}>Milioni di euro. Fondi dal decreto del 29 dicembre 2025, pagamenti dai progetti PNRR al {longDate(pagamentiPnrrAl)}. Trento e Bolzano non partecipano alla misura del PNRR e la loro quota nazionale resta allo Stato.</p>
      </Sezione>

      <Sezione id="personale" titolo="A settembre 2023 le assunzioni erano quasi a metà">
        <p>Il piano del 2019 prevedeva fino a 11.600 operatori in più. Lo Stato assegna alle Regioni {importo(personale(italia))} l&apos;anno per pagarli e li trasferisce dopo aver verificato la spesa. Fra gennaio e settembre 2024 le Regioni ne hanno speso il {uno(nazionali.personaleSpesa2024.quota)}%. Dal 2025 una parte dei fondi dipende da quanto ogni Regione spende e la soglia degli 11.600 conta meno.</p>
        <p>Al 30 settembre 2023 gli assunti a tempo indeterminato erano {numero(italia.assunti2023!)}, il {pct(italia.assunti2023!, italia.posti!)} dei posti. È l&apos;ultima data con il numero di tutte le Regioni.</p>
        <figure className={styles.grafico}>
          <figcaption>Posti previsti e assunti a tempo indeterminato</figcaption>
          <BarreCifre larghe etichetta="Posti previsti e assunti" righe={[
            { id: "posti", nome: "Posti assegnati alle Regioni", valore: italia.posti!, cifra: numero(italia.posti!) },
            { id: "2022", nome: "Assunti al 31 dicembre 2022", valore: italia.assunti2022!, cifra: numero(italia.assunti2022!) },
            { id: "2023", nome: "Assunti al 30 settembre 2023", valore: italia.assunti2023!, cifra: numero(italia.assunti2023!) },
          ]} />
        </figure>
        <p>A settembre 2025 il Ministero ha dato alla Camera solo la percentuale di undici Regioni, quelle più avanti, con i dati al 30 giugno 2025.</p>
        <Tabella etichetta="Assunzioni nei Centri per Regione" colonne={["Posti", "Assunti a fine 2022", "Assunti a settembre 2023", "Quota a giugno 2025", "Fondi statali l'anno"]}
          righe={tutte.map((r) => [r.regione, n(r.posti), n(r.assunti2022), n(r.assunti2023), r.quota2025 === null ? ASSENTE : `${uno(r.quota2025)}%`, mln(personale(r))])} />
        <p className={dossier.nota}>Fondi in milioni di euro, dal decreto del 17 settembre 2025. Trento e Bolzano non ricevono la quota calcolata per loro. Il totale di settembre 2023 è la nostra somma delle Regioni. Lo zero indica che la Regione non aveva ancora comunicato assunti. Fra le due date il numero scende in Puglia, da 881 a 798, e nel Lazio, da 364 a 348, senza una spiegazione nella fonte. Gli 881 della Puglia coincidono con i posti assegnati nel 2020 e potrebbero essere un errore.</p>
      </Sezione>

      <Sezione id="gol" titolo="Dei fondi di GOL risulta speso il 47%">
        <p>GOL paga orientamento, corsi e accompagnamento al lavoro. Qui contiamo i fondi del PNRR, senza i 500 milioni europei di REACT-EU previsti all&apos;inizio. La dotazione è passata da {importo(gol2021)} a {importo(gol2023)} a fine 2023, poi è scesa a {importo(gol2025)}. Alle Regioni ne vanno {importo(italia.golAssegnate!)}, il resto finanzia misure nazionali del Ministero.</p>
        <figure className={styles.grafico}>
          <figcaption>Dotazione di GOL, in miliardi di euro</figcaption>
          <ColonneCifre etichetta="Dotazione di GOL in miliardi di euro" punti={[["2021", gol2021], ["fine 2023", gol2023], ["fine 2025", gol2025]].map(([quando, cents]) => ({ id: quando, sotto: String(quando), valore: Number(cents), cifra: uno(Number(cents) / 1e11), scelta: quando === "fine 2025" }))} />
        </figure>
        <p>Al 5 ottobre 2026 le Regioni avevano impegnato {importo(italia.golImpegni!)} e speso {importo(italia.golSpesa!)}, secondo ReGiS, il sistema che segue il PNRR. Il dato arriva in ritardo: interrogate dal Ministero, le Regioni dichiaravano già {importo(centesimi(nazionali.golSpesaDichiarata.euro))} al {longDate(nazionali.golSpesaDichiarata.al)}. Inoltre spesso chi svolge i servizi viene pagato solo dopo i controlli finali.</p>
        <Tabella etichetta="Fondi di GOL per Regione" colonne={["Decreto 2021", "Decreto 2023", "Decreto 2025", "Assegnati", "Impegnati", "Spesi", "Spesi sugli assegnati"]}
          righe={tutte.map((r) => [r.regione, mln(r.golRiparto2021), mln(r.golRiparto2023), mln(r.golRiparto2025), mln(r.golAssegnate), mln(r.golImpegni), mln(r.golSpesa), quota(r.golSpesa, r.golAssegnate)])} />
        <p className={dossier.nota}>Milioni di euro. Spesa registrata in ReGiS al 5 ottobre 2026, in ritardo sui pagamenti reali. Il decreto del 2025 ricalcola gli anni dal 2024 al 2026 e sostituisce quello di febbraio dello stesso anno: a Bolzano toglie fondi già assegnati.</p>
      </Sezione>

      <Sezione id="risultati" titolo="Che cosa è successo alle persone seguite da GOL">
        <p>Una persona è presa in carico quando firma il patto di servizio con il Centro. Al 31 agosto 2026 erano {numero(italia.presiInCarico!)}. I dati più completi sul loro percorso si fermano al 30 aprile.</p>
        <figure className={styles.grafico}>
          <figcaption>Persone al 30 aprile 2026</figcaption>
          <BarreCifre larghe etichetta="Persone seguite da GOL al 30 aprile 2026" righe={[
            { id: "raggiunti", nome: "Prese in carico", valore: italia.raggiunti!, cifra: numero(italia.raggiunti!) },
            { id: "politica", nome: "Con almeno una politica avviata o conclusa", valore: italia.conPolitica!, cifra: numero(italia.conPolitica!), nota: quota(italia.conPolitica, italia.raggiunti) },
            { id: "occupati", nome: "Con un lavoro dipendente quel giorno", valore: italia.occupati!, cifra: numero(italia.occupati!), nota: quota(italia.occupati, italia.baseOccupati) },
            { id: "nuovi", nome: "Con un lavoro iniziato dopo la presa in carico e ancora in corso", valore: italia.nuoviOccupati!, cifra: numero(italia.nuoviOccupati!), nota: quota(italia.nuoviOccupati, italia.baseOccupati) },
          ]} />
          <p className={dossier.nota}>Chi lavora è calcolato su {numero(italia.baseOccupati!)} persone, senza chi segue il percorso di ricollocazione collettiva.</p>
        </figure>
        <div className={styles.avviso} role="note">
          <p><strong>La quota di occupati non è l&apos;effetto di GOL.</strong> Una parte di queste persone avrebbe trovato lavoro anche senza il programma e i monitoraggi non dicono quante, perché manca il confronto con persone simili che non vi hanno partecipato.</p>
          <p>Le differenze fra Regioni dipendono anche dal lavoro disponibile sul territorio e da chi si rivolge ai Centri. Per questo la tabella è in ordine alfabetico e non va letta come una classifica.</p>
        </div>
        <p>I primi monitoraggi contavano gli occupati dopo un numero fisso di giorni. A fine 2022 lavorava il {quota(italia.occupati60, italia.base60)} delle persone a 60 giorni dalla presa in carico, a fine 2023 il {quota(italia.occupati180, italia.base180)} a 180 giorni. Le note più recenti contano chi lavora in un certo giorno, qualunque sia il tempo passato, quindi le tre quote non si possono mettere in fila.</p>
        <Tabella etichetta="Persone seguite da GOL per Regione" colonne={["Prese in carico ad agosto 2026", "Con una politica ad aprile 2026", "Occupati a 60 giorni, 2022", "Occupati a 180 giorni, 2023", "Occupati al 30 aprile 2026", "Con un lavoro nuovo al 30 aprile 2026"]}
          righe={tutte.map((r) => [r.regione, n(r.presiInCarico), quota(r.conPolitica, r.raggiunti), quota(r.occupati60, r.base60), quota(r.occupati180, r.base180), quota(r.occupati, r.baseOccupati), quota(r.nuoviOccupati, r.baseOccupati)])} />
        <p className={dossier.nota}>Regioni in ordine alfabetico. Contano solo i contratti di lavoro dipendente e parasubordinato comunicati dai datori: restano fuori il lavoro intermittente e gran parte di quello autonomo.</p>
        <h3>I beneficiari non sono gli occupati</h3>
        <p>L&apos;Unione europea chiedeva {uno(beneficiari.previsto / 1e6).replace(",0", "")} milioni di beneficiari entro il 2025 e il Ministero ne ha rendicontati {numero(beneficiari.raggiunto)}. Per essere contati basta un contratto, un corso concluso o una serie di servizi ricevuti. Dal 1° gennaio 2026 basta anche la sola presa in carico.</p>
      </Sezione>

      <Sezione id="ordinaria" titolo="Quanto costano ogni anno i Centri non si sa">
        <p>Non abbiamo trovato un conto nazionale dei soli Centri. Le statistiche dell&apos;OCSE mettono insieme i servizi per l&apos;impiego, la gestione dei sussidi e altri costi amministrativi. I Centri dipendono dalle Regioni, che li gestiscono da sole, con un&apos;agenzia o attraverso le Province come in Lombardia.</p>
        <ul className={styles.elenco}>
          <li>Nei bilanci regionali i Centri stanno in una voce che comprende anche la sicurezza sul lavoro e gli studi sul mercato del lavoro. In alcune Regioni il personale non compare lì.</li>
          <li>Sommare Regione e agenzia conterebbe gli stessi soldi due volte. Il Piemonte, per esempio, per il 2025 ha ricevuto {importo(centesimi(nazionali.piemonteProvince.ricevuti))} per gli operatori passati dalle Province e ne ha girati {importo(centesimi(nazionali.piemonteProvince.agenzia))} alla propria agenzia.</li>
          <li>Si conosce invece quanto lo Stato versa alle quindici Regioni a statuto ordinario per gli operatori passati dalle Province nel 2018. Sono {importo(province)} l&apos;anno nel riparto del 2019, distinti dai {importo(personale(italia))} per le nuove assunzioni.</li>
          <li>Altri {importo(centesimi(nazionali.funzionamentoAnnuo))} l&apos;anno sono previsti dal 2022 per il funzionamento dei Centri.</li>
        </ul>
      </Sezione>

      <Sezione id="leggere" titolo="Come leggere i dati">
        <ul className={styles.elenco}>
          <li><strong>Assegnato, impegnato, speso.</strong> Assegnato è quanto un decreto attribuisce alla Regione. Impegnato è quanto la Regione ha destinato a bandi e contratti. Speso è quanto risulta già pagato nel sistema che segue il PNRR e può essere in ritardo sui pagamenti reali.</li>
          <li><strong>Date diverse.</strong> Ogni colonna ha la data del documento da cui viene. I pagamenti dei progetti PNRR per i Centri si fermano a giugno 2026 per Regione, mentre il totale nazionale arriva a ottobre.</li>
          <li><strong>Fondi nazionali.</strong> I trasferimenti alle Regioni anno per anno non sono pubblicati tutti insieme.</li>
          <li><strong>Personale.</strong> Gli assunti sono quelli pagati con i fondi statali del piano. Il numero di tutte le persone che lavorano nei Centri, Regione per Regione, non è pubblicato dopo il 2020.</li>
          <li><strong>{ASSENTE}</strong> La fonte non dà il numero. Non vuol dire zero.</li>
        </ul>
      </Sezione>

      <Sezione id="fonti" titolo="Fonti">
        <Fonti fonti={[...fonti, { id: "pnrr", nome: "Progetti e pagamenti del PNRR", ente: "Italia Domani, Ragioneria Generale dello Stato", url: "https://www.italiadomani.gov.it/content/sogei-ng/it/it/catalogo-open-data/pagamenti-dei-progetti-del-pnrr.html", periodo: "dati al 13 giugno 2026" }]}
          aggiornato={observedAt} nota="Le tavole sono trascritte dai documenti e lette due volte. Dove la fonte stampa un totale, le righe lo danno. Le note di INAPP e ANPAL hanno licenza CC BY-NC-SA 4.0. Alcune fonti limitano il riuso: la Camera dei deputati ammette quello non commerciale (CC BY-NC-ND 4.0), la Corte dei conti quello personale. Chi riusa i dati deve rispettare le condizioni di ogni fonte." />
      </Sezione>

      <Collegamenti voci={[
        { href: "/pnrr?measure=M5C1I1.01", nome: "I progetti PNRR per i Centri", testo: "I 643 progetti delle Regioni, con importi e pagamenti." },
        { href: "/pnrr?measure=M5C1R1.01", nome: "I progetti di GOL", testo: "Corsi e servizi finanziati, con chi li gestisce." },
        { href: "/pnrr", nome: "PNRR", testo: "Dove vanno i soldi del piano e quanto è già stato pagato." },
      ]} />
      <StudyNewsletterCta />
    </main>
  );
}
