import dossier from "@/components/dossier/dossier.module.css";
import { numero, uno } from "@/components/dossier/formato";
import { Collegamenti, Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { publicPageMetadata } from "@/lib/page-metadata";
import { chiaveProva, riassunto, zona, type Legame, type Regione, type Risultati, type Spesa } from "@/lib/scuola-risultati-contract";
import { loadScuolaRisultati } from "@/lib/scuola-risultati-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import { ConfrontoRegioni, type Legami, type Punto } from "./confronto-regioni";
import styles from "./spesa-scuola-e-risultati.module.css";

// Static page: the snapshot is read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

const PATH = "/studi/spesa-scuola-e-risultati";
const title = "Spesa per la scuola e risultati INVALSI, regione per regione";
const description =
  "Quanto spendono Stato, Comuni e Province per ogni alunno in 18 regioni, accanto ai risultati delle prove INVALSI e OCSE PISA. Spesa del 2024, tabella completa e fonti.";

export const metadata = publicPageMetadata({
  path: PATH,
  image: "/og/spesa-scuola-e-risultati.jpg",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

const PROVE = [[8, "matematica"], [8, "italiano"], [13, "matematica"], [13, "italiano"]] as const;
const SPESE: readonly (readonly [Spesa, string])[] = [["totale", "Totale"], ["stato", "Stato"], ["locali", "Comuni e Province"], ["statali", "Stato, solo scuole statali"]];
const DUE = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const segno = (n: number) => DUE.format(n).replace("-", "−");
const euro = (n: number) => `${numero(n)} €`;
const pct = (n: number) => `${uno(n)}%`;
const Esterno = ({ href, children }: Readonly<{ href: string; children: string }>) => <a className="link-external" href={href} target="_blank" rel="noreferrer">{children}</a>;

export default function SpesaScuolaPage() {
  const dati = loadScuolaRisultati();
  const { anno, regioni, pisa } = dati;
  const r = riassunto(dati), media = dati.media[anno], italia = dati.italia[r.prova];
  const di = (nome: string): Regione => regioni.find((x) => x.nome === nome)!;
  const spesa = (x: Regione) => x.spesa[anno], quota = (x: { prove: Risultati }, i: number) => x.prove[chiaveProva(anno, PROVE[i][0], PROVE[i][1])].quota;
  const legame = (s: Spesa, i: number): Legame => r.legami.find((l) => l.spesa === s && l.grado === PROVE[i][0] && l.materia === PROVE[i][1])!;
  const sicilia = di("Sicilia"), marche = di("Marche"), [prima, seconda] = r.regione;
  const perSpesa = [...regioni].sort((a, b) => spesa(b).totale - spesa(a).totale);
  const punti: Punto[] = regioni.map((x) => ({
    id: x.id, nome: x.nome, zona: zona(x.id), spesa: { totale: spesa(x).totale, stato: spesa(x).stato, locali: spesa(x).locali, statali: spesa(x).statali },
    quota: { "8-matematica": quota(x, 0), "8-italiano": quota(x, 1), "13-matematica": quota(x, 2), "13-italiano": quota(x, 3) },
  }));
  const legami = Object.fromEntries(r.legami.map((l) => [`${l.spesa}-${l.grado}-${l.materia}`, l.valore])) as Legami;
  const massimo = spesa(perSpesa[0]).totale;

  return (
    <main className={`shell page ${dossier.pagina} ${styles.pagina}`}>
      <header className="page-intro">
        <h1>{title}</h1>
        <p>Nel {anno} Stato, Comuni e Province hanno speso {numero(media.totale)} euro per ogni alunno, dai {numero(spesa(r.totale.min).totale)} del Veneto ai {numero(spesa(r.totale.max).totale)} del Molise. Le regioni che spendono di più non sono quelle con i risultati migliori alle prove.</p>
      </header>
      <dl className="stat-strip" aria-label={`I numeri principali del ${anno}`}>
        <div><dt>Spesa per alunno</dt><dd data-stat="media">{euro(media.totale)}</dd><span className="stat-note">le 18 regioni a confronto, insieme</span></div>
        <div><dt>La più alta: {r.totale.max.nome}</dt><dd data-stat="massima">{euro(spesa(r.totale.max).totale)}</dd><span className="stat-note">{pct(quota(r.totale.max, 0))} al livello adeguato in matematica</span></div>
        <div><dt>La più bassa: {r.totale.min.nome}</dt><dd data-stat="minima">{euro(spesa(r.totale.min).totale)}</dd><span className="stat-note">{pct(quota(r.totale.min, 0))} al livello adeguato in matematica</span></div>
        <div><dt>Livello adeguato in Italia</dt><dd data-stat="italia">{pct(italia.quota)}</dd><span className="stat-note">matematica, terza media, {anno}</span></div>
      </dl>
      <Indice voci={[["confronto", "Il confronto"], ["chi", "Chi spende"], ["legame", "Quanto è forte il legame"], ["perche", "Perché la spesa cambia"], ["pisa", "OCSE PISA"], ["tabella", "Tutte le regioni"], ["autonome", "Aosta, Trento e Bolzano"], ["leggere", "Come leggere i dati"], ["fonti", "Fonti"]]} />

      <Sezione id="confronto" titolo="Spendere di più non coincide con risultati più alti">
        <p>Il Veneto spende meno di tutte le altre regioni e in terza media ha la quota più alta di studenti al livello adeguato in matematica, {pct(quota(r.quota.max, 0))}. La Sicilia spende {numero(spesa(sicilia).totale)} euro, sopra la media, e ha la quota più bassa, {pct(quota(sicilia, 0))}.</p>
        <p>Non è così ovunque: le Marche spendono quasi quanto la Sicilia, {numero(spesa(marche).totale)} euro, e arrivano al {pct(quota(marche, 0))}. L&apos;Umbria è quinta per spesa e prima in italiano. Questi dati mostrano due misure una accanto all&apos;altra e non dicono che una dipenda dall&apos;altra.</p>
        <ConfrontoRegioni punti={punti} legami={legami} iniziale={r.totale.min.id} />
      </Sezione>

      <Sezione id="chi" titolo="In media lo Stato spende di più al Sud, i Comuni al Centro-Nord">
        <p>Lo Stato paga soprattutto gli stipendi di insegnanti e personale: in media {numero(media.stato)} euro per alunno. Comuni e Province ne aggiungono {numero(media.locali)}, per mense, trasporto, edifici, assistenza e scuole dell&apos;infanzia comunali.</p>
        <p>La parte dei Comuni e delle Province è quella che in proporzione cambia di più: {numero(spesa(r.locali.max).locali)} euro in Emilia-Romagna, {numero(spesa(r.locali.min).locali)} in Campania. Lo Stato va dai {numero(spesa(r.stato.min).stato)} euro della Lombardia ai {numero(spesa(r.stato.max).stato)} del Molise.</p>
        <ul className={styles.legenda}><li><i data-chi="stato" aria-hidden="true" />Stato</li><li><i data-chi="locali" aria-hidden="true" />Comuni e Province</li></ul>
        <ul className={styles.barre} data-barre>
          {perSpesa.map((x) => (
            <li key={x.id}><span>{x.nome}</span><div aria-hidden="true"><b data-chi="stato" style={{ width: `${(100 * spesa(x).stato) / massimo}%` }} /><b data-chi="locali" style={{ width: `${(100 * spesa(x).locali) / massimo}%` }} /></div><strong>{euro(spesa(x).totale)}</strong></li>
          ))}
        </ul>
        <p className={dossier.nota}>Spesa corrente per alunno nel {anno}. Gli importi dello Stato e degli enti locali sono nella <a href="#tabella">tabella</a>.</p>
      </Sezione>

      <Sezione id="legame" titolo="Il legame cambia segno a seconda di chi spende">
        <p>Il numero della tabella va da −1 a 1. Vicino a 1 le regioni che spendono di più hanno anche risultati più alti, vicino a −1 più bassi, vicino a 0 non c&apos;è un andamento comune.</p>
        <p>Con la spesa totale il legame con la matematica di terza media è {segno(legame("totale", 0).valore)}. Le regioni sono poche: togliendone una alla volta va da {segno(legame("totale", 0).senzaUna[0])} a {segno(legame("totale", 0).senzaUna[1])}. Con la sola spesa dello Stato è più netto, {segno(legame("stato", 0).valore)}, mentre con quella di Comuni e Province si rovescia: {segno(legame("locali", 0).valore)}.</p>
        <div className="table-scroll" role="region" aria-label="Legame fra spesa per alunno e risultati" tabIndex={0}>
          <table className="table" data-legami>
            <thead><tr><th scope="col">Spesa per alunno</th><th scope="col" className="num">Matematica, terza media</th><th scope="col" className="num">Italiano, terza media</th><th scope="col" className="num">Matematica, fine superiori</th><th scope="col" className="num">Italiano, fine superiori</th></tr></thead>
            <tbody>{SPESE.map(([id, nome]) => <tr key={id}><th scope="row">{nome}</th>{PROVE.map((_, i) => <td key={i} className="num">{segno(legame(id, i).valore)}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <p className={dossier.nota}>Coefficiente di correlazione lineare fra le 18 regioni, ognuna con lo stesso peso. Spesa e prove del {anno}. Con i dati del 2023 i segni sono gli stessi.</p>
        <p>Nel 2021 uno <Esterno href="https://politichecoesione.governo.it/media/ryibw4jm/cpt_istruzione.pdf">studio dei Conti pubblici territoriali</Esterno>, che sommava la spesa di più anni, aveva trovato un andamento simile: le regioni con la spesa per studente più alta erano in buona parte quelle con i punteggi INVALSI più bassi.</p>
      </Sezione>

      <Sezione id="perche" titolo="Perché la spesa per alunno cambia">
        <p>Una spesa più alta non indica da sola uno spreco, né una scuola migliore. Le ricerche pubbliche spiegano le differenze con queste ragioni.</p>
        <ul className={styles.elenco}>
          <li><strong>Scuole e classi più piccole.</strong> Nei comuni montani e nelle piccole isole le regole permettono scuole e classi con meno alunni, e dove la popolazione è sparsa servono più scuole. Il personale per studente quindi aumenta (<Esterno href="https://mpra.ub.uni-muenchen.de/129625/1/MPRA_paper_129625.pdf">Messina e Torrini, 2024</Esterno>).</li>
          <li><strong>Età del personale.</strong> Gli stipendi crescono con l&apos;anzianità e al Sud il personale della scuola è più anziano, come spiega lo stesso studio.</li>
          <li><strong>Tempo pieno, sostegno e contratti.</strong> Con la dimensione di scuole e classi e l&apos;età dei docenti spiegano circa il 90% delle differenze fra regioni nella spesa dello Stato del 2016, secondo un&apos;analisi della Fondazione Agnelli citata dall&apos;<Esterno href="https://www.upbilancio.it/wp-content/uploads/2019/07/Audizione-10_7_2019-UPB.pdf">Ufficio parlamentare di bilancio</Esterno>.</li>
          <li><strong>Scuole paritarie.</strong> Lo Stato paga gli insegnanti delle scuole statali e dà alle paritarie un contributo molto più basso. Dove le paritarie hanno più alunni, come in Veneto e in Lombardia, la spesa dello Stato divisa per tutti gli alunni scende. Contando solo le scuole statali la Lombardia passa da {numero(spesa(di("Lombardia")).stato)} a {numero(spesa(di("Lombardia")).statali)} euro.</li>
        </ul>
        <p>Anche i risultati dipendono da molte cose. Secondo la <Esterno href="https://www.bancaditalia.it/pubblicazioni/qef/2021-0645/QEF_645_21.pdf">Banca d&apos;Italia</Esterno> le condizioni economiche e sociali delle famiglie spiegano solo una parte della distanza fra Sud e Centro-Nord e anche il contesto locale della scuola sembra contare.</p>
      </Sezione>

      <Sezione id="pisa" titolo="Le prove OCSE PISA, per area">
        <p>PISA misura le competenze dei quindicenni. Il rapporto italiano del {pisa.anno} dà i risultati per cinque aree e non per regione, quindi qui la spesa è la media di ogni area.</p>
        <div className="table-scroll" role="region" aria-label="Spesa per alunno e risultati PISA per area" tabIndex={0}>
          <table className="table" data-pisa>
            <thead><tr><th scope="col">Area</th><th scope="col" className="num">Spesa per alunno</th><th scope="col" className="num">Matematica</th><th scope="col" className="num">Lettura</th><th scope="col" className="num">Scienze</th></tr></thead>
            <tbody>{pisa.aree.map((a) => <tr key={a.nome}><th scope="row">{a.nome}</th><td className="num">{euro(a.spesa)}</td>{[a.matematica, a.lettura, a.scienze].map(([n, errore], i) => <td key={i} className="num">{numero(n)} ± {numero(1.96 * errore)}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <p className={dossier.nota}>Spesa del {anno}, prove del {pisa.anno}. Dopo ± c&apos;è il margine di errore: due aree con intervalli che si toccano possono avere lo stesso risultato. Sud: Abruzzo, Campania, Molise e Puglia. Sud Isole: Basilicata, Calabria, Sardegna e Sicilia. I punteggi del Nord Ovest comprendono la Valle d&apos;Aosta e quelli del Nord Est Trento e Bolzano, la spesa no.</p>
      </Sezione>

      <Sezione id="tabella" titolo="Tutte le regioni">
        <div className={`table-scroll ${dossier.tabella}`} role="region" aria-label="Spesa per alunno e risultati per regione" tabIndex={0}>
          <table className="table" data-regioni>
            <thead><tr><th scope="col">Regione</th><th scope="col" className="num">Totale</th><th scope="col" className="num">Stato</th><th scope="col" className="num">Comuni e Province</th><th scope="col" className="num">Stato, solo scuole statali</th><th scope="col" className="num">Regione, a parte</th><th scope="col" className="num">Matematica, terza media</th><th scope="col" className="num">Italiano, terza media</th><th scope="col" className="num">Matematica, fine superiori</th><th scope="col" className="num">Italiano, fine superiori</th><th scope="col" className="num">Indice delle famiglie</th></tr></thead>
            <tbody>{perSpesa.map((x) => <tr key={x.id}><th scope="row">{x.nome}</th>{[spesa(x).totale, spesa(x).stato, spesa(x).locali, spesa(x).statali, spesa(x).regione].map((n, i) => <td key={i} className="num">{numero(n)}</td>)}{PROVE.map((_, i) => <td key={i} className="num">{pct(quota(x, i))}</td>)}<td className="num">{segno(x.prove[r.prova].escs)}</td></tr>)}</tbody>
          </table>
        </div>
        <p className={dossier.nota}>Euro per alunno nel {anno} e quota di studenti al livello adeguato nelle prove dello stesso anno. L&apos;indice delle famiglie è quello di INVALSI per la terza media: riassume la condizione economica, sociale e culturale della famiglia e vale circa 0 per la media italiana.</p>
        <p>La colonna «Regione, a parte» non entra nel totale. Comprende anche le borse di studio e gli alloggi per gli universitari, che i dati non permettono di togliere. È più alta in {prima.nome} ({numero(spesa(prima).regione)} euro) e in {seconda.nome} ({numero(spesa(seconda).regione)}): per queste due il totale è più sottostimato che altrove.</p>
      </Sezione>

      <Sezione id="autonome" titolo="Valle d'Aosta, Trento e Bolzano sono a parte">
        <p>Qui la scuola la pagano la Regione o le Province autonome, non lo Stato. L&apos;unico dato confrontabile sulla loro spesa comprende l&apos;università, che non si può separare, quindi non calcoliamo una spesa per alunno.</p>
        <div className="table-scroll" role="region" aria-label="Spesa e risultati di Valle d'Aosta, Trento e Bolzano" tabIndex={0}>
          <table className="table" data-autonome>
            <thead><tr><th scope="col">Territorio</th><th scope="col" className="num">Spesa per l&apos;istruzione</th><th scope="col" className="num">Matematica, terza media</th><th scope="col" className="num">Italiano, terza media</th><th scope="col" className="num">Matematica, fine superiori</th><th scope="col" className="num">Italiano, fine superiori</th></tr></thead>
            <tbody>{dati.autonome.map((x) => <tr key={x.id}><th scope="row">{x.nome}</th><td className="num">{numero(x.spesaCpt)} milioni</td>{PROVE.map((_, i) => <td key={i} className="num">{pct(quota(x, i))}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <p className={dossier.nota}>Spesa di tutte le amministrazioni nel {anno}, università e investimenti compresi. I risultati di Bolzano riguardano solo le scuole in lingua italiana, la spesa tutte.</p>
      </Sezione>

      <Sezione id="leggere" titolo="Come leggere i dati">
        <ul className={styles.elenco}>
          <li><strong>Che cosa è contato.</strong> I soldi usciti dalle casse nel {anno} per le spese correnti della scuola, dall&apos;infanzia alle superiori. I trasferimenti dello Stato ad altri enti pubblici sono tolti, per non contare due volte gli stessi soldi.</li>
          <li><strong>Che cosa manca.</strong> I contributi previdenziali del personale statale, quasi 14 miliardi, perché lo Stato non li divide per regione. Il costo reale è quindi più alto ovunque. Restano fuori anche università, formazione professionale e spese delle famiglie. Le Unioni di comuni non sono sommate, perché una parte dei loro soldi arriva dai Comuni ed è già contata: pesano soprattutto in Emilia-Romagna.</li>
          <li><strong>Investimenti.</strong> Costruire e ristrutturare scuole costa molto in alcuni anni e poco in altri. Nel {anno} Comuni e Province hanno pagato {numero(media.investimenti)} euro per alunno, contro {numero(dati.media[anno - 1].investimenti)} del {anno - 1}: li teniamo fuori dal confronto.</li>
          <li><strong>Alunni.</strong> Tutti gli iscritti, nelle scuole statali, comunali e private. L&apos;anno {anno} vale per due terzi l&apos;anno scolastico {anno - 1}-{String(anno).slice(2)} e per un terzo quello successivo.</li>
          <li><strong>Livello adeguato.</strong> INVALSI divide i risultati in cinque livelli: dal terzo in su lo studente ha raggiunto i traguardi previsti. Le prove di terza media e dell&apos;ultimo anno sono rivolte a tutti gli studenti, non a un campione.</li>
          <li><strong>Un solo anno.</strong> Quello che uno studente sa in terza media viene da molti anni di scuola. La spesa di un anno dice quanto riceve la scuola oggi e non quanto è stato speso per quello studente.</li>
          <li><strong>Prezzi.</strong> Gli importi non tengono conto del costo della vita, che cambia da una regione all&apos;altra.</li>
          <li><strong>Lazio.</strong> I trasferimenti dello Stato alle imprese, la voce che comprende le scuole paritarie, nel Lazio sono passati da 55 milioni nel {anno - 1} a 149 nel {anno}. La fonte non spiega perché: senza l&apos;aumento la spesa della regione sarebbe più bassa di circa 120 euro per alunno.</li>
        </ul>
      </Sezione>

      <Sezione id="fonti" titolo="Fonti">
        <Fonti fonti={dati.fonti} aggiornato={dati.observedAt} nota="In ogni regione la spesa dello Stato è coerente con quella dei Conti pubblici territoriali, che partono dagli stessi pagamenti: la differenza va dall'1 al 5%." />
      </Sezione>

      <Collegamenti voci={[
        { href: "/istruzione", nome: "Atlante Istruzione", testo: "Studenti, percorsi e indirizzi delle scuole superiori, regione per regione." },
        { href: "/territori/confronto", nome: "Confronto fra Comuni", testo: "Spesa e livello dei servizi comunali, istruzione compresa." },
      ]} />
      <StudyNewsletterCta />
    </main>
  );
}
