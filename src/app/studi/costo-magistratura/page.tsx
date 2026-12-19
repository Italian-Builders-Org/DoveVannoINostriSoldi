import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import { vacancyShare, womenShare, type MagistraturaSnapshot } from "@/lib/costo-magistratura";
import { loadMagistratura, MagistraturaUnavailableError } from "@/lib/costo-magistratura-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "./costo-magistratura.module.css";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

const PATH = "/studi/costo-magistratura";
const title = "Quanto costa la magistratura: magistrati, stipendi e spesa dello Stato";
const description =
  "Quanti sono i magistrati in Italia, quanto guadagnano in media e quanto costano allo Stato, con le cifre circolate online verificate una per una sulle fonti ufficiali: Ragioneria generale dello Stato, Corte dei conti, Ministero della Giustizia e disegno di legge di bilancio 2027.";

export const metadata = publicPageMetadata({
  path: "/studi/costo-magistratura",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

// One verified snapshot per instance, read at request time from dvns_snapshots.
export const dynamic = "force-dynamic";

const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const two = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
const pct = (value: number, digits = 1) => `${value.toLocaleString("it-IT", { minimumFractionDigits: 0, maximumFractionDigits: digits })}%`;
const euro = (value: number) => `${integer.format(Math.round(value))} euro`;
const mn = (value: number) => `${one.format(value)} milioni`;
const bn = (value: number) => `${two.format(value)} miliardi`;

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <p className="eyebrow">Studio · Giustizia e personale pubblico</p>
        <h1>Costo della magistratura</h1>
        <p>Dati temporaneamente non disponibili: senza lo snapshot verificato non mostriamo numeri.</p>
      </div>
    </main>
  );
}

