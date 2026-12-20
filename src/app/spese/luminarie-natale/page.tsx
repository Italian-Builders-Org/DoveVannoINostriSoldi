import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import { REGION_NAME_BY_ISTAT_CODE } from "@/lib/italy-regions";
import { cigUrl, luminarie as data, rankingOf, type LuminarieContract, type RankedComune } from "@/lib/luminarie-natale";
import { PUBLIC_SITE_URL } from "@/lib/site";

import rankingStyles from "../ranking.module.css";
import styles from "./luminarie.module.css";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

const PATH = "/spese/luminarie-natale";
const title = "Luminarie di Natale 2025: quali Comuni spendono di più per abitante";
const description =
  "Gli affidamenti dei Comuni per luminarie e addobbi del Natale 2025 registrati in ANAC, divisi per abitante. Classifica dei Comuni sopra e sotto i 5.000 abitanti, ogni importo con il suo CIG.";

export const metadata = publicPageMetadata({
  path: "/spese/luminarie-natale",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const euro2 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const euros = (cents: number) => `${integer.format(Math.round(cents / 100))} €`;
const exact = (cents: number) => `${euro2.format(cents / 100)} €`;
const perHead = (cents: number) => `${euro2.format(cents / 100)} €`;
const region = (code: string) => (REGION_NAME_BY_ISTAT_CODE as Record<string, string>)[code]?.split("/")[0] ?? "";
const date = (iso: string) => iso.split("-").reverse().join("/");

// Etichette leggibili per i motivi di esclusione prodotti dall'ETL; un motivo nuovo resta visibile con il suo nome tecnico.
const REASON_LABELS: Record<string, string> = {
  "senza riferimento al Natale": "L'oggetto non parla di Natale",
  "stazione non Comune": "Non è un Comune (società, unioni, altri enti)",
  "oggetto misto": "Insieme a eventi, mercatini o altri servizi",
  "stagione 2024": "Natale 2024/2025",
  "stagione ambiguo-data": "Anno non chiaro, pubblicato nel primo semestre 2025",
  pluriennale: "Più stagioni",
  "festa non natalizia": "Altra festa (patronale, estate, carnevale)",
  "spesa accessoria": "Spese accessorie (energia, allacci, incarichi tecnici)",
  "Natale insieme ad altra festa": "Natale insieme a un'altra festa",
  "stagione ambiguo-anni": "Anni contraddittori nell'oggetto",
  "anni da verificare": "Due anni indicati: una o due stagioni",
  "esito negativo": "Annullato, revocato o non aggiudicato",
  "stagione 2026": "Natale 2026/2027",
  "importo assente": "Senza importo",
  concessione: "Concessione: il valore non è pagato dal Comune",
  "durata oltre 400 giorni": "Durata oltre 400 giorni",
  cancellato: "Cancellato",
};

const TOP_BIG = 30;
const TOP_SMALL = 20;
const CHART = 10;

function Contracts({ contracts }: { contracts: LuminarieContract[] }) {
  return (
    <details className={styles.cigs}>
      <summary>{contracts.length === 1 ? "1 affidamento" : `${contracts.length} affidamenti`}</summary>
      <ul>
        {contracts.map((c) => (
          <li key={c.cig}>
            <a href={cigUrl(data, c.cig)} target="_blank" rel="noreferrer">CIG {c.cig}</a> · {exact(c.amountCents)}{" "}
            {c.amountKind === "determina" ? (
              <>
                dalla <a href={c.act} target="_blank" rel="noreferrer">determina</a> (in ANAC {exact(c.anacAmountCents ?? 0)})
              </>
            ) : c.amountKind === "aggiudicato" ? "aggiudicati" : "a base di gara"}{" "}
            · {date(c.published)}
            <br />
            {c.object}
            {c.note ? <><br /><em>{c.note}</em></> : null}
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
          {rows.map((c) => (
            <tr role="row" key={c.istat} data-istat={c.istat}>
              <td role="cell" className={styles.rank}>{c.rank}</td>
              <th role="rowheader" scope="row">
                {c.name}
                <small>{region(c.regionCode)}</small>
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
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Bar = { key: string; label: string; sub?: string; value: number; display: string };
type Tone = "red" | "green" | "gold";
const TONE: Record<Tone, string> = { red: styles.toneRed, green: styles.toneGreen, gold: styles.toneGold };
const SOURCE = "Fonte: ANAC (CIG 2025, aggiudicazioni), ISTAT · Elaborazione DoveVannoINostriSoldi";

// Grafico a barre orizzontali con etichette dirette: ogni barra porta il suo valore, il colore non codifica categorie.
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

// Istogramma a colonne: altezza proporzionale al valore, valore sopra ogni colonna.
function ColumnChart({ id, title: heading, subtitle, rows, tone, note }: { id: string; title: string; subtitle: string; rows: Bar[]; tone: Tone; note?: string }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <figure className={`${styles.chart} ${TONE[tone]}`} aria-labelledby={`${id}-t`} data-chart={id}>
      <figcaption>
        <strong id={`${id}-t`}>{heading}</strong>
        <span>{subtitle}</span>
      </figcaption>
      <ol className={styles.cols} style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))` }}>
        {rows.map((r) => (
          <li key={r.key} title={`${r.label}: ${r.display}`}>
            <span className={styles.colPlot}>
              <b>{r.display}</b>
              <span className={styles.col} style={{ height: `${Math.max((r.value / max) * 100, 1)}%` }} aria-hidden="true" />
            </span>
            <span className={styles.colLabel}>{r.label}</span>
          </li>
        ))}
      </ol>
      <p className={styles.chartSource}>{note ? <>{note}<br /></> : null}{SOURCE}</p>
    </figure>
  );
}

type Segment = { key: string; label: string; cents: number; count: number; tone: Tone };

// Barra unica al 100%: ogni segmento è una quota della spesa, con legenda che riporta quota, euro e numero di affidamenti.
function StackChart({ id, title: heading, subtitle, segments, note }: { id: string; title: string; subtitle: string; segments: Segment[]; note?: string }) {
  const total = segments.reduce((sum, x) => sum + x.cents, 0) || 1;
  return (
    <figure className={`${styles.chart} ${styles.toneRed}`} aria-labelledby={`${id}-t`} data-chart={id}>
      <figcaption>
        <strong id={`${id}-t`}>{heading}</strong>
        <span>{subtitle}</span>
      </figcaption>
      <div className={styles.stack} aria-hidden="true">
        {segments.map((x) => (
          <span key={x.key} className={`${styles.segment} ${TONE[x.tone]}`} style={{ flexGrow: x.cents, flexBasis: 0 }} title={`${x.label}: ${share(x.cents, total)}`} />
        ))}
      </div>
      <ul className={styles.legend}>
        {segments.map((x) => (
          <li key={x.key} className={TONE[x.tone]}>
            <span className={styles.swatch} aria-hidden="true" />
            <span className={styles.legendLabel}>{x.label}<small>{integer.format(x.count)} affidamenti · {euros(x.cents)}</small></span>
            <b>{share(x.cents, total)}</b>
          </li>
        ))}
      </ul>
      <p className={styles.chartSource}>{note ? <>{note}<br /></> : null}{SOURCE}</p>
    </figure>
  );
}

function share(part: number, total: number): string {
  return `${one.format((part / total) * 100)}%`;
}

const MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
// Fasce di spesa per abitante, in centesimi: [minimo incluso, massimo escluso).
const BANDS: [number, number, string][] = [
  [0, 100, "0-1 €"],
  [100, 200, "1-2 €"],
  [200, 500, "2-5 €"],
  [500, 1000, "5-10 €"],
  [1000, 2000, "10-20 €"],
  [2000, Infinity, "20+ €"],
];

function comuneBar(c: RankedComune, value: "perCapita" | "total"): Bar {
  return {
    key: c.istat,
    label: `${c.rank}. ${c.name}`,
    sub: `${region(c.regionCode)} · ${integer.format(c.population)} ab.`,
    value: value === "perCapita" ? c.perCapitaCents : c.totalCents,
    display: value === "perCapita" ? perHead(c.perCapitaCents) : euros(c.totalCents),
  };
}

export default function LuminarieNatalePage() {
  const big = rankingOf(data, "grandi");
  const small = rankingOf(data, "piccoli");
  const byTotal = [...data.comuni].sort((a, b) => b.totalCents - a.totalCents || a.name.localeCompare(b.name, "it")).slice(0, 10);
  const t = data.totals;
  const millions = one.format(t.includedAmountCents / 100 / 1_000_000);
  const reasons = Object.entries(t.exclusionReasons);

  const regionTotals = new Map<string, { cents: number; comuni: number }>();
  for (const c of data.comuni) {
    const r = regionTotals.get(c.regionCode) ?? { cents: 0, comuni: 0 };
    r.cents += c.totalCents;
    r.comuni += 1;
    regionTotals.set(c.regionCode, r);
  }
  const regionBars: Bar[] = [...regionTotals.entries()]
    .sort((a, b) => b[1].cents - a[1].cents)
    .map(([code, r]) => ({ key: code, label: region(code), sub: `${integer.format(r.comuni)} Comuni`, value: r.cents, display: `${one.format(r.cents / 100 / 1_000_000)} mln €` }));

  const bandBars: Bar[] = BANDS.map(([lo, hi, label]) => {
    const n = data.comuni.filter((c) => c.perCapitaCents >= lo && c.perCapitaCents < hi).length;
    return { key: label, label, value: n, display: integer.format(n) };
  });

  const monthCounts = new Array<number>(12).fill(0);
  for (const c of data.comuni) for (const k of c.contracts) if (k.published.startsWith("2025-")) monthCounts[Number(k.published.slice(5, 7)) - 1] += 1;
  // Procedure come registrate in ANAC: alcune gare MEPA risultano "altra procedura" anche quando l'atto è un affidamento diretto.
  const procedures: Segment[] = [
    { key: "diretto", label: "Affidamento diretto", cents: 0, count: 0, tone: "red" },
    { key: "negoziata", label: "Procedura negoziata", cents: 0, count: 0, tone: "green" },
    { key: "altre", label: "Altre procedure (aperta, MEPA, ...)", cents: 0, count: 0, tone: "gold" },
  ];
  for (const c of data.comuni) for (const k of c.contracts) {
    const slot = k.procedure === "AFFIDAMENTO DIRETTO" ? procedures[0] : k.procedure.includes("NEGOZIATA") ? procedures[1] : procedures[2];
    slot.cents += k.amountCents;
    slot.count += 1;
  }
  const directShare = share(procedures[0].cents, procedures.reduce((sum, x) => sum + x.cents, 0) || 1);
  const monthBars: Bar[] = MONTHS.map((m, i) => ({ key: m, label: m, value: monthCounts[i], display: integer.format(monthCounts[i]) }));

  const reasonBars: Bar[] = [...reasons]
    .sort((a, b) => b[1] - a[1])
    .map(([reason, count]) => ({ key: reason, label: REASON_LABELS[reason] ?? reason, value: count, display: integer.format(count) }));

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/spese">Spese</Link> <span aria-hidden="true">/</span> <span>Luminarie di Natale 2025</span>
      </nav>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Spesa dei Comuni · Natale 2025</p>
        <h1>{title}</h1>
        <p className={styles.dek}>
          Abbiamo letto tutti gli affidamenti pubblicati in ANAC nel 2025 e tenuto solo quelli dei Comuni per luminarie e addobbi del
          Natale 2025 (installazioni di dicembre 2025 e gennaio 2026). Ne restano {integer.format(t.includedContracts)}, per {millions} milioni di euro IVA esclusa, in{" "}
          {integer.format(t.rankedComuni)} Comuni.
        </p>
        <div className={styles.warning} role="note">
          <p><strong>Dati ANAC, atti non ancora verificati uno per uno.</strong></p>
          <p>
            Gli importi sono quelli che i Comuni hanno registrato nella banca dati ANAC. Stiamo controllando sulle determine i primi
            posti: quando un caso ha un&apos;anomalia aperta lo togliamo dalla classifica finché non è chiarito (vedi la sezione 05).
          </p>
        </div>
        <dl className={styles.stats}>
          <div><dt>Spesa censita</dt><dd>{millions} mln €</dd><span>IVA esclusa</span></div>
          <div><dt>Affidamenti inclusi</dt><dd>{integer.format(t.includedContracts)}</dd><span>su {integer.format(t.candidateContracts)} trovati</span></div>
          <div><dt>Comuni in classifica</dt><dd>{integer.format(t.rankedComuni)}</dd><span>{integer.format(big.length)} con almeno {integer.format(data.minPopulation)} abitanti</span></div>
          <div><dt>Comuni sospesi</dt><dd>{integer.format(data.suspended.length)}</dd><span>anomalie da verificare</span></div>
        </dl>
      </header>

      <section className={styles.section} id="classifica" aria-labelledby="classifica-title">
        <p className={styles.eyebrow}>01 · Classifica</p>
        <h2 id="classifica-title">Comuni con almeno {integer.format(data.minPopulation)} abitanti</h2>
        <div className={styles.prose}>
          <p>
            Ai primi posti ci sono soprattutto località turistiche, dove le luminarie servono anche ad attirare visitatori: la spesa si divide per i
            residenti, non per chi arriva in vacanza. Il confronto più utile è tra Comuni di dimensioni e vocazione simili.
          </p>
        </div>
        <BarChart
          id="grandi"
          title={`Luminarie di Natale 2025: i ${CHART} Comuni che spendono di più per abitante`}
          subtitle={`Comuni con almeno ${integer.format(data.minPopulation)} abitanti · euro per residente, IVA esclusa`}
          rows={big.slice(0, CHART).map((c) => comuneBar(c, "perCapita"))}
          tone="red"
        />
        <RankTable rows={big.slice(0, TOP_BIG)} label={`Primi ${TOP_BIG} Comuni con almeno ${integer.format(data.minPopulation)} abitanti`} />
      </section>

      <section className={styles.section} id="piccoli" aria-labelledby="piccoli-title">
        <p className={styles.eyebrow}>02 · Piccoli Comuni</p>
        <h2 id="piccoli-title">Sotto i {integer.format(data.minPopulation)} abitanti</h2>
        <div className={styles.prose}>
          <p>
            Nei paesi molto piccoli bastano poche migliaia di euro per salire in cima: a {small[0].name}, {integer.format(small[0].population)}{" "}
            abitanti, {euros(small[0].totalCents)} valgono {perHead(small[0].perCapitaCents)} a testa. Per questo li teniamo in una
            classifica separata.
          </p>
        </div>
        <BarChart
          id="piccoli"
          title={`Piccoli Comuni: i ${CHART} che spendono di più per abitante`}
          subtitle={`Comuni sotto i ${integer.format(data.minPopulation)} abitanti · euro per residente, IVA esclusa`}
          rows={small.slice(0, CHART).map((c) => comuneBar(c, "perCapita"))}
          tone="green"
        />
        <RankTable rows={small.slice(0, TOP_SMALL)} label={`Primi ${TOP_SMALL} Comuni sotto i ${integer.format(data.minPopulation)} abitanti`} />
      </section>

      <section className={styles.section} id="totale" aria-labelledby="totale-title">
        <p className={styles.eyebrow}>03 · In euro</p>
        <h2 id="totale-title">Chi spende di più in assoluto</h2>
        <BarChart
          id="totale"
          title="I 10 Comuni con la spesa più alta per le luminarie di Natale 2025"
          subtitle="euro, IVA esclusa · somma degli affidamenti inclusi"
          rows={byTotal.map((c) => comuneBar(c, "total"))}
          tone="gold"
        />
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Comuni con la spesa totale più alta" tabIndex={0}>
          <table className={styles.table}>
            <caption>I 10 Comuni con la spesa totale più alta</caption>
            <thead>
              <tr><th scope="col">Comune</th><th scope="col" className={styles.num}>Spesa</th><th scope="col" className={styles.num}>Per abitante</th></tr>
            </thead>
            <tbody>
              {byTotal.map((c) => (
                <tr key={c.istat}><th scope="row">{c.name}</th><td className={styles.num}>{euros(c.totalCents)}</td><td className={styles.num}>{perHead(c.perCapitaCents)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.section} id="quadro" aria-labelledby="quadro-title">
        <p className={styles.eyebrow}>04 · Il quadro</p>
        <h2 id="quadro-title">Dove e quando si spende</h2>
        <div className={styles.prose}>
          <p>
            Questi grafici usano solo i {integer.format(t.rankedComuni)} Comuni in classifica. La spesa per regione è la somma dei loro
            affidamenti, non una media regionale: i Comuni che non hanno registrato affidamenti per le luminarie non compaiono.
          </p>
        </div>
        <div className={styles.chartGrid}>
          <BarChart
            id="regioni"
            title="Spesa per le luminarie di Natale 2025 per regione"
            subtitle="milioni di euro, IVA esclusa · somma dei Comuni in classifica"
            rows={regionBars}
            tone="red"
          />
          <div className={styles.chartStack}>
            <ColumnChart
              id="fasce"
              title="Quanto spendono i Comuni per abitante"
              subtitle="numero di Comuni per fascia di spesa per residente"
              rows={bandBars}
              tone="green"
            />
            <ColumnChart
              id="mesi"
              title="Quando sono stati affidati i lavori"
              subtitle="affidamenti inclusi per mese di pubblicazione in ANAC, 2025"
              rows={monthBars}
              tone="gold"
            />
            <StackChart
              id="procedure"
              title="Come sono stati affidati i lavori"
              subtitle="quota della spesa per procedura registrata in ANAC"
              segments={procedures}
            />
          </div>
        </div>
      </section>

      <section className={styles.section} id="sospesi" aria-labelledby="sospesi-title">
        <p className={styles.eyebrow}>05 · In verifica</p>
        <h2 id="sospesi-title">Comuni tolti dalla classifica finché non leggiamo l&apos;atto</h2>
        <div className={styles.prose}>
          <p>
            Questi Comuni avrebbero posizioni alte, ma i dati ANAC hanno un&apos;anomalia che solo la determina può chiarire. Li
            reinseriamo, o li escludiamo, dopo averla letta.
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
        <p className={styles.eyebrow}>06 · Cosa non abbiamo contato</p>
        <h2 id="esclusi-title">{integer.format(t.excludedContracts)} affidamenti esclusi, e perché</h2>
        <div className={styles.prose}>
          <p>
            Un affidamento può avere più motivi di esclusione, quindi la somma dei motivi supera il numero degli esclusi. Nel dubbio
            abbiamo escluso: una classifica che sottostima è meglio di una che attribuisce a un Comune spese che non sono sue.
          </p>
        </div>
        <BarChart
          id="esclusi"
          title="Perché abbiamo escluso gli affidamenti"
          subtitle="numero di affidamenti per motivo · un affidamento può averne più di uno"
          rows={reasonBars}
          tone="gold"
        />
      </section>

      <section className={styles.section} id="metodo" aria-labelledby="metodo-title">
        <p className={styles.eyebrow}>07 · Metodo e limiti</p>
        <h2 id="metodo-title">Come abbiamo costruito la classifica</h2>
        <div className={styles.prose}>
          <ul>
            <li><strong>Fonte.</strong> I file mensili ufficiali dei CIG ANAC pubblicati nel 2025 e le aggiudicazioni ANAC aggiornate al {date(data.awardsLastModified)}. Se c&apos;è un importo aggiudicato usiamo quello, altrimenti la base di gara. Gli importi sono IVA esclusa.</li>
            <li><strong>Rinnovi.</strong> ANAC registra un solo importo per contratto: nelle gare con opzione di rinnovo comprende anche gli anni successivi. Quando la determina del Comune indica la cifra del solo Natale 2025 usiamo quella, con il link all&apos;atto; negli affidamenti diretti, il {directShare} della spesa, il rinnovo è raro.</li>
            <li><strong>Concessioni.</strong> In una concessione l&apos;importo ANAC è il valore del servizio, che può essere pagato da sponsor o commercianti. La escludiamo, a meno che la determina mostri che paga il Comune: in quel caso usiamo l&apos;importo dell&apos;atto.</li>
            <li><strong>Solo luminarie e addobbi.</strong> Teniamo gli affidamenti il cui oggetto parla di luminarie, addobbi, decorazioni o alberi di Natale. Escludiamo quelli che comprendono eventi, mercatini, concerti, presepi, illuminazione pubblica, energia elettrica o incarichi tecnici, perché non si può separare la quota delle luci.</li>
            <li><strong>Solo il Natale 2025.</strong> Escludiamo i contratti su più stagioni e quelli per il Natale 2024. Un affidamento senza anno è attribuito a questa stagione solo se pubblicato da luglio 2025 in poi.</li>
            <li><strong>Solo i Comuni.</strong> Contano gli affidamenti in cui la stazione appaltante, o l&apos;ente che ha delegato la gara, è il Comune. Restano fuori le società partecipate e le pro loco.</li>
            <li><strong>Per abitante.</strong> La spesa è divisa per la popolazione residente ISTAT al 2024. La soglia tra le due classifiche è {integer.format(data.minPopulation)} abitanti.</li>
            <li><strong>Capodanno.</strong> Gli affidamenti per concerti e feste di fine anno sono in uno <Link href="/spese/capodanno-piazza">studio a parte</Link>, che esclude i contratti già contati qui.</li>
            <li><strong>Cosa manca.</strong> Le spese senza CIG o pagate con altri strumenti, quelle sostenute da sponsor o società comunali e gli affidamenti per questo Natale registrati nel 2026.{" "}
              {data.comuniWithoutTaxCode.length ? `Non abbiamo potuto abbinare ${data.comuniWithoutTaxCode.join(", ")}, che nel file ISTAT non hanno codice fiscale.` : null}</li>
          </ul>
          <p>
            La classifica si rifà ogni anno con lo stesso codice: cambia solo l&apos;anno dei file ANAC. Le eccezioni decise a mano sono
            in un file pubblico, ognuna con il suo motivo.
          </p>
        </div>
      </section>

      <section className={styles.section} id="fonti" aria-labelledby="fonti-title">
        <p className={styles.eyebrow}>08 · Fonti</p>
        <h2 id="fonti-title">Fonti</h2>
        <ul className={styles.sources}>
          <li><a href="https://dati.anticorruzione.it/opendata/dataset/cig-2025" target="_blank" rel="noreferrer">ANAC, CIG 2025</a> · file mensili, licenza CC BY-SA 4.0</li>
          <li><a href="https://dati.anticorruzione.it/opendata/dataset/aggiudicazioni" target="_blank" rel="noreferrer">ANAC, aggiudicazioni</a> · licenza CC BY-SA 4.0</li>
          <li><a href="https://situas.istat.it/web/#/territorio" target="_blank" rel="noreferrer">ISTAT SITUAS</a> · popolazione residente e codici dei Comuni</li>
          <li><a href="https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/blob/main/scripts/etl/specs/luminarie-natale-2025.overrides.json" target="_blank" rel="noreferrer">Eccezioni manuali</a> · ogni CIG incluso, escluso o sospeso a mano, con il motivo</li>
        </ul>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
