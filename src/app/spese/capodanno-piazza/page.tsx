import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import {
  capodanno as data,
  cigUrl,
  largestContracts,
  rankingOf,
  type Awardee,
  type CapodannoContract,
  type ComponentKey,
  type RankedComune,
} from "@/lib/capodanno-piazza";
import { REGION_NAME_BY_ISTAT_CODE } from "@/lib/italy-regions";
import { PUBLIC_SITE_URL } from "@/lib/site";

import rankingStyles from "../ranking.module.css";
import styles from "./capodanno.module.css";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

// Pagina statica: tutti i conteggi arrivano già fatti dall'ETL e sono ricontrollati dal lettore.
// Qui si formattano, si ordinano e si tagliano le liste, senza ricalcolare aggregati.

const PATH = "/spese/capodanno-piazza";
const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const euro2 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const euros = (cents: number) => `${integer.format(Math.round(cents / 100))} €`;
const exact = (cents: number) => `${euro2.format(cents / 100)} €`;
const perHead = (cents: number) => `${euro2.format(cents / 100)} €`;
const perHeadMilli = (milli: number) => `${euro2.format(milli / 1000)} €`;
const millions = (cents: number) => `${one.format(cents / 100 / 1_000_000)} mln €`;
const region = (code: string) => (REGION_NAME_BY_ISTAT_CODE as Record<string, string>)[code]?.split("/")[0] ?? code;
const date = (iso: string) => iso.split("-").reverse().join("/");
const share = (part: number, total: number) => `${one.format((part / (total || 1)) * 100)}%`;

const t = data.totals;
const cmp = data.comparison;
const focusName = region(cmp.regionCode);
const ratio = cmp.region.perCapitaMilli / cmp.rest.perCapitaMilli;
const title = `Capodanno in piazza: i Comuni hanno speso ${one.format(t.includedAmountCents / 100 / 1_000_000)} milioni, in ${focusName} ${one.format(ratio)} volte più per abitante`;
const description =
  "Gli affidamenti ANAC dei Comuni per la notte di Capodanno 2025/2026, divisi per abitante: classifica sopra e sotto i 5.000 abitanti, regioni con il numero di Comuni, i contratti più grandi con il loro CIG e i limiti del dato.";

