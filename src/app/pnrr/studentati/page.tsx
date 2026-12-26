import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import { STATE_LABEL, STATES, type Rule, type StudentatiSnapshot, type Territory } from "@/lib/studentati-pnrr";
import { loadStudentatiPnrr, StudentatiUnavailableError } from "@/lib/studentati-pnrr-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "./studentati.module.css";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

const PATH = "/pnrr/studentati";
const title = "Studentati PNRR: 63 mila posti, ma dove e per chi?";
const description =
  "I 952 interventi per alloggi universitari finanziati dal PNRR controllati uno per uno: quanti posti sono già aperti, quanti sono lontani dai capoluoghi con università, dove si è finanziato oltre il fabbisogno del 20% dei fuori sede, chi li gestisce e quanto è stato pagato. Ogni numero dai documenti ufficiali MUR, CDP, ISTAT e Italia Domani.";

export const metadata = publicPageMetadata({
  path: "/pnrr/studentati",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

// One verified snapshot per instance, read at request time from dvns_snapshots.
export const dynamic = "force-dynamic";

const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const decimal = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1, useGrouping: "always" });
const pct = (part: number, whole: number) => (whole ? `${decimal.format((part / whole) * 100)}%` : "n.d.");
const millions = (euro: number) => `${decimal.format(euro / 1e6)} milioni di euro`;
const euro = (value: number) => `${new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)} euro`;
const date = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/u.test(iso) ? iso.split("-").reverse().join("/") : iso);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <p className="eyebrow">PNRR · Studentati universitari</p>
        <h1>{title}</h1>
        <p>Dati temporaneamente non disponibili: senza lo snapshot verificato non mostriamo numeri.</p>
      </div>
    </main>
  );
}

function RuleQuote({ rule, data }: { rule: Rule; data: StudentatiSnapshot }) {
  const source = data.sources.find((s) => s.id === rule.artefact);
  return (
    <blockquote className={styles.quote}>
      «{rule.quote}»
      <br />
      <small>
        {source ? (
          <a href={source.url} target="_blank" rel="noreferrer">
            {rule.label}, pag. {rule.page}
          </a>
        ) : (
          rule.label
        )}
      </small>
    </blockquote>
  );
}

function rule(data: StudentatiSnapshot, id: string) {
  const found = data.rules.find((r) => r.id === id);
  return found ? <RuleQuote rule={found} data={data} /> : null;
}

function StateLegend() {
  return (
    <ul className={styles.legend}>
      {STATES.map((s, i) => (
        <li key={s}>
          <span className={`${styles.swatch} ${styles[`s${i}`]}`} aria-hidden="true" />
          {STATE_LABEL[s]}
        </li>
      ))}
    </ul>
  );
}

function StateBar({ label, values, total }: { label: string; values: Record<(typeof STATES)[number], number>; total: number }) {
  const text = STATES.map((s) => `${STATE_LABEL[s]} ${integer.format(values[s])}`).join(", ");
  return (
    <div className={styles.stackRow}>
      <span>
        {label} · {integer.format(total)}
      </span>
      <div className={styles.stack} role="img" aria-label={`${label}: ${text}`}>
        {STATES.map((s, i) =>
          values[s] > 0 ? <span key={s} className={styles[`s${i}`]} style={{ width: `${(values[s] / total) * 100}%` }} title={`${STATE_LABEL[s]}: ${integer.format(values[s])} posti`} /> : null,
        )}
      </div>
    </div>
  );
}

function Bars({ rows, max, unit = "posti" }: { rows: { label: string; value: number; tone?: "muted" }[]; max: number; unit?: string }) {
  return (
    <div className={styles.bars}>
      {rows.map((r) => (
        <div className={styles.bar} key={r.label}>
          <span>{r.label}</span>
          <div className={styles.track} aria-hidden="true">
            <div className={styles.fill} data-tone={r.tone} style={{ width: `${max ? (r.value / max) * 100 : 0}%` }} />
          </div>
          <span className={styles.value}>
            {integer.format(r.value)} {unit}
          </span>
        </div>
      ))}
    </div>
  );
}

function bandLabel(da: number, a: number | null) {
  if (da === 0 && a !== null && a < 0.01) return "Nel capoluogo";
  if (a === null) return `${integer.format(da)} km e oltre`;
  return `${da < 0.01 ? "Fino a" : `Da ${integer.format(da)} a`} ${integer.format(a)} km`;
}

