import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import type { ReactNode } from "react";

import { coverage, KIND_LABEL, STATUS_LABEL, type FactKind, type LeggiChart, type LeggiFact, type LeggiIndicator, type LeggiMeasure, type LeggiSnapshot } from "@/lib/leggi";
import { loadLeggi, LeggiUnavailableError } from "@/lib/leggi-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import { LeggiChartView } from "./leggi-chart";
import styles from "./leggi.module.css";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

const PATH = "/studi/leggi-alla-prova";
const title = "Le leggi alla prova dei numeri";
const description =
  "Superbonus, reddito di cittadinanza, assegno di inclusione, decontribuzioni, taglio del cuneo, flat tax e assegno unico: quanto dovevano costare, quanto sono costati, chi ne ha beneficiato e cosa dicono le valutazioni ufficiali. Ogni cifra con la frase esatta del documento da cui viene.";

export const metadata = publicPageMetadata({
  path: "/studi/leggi-alla-prova",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

// One verified snapshot per instance, read at request time from dvns_snapshots.
export const dynamic = "force-dynamic";

const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const decimal = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2, useGrouping: "always" });
const date = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/u.test(iso) ? iso.split("-").reverse().join("/") : iso);

/** Money in the scale a reader expects; other units as written, never rounded to a different magnitude. */
function amount(value: number, unit: string | null): string {
  const abs = Math.abs(value);
  if (!unit) return decimal.format(value);
  if (unit === "euro") {
    if (abs >= 1e9) return `${decimal.format(value / 1e9)} miliardi di euro`;
    if (abs >= 1e6) return `${decimal.format(value / 1e6)} milioni di euro`;
    return `${integer.format(value)} euro`;
  }
  if (unit.startsWith("%")) return `${decimal.format(value)}${unit}`;
  const thousands = unit.match(/^migliaia di (.+)$/u);
  if (thousands) return `${decimal.format(value)} mila ${thousands[1]}`;
  if (unit === "per cento") return `${decimal.format(value)}%`;
  if (unit.startsWith("per cento ")) return `${decimal.format(value)}% ${unit.slice("per cento ".length)}`;
  // Never round a figure to a different precision than the source wrote (1.268,4 stays 1.268,4).
  return `${decimal.format(value)} ${unit}`;
}

const GROUPS: { kinds: FactKind[]; title: string }[] = [
  { kinds: ["costo-previsto", "costo-aggiornato"], title: "Quanto doveva costare" },
  { kinds: ["costo-osservato"], title: "Quanto è costata" },
  { kinds: ["platea"], title: "Quante persone o imprese" },
  { kinds: ["distribuzione"], title: "Chi guadagna e chi perde" },
  { kinds: ["valutazione"], title: "Risultati valutati" },
  { kinds: ["stato", "voto"], title: "Stato della norma e voti" },
];

/** Facts shown open per group; the rest stay one click away so a long measure remains readable. */
const VISIBLE = 4;

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <p className="eyebrow">Studio · Leggi e conti pubblici</p>
        <h1>{title}</h1>
        <p>Dati temporaneamente non disponibili: senza lo snapshot verificato non mostriamo numeri.</p>
      </div>
    </main>
  );
}

function Source({ fact }: { fact: LeggiFact }) {
  const where = fact.page ? `, pag. ${fact.page}` : fact.cell ? `, foglio «${fact.cell.split("!")[0]}», cella ${fact.cell.split("!").at(-1)}` : fact.locator ? `, ${fact.locator}` : "";
  return (
    <a href={fact.source.url} target="_blank" rel="noreferrer">
      {fact.source.owner}, {fact.source.title}
      {fact.source.date ? ` (${date(fact.source.date)})` : ""}
      {where}
    </a>
  );
}

/** Ids are unique inside a measure only: anchors carry the measure too. */
const anchor = (measure: string, fact: string) => `fatto-${measure}-${fact}`;