export default async function CostoMagistraturaStudy() {
  let data: MagistraturaSnapshot;
  try {
    data = await loadMagistratura();
  } catch (error) {
    if (error instanceof MagistraturaUnavailableError) return <Unavailable />;
    throw error;
  }
  const year = data.latestYear;
  const { claims: c, ordinary: o, budget: b } = data;
  const staff = data.comparto.staff.at(-1)!;
  const pay = data.comparto.pay.at(-1)!;
  const cost = data.comparto.cost.at(-1)!;
  const firstCost = data.comparto.cost[0];
  const ordinary = data.types.find((t) => t.code === "MGOR")!;
  const lawyers = data.types.find((t) => t.code === "AVST")!;
  const maxPay = Math.max(...data.types.map((t) => t.pay.total));
  const maxSeries = Math.max(...data.comparto.pay.map((row) => row.total));
  const ordinaryPosts = data.posts.find((row) => row.id === "ordinaria")!;
  const source = (id: string) => data.sources.find((s) => s.id === id)!;
  const cite = (id: string, label: string) => <a href={source(id).url} target="_blank" rel="noreferrer">{label}</a>;

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/studi">Studi</Link> <span aria-hidden="true">/</span> <span>Costo della magistratura</span>
      </nav>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Giustizia e personale pubblico · dati al {data.observedAt.split("-").reverse().join("/")}</p>
        <h1>{title}</h1>
        <p className={styles.dek}>
          A fine {year} lavoravano per lo Stato {integer.format(staff.total)} tra magistrati e avvocati dello Stato, di cui{" "}
          {integer.format(ordinary.staff.total)} magistrati ordinari. Un magistrato ordinario guadagna in media {euro(ordinary.pay.total)} lordi
          l&apos;anno. Con i contributi a carico dello Stato l&apos;intera categoria costa {bn(cost.total / 1000)} di euro. Questo studio
          mostra i numeri delle fonti ufficiali, senza prendere posizione.
        </p>
        <dl className={styles.stats}>
          <div><dt>In servizio nel comparto</dt><dd>{integer.format(staff.total)}</dd><span>al 31 dicembre {year}, Ragioneria</span></div>
          <div><dt>Retribuzione media, ordinari</dt><dd>{integer.format(Math.round(ordinary.pay.total))} €</dd><span>lordi nel {year}, senza arretrati</span></div>
          <div><dt>Costo per lo Stato</dt><dd>{two.format(cost.total / 1000)} mld</dd><span>nel {year}, contributi compresi</span></div>
          <div><dt>Posti scoperti, ordinari</dt><dd>{pct(vacancyShare(ordinaryPosts) ?? 0)}</dd><span>{integer.format(o.vacancies)} su {integer.format(ordinaryPosts.posts)}, Corte dei conti</span></div>
        </dl>
      </header>

      <section className={styles.section} id="verifica" aria-labelledby="verifica-title">
        <p className={styles.eyebrow}>01 · La verifica</p>
        <h2 id="verifica-title">Le quattro cifre che circolano, una per una</h2>
        <div className={styles.prose}>
          <p>
            Lo studio nasce da un post che riportava quattro numeri. Li abbiamo cercati nei documenti ufficiali: due sono confermati, uno
            vale per anni passati, uno non compare in nessun documento che abbiamo potuto consultare.
          </p>
        </div>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="verifica-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.claimsTable}`}>
            <caption id="verifica-tabella">Cosa diceva il post e cosa dice la fonte ufficiale</caption>
            <thead><tr><th scope="col">Nel post</th><th scope="col">Nella fonte ufficiale</th><th scope="col">Esito</th></tr></thead>
            <tbody>
              <tr data-claim="staff">
                <th scope="row">Circa {integer.format(c.staffClaim)} magistrati ordinari</th>
                <td>{integer.format(o.inService2025)} in servizio nel 2025, di cui {integer.format(o.trainees)} in tirocinio ({cite("rendiconto", "Corte dei conti")}). A fine {year} il Conto annuale ne contava {integer.format(ordinary.staff.total)}.</td>
                <td><span className={styles.verdict} data-verdict="ok">Confermato</span></td>
              </tr>
              <tr data-claim="ordinary">
                <th scope="row">Circa {integer.format(c.ordinaryClaim)} euro per la magistratura ordinaria, secondo la Ragioneria</th>
                <td>{euro(c.ordinaryOfficial.total)} nel {c.ordinaryOfficial.year}. L&apos;ultimo dato è più alto: {euro(c.ordinaryLatest.total)} nel {c.ordinaryLatest.year} ({cite("conto", "Conto annuale")}).</td>
                <td><span className={styles.verdict} data-verdict="ok">Confermato per il {c.ordinaryOfficial.year}</span></td>
              </tr>
              <tr data-claim="comparto">
                <th scope="row">Circa {integer.format(c.compartoClaim)} euro secondo ARAN</th>
                <td>Il sito di ARAN blocca gli accessi automatici e non abbiamo potuto leggere la sua tabella. Nei dati della Ragioneria, che ARAN usa come base, l&apos;intero comparto valeva {euro(c.compartoClosest.total)} nel {c.compartoClosest.year} e vale {euro(c.compartoLatest.total)} nel {c.compartoLatest.year} ({cite("annuario", "Annuario statistico")}).</td>
                <td><span className={styles.verdict} data-verdict="partial">Valore di anni passati</span></td>
              </tr>
              <tr data-claim="fund">
                <th scope="row">Un fondo da circa {integer.format(c.fundClaimMn)} milioni per le sentenze</th>
                <td>La cifra non compare nel disegno di legge di bilancio 2027, nella relazione tecnica, nel documento programmatico e nei dossier parlamentari. C&apos;è un fondo per i contenziosi da {integer.format(data.fund.litigationFundMn)} milioni per il solo 2027, che non nomina i magistrati.</td>
                <td><span className={styles.verdict} data-verdict="no">Non trovato</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.section} id="quanti" aria-labelledby="quanti-title">
        <p className={styles.eyebrow}>02 · Quanti sono</p>
        <h2 id="quanti-title">Magistrati in servizio e posti previsti dalla legge</h2>
        <div className={styles.prose}>
          <p>
            La Ragioneria raccoglie in un unico comparto «Magistratura» cinque magistrature e l&apos;Avvocatura dello Stato. A fine {year}{" "}
            erano {integer.format(staff.total)} persone: {integer.format(staff.total - lawyers.staff.total)} magistrati e{" "}
            {integer.format(lawyers.staff.total)} avvocati dello Stato. Tra i magistrati ordinari le donne sono il {pct(womenShare(ordinary.staff))}.
          </p>
        </div>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="quanti-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.wide}`}>
            <caption id="quanti-tabella">Personale in servizio al 31 dicembre {year}</caption>
            <thead><tr><th scope="col">Magistratura</th><th scope="col" className={styles.num}>In servizio</th><th scope="col" className={styles.num}>Donne</th><th scope="col" className={styles.num}>Quota di donne</th></tr></thead>
            <tbody>
              {data.types.map((t) => (
                <tr key={t.code} data-type={t.code}>
                  <th scope="row">{t.label}</th>
                  <td className={styles.num}>{integer.format(t.staff.total)}</td>
                  <td className={styles.num}>{integer.format(t.staff.women)}</td>
                  <td className={styles.num}>{pct(womenShare(t.staff))}</td>
                </tr>
              ))}
              <tr data-type="total"><th scope="row">Totale del comparto</th><td className={styles.num}>{integer.format(staff.total)}</td><td className={styles.num}>{integer.format(data.types.reduce((sum, t) => sum + t.staff.women, 0))}</td><td className={styles.num}>{pct(womenShare({ women: data.types.reduce((sum, t) => sum + t.staff.women, 0), total: staff.total }))}</td></tr>
            </tbody>
          </table>
        </div>
        <p className={styles.note}>Fonte: Ragioneria generale dello Stato, Conto annuale {year}. Sono i dipendenti a tempo indeterminato presenti a fine anno.</p>
        <h3 className={styles.subtitle}>Posti in organico e presenti</h3>
        <div className={styles.prose}>
          <p>
            L&apos;organico è il numero di posti fissato dalla legge, i presenti sono le persone davvero in servizio. Per la magistratura
            ordinaria la Corte dei conti conta {integer.format(o.inService2025)} magistrati in servizio nel 2025 (erano{" "}
            {integer.format(o.inService2024)} nel 2024) su {integer.format(ordinaryPosts.posts)} posti: ne mancano {integer.format(o.vacancies)}.
            Con i concorsi in corso prevede {integer.format(o.expected2028)} magistrati in servizio a fine 2028.
          </p>
        </div>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="organico-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.countryTable}`}>
            <caption id="organico-tabella">Posti previsti dalla legge e magistrati in servizio</caption>
            <thead><tr><th scope="col">Magistratura</th><th scope="col" className={styles.num}>Posti in organico</th><th scope="col" className={styles.num}>In servizio</th><th scope="col" className={styles.num}>Scoperti</th><th scope="col">Data e note</th></tr></thead>
            <tbody>
              {data.posts.map((row) => (
                <tr key={row.id} data-posts={row.id}>
                  <th scope="row">{row.label}</th>
                  <td className={styles.num}>{integer.format(row.posts)}</td>
                  <td className={styles.num}>{row.inService === null ? "non pubblicato" : integer.format(row.inService)}</td>
                  <td className={styles.num}>{vacancyShare(row) === null ? "" : pct(vacancyShare(row)!)}</td>
                  <td>{row.reference}. {row.note} <a href={source(row.source).url} target="_blank" rel="noreferrer" aria-label={`Fonte per ${row.label}`}>[fonte]</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.note}>
          I numeri delle due tabelle non coincidono perché hanno date e criteri diversi: il Conto annuale fotografa il 31 dicembre {year}, la
          Corte dei conti riporta i dati del Ministero della Giustizia per il 2025 e confronta i presenti con l&apos;organico in vigore dal 1°
          luglio 2026. A parte ci sono i magistrati onorari, che non fanno parte dei magistrati ordinari: {integer.format(o.honoraryInService)}{" "}
          in servizio nel 2025 su {integer.format(o.honoraryPosts)} posti.
        </p>
      </section>

      <section className={styles.section} id="stipendi" aria-labelledby="stipendi-title">
        <p className={styles.eyebrow}>03 · Quanto guadagnano</p>
        <h2 id="stipendi-title">La retribuzione media lorda</h2>
        <div className={styles.prose}>
          <p>
            Nel {year} la retribuzione media dell&apos;intero comparto è stata di {euro(pay.total)} lordi: {euro(pay.base)} di voci
            stipendiali e {euro(pay.accessory)} di indennità e accessori. Per i soli magistrati ordinari è di {euro(ordinary.pay.total)}.
          </p>
          <p>
            Secondo la {cite("metodo", "nota metodologica")} della Ragioneria, la media comprende stipendio, anzianità, tredicesima, indennità
            fisse e accessori, al lordo delle trattenute a carico del dipendente. Non comprende gli arretrati né i contributi a carico dello
            Stato. È calcolata sulle mensilità pagate nell&apos;anno divise per dodici, e non sulle persone presenti a fine anno.
          </p>
        </div>
        <div className={styles.split}>
          <figure className={styles.figure} aria-labelledby="tipi-caption">
            <figcaption id="tipi-caption">
              <strong>Retribuzione media lorda per magistratura, {year}</strong>
              <span>euro l&apos;anno · la parte scura sono le voci stipendiali</span>
            </figcaption>
            <div className={styles.bars}>
              {[...data.types].sort((a, z) => z.pay.total - a.pay.total).map((t) => (
                <div className={styles.barRow} key={t.code} data-pay={t.code}>
                  <span>{t.label}</span>
                  <strong>{integer.format(Math.round(t.pay.total))}</strong>
                  <span className={styles.track} aria-hidden="true">
                    <span className={styles.trackHigh} style={{ width: `${(t.pay.base / maxPay) * 100}%` }} />
                    <span className={styles.trackRest} style={{ width: `${(t.pay.accessory / maxPay) * 100}%` }} />
                  </span>
                </div>
              ))}
            </div>
            <p className={styles.note}>
              I {integer.format(data.types.find((t) => t.code === "MTRB")?.staff.total ?? 0)} magistrati tributari sono i primi assunti di una
              magistratura nuova: la loro media riguarda poche persone.
            </p>
          </figure>
          <figure className={styles.figure} aria-labelledby="serie-caption">
            <figcaption id="serie-caption">
              <strong>Retribuzione media del comparto, {data.comparto.pay[0].year}-{year}</strong>
              <span>euro l&apos;anno · Annuario statistico della Ragioneria</span>
            </figcaption>
            <div className={styles.bars}>
              {data.comparto.pay.map((row) => (
                <div className={styles.barRow} key={row.year} data-year={row.year}>
                  <span>{row.year}</span>
                  <strong>{integer.format(Math.round(row.total))}</strong>
                  <span className={styles.track} aria-hidden="true"><span className={styles.trackHigh} style={{ width: `${(row.total / maxSeries) * 100}%` }} /></span>
                </div>
              ))}
            </div>
          </figure>
        </div>
        <details className={styles.details}>
          <summary>Retribuzione media per magistratura, anno per anno</summary>
          <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Retribuzione media per magistratura e anno" tabIndex={0}>
            <table className={styles.table}>
              <thead><tr><th scope="col">Anno</th>{data.types.map((t) => <th scope="col" className={styles.num} key={t.code}>{t.label.split(" (")[0]}</th>)}</tr></thead>
              <tbody>
                {ordinary.series.map((row) => (
                  <tr key={row.year} data-series-year={row.year}>
                    <th scope="row">{row.year}</th>
                    {data.types.map((t) => {
                      const value = t.series.find((s) => s.year === row.year);
                      return <td className={styles.num} key={t.code}>{value ? integer.format(Math.round(value.total)) : ""}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.note}>Fonte: Conto annuale, dati aperti. Il totale è la somma delle sei voci pubblicate. La casella vuota indica una magistratura che in quell&apos;anno non esisteva.</p>
        </details>
        <div className={styles.callout}>
          <h3>Perché circolano sia 138 mila sia 146 mila</h3>
          <p>
            Le due cifre non si contraddicono: misurano cose diverse in anni diversi. Circa 146 mila euro è la media dei soli magistrati
            ordinari nel {c.ordinaryOfficial.year}. Circa 138 mila euro è la media dell&apos;intero comparto tra il 2016 e il 2019, prima
            degli ultimi due adeguamenti triennali. Nello stesso anno il comparto è più alto dell&apos;ordinaria, perché comprende
            magistrature meno numerose e meglio pagate: nel {year} sono {euro(pay.total)} contro {euro(ordinary.pay.total)}.
          </p>
        </div>
      </section>

      <section className={styles.section} id="costo" aria-labelledby="costo-title">
        <p className={styles.eyebrow}>04 · Quanto costa</p>
        <h2 id="costo-title">Il costo per lo Stato</h2>
        <div className={styles.prose}>
          <p>
            Lo stipendio lordo non è tutto il costo. Lo Stato paga anche gli oneri sociali come datore di lavoro e altri costi del personale. Nel {year} il comparto è
            costato {bn(cost.total / 1000)} di euro: era {bn(firstCost.total / 1000)} nel {firstCost.year}.
          </p>
        </div>
        <ol className={styles.steps}>
          <li><span>{mn(cost.gross)}</span> retribuzioni lorde</li>
          <li><span>+ {mn(cost.social)}</span> oneri sociali a carico dello Stato come datore di lavoro</li>
          <li><span>+ {mn(cost.other)}</span> altri costi del personale</li>
          <li><span>= {mn(cost.total)}</span> costo totale del {year}, compreso il personale esterno</li>
        </ol>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="costo-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.wide}`}>
            <caption id="costo-tabella">Costo del lavoro per magistratura, {year}</caption>
            <thead><tr><th scope="col">Magistratura</th><th scope="col" className={styles.num}>Costo, milioni di euro</th><th scope="col" className={styles.num}>Quota</th><th scope="col" className={styles.num}>Costo per persona</th></tr></thead>
            <tbody>
              {data.types.map((t) => (
                <tr key={t.code} data-cost={t.code}>
                  <th scope="row">{t.label}</th>
                  <td className={styles.num}>{one.format(t.costMn)}</td>
                  <td className={styles.num}>{pct((t.costMn / cost.total) * 100)}</td>
                  <td className={styles.num}>{euro(t.costPerHeadEuro)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.note}>
          Il costo per magistratura è la somma di tutte le voci di spesa del Conto annuale, e coincide con il totale pubblicato
          nell&apos;Annuario. Il costo per persona è un nostro calcolo: costo diviso per i presenti a fine anno, arrotondato alle centinaia.
          Non è uno stipendio: comprende anche gli oneri a carico dello Stato.
        </p>
        <h3 className={styles.subtitle}>Nel bilancio dello Stato</h3>
        <div className={styles.prose}>
          <p>
            Il disegno di legge di bilancio {b.year} prevede {bn(b.magistratesProgramme / 1e9)} di euro per il personale di magistratura del
            Ministero della Giustizia. Il capitolo 1400, con le competenze fisse dei magistrati ordinari al netto dell&apos;IRAP, vale{" "}
            {bn(b.chapter1400 / 1e9)}, di cui {bn(b.chapter1400Salaries / 1e9)} di stipendi e assegni fissi. Consiglio di Stato e TAR ricevono un
            trasferimento di {mn(b.consiglioStatoTransfer / 1e6)} e la Corte dei conti di {mn(b.corteContiTransfer / 1e6)}: sono bilanci
            autonomi, che coprono tutte le loro spese e non solo i magistrati. L&apos;intera missione Giustizia vale{" "}
            {bn(b.justiceMissionMn / 1000)}.
          </p>
        </div>
      </section>

      <section className={styles.section} id="adeguamento" aria-labelledby="adeguamento-title">
        <p className={styles.eyebrow}>05 · Le sentenze</p>
        <h2 id="adeguamento-title">L&apos;adeguamento triennale e il fondo di cui si parla</h2>
        <div className={styles.prose}>
          <p>
            Gli stipendi dei magistrati non si contrattano. Per {cite("legge27", "legge")} si adeguano ogni tre anni in base agli aumenti
            medi ottenuti dagli altri dipendenti pubblici, con un decreto del Presidente del Consiglio. Il decreto del 2021 ha riconosciuto
            il {pct(data.adjustment.dpcm2021Pct, 2)} e quello del {cite("dpcm", "3 giugno 2024")} il {pct(data.adjustment.dpcm2024Pct, 2)},
            con acconti del {pct(data.adjustment.advancePct, 2)} per il 2025 e il 2026.
          </p>
          <ul>
            <li>
              Consiglio di Stato (2025) e TAR del Lazio (2026) hanno annullato questi decreti. Secondo il {cite("dossier", "dossier della Camera")},
              il calcolo deve considerare tutto il trattamento economico, comprese le voci accessorie e gli arretrati, e tutte le categorie
              del pubblico impiego.
            </li>
            <li>
              Il TAR ha dato alle amministrazioni {integer.format(data.adjustment.tarDays)} giorni per rifare il calcolo. Nel frattempo il
              decreto annullato resta efficace e le somme già pagate non vanno restituite.
            </li>
            <li>
              La manovra 2027 riscrive la regola solo per il futuro (articolo 67) e non stanzia nulla per il passato. Il Servizio Bilancio
              della Camera osserva che il prospetto degli effetti finanziari non considera la norma.
            </li>
          </ul>
          <p>
            Quanto costerà rifare gli adeguamenti non è scritto in nessun documento ufficiale che abbiamo potuto consultare. La manovra
            rifinanzia con {integer.format(data.fund.litigationFundMn)} milioni, per il solo {b.year}, un fondo per i contenziosi nazionali ed
            europei; il documento programmatico di bilancio indica un «Fondo sentenze» pari allo {pct(Math.abs(data.fund.dpbPctGdp), 2)} del
            PIL, una tantum. Nessuno dei due nomina i magistrati, e l&apos;{cite("upb", "Ufficio parlamentare di bilancio")} scrive che la
            destinazione del fondo non è ancora specificata. Le previsioni di bilancio per gli stipendi usano ancora i parametri del
            decreto in vigore.
          </p>
        </div>
        <div className={styles.warning}>
          <p>
            La cifra di {integer.format(c.fundClaimMn)} milioni è stata riportata dalla stampa, ma non l&apos;abbiamo trovata in alcun atto.
            Finché il Governo non pubblica i nuovi decreti o una relazione tecnica, non la consideriamo un dato verificato.
          </p>
        </div>
      </section>

      <section className={styles.section} id="metodo" aria-labelledby="metodo-title">
        <p className={styles.eyebrow}>Metodo e limiti</p>
        <h2 id="metodo-title">Come abbiamo lavorato</h2>
        <div className={styles.prose}>
          <ul>
            <li>Ogni documento è scaricato dalla fonte ufficiale e bloccato con la sua impronta SHA-256. Prima di pubblicare, il programma controlla che ogni cifra citata sia nel testo del documento: se una fonte cambia, il calcolo si ferma.</li>
            <li>Personale, retribuzioni e costo vengono dai dati aperti del Conto annuale e dall&apos;Annuario statistico della Ragioneria. Il programma verifica che il personale e il costo per magistratura sommino ai totali pubblicati per il comparto.</li>
            <li>Il comparto «Magistratura» della Ragioneria comprende l&apos;Avvocatura dello Stato, che non è una magistratura: la mostriamo sempre in una riga a parte.</li>
            <li>Non abbiamo potuto leggere il sito di ARAN, quello del CSM e le statistiche del Ministero della Giustizia, che bloccano gli accessi automatici. Per questo mancano la tabella ARAN, la divisione tra giudici e pubblici ministeri e i presenti di alcune magistrature.</li>
            <li>I due documenti parlamentari che citano le sentenze del Consiglio di Stato riportano numeri di sentenza diversi; non abbiamo potuto leggere il testo delle sentenze.</li>
            <li>Gli importi sono lordi e a prezzi correnti: non sono corretti per l&apos;inflazione.</li>
          </ul>
        </div>
        <h3 className={styles.subtitle}>Fonti</h3>
        <ul className={styles.sources}>
          {data.sources.map((s) => (
            <li key={s.id}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a> · {s.owner} · {s.license}</li>
          ))}
        </ul>
        <p className={styles.note}>Versione {data.version} dello studio.</p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