export default async function StudentatiPnrrPage() {
  let data: StudentatiSnapshot;
  try {
    data = await loadStudentatiPnrr();
  } catch (error) {
    if (error instanceof StudentatiUnavailableError) return <Unavailable />;
    throw error;
  }
  const { summary: s, distance, money, l338, managers, allegatoB } = data;
  const available = s.stati["posti-disponibili"];
  const outside = s.posti - distance.nelCapoluogo.posti;
  const withNeed = data.territories.filter((t): t is Territory & { fabbisogno: number } => t.fabbisogno !== null && t.fuoriSede > 0);
  const overNeed = withNeed.filter((t) => t.postiPnrr > t.fabbisogno);
  const beyond20 = sum(data.territories.map((t) => t.oltre20));
  const topNeed = [...withNeed].sort((a, b) => b.fabbisogno - a.fabbisogno).slice(0, 7);
  const topNeedShare = sum(topNeed.map((t) => t.fabbisogno));
  const topNeedBeds = sum(topNeed.map((t) => t.postiPnrr));
  const needNoCosenza = allegatoB.fabbisogno - sum(allegatoB.incoerenti.map((r) => r.fabbisogno - r.fabbisognoFormula));
  const cosenza = allegatoB.incoerenti.find((r) => r.territorio === "Cosenza");
  const frosinone = data.territories.find((t) => t.territorio === "Frosinone");
  const southDm = sum(data.interventions.filter((x) => x.misura === "DM481" && x.mezzogiorno).map((x) => x.posti));
  const southAv = sum(data.interventions.filter((x) => x.misura === "AV026" && x.mezzogiorno).map((x) => x.posti));
  const l338Outside = l338.posti - l338.capoluogo;
  const privateBeds = s.posti - managers.postiPubblici;
  const paidShare = money.regisR107.pagatoPnrr / money.regisR107.finanziamentoPnrr;
  const farTop = distance.comuniLontani.slice(0, 25);
  const tableTerritories = [...data.territories].sort((a, b) => b.oltre20 - a.oltre20 || b.postiPnrr - a.postiPnrr);
  const perPost = Object.entries(money.cdp.perPosto).sort((a, b) => b[1] - a[1]);

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/pnrr">PNRR</Link> / Studentati universitari
      </nav>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>PNRR · Studentati universitari</p>
        <h1>{title}</h1>
        <p className={styles.dek}>
          Il PNRR ha finanziato {integer.format(s.posti)} posti letto per studenti in {integer.format(s.interventi)} interventi. Il target europeo è
          raggiunto sulla carta. Abbiamo controllato intervento per intervento se quei posti esistono già, se stanno dove servono e se sono andati
          dove mancavano.
        </p>
        <p className={styles.meta}>
          Portale MUR al {date(data.portalDates.pnrr)} · Elenco CDP al 26/08/2026 · ReGiS al {money.regisR107.dataEstrazione} · Confini ISTAT
          2026 · Revisione del {date(data.observedAt)}
        </p>
        <dl className={styles.stats}>
          <div>
            <dt>Posti finanziati</dt>
            <dd>{integer.format(s.posti)}</dd>
            <span>
              {integer.format(s.misure.DM481.posti)} D.M. 481/2024 e {integer.format(s.misure.AV026.posti)} Avviso CDP
            </span>
          </div>
          <div>
            <dt>Già a disposizione degli studenti</dt>
            <dd>{integer.format(available)}</dd>
            <span>{pct(available, s.posti)} del totale</span>
          </div>
          <div>
            <dt>Fuori dai capoluoghi di riferimento</dt>
            <dd>{integer.format(outside)}</dd>
            <span>
              {pct(outside, s.posti)}; {integer.format(distance.lontani.posti)} a 10 km o più
            </span>
          </div>
          <div>
            <dt>Pagato sulla misura M4C1R1.07</dt>
            <dd>{decimal.format(paidShare * 100)}%</dd>
            <span>
              {millions(money.regisR107.pagatoPnrr)} su {millions(money.regisR107.finanziamentoPnrr)}
            </span>
          </div>
        </dl>
      </header>

      <nav className={styles.toc} aria-label="Indice">
        <strong>In questa pagina</strong>
        <ol>
          <li><a href="#sintesi">Le risposte in breve</a></li>
          <li><a href="#stato">Quanti posti esistono già</a></li>
          <li><a href="#dove">Dove sono: distanza dai capoluoghi</a></li>
          <li><a href="#fabbisogno">Il 20% dei fuori sede</a></li>
          <li><a href="#mezzogiorno">La quota del Mezzogiorno</a></li>
          <li><a href="#soldi">Quanto costa e quanto è stato pagato</a></li>
          <li><a href="#gestori">Chi li realizza</a></li>
          <li><a href="#l338">Il confronto con la L. 338/2000</a></li>
          <li><a href="#svimez">I numeri Svimez rifatti</a></li>
          <li><a href="#metodo">Metodo, definizioni e limiti</a></li>
          <li><a href="#fonti">Dati e fonti</a></li>
        </ol>
      </nav>

      <section className={styles.section} id="sintesi" aria-labelledby="sintesi-h">
        <h2 id="sintesi-h">Le risposte in breve</h2>
        <ul className={styles.answers}>
          <li>
            <strong>I posti ci sono?</strong>
            Solo {integer.format(available)} su {integer.format(s.posti)} ({pct(available, s.posti)}) erano aperti agli studenti secondo il portale MUR.
            Altri {integer.format(s.stati["ultimazione-lavori"])} sono in lavori, {integer.format(s.stati["atto-obbligo"])} hanno solo l&apos;atto
            d&apos;obbligo firmato: per l&apos;Avviso CDP i lavori devono finire entro il 15 maggio 2027.
          </li>
          <li>
            <strong>Sono vicini alle università?</strong>
            {integer.format(distance.nelCapoluogo.posti)} posti ({pct(distance.nelCapoluogo.posti, s.posti)}) sono nel capoluogo di un territorio con
            studenti fuori sede, come chiedono i bandi. {integer.format(distance.lontani.posti)} posti in {integer.format(distance.lontani.interventi)}{" "}
            interventi stanno a 10 km o più dal capoluogo più vicino, alcuni oltre 30 km.
          </li>
          <li>
            <strong>Si è finanziato oltre il 20%?</strong>
            Sì, in {integer.format(overNeed.length)} territori i posti PNRR superano il fabbisogno dell&apos;Allegato B: in tutto{" "}
            {integer.format(beyond20)} posti portano la copertura oltre il 20% dei fuori sede.
            {frosinone ? ` Frosinone e Cassino hanno ${integer.format(frosinone.postiPnrr)} posti contro un fabbisogno di ${integer.format(frosinone.fabbisogno ?? 0)}.` : ""}{" "}
            Intanto le 7 province con più fabbisogno ricevono {pct(topNeedBeds, s.posti)} dei posti a fronte del {pct(topNeedShare, needNoCosenza)} del
            fabbisogno.
          </li>
          <li>
            <strong>Chi li gestisce?</strong>
            Soggetti privati per {integer.format(privateBeds)} posti ({pct(privateBeds, s.posti)}). Nella L. 338/2000, il vecchio canale pubblico,
            gli enti pubblici realizzano {pct(l338.postiPubblici, l338.posti)} dei posti.
          </li>
        </ul>
      </section>

      <section className={styles.section} id="stato" aria-labelledby="stato-h">
        <h2 id="stato-h">Quanti posti esistono già: {pct(available, s.posti)}</h2>
        <div className={styles.prose}>
          <p>
            Il portale del Commissario per l&apos;housing universitario classifica ogni intervento in tre stati. Contiamo come «a disposizione degli
            studenti» solo i posti nello stato <em>posti disponibili</em>: residenze aperte. Sommando anche i posti con lavori in corso si arriva a{" "}
            {integer.format(available + s.stati["ultimazione-lavori"])}, circa la metà del totale, ma quelli non sono ancora posti che uno studente
            può occupare.
          </p>
        </div>
        <figure className={styles.figure}>
          <StateLegend />
          <StateBar label="D.M. 481/2024" values={s.misure.DM481.stati} total={s.misure.DM481.posti} />
          <StateBar label="Avviso CDP (AV026)" values={s.misure.AV026.stati} total={s.misure.AV026.posti} />
          <StateBar label="Totale" values={s.stati} total={s.posti} />
          <figcaption>
            Posti letto per stato e misura. Fonte: portale Housing universitario del MUR, dati al {date(data.portalDates.pnrr)}. Tutti i{" "}
            {integer.format(s.misure.AV026.interventi)} interventi dell&apos;Avviso CDP sono ancora allo stato di atto d&apos;obbligo.
          </figcaption>
        </figure>
        {rule(data, "scadenze-av026")}
        {rule(data, "rimodulazione-target")}
      </section>

      <section className={styles.section} id="dove" aria-labelledby="dove-h">
        <h2 id="dove-h">Dove sono: {integer.format(distance.lontani.posti)} posti a 10 km o più dal capoluogo</h2>
        <div className={styles.prose}>
          <p>
            I due bandi chiedono immobili nel territorio dei capoluoghi di provincia con sedi universitarie, o in prossimità, e sedi «agevolmente
            raggiungibili». Non fissano una distanza. Misuriamo quindi la distanza in linea d&apos;aria tra il centro del Comune dell&apos;intervento
            e il centro del capoluogo più vicino tra i {integer.format(data.territories.filter((t) => t.fuoriSede > 0).length)} territori con studenti
            fuori sede nell&apos;Allegato B.
          </p>
        </div>
        {rule(data, "capoluogo-dm481")}
        <figure className={styles.figure}>
          <Bars
            rows={distance.fasce.map((f) => ({ label: bandLabel(f.da, f.a), value: f.posti, tone: f.da >= 10 ? undefined : "muted" }))}
            max={Math.max(...distance.fasce.map((f) => f.posti))}
          />
          <figcaption>
            Posti letto per distanza dal capoluogo di riferimento più vicino. In evidenza le fasce da 10 km in su. Distanze tra baricentri dei Comuni
            (confini ISTAT 01/01/2026).
          </figcaption>
        </figure>
        <p className={styles.callout}>
          Un Comune lontano dal capoluogo non è per forza senza università: alcuni ospitano un campus o una sede decentrata. Per distinguere i due casi
          serve l&apos;elenco delle sedi dei corsi dell&apos;Ufficio statistico del MUR (USTAT), che non siamo riusciti a scaricare dal servizio:
          questa analisi misura il criterio scritto nei bandi, il capoluogo, non la distanza dall&apos;aula.
        </p>
        <div className={styles.tableScroll} role="region" aria-label="Comuni a 10 km o più dal capoluogo" tabIndex={0}>
          <table className={`${styles.table} ${styles.wide}`}>
            <caption>I {farTop.length} Comuni con più posti a 10 km o più dal capoluogo di riferimento</caption>
            <thead>
              <tr>
                <th scope="col">Comune</th>
                <th scope="col">Provincia</th>
                <th scope="col" className={styles.num}>Posti</th>
                <th scope="col" className={styles.num}>Interventi</th>
                <th scope="col" className={styles.num}>km</th>
                <th scope="col">Capoluogo più vicino</th>
                <th scope="col" className={styles.num}>Già aperti</th>
              </tr>
            </thead>
            <tbody>
              {farTop.map((c) => (
                <tr key={`${c.comune}-${c.provincia}`}>
                  <th scope="row">{c.comune}</th>
                  <td>{c.provincia}</td>
                  <td className={styles.num}>{integer.format(c.posti)}</td>
                  <td className={styles.num}>{integer.format(c.interventi)}</td>
                  <td className={styles.num}>{decimal.format(c.km)}</td>
                  <td>{c.capoluogo}</td>
                  <td className={styles.num}>{integer.format(c.stati["posti-disponibili"] ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.note}>
          L&apos;elenco completo ({integer.format(distance.comuniLontani.length)} Comuni) è nel <a href={`${PATH}/interventi.csv`}>CSV degli interventi</a>,
          con la distanza di ciascuno.
        </p>
      </section>

      <section className={styles.section} id="fabbisogno" aria-labelledby="fabbisogno-h">
        <h2 id="fabbisogno-h">Il 20% dei fuori sede: dove si è andati oltre</h2>
        <div className={styles.prose}>
          <p>
            L&apos;Allegato B al D.M. 481/2024 stima per ogni provincia un fabbisogno minimo: i posti che mancano per alloggiare il 20% degli studenti
            fuori sede (a.a. 2021/22), al netto di quelli già offerti. In tutto {integer.format(allegatoB.fuoriSede)} fuori sede,{" "}
            {integer.format(allegatoB.offerta)} posti esistenti e un fabbisogno di {integer.format(needNoCosenza)} posti. I fabbisogni però non sono
            vincolanti: i fondi sono andati a chi ha presentato domanda per primo.
          </p>
        </div>
        {rule(data, "benchmark-20")}
        {cosenza ? (
          <p className={styles.callout}>
            L&apos;Allegato B contiene un errore: per Cosenza indica un fabbisogno di {integer.format(cosenza.fabbisogno)} posti, ma con{" "}
            {integer.format(cosenza.fuoriSede)} fuori sede e {integer.format(cosenza.offerta)} posti esistenti la copertura supera già il 20% e la
            formula dà zero. Il totale pubblicato ({integer.format(allegatoB.fabbisogno)}) lo include; noi usiamo {integer.format(needNoCosenza)}. Tutte le
            altre 107 righe tornano con la formula.
          </p>
        ) : null}
        <figure className={styles.figure}>
          <Bars
            rows={overNeed
              .sort((a, b) => b.oltre20 - a.oltre20)
              .slice(0, 12)
              .map((t) => ({ label: t.territorio, value: t.oltre20 }))}
            max={Math.max(1, ...overNeed.map((t) => t.oltre20))}
          />
          <figcaption>
            Posti PNRR oltre la soglia del 20% dei fuori sede, nei 12 territori con l&apos;eccedenza più alta. Soglia calcolata con i posti esistenti
            dell&apos;Allegato B; non considera i posti L. 338 aperti dopo il 2022.
          </figcaption>
        </figure>
        <details className={styles.details}>
          <summary>Tabella completa per territorio ({integer.format(data.territories.length)} righe)</summary>
          <div className={styles.tableScroll} role="region" aria-label="Fabbisogno e posti PNRR per territorio" tabIndex={0}>
            <table className={`${styles.table} ${styles.wide}`}>
              <caption>Fabbisogno dell&apos;Allegato B e posti PNRR per territorio</caption>
              <thead>
                <tr>
                  <th scope="col">Territorio</th>
                  <th scope="col" className={styles.num}>Fuori sede</th>
                  <th scope="col" className={styles.num}>Posti esistenti</th>
                  <th scope="col" className={styles.num}>Fabbisogno</th>
                  <th scope="col" className={styles.num}>Posti PNRR</th>
                  <th scope="col" className={styles.num}>Copertura dopo</th>
                  <th scope="col" className={styles.num}>Oltre il 20%</th>
                </tr>
              </thead>
              <tbody>
                {tableTerritories.map((t) => (
                  <tr key={t.territorio}>
                    <th scope="row">
                      {t.territorio}
                      {t.parti.length > 1 ? <small>con {t.parti.filter((p) => p !== t.territorio).join(", ")}</small> : null}
                    </th>
                    <td className={styles.num}>{t.fuoriSede ? integer.format(t.fuoriSede) : "n.d."}</td>
                    <td className={styles.num}>{integer.format(t.offerta)}</td>
                    <td className={styles.num}>{t.fabbisogno === null ? "n.d." : integer.format(t.fabbisogno)}</td>
                    <td className={styles.num}>{integer.format(t.postiPnrr)}</td>
                    <td className={styles.num}>{t.coperturaDopo === null ? "n.d." : `${decimal.format(t.coperturaDopo * 100)}%`}</td>
                    <td className={styles.num}>{integer.format(t.oltre20)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className={styles.section} id="mezzogiorno" aria-labelledby="mezzogiorno-h">
        <h2 id="mezzogiorno-h">Mezzogiorno: {pct(s.mezzogiorno, s.posti)} dei posti, sotto il 40% chiesto</h2>
        <div className={styles.prose}>
          <p>
            Entrambi i bandi riservano al Mezzogiorno almeno il 40% dei posti. Nel complesso le otto regioni del Sud hanno{" "}
            {integer.format(s.mezzogiorno)} posti su {integer.format(s.posti)}: {pct(s.mezzogiorno, s.posti)}. Con il D.M. 481/2024 la quota è{" "}
            {pct(southDm, s.misure.DM481.posti)}, con l&apos;Avviso CDP {pct(southAv, s.misure.AV026.posti)}. L&apos;Avviso prevede che, se le domande
            del Sud non bastano, si ammettano le altre in ordine di arrivo.
          </p>
        </div>
        {rule(data, "mezzogiorno-av026")}
        <figure className={styles.figure}>
          <Bars
            rows={Object.entries(s.regioni).map(([label, value]) => ({ label, value }))}
            max={Math.max(...Object.values(s.regioni))}
          />
          <figcaption>Posti PNRR per regione. Fonte: portale MUR.</figcaption>
        </figure>
      </section>

      <section className={styles.section} id="soldi" aria-labelledby="soldi-h">
        <h2 id="soldi-h">Quanto costa e quanto è stato pagato</h2>
        <div className={styles.compare}>
          <div className={styles.prose}>
            <h3>Avviso CDP (Investimento 5)</h3>
            <p>
              CDP ha concesso {euro(money.cdp.importo)} a {integer.format(money.cdp.interventi)} interventi per {integer.format(money.cdp.posti)} posti:
              gli stessi codici e gli stessi posti del portale MUR. Il contributo è fisso per posto letto:
            </p>
            <ul>
              {perPost.map(([value, n]) => (
                <li key={value}>
                  {euro(Number(value))} a posto: {integer.format(n)} interventi
                </li>
              ))}
            </ul>
            <p>
              Su ReGiS la misura M4C1I5.01 ha {integer.format(money.regisI5.righe)} righe e {millions(money.regisI5.finanziamentoPnrr)} di
              finanziamento PNRR, con {money.regisI5.pagatoPnrr === 0 ? "nessun pagamento registrato" : millions(money.regisI5.pagatoPnrr)} al{" "}
              {money.regisR107.dataEstrazione}: i contributi si pagano a posti consegnati.
            </p>
            {rule(data, "contributo-av026")}
          </div>
          <div className={styles.prose}>
            <h3>D.M. 481/2024 (Riforma 1.7)</h3>
            <p>
              Su ReGiS la misura M4C1R1.07 ha {integer.format(money.regisR107.righe)} progetti per {millions(money.regisR107.finanziamentoPnrr)}. Ne
              risultano pagati {millions(money.regisR107.pagatoPnrr)} ({decimal.format(paidShare * 100)}%) su {integer.format(money.regisR107.conPagamento)}{" "}
              progetti; {integer.format(money.regisR107.conclusi)} sono registrati come conclusi.
            </p>
            <p>
              Solo {integer.format(money.regisR107.clpNelPortale)} codici D.M. 481 su {integer.format(s.misure.DM481.interventi)} del portale si trovano
              in ReGiS: {integer.format(money.regisR107.portaleDm481NonInRegis)} interventi del portale non hanno ancora un progetto nel sistema di
              monitoraggio, e {integer.format(money.regisR107.senzaClp)} progetti ReGiS non riportano il codice del portale.
            </p>
            {rule(data, "rimodulazione-fondi")}
          </div>
        </div>
      </section>

      <section className={styles.section} id="gestori" aria-labelledby="gestori-h">
        <h2 id="gestori-h">Chi li realizza: {pct(privateBeds, s.posti)} privati</h2>
        <div className={styles.prose}>
          <p>
            I {integer.format(s.interventi)} interventi fanno capo a {integer.format(managers.enti)} soggetti; {integer.format(managers.unIntervento)} hanno
            un solo intervento. I primi 10 hanno {integer.format(managers.top10)} posti ({pct(managers.top10, s.posti)}), i primi 20{" "}
            {integer.format(managers.top20)}. Università, enti per il diritto allo studio, Comuni e Regioni hanno {integer.format(managers.postiPubblici)}{" "}
            posti.
          </p>
          <p>
            La dimensione mediana è di {integer.format(s.dimensione.mediana)} posti. {integer.format(s.dimensione.almeno200)} interventi da 200 posti in
            su valgono {integer.format(s.dimensione.postiAlmeno200)} posti. {integer.format(s.sottoSoglia.interventi)} interventi hanno meno dei 20 o 18
            posti minimi: i bandi li ammettono se fanno parte di un programma unitario, quindi non sono per forza irregolari.
          </p>
        </div>
        {rule(data, "minimo-dm481")}
        <div className={styles.tableScroll} role="region" aria-label="Soggetti con più posti" tabIndex={0}>
          <table className={styles.table}>
            <caption>Soggetti con più posti finanziati</caption>
            <thead>
              <tr>
                <th scope="col">Soggetto</th>
                <th scope="col" className={styles.num}>Posti</th>
                <th scope="col" className={styles.num}>Interventi</th>
                <th scope="col">Natura</th>
              </tr>
            </thead>
            <tbody>
              {managers.primi.map((o) => (
                <tr key={o.nome}>
                  <th scope="row">{o.nome}</th>
                  <td className={styles.num}>{integer.format(o.posti)}</td>
                  <td className={styles.num}>{integer.format(o.interventi)}</td>
                  <td>{o.pubblico ? "Pubblico" : "Privato"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.note}>
          Nomi come scritti nel portale MUR. Non mostriamo i nomi che potrebbero essere di persone fisiche. Pubblico o privato è stabilito dal nome
          dell&apos;ente: è una classificazione nostra.
        </p>
      </section>

      <section className={styles.section} id="l338" aria-labelledby="l338-h">
        <h2 id="l338-h">Il confronto con la L. 338/2000</h2>
        <div className={styles.prose}>
          <p>
            Prima del PNRR le residenze universitarie si finanziavano con la L. 338/2000: cinque bandi, {integer.format(l338.interventi)} interventi e{" "}
            {integer.format(l338.posti)} posti nel portale MUR al {date(data.portalDates.l338)}, di cui {integer.format(l338.stati.completato)} in
            residenze completate.
          </p>
        </div>
        <div className={styles.tableScroll} role="region" aria-label="Confronto PNRR e L. 338/2000" tabIndex={0}>
          <table className={styles.table}>
            <caption>PNRR e L. 338/2000 a confronto</caption>
            <thead>
              <tr>
                <th scope="col">Indicatore</th>
                <th scope="col" className={styles.num}>PNRR</th>
                <th scope="col" className={styles.num}>L. 338/2000</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Posti</th>
                <td className={styles.num}>{integer.format(s.posti)}</td>
                <td className={styles.num}>{integer.format(l338.posti)}</td>
              </tr>
              <tr>
                <th scope="row">Già aperti</th>
                <td className={styles.num}>{pct(available, s.posti)}</td>
                <td className={styles.num}>{pct(l338.stati.completato, l338.posti)}</td>
              </tr>
              <tr>
                <th scope="row">Fuori dal capoluogo di riferimento</th>
                <td className={styles.num}>{pct(outside, s.posti)}</td>
                <td className={styles.num}>{pct(l338Outside, l338.posti)}</td>
              </tr>
              <tr>
                <th scope="row">A 10 km o più dal capoluogo</th>
                <td className={styles.num}>{pct(distance.lontani.posti, s.posti)}</td>
                <td className={styles.num}>{pct(l338.lontani, l338.posti)}</td>
              </tr>
              <tr>
                <th scope="row">Realizzati da enti pubblici</th>
                <td className={styles.num}>{pct(managers.postiPubblici, s.posti)}</td>
                <td className={styles.num}>{pct(l338.postiPubblici, l338.posti)}</td>
              </tr>
              <tr>
                <th scope="row">Nel Mezzogiorno</th>
                <td className={styles.num}>{pct(s.mezzogiorno, s.posti)}</td>
                <td className={styles.num}>{pct(l338.mezzogiorno, l338.posti)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className={styles.note}>
          Stesso metodo di distanza e stessa classificazione degli enti per i due programmi. {integer.format(l338.senzaPosti)} interventi L. 338 hanno 0
          posti nel portale e non pesano sulle quote.
        </p>
      </section>

      <section className={styles.section} id="svimez" aria-labelledby="svimez-h">
        <h2 id="svimez-h">I numeri della nota Svimez rifatti con i dati ufficiali</h2>
        <div className={styles.prose}>
          <p>
            La nota <em>Informazioni Svimez</em> n. 4 di dicembre 2026 ha aperto il dibattito. Questi sono i suoi numeri principali, ricostruiti dai
            documenti pubblici.
          </p>
        </div>
        <div className={styles.tableScroll} role="region" aria-label="Riproduzione dei numeri Svimez" tabIndex={0}>
          <table className={`${styles.table} ${styles.wide}`}>
            <caption>Numeri Svimez e risultato della verifica</caption>
            <thead>
              <tr>
                <th scope="col">Numero Svimez</th>
                <th scope="col">Nostro risultato</th>
                <th scope="col">Esito</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">63.192 posti (33.384 D.M. 481 e 29.808 CDP)</th>
                <td>{integer.format(s.posti)} ({integer.format(s.misure.DM481.posti)} e {integer.format(s.misure.AV026.posti)})</td>
                <td><span className={styles.status} data-status="ok">Riprodotto</span></td>
              </tr>
              <tr>
                <th scope="row">3.561 posti (5,6%) a disposizione degli studenti</th>
                <td>{integer.format(available)} in {integer.format(s.statiInterventi["posti-disponibili"])} interventi ({pct(available, s.posti)})</td>
                <td><span className={styles.status} data-status="ok">Riprodotto</span></td>
              </tr>
              <tr>
                <th scope="row">Circa metà dei posti dopo la chiusura del Piano</th>
                <td>{integer.format(s.stati["atto-obbligo"])} posti con solo l&apos;atto d&apos;obbligo ({pct(s.stati["atto-obbligo"], s.posti)})</td>
                <td><span className={styles.status} data-status="ok">Riprodotto</span></td>
              </tr>
              <tr>
                <th scope="row">Fabbisogno 129.508 posti, 896 mila fuori sede, 50.283 posti esistenti</th>
                <td>{integer.format(needNoCosenza)}, {integer.format(allegatoB.fuoriSede)}, {integer.format(allegatoB.offerta)}</td>
                <td><span className={styles.status} data-status="ok">Riprodotto</span></td>
              </tr>
              <tr>
                <th scope="row">7 province: 46,6% del fabbisogno, 33,4% dei nuovi posti</th>
                <td>{pct(topNeedShare, needNoCosenza)} e {pct(topNeedBeds, s.posti)}</td>
                <td><span className={styles.status} data-status="ok">Riprodotto</span></td>
              </tr>
              <tr>
                <th scope="row">Frosinone 3.199 posti con fabbisogno 509; Cosenza 1.664 posti</th>
                <td>
                  {frosinone ? `${integer.format(frosinone.postiPnrr)} e ${integer.format(frosinone.fabbisogno ?? 0)}` : "n.d."};{" "}
                  {integer.format(data.territories.find((t) => t.territorio === "Cosenza")?.postiPnrr ?? 0)}
                </td>
                <td><span className={styles.status} data-status="ok">Riprodotto</span></td>
              </tr>
              <tr>
                <th scope="row">95,8% dei posti a soggetti privati</th>
                <td>{pct(privateBeds, s.posti)} ({integer.format(privateBeds)} posti) con la nostra classificazione</td>
                <td><span className={styles.status} data-status="ok">Riprodotto</span></td>
              </tr>
              <tr>
                <th scope="row">Contributo di 19.966,66 euro a posto</th>
                <td>Vale per {integer.format(money.cdp.perPosto["19966.66"] ?? 0)} interventi CDP su {integer.format(money.cdp.interventi)}; gli altri hanno 18.000 o 19.000 euro</td>
                <td><span className={styles.status} data-status="diff">Da precisare</span></td>
              </tr>
              <tr>
                <th scope="row">10.389 posti (16,4%) in Comuni senza sedi universitarie o AFAM</th>
                <td>Serve l&apos;elenco delle sedi USTAT, non scaricabile. Fuori dai capoluoghi di riferimento: {integer.format(outside)} posti</td>
                <td><span className={styles.status} data-status="no">Non riprodotto</span></td>
              </tr>
              <tr>
                <th scope="row">2.914 posti in 38 Comuni a 10 km o più dalla sede più vicina</th>
                <td>Stesso limite. A 10 km o più dal capoluogo: {integer.format(distance.lontani.posti)} posti in {integer.format(distance.comuniLontani.length)} Comuni</td>
                <td><span className={styles.status} data-status="no">Non riprodotto</span></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className={styles.note}>
          Fonte dei numeri Svimez: <a href="https://www.svimez.it/housign-universitario-effetti-distorsivi-pnrr/" target="_blank" rel="noreferrer">Svimez,
          «Housing universitario: gli effetti distorsivi del modello PNRR», dicembre 2026</a>. Le nostre distanze dal capoluogo sono più ampie delle
          distanze dalla sede: i due numeri misurano cose diverse.
        </p>
      </section>

      <section className={styles.section} id="metodo" aria-labelledby="metodo-h">
        <h2 id="metodo-h">Metodo, definizioni e limiti</h2>
        <ul className={styles.prose}>
          <li>
            <strong>A disposizione degli studenti.</strong> {data.method.stati}
          </li>
          <li>
            <strong>Distanza.</strong> {data.method.distanza}
          </li>
          <li>
            <strong>Fabbisogno.</strong> {data.method.fabbisogno}
          </li>
          <li>
            <strong>Soggetti.</strong> {data.method.enti}
          </li>
          <li>
            <strong>Limiti.</strong> I fabbisogni sono dell&apos;a.a. 2021/22 e non contano i posti aperti dopo. Il portale MUR non dichiara una
            licenza e può cambiare: lo conserviamo con la sua impronta SHA-256. ReGiS è aggiornato al {money.regisR107.dataEstrazione}, il portale al{" "}
            {date(data.portalDates.pnrr)}. Non abbiamo le tariffe per intervento né i tempi di viaggio.
          </li>
        </ul>
        <details className={styles.details}>
          <summary>Le regole dei bandi, citate alla lettera ({integer.format(data.rules.length)})</summary>
          {data.rules.map((r) => (
            <RuleQuote key={r.id} rule={r} data={data} />
          ))}
        </details>
      </section>

      <section className={styles.section} id="fonti" aria-labelledby="fonti-h">
        <h2 id="fonti-h">Dati e fonti</h2>
        <p className={styles.prose}>
          <a className="btn btn-primary" href={`${PATH}/interventi.csv`} download>
            Scarica i {integer.format(s.interventi)} interventi (CSV)
          </a>
        </p>
        <p className={styles.note}>
          Una riga per intervento: codice, misura, Comune, posti, stato, soggetto, distanza dal capoluogo, contributo CDP, finanziamento e pagato ReGiS.
          Il codice che produce questi numeri è <code>scripts/etl/studentati_pnrr.py</code>; ogni totale è controllato e la pubblicazione si ferma se
          un documento cambia.
        </p>
        <ul className={styles.prose}>
          {data.sources.map((src) => (
            <li key={src.id}>
              <a href={src.url} target="_blank" rel="noreferrer">
                {src.owner}, {src.title}
              </a>{" "}
              ({date(src.date)}). Licenza: {src.license}.
              <br />
              <span className={styles.hash}>SHA-256 {src.sha256}</span>
            </li>
          ))}
        </ul>
        <p className={styles.note}>
          Vedi anche <Link href="/pnrr">il catalogo dei progetti PNRR</Link> e lo studio sugli <Link href="/studi/dai-fondi-ai-posti">asili nido PNRR</Link>.
        </p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
