import Link from "next/link";

import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { compatto, contaLetture, isLeggibile, manovra2025, quota, quotePerPeriodo, QUOTE, type Fondo, type FondoLeggibile, type Lettura } from "@/lib/fondi-manovre";
import { loadFondiManovre } from "@/lib/fondi-manovre-store";
import { publicPageMetadata } from "@/lib/page-metadata";
import { PUBLIC_SITE_URL, REPO_URL } from "@/lib/site";

import base from "../manovra-2027-2029/studio.module.css";
import { CercaFondi } from "./cerca";
import styles from "./fondi-manovre.module.css";

// Static page: the snapshot is read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

const PATH = "/studi/fondi-manovre";
const RICERCA = `${REPO_URL}/tree/main/research/fondi-manovre-2008-2025`;
const title = "Che fine fanno i fondi nuovi delle leggi di bilancio, 2008-2025";
const description =
  "I fondi creati dalle leggi di bilancio dal 2008 al 2025 cercati uno per uno nei rendiconti dello Stato: quanti si riescono a seguire, quanto è stato stanziato e quanto è stato pagato.";

export const metadata = publicPageMetadata({
  path: PATH,
  image: "/og/fondi-manovre.jpg",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

const N0 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const N1 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const N2 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2, useGrouping: "always" });
const int = (n: number) => N0.format(n);
const mln = (n: number) => N1.format(n);
/** Euro to millions. */
const inMln = (euro: number) => N1.format(euro / 1e6);
const date = (iso: string) => iso.split("-").reverse().join("/");

/** Four colours at most, then grey: the last three readings share it. */
const GRUPPI: readonly Readonly<{ id: string; nome: string; testo: string; letture: readonly Lettura[] }>[] = [
  { id: "leggibile", nome: "Si seguono fino al pagamento", testo: "Hanno un capitolo di bilancio solo loro", letture: ["leggibile"] },
  { id: "condiviso", nome: "Capitolo condiviso", testo: "Nello stesso capitolo ci sono soldi di altre norme", letture: ["capitolo condiviso"] },
  { id: "ripartire", nome: "Da ripartire o tolti", testo: "Di solito i soldi passano ad altri capitoli o vengono tolti in corso d'anno", letture: ["da ripartire o tolto"] },
  { id: "presidenza", nome: "Girati alla Presidenza del Consiglio", testo: "Per il ministero sono pagati, ma sono solo trasferiti", letture: ["girato alla Presidenza del Consiglio"] },
  { id: "altri", nome: "Capitolo non trovato o conto non ricostruito", testo: "Mancano gli elementi per dire quanto è stato pagato", letture: ["senza capitolo", "capitolo indicato, conto non ricostruito", "diviso fra molti capitoli"] },
];

const ESEMPI: readonly Readonly<{ manovra: number; articolo: string; comma: string; nome: string; fatto: string }>[] = [
  { manovra: 2020, articolo: "1", comma: "59", nome: "Asili nido e scuole dell'infanzia", fatto: "Più della metà dei pagamenti ai comuni è del 2025" },
  { manovra: 2008, articolo: "1", comma: "244", nome: "Vittime dell'amianto", fatto: "I soldi passano dal ministero del Lavoro all'INAIL" },
  { manovra: 2022, articolo: "1", comma: "368", nome: "Investimenti turistici", fatto: "A fine 2025 altri 138 milioni erano residui, cioè non ancora pagati" },
  { manovra: 2019, articolo: "1", comma: "982", nome: "Numero unico di emergenza 112", fatto: "Quasi tutto lo stanziato è stato pagato" },
  { manovra: 2023, articolo: "1", comma: "461", nome: "Infrastrutture ad alto rendimento", fatto: "I 100 milioni del 2023 sono usciti dal bilancio nel 2024 senza pagamenti" },
  { manovra: 2023, articolo: "1", comma: "70", nome: "Materiale donato alle scuole con le raccolte punti", fatto: "Le somme del 2023 e del 2024 non sono state impegnate" },
];