/** The quote with the number we use marked, so a row of a table reads unambiguously. */
// Text extracted from a PDF or CSV table keeps only the cells of the row: it is verbatim but reads like
// a list of numbers, so the reader is told it is a table row and not a sentence.
function isTableRow(text: string): boolean {
  const tokens = text.split(/[\s;,"]+/u).filter(Boolean);
  const numeric = tokens.filter((t) => /^[-\u2013]?\d[\d.,]*%?$|^-$/u.test(t)).length;
  return numeric >= 3 && numeric / tokens.length >= 0.4;
}

function Quote({ fact }: { fact: LeggiFact }) {
  const text = fact.quote ?? "";
  const at = fact.value === null ? -1 : text.indexOf(fact.valueText);
  if (at < 0 || fact.valueText === text) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark>{fact.valueText}</mark>
      {text.slice(at + fact.valueText.length)}
    </>
  );
}

function Fact({ fact, measure }: { fact: LeggiFact; measure: string }) {
  return (
    <li className={styles.fact} id={anchor(measure, fact.id)}>
      <div className={styles.factHead}>
        <span className={styles.kind}>{KIND_LABEL[fact.kind]}</span>
        <span className={styles.period}>{fact.period}</span>
      </div>
      <p className={styles.factLabel}>{fact.label}</p>
      {fact.value !== null ? (
        <p className={styles.value}>{amount(fact.value, fact.unit)}</p>
      ) : fact.valueText !== fact.quote && fact.valueText.length <= 40 ? (
        <p className={styles.value}>{fact.valueText}</p>
      ) : null}
      {fact.perimeter ? <p className={styles.perimeter}>Perimetro: {fact.perimeter}</p> : null}
      {fact.quote ? (
        <blockquote className={styles.quote}>
          <p>
            {isTableRow(fact.quote) ? <span className={styles.rowLabel}>Riga della tabella: </span> : null}
            «<Quote fact={fact} />»
          </p>
          <cite>
            <Source fact={fact} />
          </cite>
        </blockquote>
      ) : (
        <p className={styles.quote}>
          Valore letto nella tabella ufficiale: <Source fact={fact} />
        </p>
      )}
      {fact.note ? <p className={styles.note}>{fact.note}</p> : null}
    </li>
  );
}

function Indicator({ ind, facts, measure }: { ind: LeggiIndicator; facts: Map<string, LeggiFact>; measure: string }) {
  const [a, b] = ind.inputs.map((id) => facts.get(id)!);
  const sign = ind.op === "ratio" ? "diviso" : "meno";
  return (
    <li className={styles.indicator}>
      <p className={styles.factLabel}>{ind.label}</p>
      <p className={styles.value}>{amount(ind.value, ind.unit)}</p>
      <p className={styles.formula}>
        Calcolo DVNS: <a href={`#${anchor(measure, a.id)}`}>{a.label}</a> {sign} <a href={`#${anchor(measure, b.id)}`}>{b.label}</a>.
      </p>
      <p className={styles.caveat}>
        <strong>Attenzione:</strong> {ind.caveat}
      </p>
      {ind.note ? <p className={styles.note}>{ind.note}</p> : null}
    </li>
  );
}

/** The chart is drawn in the browser; what it shows and where each bar comes from is rendered here, on the server. */
function ChartBlock({ chart, facts, measure }: { chart: LeggiChart; facts: Map<string, LeggiFact>; measure: string }) {
  const refs = chart.type === "years" ? chart.series.flatMap((s) => s.points.map((p) => p.fact)) : [...chart.bars.map((b) => b.fact), ...(chart.total ? [chart.total.fact] : [])];
  return (
    <div className={styles.chartBlock}>
      <LeggiChartView chart={chart} />
      <p className={styles.caveat}>
        <strong>Attenzione:</strong> {chart.caveat}
      </p>
      {chart.note ? <p className={styles.note}>{chart.note}</p> : null}
      <details className={styles.details}>
        <summary>Da dove viene ogni barra ({refs.length})</summary>
        <ul className={styles.chartSources}>
          {[...new Set(refs)].map((ref) => {
            const f = facts.get(ref)!;
            return (
              <li key={ref}>
                <a href={`#${anchor(measure, ref)}`}>{f.label}</a> ({f.period}): {f.source.owner}
              </li>
            );
          })}
        </ul>
      </details>
    </div>
  );
}

function Measure({ m, index }: { m: LeggiMeasure; index: number }) {
  const facts = new Map(m.facts.map((f) => [f.id, f]));
  const cov = coverage(m);
  const missing = cov.filter((c) => c.status === "non-valutato");
  return (
    <section className={styles.section} id={m.id} aria-labelledby={`${m.id}-title`}>
      <p className={styles.eyebrow}>
        {String(index + 3).padStart(2, "0")} · {m.theme ?? "Misura"}
      </p>
      <h2 id={`${m.id}-title`}>{m.name}</h2>
      <div className={styles.lawBox}>
        <span className={styles.status} data-status={m.law.status}>
          {STATUS_LABEL[m.law.status]}
        </span>
        <span>
          {m.law.normattivaUrl ? (
            <a href={m.law.normattivaUrl} target="_blank" rel="noreferrer">
              {m.law.act}
            </a>
          ) : (
            m.law.act
          )}
          {m.law.conversion ? `, ${m.law.conversion}` : ""}
          {m.law.government ? ` · ${m.law.government}` : ""}
        </span>
        <span className={styles.statusNote}>
          {m.law.statusNote} (verificato al {date(m.law.statusAsOf)})
        </span>
      </div>
      {m.summary ? <p className={styles.prose}>{m.summary}</p> : null}

      <ul className={styles.coverage} aria-label={`Copertura delle fonti per ${m.name}`}>
        {cov.map((c) => (
          <li key={c.id} data-status={c.status}>
            <span>{c.label}</span>
            <strong>{c.status === "presente" ? (c.id === "stato" ? "dichiarato" : `${c.facts} ${c.facts === 1 ? "dato" : "dati"}`) : "non valutato"}</strong>
          </li>
        ))}
      </ul>

      {m.charts.length ? (
        <div className={styles.group}>
          <h3>In un grafico</h3>
          {m.charts.map((c) => (
            <ChartBlock key={c.id} chart={c} facts={facts} measure={m.id} />
          ))}
        </div>
      ) : null}

      {GROUPS.map((g) => {
        const rows = m.facts.filter((f) => g.kinds.includes(f.kind));
        if (!rows.length) return null;
        return (
          <div key={g.title} className={styles.group}>
            <h3>{g.title}</h3>
            <ul className={styles.facts}>
              {rows.slice(0, VISIBLE).map((f) => (
                <Fact key={f.id} fact={f} measure={m.id} />
              ))}
            </ul>
            {rows.length > VISIBLE ? (
              <details className={styles.details}>
                <summary>
                  Altri {rows.length - VISIBLE} dati: {g.title.toLowerCase()}
                </summary>
                <ul className={styles.facts}>
                  {rows.slice(VISIBLE).map((f) => (
                    <Fact key={f.id} fact={f} measure={m.id} />
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        );
      })}

      {m.indicators.length ? (
        <div className={styles.group}>
          <h3>Indicatori calcolati da DVNS</h3>
          <p className={styles.note}>Rapporti e differenze fra cifre ufficiali sopra citate. Non sono giudizi e non si sommano in un voto.</p>
          <ul className={styles.facts}>
            {m.indicators.map((ind) => (
              <Indicator key={ind.id} ind={ind} facts={facts} measure={m.id} />
            ))}
          </ul>
        </div>
      ) : null}

      {m.votes.length ? (
        <div className={styles.group}>
          <h3>Voti finali in Parlamento</h3>
          <div className={styles.tableScroll} tabIndex={0} role="region" aria-label={`Voti su ${m.name}`}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Camera</th>
                  <th scope="col">Data</th>
                  <th scope="col">Atto</th>
                  <th scope="col" className={styles.num}>Favorevoli</th>
                  <th scope="col" className={styles.num}>Contrari</th>
                  <th scope="col" className={styles.num}>Astenuti</th>
                </tr>
              </thead>
              <tbody>
                {m.votes.map((v) => (
                  <tr key={`${v.chamber}-${v.date}-${v.act}`}>
                    <th scope="row">{v.chamber}</th>
                    <td>{date(v.date)}</td>
                    <td>
                      <a href={v.url} target="_blank" rel="noreferrer">
                        {v.act}
                      </a>
                      {v.note ? <small>{v.note}</small> : null}
                    </td>
                    <td className={styles.num}>{v.favour === null ? "n.d." : integer.format(v.favour)}</td>
                    <td className={styles.num}>{v.against === null ? "n.d." : integer.format(v.against)}</td>
                    <td className={styles.num}>{v.abstained === null ? "n.d." : integer.format(v.abstained)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {missing.length || m.gaps.length ? (
        <div className={styles.gaps}>
          <h3>Cosa manca</h3>
          <ul>
            {missing.map((c) => (
              <li key={c.id}>
                {c.label}: nessuna cifra ufficiale verificabile trovata. Non lo trattiamo come zero.
              </li>
            ))}
            {m.gaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {m.rejected.length ? (
        <details className={styles.details}>
          <summary>Fonti e cifre scartate ({m.rejected.length})</summary>
          <ul className={styles.rejected}>
            {m.rejected.map((r) => (
              <li key={`${r.claim}-${r.source}`}>
                <strong>{r.claim}</strong>
                <span>Fonte: {r.source}</span>
                <span>Perché non la usiamo: {r.why}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

function Matrix({ data }: { data: LeggiSnapshot }) {
  return (
    <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Quadro delle misure">
      <table className={`${styles.table} ${styles.matrix}`}>
        <caption>Per ogni misura, quali domande hanno una risposta ufficiale verificabile</caption>
        <thead>
          <tr>
            <th scope="col">Misura</th>
            <th scope="col">Stato</th>
            <th scope="col">Costo previsto</th>
            <th scope="col">Costo osservato</th>
            <th scope="col">Chi guadagna e chi perde</th>
            <th scope="col">Risultati valutati</th>
          </tr>
        </thead>
        <tbody>
          {data.measures.map((m) => {
            const cov = coverage(m);
            return (
              <tr key={m.id}>
                <th scope="row">
                  <a href={`#${m.id}`}>{m.name}</a>
                </th>
                <td>{STATUS_LABEL[m.law.status]}</td>
                {cov
                  .filter((c) => c.id !== "stato")
                  .map((c) => (
                    <td key={c.id} data-status={c.status} className={styles.cell}>
                      {c.status === "presente" ? `Sì, ${c.facts}` : "Non valutato"}
                    </td>
                  ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function LeggiStudy() {
  let data: LeggiSnapshot;
  try {
    data = await loadLeggi();
  } catch (error) {
    if (error instanceof LeggiUnavailableError) return <Unavailable />;
    throw error;
  }

  const facts = data.measures.flatMap((m) => m.facts);
  const sources = new Map<string, { url: string; owner: string; title: string; date: string | null; license: string | null; sha256: string }>();
  for (const m of data.measures) for (const s of m.sources) sources.set(s.sha256, s);
  const rejected = data.measures.reduce((n, m) => n + m.rejected.length, 0);
  const notEvaluated = data.measures.flatMap((m) => coverage(m)).filter((c) => c.status === "non-valutato").length;
  const owners = [...new Set([...sources.values()].map((s) => s.owner))].sort((a, b) => a.localeCompare(b, "it"));

  const intro: ReactNode = (
    <p className={styles.dek}>
      Per {data.measures.length} misure di spesa e di fisco degli ultimi anni mettiamo in fila quello che i documenti ufficiali dicono davvero: quanto lo
      Stato prevedeva di spendere, quanto ha speso, chi ne ha beneficiato e cosa hanno trovato le valutazioni indipendenti. Ogni cifra è accompagnata
      dalla frase esatta del documento da cui viene. Dove una risposta ufficiale non c&apos;è, lo scriviamo.
    </p>
  );

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/studi">Studi</Link> <span aria-hidden="true">/</span> <span>Leggi alla prova</span>
      </nav>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Leggi e conti pubblici · fonti verificate al {date(data.observedAt)}</p>
        <h1>{title}</h1>
        {intro}
        <dl className={styles.stats}>
          <div>
            <dt>Misure analizzate</dt>
            <dd>{data.measures.length}</dd>
            <span>con norma e stato verificati</span>
          </div>
          <div>
            <dt>Cifre ufficiali citate</dt>
            <dd>{integer.format(facts.length)}</dd>
            <span>ognuna con la frase del documento</span>
          </div>
          <div>
            <dt>Documenti bloccati</dt>
            <dd>{integer.format(sources.size)}</dd>
            <span>da {owners.length} istituzioni, con impronta SHA-256</span>
          </div>
          <div>
            <dt>Domande senza risposta ufficiale</dt>
            <dd>{integer.format(notEvaluated)}</dd>
            <span>segnalate come «non valutato», mai come zero</span>
          </div>
        </dl>
      </header>

      <nav className={styles.toc} aria-label="Indice delle misure">
        <p className={styles.eyebrow}>Indice</p>
        <ol>
          <li>
            <a href="#metodo">Come leggere questa pagina</a>
          </li>
          <li>
            <a href="#quadro">Il quadro: cosa sappiamo e cosa no</a>
          </li>
          {data.measures.map((m) => (
            <li key={m.id}>
              <a href={`#${m.id}`}>{m.name}</a>
            </li>
          ))}
          <li>
            <a href="#fonti">Fonti e fact-checking</a>
          </li>
        </ol>
      </nav>

      <section className={styles.section} id="metodo" aria-labelledby="metodo-title">
        <p className={styles.eyebrow}>01 · Metodo</p>
        <h2 id="metodo-title">Niente voti, solo cifre con la loro fonte</h2>
        <div className={styles.prose}>
          <p>
            Per ogni misura rispondiamo a cinque domande: quanto doveva costare secondo la relazione tecnica o i documenti di finanza pubblica, quanto è
            costata secondo i dati di consuntivo o gli enti che la gestiscono, chi ne ha beneficiato e chi ne ha sostenuto il costo, cosa dicono le
            valutazioni d&apos;impatto e in che stato è oggi la norma.
          </p>
          <p>
            Non diamo un punteggio sintetico. Un punteggio dovrebbe pesare cose che non si possono pesare insieme, come il costo per lo Stato e la
            riduzione della povertà, e nasconderebbe le scelte di chi lo costruisce. Quando calcoliamo un indicatore, per esempio il costo per
            beneficiario o lo scarto fra previsto e osservato, mostriamo le due cifre di partenza e un&apos;avvertenza sui loro perimetri.
          </p>
          <p>
            I grafici non aggiungono numeri: ogni barra è una cifra già citata nella pagina, con il link alla sua frase. In grigio le
            previsioni, in blu i dati osservati; un anno senza dato resta vuoto, non diventa zero. Quando le componenti di una stima sono mostrate
            come parti di un totale, il controllo verifica che sommino a quel totale.
          </p>
          <p>
            Un valore zero, un valore mancante e una domanda «non valutata» sono tre cose diverse e restano distinte. Le misure non sono confrontabili
            fra loro in modo diretto: hanno durate, platee e obiettivi diversi.
          </p>
          <p>
            Per i voti riportiamo solo i numeri delle votazioni finali alla Camera, presi dai dati aperti della Camera: descrivono come è passata una
            legge, non giudicano chi l&apos;ha votata. I voti del Senato non sono inclusi perché il sito del Senato non ne consente lo scaricamento
            automatico verificabile.
          </p>
          <p>
            Usiamo solo documenti di istituzioni pubbliche: Gazzetta Ufficiale e Normattiva, Camera e Senato, Ufficio parlamentare di bilancio,
            Ragioneria generale e Dipartimento delle Finanze, INPS, ENEA, Istat, Banca d&apos;Italia, Corte dei conti. Ogni documento è scaricato,
            bloccato con impronta SHA-256 e ricontrollato a ogni aggiornamento: se una frase citata non è più nel documento, la pagina non si
            aggiorna. Cifre di giornali, partiti o centri studi privati sono elencate fra le fonti scartate.
          </p>
        </div>
      </section>

      <section className={styles.section} id="quadro" aria-labelledby="quadro-title">
        <p className={styles.eyebrow}>02 · Quadro</p>
        <h2 id="quadro-title">Cosa sappiamo e cosa no</h2>
        <p className={styles.prose}>
          Il numero indica quante cifre ufficiali verificate rispondono a ciascuna domanda. «Non valutato» vuol dire che non abbiamo trovato un dato
          pubblico verificabile, non che l&apos;effetto sia nullo.
        </p>
        <Matrix data={data} />
      </section>

      {data.measures.map((m, i) => (
        <Measure key={m.id} m={m} index={i} />
      ))}

      <section className={styles.section} id="fonti" aria-labelledby="fonti-title">
        <p className={styles.eyebrow}>{String(data.measures.length + 3).padStart(2, "0")} · Fonti</p>
        <h2 id="fonti-title">Fonti e fact-checking</h2>
        <p className={styles.prose}>
          {sources.size} documenti di {owners.length} istituzioni. Durante la ricerca abbiamo scartato {rejected} cifre o fonti: sono elencate sotto
          ciascuna misura con il motivo.
        </p>
        <details className={styles.details}>
          <summary>Elenco completo dei documenti ({sources.size})</summary>
          <ol className={styles.sources}>
            {[...sources.values()]
              .sort((a, b) => a.owner.localeCompare(b.owner, "it") || a.title.localeCompare(b.title, "it"))
              .map((s) => (
                <li key={s.sha256}>
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.owner}, {s.title}
                  </a>
                  {s.date ? `, ${date(s.date)}` : ""}
                  {s.license ? `. Licenza: ${s.license}` : ""}
                  <small>SHA-256 {s.sha256.slice(0, 12)}…</small>
                </li>
              ))}
          </ol>
        </details>
        <p className={styles.note}>
          Versione dati {data.version}. Le misure sono quelle proposte nell&apos;issue pubblica{" "}
          <a href="https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/945" target="_blank" rel="noreferrer">
            945
          </a>
          ; altre si aggiungono con lo stesso metodo.
        </p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