export const metadata = publicPageMetadata({
  path: "/spese/capodanno-piazza",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

const REASON_LABELS: Record<string, string> = {
  "stazione non Comune": "Non è un Comune (RAI, società in house, Regioni, fondazioni)",
  "solo luminarie": "Solo luminarie o addobbi, senza spettacolo",
  "già nello studio luminarie": "Già contato nello studio sulle luminarie",
  "stagione altra": "Altra stagione (per esempio Capodanno 2024/2025)",
  "stagione pluriennale": "Più stagioni",
  "stagione ambigua": "Stagione non chiara",
  "non Capodanno": "Non è la notte di fine anno (scadenze, Capodanno cinese)",
  "escluso a mano": "Escluso dopo verifica (doppione)",
  "esito negativo": "Annullato, revocato o non aggiudicato",
  concessione: "Concessione: il valore non è pagato dal Comune",
  "importo assente": "Senza importo",
  cancellato: "Cancellato",
};
const COMPONENT_LABELS: Record<ComponentKey, string> = {
  artista: "Artisti e concerti",
  palco_service: "Palco, service, noleggi",
  sicurezza: "Sicurezza e steward",
  siae: "Diritti SIAE",
  pirotecnico: "Fuochi e spettacoli pirotecnici",
  pulizia: "Pulizia",
  promozione: "Promozione e comunicazione",
  generico: "Oggetto onnicomprensivo (organizzazione dell'evento)",
};
const MONTHS: Record<string, string> = { "07": "lug", "08": "ago", "09": "set", "10": "ott", "11": "nov", "12": "dic" };
const TOP_BIG = 30;
const TOP_SMALL = 15;
const CHART = 10;
const SOURCE = "Fonte: ANAC (CIG luglio-dicembre 2025, aggiudicazioni), ISTAT · Elaborazione DoveVannoINostriSoldi";

function awardeeText(awardees: Awardee[]): string {
  if (awardees.length === 0) return "non registrato in ANAC";
  return awardees.map((a) => a.name ?? "persona fisica (nome non pubblicato)").join("; ");
}

function Contracts({ contracts }: { contracts: CapodannoContract[] }) {
  return (
    <details className={styles.cigs}>
      <summary>{contracts.length === 1 ? "1 affidamento" : `${contracts.length} affidamenti`}</summary>
      <ul>
        {contracts.map((c) => (
          <li key={c.cig}>
            <a href={cigUrl(data, c.cig)} target="_blank" rel="noreferrer">CIG {c.cig}</a> · {exact(c.amountCents)}{" "}
            {c.amountKind === "aggiudicato" ? "aggiudicati" : "a base di gara"} · {date(c.published)}
            <br />
            {c.object}
            {c.note ? <><br /><em>{c.note}</em></> : null}
            {c.check ? <><br /><span className={styles.pending}>Verifica: {c.check.outcome}</span> {c.check.note}</> : null}
          </li>
        ))}
      </ul>
    </details>
  );
}

function RankTable({ rows, label }: { rows: RankedComune[]; label: string }) {
  return (
    <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label={label} tabIndex={0}>
      <table role="table" className={`${styles.table} ${styles.rankTable} table-stack ${rankingStyles.ranking}`}>
        <caption>{label}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col" className={styles.rank}>#</th>
            <th role="columnheader" scope="col">Comune</th>
            <th role="columnheader" scope="col" className={styles.num}>Abitanti</th>
            <th role="columnheader" scope="col" className={styles.num}>Spesa</th>
            <th role="columnheader" scope="col" className={styles.num}>Per abitante</th>
            <th role="columnheader" scope="col">Atti ANAC</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((c) => {
            const check = c.contracts.find((k) => k.check)?.check;
            return (
              <tr role="row" key={c.istat} data-istat={c.istat}>
                <td role="cell" className={styles.rank}>{c.rank}</td>
                <th role="rowheader" scope="row">
                  {c.name}
                  <small>{region(c.regionCode)}</small>
                  {check ? <span className={styles.check}>Verifica: {check.outcome}</span> : null}
                </th>
                <td role="cell" className={styles.num}>
                  <span className="cell-label" aria-hidden="true">Abitanti</span>
                  {integer.format(c.population)}
                </td>
                <td role="cell" className={styles.num}>
                  <span className="cell-label" aria-hidden="true">Spesa</span>
                  {euros(c.totalCents)}
                </td>
                <td role="cell" className={styles.num}>
                  <span className="cell-label" aria-hidden="true">Per abitante</span>
                  <strong>{perHead(c.perCapitaCents)}</strong>
                </td>
                <td role="cell"><Contracts contracts={c.contracts} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type Bar = { key: string; label: string; sub?: string; value: number; display: string };
type Tone = "blue" | "amber" | "wine";
const TONE: Record<Tone, string> = { blue: styles.toneBlue, amber: styles.toneAmber, wine: styles.toneWine };

function BarChart({ id, title: heading, subtitle, rows, tone, note }: { id: string; title: string; subtitle: string; rows: Bar[]; tone: Tone; note?: string }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <figure className={`${styles.chart} ${TONE[tone]}`} aria-labelledby={`${id}-t`} data-chart={id}>
      <figcaption>
        <strong id={`${id}-t`}>{heading}</strong>
        <span>{subtitle}</span>
      </figcaption>
      <ol className={styles.hbars}>
        {rows.map((r) => (
          <li key={r.key} title={`${r.label}: ${r.display}`}>
            <span className={styles.hlabel}>{r.label}{r.sub ? <small>{r.sub}</small> : null}</span>
            <span className={styles.hplot}>
              <span className={styles.hbar} style={{ width: `${Math.max((r.value / max) * 70, 0.6)}%` }} aria-hidden="true" />
              <b>{r.display}</b>
            </span>
          </li>
        ))}
      </ol>
      <p className={styles.chartSource}>{note ? <>{note}<br /></> : null}{SOURCE}</p>
    </figure>
  );
}

function comuneBar(c: RankedComune): Bar {
  return { key: c.istat, label: `${c.rank}. ${c.name}`, sub: `${region(c.regionCode)} · ${integer.format(c.population)} ab.`, value: c.perCapitaCents, display: perHead(c.perCapitaCents) };
}

export default function CapodannoPiazzaPage() {
  const big = rankingOf(data, "grandi");
  const small = rankingOf(data, "piccoli");
  const top = largestContracts(data, 15);
  const olbia = data.comuni.find((c) => c.name === "Olbia");
  const aspo = data.outOfScopeBuyers.find((b) => b.buyer.includes("OLBIA"));
  const zetema = data.outOfScopeBuyers.find((b) => b.buyer.startsWith("ZETEMA"));
  const regionBars: Bar[] = data.regions.map((r) => ({
    key: r.regionCode,
    label: region(r.regionCode),
    sub: `${integer.format(r.comuniWithContracts)} Comuni su ${integer.format(r.comuni)}`,
    value: r.perCapitaMilli,
    display: perHeadMilli(r.perCapitaMilli),
  }));
  const componentBars: Bar[] = (Object.keys(COMPONENT_LABELS) as ComponentKey[])
    .map((k) => ({ key: k, label: COMPONENT_LABELS[k], sub: `${integer.format(t.components[k].contracts)} affidamenti`, value: t.components[k].amountCents, display: millions(t.components[k].amountCents) }))
    .filter((b) => b.value > 0)
    .sort((a, b) => b.value - a.value);
  const procedureBars: Bar[] = ([
    ["diretto", "Affidamento diretto"],
    ["negoziata", "Procedura negoziata"],
    ["altre", "Altre procedure (aperta, MEPA, ...)"],
  ] as const).map(([k, label]) => ({ key: k, label, sub: `${integer.format(t.procedures[k].contracts)} affidamenti`, value: t.procedures[k].amountCents, display: share(t.procedures[k].amountCents, t.includedAmountCents) }));
  const monthBars: Bar[] = Object.entries(t.months).map(([month, n]) => ({ key: month, label: `${MONTHS[month.slice(5)] ?? month} ${month.slice(0, 4)}`, value: n, display: integer.format(n) }));
  const reasonBars: Bar[] = Object.entries(t.exclusionReasons)
    .sort((a, b) => b[1] - a[1])
    .map(([reason, count]) => ({ key: reason, label: REASON_LABELS[reason] ?? reason, value: count, display: integer.format(count) }));
  const awardRate = share(t.withAwardee, t.includedContracts);

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/spese">Spese</Link> <span aria-hidden="true">/</span> <span>Capodanno in piazza 2025/2026</span>
      </nav>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Spesa dei Comuni · Capodanno 2025/2026</p>
        <h1>{title}</h1>
        <p className={styles.dek}>
          Abbiamo letto gli affidamenti pubblicati in ANAC da luglio a dicembre 2025 e tenuto quelli dei Comuni per la notte di
          Capodanno: concerti, palchi, sicurezza, fuochi. Ne restano {integer.format(t.includedContracts)}, per{" "}
          {one.format(t.includedAmountCents / 100 / 1_000_000)} milioni di euro IVA esclusa, in {integer.format(t.rankedComuni)} Comuni.
          In {focusName} la spesa per abitante è {perHeadMilli(cmp.region.perCapitaMilli)} contro {perHeadMilli(cmp.rest.perCapitaMilli)} nel
          resto d&apos;Italia.
        </p>
        <div className={styles.warning} role="note">
          <p><strong>Una stima per difetto, con i dati ANAC disponibili.</strong></p>
          <p>
            Mancano gli affidamenti di gennaio 2026, che ANAC non ha ancora pubblicato, quelli scritti in modo generico (&quot;eventi
            natalizi&quot;) e le spese di pro loco e società comunali. Le determine non sono state lette una per una: vedi i limiti in fondo.
          </p>
        </div>
        <dl className={styles.stats}>
          <div><dt>Spesa censita</dt><dd>{millions(t.includedAmountCents)}</dd><span>IVA esclusa</span></div>
          <div><dt>Affidamenti inclusi</dt><dd>{integer.format(t.includedContracts)}</dd><span>su {integer.format(t.candidateContracts)} trovati</span></div>
          <div><dt>Comuni in classifica</dt><dd>{integer.format(t.rankedComuni)}</dd><span>{integer.format(big.length)} con almeno {integer.format(data.minPopulation)} abitanti</span></div>
          <div><dt>Comuni sospesi</dt><dd>{integer.format(data.suspended.length)}</dd><span>possibili doppioni da verificare</span></div>
        </dl>
        <p className={styles.note}>
          Per le luminarie di Natale c&apos;è uno <Link href="/spese/luminarie-natale">studio a parte</Link>: i{" "}
          {integer.format(data.luminarieContracts)} affidamenti contati lì non sono contati qui.
        </p>
      </header>

      <section className={styles.section} id="classifica" aria-labelledby="classifica-title">
        <p className={styles.eyebrow}>01 · Classifica</p>
        <h2 id="classifica-title">Comuni con almeno {integer.format(data.minPopulation)} abitanti</h2>
        <div className={styles.prose}>
          <p>
            In testa ci sono località turistiche e Comuni sardi: la spesa si divide per i residenti, non per chi arriva per la
            festa. Accanto ai primi venti indichiamo se abbiamo trovato riscontri fuori da ANAC.
          </p>
        </div>
        <BarChart
          id="grandi"
          title={`Capodanno 2025/2026: i ${CHART} Comuni che spendono di più per abitante`}
          subtitle={`Comuni con almeno ${integer.format(data.minPopulation)} abitanti · euro per residente, IVA esclusa`}
          rows={big.slice(0, CHART).map(comuneBar)}
          tone="blue"
        />
        <RankTable rows={big.slice(0, TOP_BIG)} label={`Primi ${TOP_BIG} Comuni con almeno ${integer.format(data.minPopulation)} abitanti`} />
      </section>

      <section className={styles.section} id="piccoli" aria-labelledby="piccoli-title">
        <p className={styles.eyebrow}>02 · Piccoli Comuni</p>
        <h2 id="piccoli-title">Sotto i {integer.format(data.minPopulation)} abitanti</h2>
        <div className={styles.prose}>
          <p>
            Nei paesi piccoli un solo concerto basta per salire in cima: a {small[0].name}, {integer.format(small[0].population)} abitanti,{" "}
            {euros(small[0].totalCents)} valgono {perHead(small[0].perCapitaCents)} a testa. Per questo stanno in una classifica separata.
          </p>
        </div>
        <RankTable rows={small.slice(0, TOP_SMALL)} label={`Primi ${TOP_SMALL} Comuni sotto i ${integer.format(data.minPopulation)} abitanti`} />
      </section>

      <section className={styles.section} id="regioni" aria-labelledby="regioni-title">
        <p className={styles.eyebrow}>03 · Regioni</p>
        <h2 id="regioni-title">Spesa per abitante e quanti Comuni ci sono dietro</h2>
        <div className={styles.prose}>
          <p>
            La spesa per abitante di una regione è la somma degli affidamenti dei suoi Comuni in classifica divisa per tutti i residenti
            della regione. Il numero di Comuni accanto dice quanto è diffuso il fenomeno: pochi Comuni grandi possono pesare più di
            molti piccoli. Una regione senza affidamenti trovati vale zero euro trovati, non zero spesa certa.
          </p>
        </div>
        <BarChart
          id="regioni"
          title="Capodanno 2025/2026: spesa dei Comuni per abitante, per regione"
          subtitle="euro per residente, IVA esclusa · sotto il nome, i Comuni con almeno un affidamento sul totale"
          rows={regionBars}
          tone="amber"
        />
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Spesa per regione" tabIndex={0}>
          <table className={styles.table}>
            <caption>Spesa per regione, Comuni in classifica</caption>
            <thead>
              <tr>
                <th scope="col">Regione</th>
                <th scope="col" className={styles.num}>Comuni con affidamenti</th>
                <th scope="col" className={styles.num}>Quota dei Comuni</th>
                <th scope="col" className={styles.num}>Affidamenti</th>
                <th scope="col" className={styles.num}>Spesa</th>
                <th scope="col" className={styles.num}>Per abitante</th>
              </tr>
            </thead>
            <tbody>
              {data.regions.map((r) => (
                <tr key={r.regionCode}>
                  <th scope="row">{region(r.regionCode)}</th>
                  <td className={styles.num}>{integer.format(r.comuniWithContracts)} su {integer.format(r.comuni)}</td>
                  <td className={styles.num}>{share(r.comuniWithContracts, r.comuni)}</td>
                  <td className={styles.num}>{integer.format(r.contracts)}</td>
                  <td className={styles.num}>{euros(r.totalCents)}</td>
                  <td className={styles.num}><strong>{perHeadMilli(r.perCapitaMilli)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.section} id="sardegna" aria-labelledby="sardegna-title">
        <p className={styles.eyebrow}>04 · {focusName}</p>
        <h2 id="sardegna-title">In {focusName} non festeggiano molti più Comuni: è più alta la spesa</h2>
        <div className={styles.compare}>
          {([[focusName, cmp.region], ["Resto d'Italia", cmp.rest]] as const).map(([label, a]) => (
            <div key={label} className={label === focusName ? styles.toneBlue : styles.toneAmber}>
              <h3>{label}</h3>
              <dl>
                <dt>Comuni con affidamenti</dt><dd>{integer.format(a.comuniWithContracts)} su {integer.format(a.comuni)}</dd>
                <dt>Quota dei Comuni</dt><dd>{a.sharePercent.replace(".", ",")}%</dd>
                <dt>Spesa</dt><dd>{millions(a.totalCents)}</dd>
                <dt>Per abitante</dt><dd>{perHeadMilli(a.perCapitaMilli)}</dd>
              </dl>
            </div>
          ))}
        </div>
        <div className={styles.prose}>
          <p>
            La quota di Comuni sardi con un affidamento per Capodanno ({cmp.region.sharePercent.replace(".", ",")}%) è vicina a quella del resto
            d&apos;Italia ({cmp.rest.sharePercent.replace(".", ",")}%). La differenza sta negli importi: pochi Comuni, da Olbia ad Arzachena, a
            Cagliari e Sassari, affidano concerti da centinaia di migliaia di euro. È un&apos;anomalia di spesa, non di diffusione.
          </p>
          <p>
            Una parte di questi soldi può arrivare dalla Regione. La Regione Sardegna finanzia con un bando gli eventi di Capodanno dei
            Comuni (per l&apos;edizione 2024 la{" "}
            <a href="https://files.regione.sardegna.it/squidex/api/assets/redazionaleras/01ef1f95-ed00-405e-8505-f8e6b608e578/bando-eventi-capodanno-2024-approvato-con-det.2079-del-17-ott-2024-.pdf" target="_blank" rel="noreferrer">determinazione 2079 del 17 ottobre 2024</a>)
            e promuove i concerti in un unico{" "}
            <a href="https://www.sardegnaturismo.it/sites/default/files/manifesto_capodanno_2026_con_anna_pepe.pdf" target="_blank" rel="noreferrer">calendario regionale</a>.
            In ANAC compare il Comune che firma il contratto, non chi lo finanzia: non abbiamo ancora gli atti per separare la quota
            regionale, quindi la cifra è la spesa affidata dai Comuni, non quella pagata con le loro entrate.
          </p>
        </div>
      </section>

      {olbia ? (
        <section className={styles.section} id="olbia" aria-labelledby="olbia-title">
          <p className={styles.eyebrow}>05 · Un caso</p>
          <h2 id="olbia-title">Olbia affida tutto il Capodanno alla sua società in house</h2>
          <div className={styles.prose}>
            <p>
              Olbia ha registrato un solo affidamento:{" "}
              <a href={cigUrl(data, olbia.contracts[0].cig)} target="_blank" rel="noreferrer">CIG {olbia.contracts[0].cig}</a>,{" "}
              {exact(olbia.contracts[0].amountCents)} ad ASPO, l&apos;Azienda Servizi Pubblici Olbia controllata dal Comune, per
              &quot;progettazione, organizzazione e realizzazione dell&apos;intero programma&quot; del Capodanno 2026. Con{" "}
              {integer.format(olbia.population)} abitanti fanno {perHead(olbia.perCapitaCents)} a testa.
            </p>
            {aspo ? (
              <p>
                ASPO, a sua volta, ha registrato {integer.format(aspo.contracts)} affidamenti per il Capodanno, per {euros(aspo.amountCents)}:
                noleggi, palchi, artisti. Non li contiamo, perché sono gli stessi soldi già contati nell&apos;affidamento del Comune. Lo stesso
                vale per tutte le società partecipate: contiamo solo quello che il Comune affida.
              </p>
            ) : null}
            {zetema ? (
              <p>
                Il caso opposto è Roma: il Capodanno della Capitale passa da Zetema Progetto Cultura, società di Roma Capitale, che ha
                registrato {integer.format(zetema.contracts)} affidamenti per {euros(zetema.amountCents)}. Senza un affidamento del Comune, Roma
                non compare in classifica.
              </p>
            ) : null}
          </div>
          <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Enti non comunali con affidamenti per il Capodanno" tabIndex={0}>
            <table className={styles.table}>
              <caption>Enti diversi dai Comuni con affidamenti per il Capodanno, fuori dal conteggio</caption>
              <thead>
                <tr><th scope="col">Ente</th><th scope="col" className={styles.num}>Affidamenti</th><th scope="col" className={styles.num}>Importo</th></tr>
              </thead>
              <tbody>
                {data.outOfScopeBuyers.map((b) => (
                  <tr key={b.buyer}><th scope="row">{b.buyer}</th><td className={styles.num}>{integer.format(b.contracts)}</td><td className={styles.num}>{euros(b.amountCents)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className={styles.section} id="contratti" aria-labelledby="contratti-title">
        <p className={styles.eyebrow}>06 · I contratti più grandi</p>
        <h2 id="contratti-title">I {top.length} affidamenti più alti</h2>
        <div className={styles.prose}>
          <p>
            L&apos;aggiudicatario è registrato in ANAC per il {awardRate} degli affidamenti inclusi: quasi sempre un&apos;agenzia di spettacoli
            o una società di produzione, raramente l&apos;artista. Le persone fisiche non sono nominate.
          </p>
        </div>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Affidamenti più alti" tabIndex={0}>
          <table className={`${styles.table} ${styles.rankTable}`}>
            <caption>Affidamenti più alti dei Comuni in classifica</caption>
            <thead>
              <tr>
                <th scope="col">Comune</th>
                <th scope="col">CIG e oggetto</th>
                <th scope="col" className={styles.num}>Importo</th>
                <th scope="col">Aggiudicatario</th>
              </tr>
            </thead>
            <tbody>
              {top.map((k) => (
                <tr key={k.cig}>
                  <th scope="row">{k.comune}<small>{region(k.regionCode)}</small></th>
                  <td>
                    <a href={cigUrl(data, k.cig)} target="_blank" rel="noreferrer">CIG {k.cig}</a>
                    <small>{k.object}</small>
                  </td>
                  <td className={styles.num}>{euros(k.amountCents)}<small>{k.amountKind === "aggiudicato" ? "aggiudicati" : "base di gara"}</small></td>
                  <td>{awardeeText(k.awardees)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.section} id="voci" aria-labelledby="voci-title">
        <p className={styles.eyebrow}>07 · Cosa si compra</p>
        <h2 id="voci-title">Artisti, palco, sicurezza: una scomposizione solo parziale</h2>
        <div className={styles.prose}>
          <p>
            Non è un bilancio dell&apos;evento. Le voci vengono dalle parole dell&apos;oggetto del contratto: un affidamento può citarne più di
            una, quindi le somme superano il totale. {integer.format(t.components.generico.contracts)} affidamenti, per{" "}
            {millions(t.components.generico.amountCents)}, non dicono cosa comprano (&quot;organizzazione dell&apos;evento di
            Capodanno&quot;): artista, palco e sicurezza sono dentro, ma non si possono separare.
          </p>
          <p>
            {integer.format(t.mix.solo.contracts)} affidamenti ({millions(t.mix.solo.amountCents)}) riguardano solo la notte di Capodanno;{" "}
            {integer.format(t.mix.misto.contracts)} ({millions(t.mix.misto.amountCents)}) la mettono insieme al Natale o ad altre feste,
            e li contiamo per intero.
          </p>
        </div>
        <div className={styles.chartGrid}>
          <BarChart
            id="voci"
            title="Cosa citano gli affidamenti per il Capodanno"
            subtitle="milioni di euro, IVA esclusa · un affidamento può contare in più voci"
            rows={componentBars}
            tone="blue"
          />
          <div className={styles.chartStack}>
            <BarChart
              id="procedure"
              title="Come sono stati affidati"
              subtitle="quota della spesa per procedura registrata in ANAC"
              rows={procedureBars}
              tone="wine"
            />
            <BarChart
              id="mesi"
              title="Quando sono stati affidati"
              subtitle="affidamenti inclusi per mese di pubblicazione in ANAC"
              rows={monthBars}
              tone="amber"
            />
          </div>
        </div>
      </section>

      <section className={styles.section} id="sospesi" aria-labelledby="sospesi-title">
        <p className={styles.eyebrow}>08 · In verifica</p>
        <h2 id="sospesi-title">Comuni tolti dalla classifica finché non leggiamo l&apos;atto</h2>
        <div className={styles.prose}>
          <p>
            Due affidamenti con lo stesso oggetto e importi quasi uguali possono essere un doppione, una rettifica o due incarichi
            diversi. Finché la determina non lo chiarisce il Comune resta fuori dalla classifica e dai totali.
          </p>
        </div>
        <ul className={styles.suspended}>
          {data.suspended.map((c) => (
            <li key={c.istat} data-istat={c.istat}>
              <h3>{c.name} <small>· {integer.format(c.population)} abitanti</small></h3>
              <p>{[...new Set(c.contracts.map((k) => k.note).filter(Boolean))].join(" ")}</p>
              <Contracts contracts={c.contracts} />
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.section} id="esclusi" aria-labelledby="esclusi-title">
        <p className={styles.eyebrow}>09 · Cosa non abbiamo contato</p>
        <h2 id="esclusi-title">{integer.format(t.excludedContracts)} affidamenti esclusi, e perché</h2>
        <BarChart
          id="esclusi"
          title="Perché abbiamo escluso gli affidamenti"
          subtitle="numero di affidamenti per motivo · un affidamento può averne più di uno"
          rows={reasonBars}
          tone="wine"
        />
      </section>

      <section className={styles.section} id="metodo" aria-labelledby="metodo-title">
        <p className={styles.eyebrow}>10 · Metodo e limiti</p>
        <h2 id="metodo-title">Come abbiamo costruito i numeri</h2>
        <div className={styles.prose}>
          <ul>
            <li><strong>Fonte.</strong> I file mensili ufficiali dei CIG ANAC pubblicati dal {date(data.publishedFrom)} al {date(data.publishedTo)}, con le aggiudicazioni ANAC aggiornate al {date(data.awardsLastModified)}. Se c&apos;è un importo aggiudicato usiamo quello, altrimenti la base di gara. Gli importi sono IVA esclusa.</li>
            <li><strong>Gennaio 2026 manca.</strong> ANAC non ha ancora pubblicato i CIG del 2026: gli affidamenti registrati dopo la festa, per esempio per pagare un concerto a posteriori, non ci sono. Nella stagione precedente erano circa il 7% degli affidamenti e il 3% della spesa.</li>
            <li><strong>Affidamenti generici.</strong> Molti Comuni registrano un unico affidamento per &quot;eventi natalizi&quot; o &quot;manifestazioni di dicembre&quot; senza nominare il Capodanno. Non li contiamo: da un campione stimiamo che ne restino fuori fra 100 e 150.</li>
            <li><strong>Solo i Comuni.</strong> Contano gli affidamenti in cui la stazione appaltante, o l&apos;ente che ha delegato la gara, è il Comune. Restano fuori pro loco, fondazioni, società in house (vedi Olbia e Roma) e i contributi che Regioni e Comuni danno ad associazioni senza CIG.</li>
            <li><strong>Parole, non atti.</strong> Riconosciamo il Capodanno dalle parole dell&apos;oggetto (Capodanno, San Silvestro vicino a un evento, notte di fine anno). Togliamo i riferimenti normativi (&quot;D.Lgs. 36/2023&quot;) prima di leggere la stagione; escludiamo i contratti su più stagioni, salvo i contratti attuativi di un accordo quadro, che pagano una sola prestazione.</li>
            <li><strong>Nessun doppio conteggio.</strong> Gli affidamenti già contati nello <Link href="/spese/luminarie-natale">studio sulle luminarie</Link> e quelli di sole luminarie restano fuori. Due affidamenti dello stesso Comune con stesso importo e data, o con lo stesso oggetto e importi entro il 5%, sono sospesi finché non li verifichiamo.</li>
            <li><strong>Per abitante.</strong> La spesa è divisa per la popolazione residente ISTAT. La soglia tra le due classifiche è {integer.format(data.minPopulation)} abitanti.{" "}
              {data.comuniWithoutTaxCode.length ? `Non abbiamo potuto abbinare ${data.comuniWithoutTaxCode.join(", ")}, che nel file ISTAT non hanno codice fiscale.` : null}</li>
          </ul>
          <p>
            Le eccezioni decise a mano sono in un file pubblico, ognuna con il motivo e almeno un link. Per i primi venti Comuni della
            classifica il file registra anche l&apos;esito della verifica: &quot;riscontrato&quot; se una fonte fuori da ANAC conferma
            l&apos;evento, &quot;non verificabile&quot; se la determina non è stata ancora letta.
          </p>
        </div>
      </section>

      <section className={styles.section} id="fonti" aria-labelledby="fonti-title">
        <p className={styles.eyebrow}>11 · Fonti</p>
        <h2 id="fonti-title">Fonti</h2>
        <ul className={styles.sources}>
          <li><a href="https://dati.anticorruzione.it/opendata/dataset/cig-2025" target="_blank" rel="noreferrer">ANAC, CIG 2025</a> · file mensili da luglio a dicembre, licenza CC BY-SA 4.0</li>
          <li><a href="https://dati.anticorruzione.it/opendata/dataset/aggiudicazioni" target="_blank" rel="noreferrer">ANAC, aggiudicazioni</a> e <a href="https://dati.anticorruzione.it/opendata/dataset/aggiudicatari" target="_blank" rel="noreferrer">aggiudicatari</a> · licenza CC BY-SA 4.0</li>
          <li><a href="https://situas.istat.it/web/#/territorio" target="_blank" rel="noreferrer">ISTAT SITUAS</a> · popolazione residente e codici dei Comuni</li>
          <li><a href={`https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/blob/main/${data.overridesPath}`} target="_blank" rel="noreferrer">Eccezioni manuali e verifiche</a> · ogni CIG incluso, escluso o sospeso a mano, con il motivo e i link</li>
        </ul>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