/** Short names of the 2025 measures shown one by one, by comma. */
const NOMI_2025: Readonly<Record<number, string>> = {
  118: "Inquilini che non riescono a pagare l'affitto", 346: "Sostegno psicologico agli studenti", 241: "Accertamenti medico-legali e tossicologici",
  315: "Policlinici universitari non costituiti in azienda", 894: "Cancellazione dei debiti di chi non può pagare",
};

const dove = (row: Pick<Fondo, "manovra" | "articolo" | "comma">) => `${row.manovra}, ${row.articolo === "1" ? "" : `articolo ${row.articolo}, `}comma ${row.comma}`;

function trova(fondi: readonly Fondo[], voce: (typeof ESEMPI)[number]): FondoLeggibile {
  const rows = fondi.filter((r) => r.manovra === voce.manovra && r.articolo === voce.articolo && r.comma === voce.comma).filter(isLeggibile);
  if (rows.length !== 1) throw new Error(`Fondi delle manovre: ${dove(voce)} trovato ${rows.length} volte`);
  return rows[0];
}

export default function FondiManovrePage() {
  const data = loadFondiManovre();
  const { fondi, tagli2008: tagli } = data;
  const conta = new Map(contaLetture(fondi).map((r) => [r.id, r.fondi]));
  const gruppi = GRUPPI.map((g) => ({ ...g, fondi: g.letture.reduce((n, l) => n + conta.get(l)!, 0) }));
  const leggibili = fondi.filter(isLeggibile);
  const periodi = quotePerPeriodo(fondi);
  const quasiTutto = leggibili.filter((r) => quota(r) === "90% o più").length;
  const quasiNulla = leggibili.filter((r) => quota(r) === "Meno del 2%").length;
  const condivisiNoti = fondi.filter((r) => r.pagatoMinimoMln !== null && r.pagatoMinimoMln === r.pagatoMassimoMln).length;
  const legati = fondi.filter((r) => r.legame !== "nessuno").length;
  const dedotti = fondi.filter((r) => r.legame === "dedotto").length;
  const esempi = ESEMPI.map((voce) => ({ ...voce, row: trova(fondi, voce) }));
  const maxEsempio = Math.max(...esempi.map((e) => e.row.stanziatoMln));
  const m25 = manovra2025(data.decreti2025);
  const dedotti2025 = data.decreti2025.filter((r) => r.legame === "capitolo proprio" && (r.prova === "dedotto" || r.prova === "nome, importo e capitolo")).length;
  const passi = [
    { nome: "Stanziati a inizio anno", valore: m25.tutti.iniziale },
    { nome: "Impegnati, cioè da pagare per un obbligo già preso", valore: m25.tutti.impegnato },
    { nome: "Pagati nel 2025 su questi stanziamenti", valore: m25.tutti.pagato },
  ];
  const perId = new Map(fondi.map((r) => [r.id, r]));
  const azzerati = tagli.fondi.filter((r) => r.azzerato);
  const toltoAzzerati = azzerati.reduce((n, r) => n + r.toltoEuro, 0);
  const manovre = [...new Set(fondi.map((r) => r.manovra))].sort((a, b) => b - a);

  return (
    <main className={`shell ${base.report}`}>
      <nav className={base.breadcrumb} aria-label="Percorso"><Link href="/studi">Studi</Link> <span aria-hidden="true">/</span> <span>Fondi delle manovre</span></nav>
      <header className={base.hero}>
        <p className={base.eyebrow}>Leggi di bilancio dal {manovre[manovre.length - 1]} al {manovre[0]}</p>
        <h1 className={styles.titolo}>Che fine fanno i fondi nuovi delle leggi di bilancio</h1>
        <p className={base.dek}>
          Ogni manovra crea fondi nuovi. Ne abbiamo cercati {int(fondi.length)} nei rendiconti dello Stato, anno per anno, per vedere quanto è stato stanziato e quanto è stato pagato fino al 2025. Di questi {int(leggibili.length)} hanno un capitolo tutto loro, cioè una voce propria nel bilancio, e si seguono fino al pagamento.
        </p>
        <dl className={base.stats}>
          <div><dt>Fondi cercati</dt><dd>{int(fondi.length)}</dd><span>creati da {manovre.length} leggi di bilancio</span></div>
          <div><dt>Si seguono fino al pagamento</dt><dd>{int(leggibili.length)}</dd><span>hanno un capitolo di bilancio solo loro</span></div>
          <div><dt>Hanno pagato almeno il 90%</dt><dd>{int(quasiTutto)}</dd><span>dei {int(leggibili.length)} che si seguono</span></div>
          <div><dt>Hanno pagato meno del 2%</dt><dd>{int(quasiNulla)}</dd><span>dei {int(leggibili.length)} che si seguono</span></div>
        </dl>
      </header>

      <section id="lettura" className={base.section} aria-labelledby="lettura-title">
        <h2 id="lettura-title">{int(fondi.length - leggibili.length)} fondi su {int(fondi.length)} non hanno un capitolo solo loro</h2>
        <div className={base.prose}>
          <p>Un fondo si segue bene solo quando ha un capitolo di bilancio tutto suo. Negli altri casi i soldi si mescolano, passano altrove o il capitolo non è stato trovato. Ogni quadratino è un fondo.</p>
          <ul>
            <li><strong>Rendiconto:</strong> il documento con cui lo Stato dice quanto ha incassato e speso in un anno</li>
            <li><strong>Capitolo:</strong> la voce del bilancio su cui stanno i soldi</li>
            <li><strong>Stanziato:</strong> quanto si può spendere in quell&apos;anno</li>
            <li><strong>Impegnato:</strong> quanto lo Stato si è obbligato a pagare</li>
            <li><strong>Residui:</strong> somme non ancora pagate che passano all&apos;anno dopo</li>
            <li><strong>In economia:</strong> somme non impegnate, che di solito escono dal capitolo a fine anno</li>
          </ul>
        </div>
        <div className={styles.quadri} aria-hidden="true">
          {gruppi.flatMap((g) => Array.from({ length: g.fondi }, (_, i) => <i key={`${g.id}${i}`} data-gruppo={g.id} />))}
        </div>
        <ul className={styles.legenda}>
          {gruppi.map((g) => <li key={g.id} data-lettura={g.id}><i data-gruppo={g.id} aria-hidden="true" /><div><strong>{int(g.fondi)}</strong> <span>{g.nome}</span><small>{g.testo}</small></div></li>)}
        </ul>
        <p className={base.note}>
          Per i fondi da ripartire, zero sul capitolo di partenza non vuol dire non speso: i soldi possono essere stati usati da un altro capitolo. Nella ricerca in fondo alla pagina ogni fondo dice dove sono andati, quando si sa. Per {int(condivisiNoti)} fondi con un capitolo condiviso il pagato si ricava lo stesso dai conti e la ricerca lo riporta.
        </p>
      </section>

      <section id="pagato" className={base.section} aria-labelledby="pagato-title">
        <h2 id="pagato-title">Quanto è stato pagato dei {int(leggibili.length)} fondi che si seguono</h2>
        <div className={base.prose}>
          <p>Ogni barra è un gruppo di manovre, divisa secondo la parte dello stanziato che è stata pagata. Il numero dice quanti fondi ci sono.</p>
        </div>
        <ul className={styles.scala} aria-hidden="true">{QUOTE.map((q, i) => <li key={q}><i data-passo={i} />{q}</li>)}</ul>
        <ul className={styles.periodi}>
          {periodi.map((p) => (
            <li key={p.id} data-periodo={p.id}>
              <p><strong>{p.id}</strong> <span>{p.fondi} fondi</span></p>
              <div role="img" aria-label={`Manovre ${p.id}: ${QUOTE.map((q, i) => `${q.toLowerCase()} ${p.quote[i]} fondi`).join(", ")}`}>
                {p.quote.map((n, i) => n > 0 && <b key={QUOTE[i]} data-passo={i} style={{ flexGrow: n }} title={`${QUOTE[i]}: ${n} fondi`}>{n}</b>)}
              </div>
            </li>
          ))}
        </ul>
        <p className={base.note}>
          I {int(leggibili.length)} fondi non sono un campione: sono quelli che si leggono, quindi queste quote non valgono per tutti. I fondi più recenti hanno avuto meno tempo per pagare e i tre gruppi non si possono confrontare tra loro.
        </p>
      </section>

      <section id="esempi" className={base.section} aria-labelledby="esempi-title">
        <h2 id="esempi-title">Sei fondi da vicino</h2>
        <div className={base.prose}><p>La barra intera è lo stanziato fino al 2025, la parte piena è il pagato. La scala è la stessa per tutti. Li abbiamo scelti per mostrare casi diversi: non rappresentano tutti i fondi.</p></div>
        <ul className={styles.esempi}>
          {esempi.map(({ nome, fatto, row }) => (
            <li key={row.id} data-esempio={row.id}>
              <h3>{nome}</h3>
              <p className={styles.cifre}><strong>{mln(row.pagatoMln)}</strong> pagati su {mln(row.stanziatoMln)} milioni</p>
              <i aria-hidden="true" style={{ width: `${(100 * row.stanziatoMln) / maxEsempio}%` }}><b style={{ width: `${(100 * row.pagatoMln) / row.stanziatoMln}%` }} /></i>
              <p className={styles.fatto}>{fatto}</p>
              <p className={styles.rif}><a href={row.norma} target="_blank" rel="noreferrer">Manovra {dove(row)}</a>. Legame con il capitolo: {row.legame}</p>
            </li>
          ))}
        </ul>
        <p className={base.note}>
          Zero vuol dire che da quel capitolo non sono usciti pagamenti. I conti non dicono il motivo: una somma può essere stata tolta da una legge, rinviata o usata altrove. Da sola non dimostra uno spreco, un ritardo colpevole o un errore.
        </p>
      </section>

      <section id="manovra-2025" className={base.section} aria-labelledby="manovra-2025-title">
        <h2 id="manovra-2025-title">Manovra 2025: {m25.tutti.fondi} misure seguite dal decreto al pagamento</h2>
        <div className={base.prose}>
          <p>
            Nella legge di bilancio 2025 abbiamo individuato {m25.decreti} misure con soldi nel triennio e un decreto attuativo previsto. Sul 2025 valgono {inMln(m25.previsto)} milioni. Si seguono fino al pagamento {m25.tutti.fondi} misure, quelle con un capitolo solo loro. È un elenco diverso dai {int(fondi.length)} fondi: un decreto attuativo è un atto del governo che fissa le regole di una misura.
          </p>
        </div>
        <ul className={styles.passi}>
          {passi.map((p) => <li key={p.nome}><span>{p.nome}</span><strong>{inMln(p.valore)} mln</strong><i aria-hidden="true"><b style={{ width: `${(100 * p.valore) / m25.tutti.iniziale}%` }} /></i></li>)}
        </ul>
        <p className={base.note}>
          In corso d&apos;anno {inMln(m25.tutti.iniziale - m25.tutti.definitivo)} milioni sono stati tolti o spostati. A fine anno {inMln(m25.tutti.nonUsato)} milioni non erano stati impegnati. Quello che è impegnato e non pagato si può pagare negli anni dopo. I pagamenti del 2025 su somme degli anni prima, 12,2 milioni negli stessi capitoli, non sono contati. Nei pagati ci sono {inMln(m25.presidenza.pagato)} milioni di {m25.presidenza.fondi} misure passati alla Presidenza del Consiglio: non vuol dire che siano già arrivati ai destinatari. Per {dedotti2025} misure su {m25.tutti.fondi} il legame con il capitolo è dedotto da nome e importo.
        </p>
        <h3>Le {m25.tutti.fondi} misure e l&apos;elenco dei decreti della Camera</h3>
        <div className={base.prose}>
          <p>La Camera pubblica l&apos;<a href="https://documenti.camera.it/leg19/dossier/pdf/CP0226A.pdf" target="_blank" rel="noreferrer">elenco dei decreti ancora da adottare</a>. Al 1° febbraio 2026 c&apos;erano ancora quelli di {m25.inElenco.fondi} di queste {m25.tutti.fondi} misure.</p>
        </div>
        <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label="Misure della manovra 2025 e decreti" tabIndex={0}>
          <table className={`${base.table} ${base.confronto}`}>
            <thead><tr><th scope="col">Decreto al 1° febbraio 2026</th><th scope="col" className={base.num}>Stanziati (mln)</th><th scope="col" className={base.num}>Pagati (mln)</th><th scope="col" className={base.num}>Non impegnati a fine anno (mln)</th></tr></thead>
            <tbody>
              {([["Ancora nell'elenco", m25.inElenco], ["Assenti dall'elenco", m25.fuoriElenco]] as const).map(([nome, g]) => (
                <tr key={nome}>
                  <th scope="row">{nome}<small>{g.fondi} misure, {g.fermi === 0 ? "nessuna" : g.fermi} con zero impegni</small></th>
                  <td className={base.num} data-label="Stanziati (mln)">{inMln(g.iniziale)}</td><td className={base.num} data-label="Pagati (mln)">{inMln(g.pagato)}</td><td className={base.num} data-label="Non impegnati (mln)">{inMln(g.nonUsato)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={base.note}>I due gruppi hanno avuto risultati diversi, ma questo non prova che la causa sia il decreto. Essere assenti dall&apos;elenco può voler dire che il decreto è stato adottato, che un&apos;altra legge l&apos;ha superato o che la misura non c&apos;è mai entrata: 6 delle {m25.fuoriElenco.fondi} non compaiono in nessuno dei 5 elenchi letti.</p>
        <h3>Le {m25.fermi.length} misure con zero impegni nel 2025</h3>
        <ul className={base.bars}>
          {m25.fermi.map((r) => <li key={r.comma} data-fermo={r.comma}><span className={base.barLabel}>{NOMI_2025[r.comma] ?? r.oggetto}</span><strong>{inMln(r.inizialeEuro)} mln</strong><small>Comma {r.comma}, non impegnati a fine anno {inMln(r.nonUsatoEuro)} milioni</small></li>)}
        </ul>
      </section>

      <section id="tagli-2008" className={base.section} aria-labelledby="tagli-title">
        <h2 id="tagli-title">{azzerati.length} fondi del 2008 hanno perso lo stanziamento dell&apos;anno pochi mesi dopo la nascita</h2>
        <div className={base.prose}>
          <p>
            Il decreto-legge 93/2008 ha tolto l&apos;ICI sulla prima casa e detassato gli straordinari. Per coprire i costi ha ridotto molte spese, tra cui questi {azzerati.length} fondi creati dalla manovra dello stesso anno. In tutto hanno perso {N2.format(toltoAzzerati / 1e6)} milioni.
          </p>
        </div>
        <ul className={`${base.bars} ${styles.dueColonne}`}>
          {azzerati.map((r) => <li key={r.id} data-taglio={r.id}><span className={base.barLabel}>{perId.get(r.id)!.fondo}</span><strong>{N2.format(r.toltoEuro / 1e6)} mln</strong><i aria-hidden="true"><b style={{ width: `${(100 * r.toltoEuro) / azzerati[0].toltoEuro}%` }} /></i></li>)}
        </ul>
        <p className={base.note}>
          Nei conti il taglio passa da un solo decreto di variazione ({tagli.decreto}), cioè un atto che sposta soldi tra capitoli. Il decreto toglie {N1.format(tagli.toltoEuro / 1e6)} milioni a {tagli.capitoliTagliati} capitoli. Il suo testo non è stato trovato: lo abbiamo collegato al decreto-legge perché voci e importi coincidono con quelli del <a href="https://www.parlamento.it/service/PDF/PDFServer/BGT/00736672.pdf" target="_blank" rel="noreferrer">dossier del Senato</a>, pagine 87-92, con due eccezioni spiegate nella ricerca. I tagli coprono più misure insieme, quindi non si può dire che i soldi di un singolo fondo siano andati all&apos;ICI.
        </p>
      </section>

      <section id="cerca" className={base.section} aria-labelledby="cerca-title">
        <h2 id="cerca-title">Tutti i {int(fondi.length)} fondi</h2>
        <CercaFondi fondi={fondi.map(compatto)} manovre={manovre} />
      </section>

      <section id="metodo" className={base.section} aria-labelledby="metodo-title">
        <h2 id="metodo-title">Come leggere questi dati</h2>
        <div className={base.prose}>
          <ul>
            <li>«Pagato» vuol dire uscito dal bilancio dello Stato, non arrivato al destinatario finale</li>
            <li>Le leggi non scrivono quasi mai in quale capitolo finisce un fondo. Su {int(legati)} legami, {int(dedotti)} sono dedotti da nome, importo e anno. Gli altri {int(legati - dedotti)} sono scritti in una fonte ufficiale. La ricerca lo dice fondo per fondo</li>
            <li>I commi e i capitoli sono stati letti da agenti AI e ricontrollati con una seconda lettura o sui conti. Non sono una fonte ufficiale</li>
            <li>Le cifre sono copiate dai PDF dei rendiconti con uno script. Il {date(data.osservato)} i 217 PDF sono stati riscaricati e riletti con due programmi diversi, con lo stesso risultato</li>
            <li>Alcune somme non spese vengono iscritte di nuovo negli anni dopo. Se tornano sullo stesso capitolo, lo stanziato le conta due volte. Il caso più grande è il fondo italiano per il clima, con 840 milioni del 2022</li>
            <li>L&apos;elenco viene solo dalle leggi di bilancio. Tra il 2009 e il 2012 molte misure stavano in decreti-legge separati, che qui mancano. La manovra 2026 manca perché non c&apos;è ancora il rendiconto. In quella del 2009 non sono stati trovati fondi nuovi</li>
            <li>Alcuni commi riscrivono un fondo già previsto o raccolgono soldi già stanziati. Dove l&apos;abbiamo visto, lo dice la nota del fondo</li>
          </ul>
        </div>
        <h3>Fonti</h3>
        <ul className={base.sources}>
          <li><a href="https://www.rgs.mef.gov.it/" target="_blank" rel="noreferrer">Ragioneria generale dello Stato</a>, conti consuntivi per capitolo dei rendiconti dal 2008 al 2025</li>
          <li><a href="https://www.normattiva.it/" target="_blank" rel="noreferrer">Normattiva</a>, testi delle leggi di bilancio</li>
          <li><a href="https://documenti.camera.it/leg19/dossier/Pdf/ID0011fvol4.pdf" target="_blank" rel="noreferrer">Camera e Senato</a>, dossier sulle leggi di bilancio, per esempio quello del 2025</li>
          <li><a href="https://documenti.camera.it/leg19/dossier/pdf/CP0226A.pdf" target="_blank" rel="noreferrer">Camera dei deputati</a>, elenchi dei provvedimenti attuativi ancora da adottare, da maggio 2025 a novembre 2026</li>
          <li><a href="https://presidenza.governo.it/AmministrazioneTrasparente/Bilanci/BilancioPreventivoConsultivo/ContoFinanziario/2019/Conto%20finanziario%202019.pdf" target="_blank" rel="noreferrer">Presidenza del Consiglio dei ministri</a>, conti finanziari dal 2019 al 2025, a partire da quello del 2019</li>
        </ul>
        <p className={base.note}>Dati controllati il {date(data.osservato)}. I PDF della Ragioneria non dichiarano una licenza: la <a href="https://www.rgs.mef.gov.it/VERSIONE-I/copyright/index.html" target="_blank" rel="noreferrer">nota di copyright</a> chiede di citare la fonte e, per usi a fini di lucro, un permesso scritto.</p>
        <p className={base.links}>
          <a href={RICERCA} target="_blank" rel="noreferrer">Dati in CSV, script e metodo completo</a>
          <Link href="/studi/leggi-di-bilancio">Dieci leggi di bilancio a confronto</Link>
          <Link href="/manovra/2027">La manovra 2027 in una pagina</Link>
        </p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
