import type { Metadata } from "next";

import {
  BLOCK_LABEL,
  BLOCKS,
  CATEGORY_LABEL,
  CATEGORY_MEANING,
  V2_CATEGORY_LABEL,
  V2_OUTCOME_LABEL,
  V2_OUTCOME_MEANING,
  V2_OUTCOMES,
  atDate,
  buildPublishedGroups,
  buildPublishedTypeRows,
  italianDate,
  type Block,
  type DueAnalisi,
  type Esempio,
  type Finding,
  type V2Segnalazione,
  v2OutcomeTable,
} from "@/lib/dvns-law";
import { DvnsLawUnavailableError, loadDvnsLaw, type DvnsLawData } from "@/lib/dvns-law-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "./dvns-law.module.css";
import { integer, one, PATH, Unavailable } from "./shared";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

const title = "DVNS Law";
const description =
  "Rinvii a norme abrogate, date sbagliate e refusi nelle leggi italiane: 4.043 errori trovati in due analisi e verificati su Normattiva.";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const query = await searchParams;
  const filtered = Object.values(query).some((v) => v !== undefined && v !== "");
  return {
    title,
    description,
    alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
    openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
    ...(filtered ? { robots: { index: false, follow: true } } : {}),
  };
}

const BLOCK_TONE: Record<Block, string> = {
  statale_vigente: styles.toneState,
  statale_abrogati: styles.toneRepealed,
  regionale: styles.toneRegional,
};

const SECTIONS = [
  { id: "tipi", label: "Tipi di errore" },
  { id: "verifica", label: "La verifica" },
  { id: "esempi", label: "Esempi" },
  { id: "dati", label: "Dati e codice" },
  { id: "newsletter", label: "Il report completo" },
];

function newsletterWhen(iso: string): string {
  const weekday = new Intl.DateTimeFormat("it-IT", { weekday: "long" }).format(new Date(`${iso}T12:00:00Z`));
  const day = italianDate(iso).replace(/ \d{4}$/u, "");
  return `${weekday} ${day}`;
}

function outcomeText(outcome: (typeof V2_OUTCOMES)[number], due: DueAnalisi): string {
  if (outcome === "falso_positivo") {
    const total = due.seconda.perEsito.falso_positivo;
    const conv = due.seconda.falsiPositiviDaLeggeDiConversione;
    return `${integer.format(conv)} su ${integer.format(total)} dipendono da una legge di conversione.`;
  }
  return V2_OUTCOME_MEANING[outcome];
}

function Links({ f }: { f: Finding }) {
  return (
    <ul className={styles.links}>
      {f.links.citing ? (
        <li>
          <a href={f.links.citing} target="_blank" rel="noreferrer">
            Norma che contiene l&apos;errore
          </a>
        </li>
      ) : null}
      {f.links.target ? (
        <li>
          <a href={f.links.target} target="_blank" rel="noreferrer">
            Norma citata
          </a>
        </li>
      ) : null}
      {f.links.repealing ? (
        <li>
          <a href={f.links.repealing} target="_blank" rel="noreferrer">
            Norma che l&apos;ha abrogata
          </a>
        </li>
      ) : null}
    </ul>
  );
}

function where(f: Finding): string {
  return f.where ? `${f.act.label}, ${f.where}` : f.act.label;
}

function ExampleCardPrima({ f, titolo }: { f: Finding; titolo: string }) {
  return (
    <article className={`${styles.example} ${BLOCK_TONE[f.block]}`} id={`esempio-${f.id}`}>
      <p className={styles.exampleKind}>
        {CATEGORY_LABEL[f.category]} · {f.grade === "certo" ? "certo" : "probabile"} · prima analisi
      </p>
      <h3>{titolo}</h3>
      <p className={styles.exampleWhere}>{where(f)}</p>
      {f.quote ? <blockquote className={styles.quote}>{f.quote}</blockquote> : null}
      <dl className={styles.exampleFacts}>
        <dt>Cosa non va</dt>
        <dd>{CATEGORY_MEANING[f.category]}</dd>
        {f.officialNote ? (
          <>
            <dt>Nota ufficiale</dt>
            <dd>{f.officialNote}</dd>
          </>
        ) : null}
      </dl>
      <Links f={f} />
    </article>
  );
}

function ExampleCardSeconda({ row, esempio }: { row: V2Segnalazione; esempio: Extract<Esempio, { analisi: "seconda" }> }) {
  return (
    <article className={`${styles.example} ${styles.toneV2}`} id={`esempio-${row.id}`}>
      <p className={styles.exampleKind}>
        {V2_CATEGORY_LABEL[row.categoria]} · seconda analisi
      </p>
      <h3>{esempio.titolo}</h3>
      <p className={styles.exampleWhere}>{esempio.dove}</p>
      {row.citazione ? <blockquote className={styles.quote}>{row.citazione}</blockquote> : null}
      <dl className={styles.exampleFacts}>
        <dt>Cosa non va</dt>
        <dd>{esempio.cosaNonVa}</dd>
      </dl>
      <ul className={styles.links}>
        <li>
          <a href={row.link} target="_blank" rel="noreferrer">
            Norma che contiene l&apos;errore
          </a>
        </li>
        {esempio.linkExtra ? (
          <li>
            <a href={esempio.linkExtra.url} target="_blank" rel="noreferrer">
              {esempio.linkExtra.etichetta}
            </a>
          </li>
        ) : null}
      </ul>
    </article>
  );
}

function DotMatrix({ data }: { data: DvnsLawData }) {
  const groups = buildPublishedGroups(data.view, data.secondAnalysis);
  const v2ByCategory = new Map<string, V2Segnalazione[]>();
  for (const row of data.v2Segnalazioni) {
    const list = v2ByCategory.get(row.categoria) ?? [];
    list.push(row);
    v2ByCategory.set(row.categoria, list);
  }

  const v1GroupCategories: Record<string, string[]> = {
    rinvii: ["rinvio_a_norma_abrogata", "rinvio_a_disposizione_inesistente", "rinvio_che_si_rompera_il_2027"],
    date: ["data_impossibile", "termine_scaduto_alla_pubblicazione"],
    atti: [],
    testo: ["parola_ripetuta"],
    numerazione: ["numerazione_doppia"],
  };
  const v2GroupCategories: Record<string, string[]> = {
    rinvii: ["rinvio_a_norma_abrogata", "rinvio_a_disposizione_inesistente"],
    date: ["data_atto_citato_errata"],
    atti: ["atto_citato_inesistente"],
    testo: ["parola_ripetuta"],
    numerazione: [],
  };

  return (
    <figure className={styles.matrix} aria-labelledby="matrice-t">
      <figcaption>
        <strong id="matrice-t">Ogni quadrato è un errore pubblicato</strong>
        <span>Il colore dice da dove viene la norma e quale analisi ha trovato l&apos;errore</span>
      </figcaption>
      <div className={styles.matrixGroups}>
        {groups.map((g) => {
          const v1Cats = v1GroupCategories[g.key] ?? [];
          const v2Cats = v2GroupCategories[g.key] ?? [];
          const v1Rows = data.findings.filter((f) => v1Cats.includes(f.category));
          const v2Rows = v2Cats.flatMap((c) => v2ByCategory.get(c) ?? []);
          return (
            <div key={g.key} className={styles.matrixGroup}>
              <p>
                <b>{g.label}</b> {integer.format(g.total)} <small>{g.hint}</small>
              </p>
              <div className={styles.dots} aria-hidden="true">
                {BLOCKS.flatMap((b) => v1Rows.filter((f) => f.block === b)).map((f) => (
                  <i key={f.id} className={BLOCK_TONE[f.block]} />
                ))}
                {v2Rows.map((f) => (
                  <i key={f.id} className={styles.toneV2} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <ul className={styles.legend}>
        {BLOCKS.map((b) => (
          <li key={b} className={BLOCK_TONE[b]}>
            <span className={styles.swatch} aria-hidden="true" />
            {BLOCK_LABEL[b]}
          </li>
        ))}
        <li className={styles.toneV2}>
          <span className={styles.swatch} aria-hidden="true" />
          Stato, seconda analisi
        </li>
        <li className={styles.toneGrey}>
          <span className={styles.swatch} aria-hidden="true" />
          Esiti non confermati (solo nella seconda analisi)
        </li>
      </ul>
    </figure>
  );
}

function PublishedTypesChart({ data }: { data: DvnsLawData }) {
  const rows = buildPublishedTypeRows(data.view, data.secondAnalysis);
  const max = Math.max(...rows.map((r) => r.total));
  return (
    <figure className={styles.chart} aria-labelledby="tipi-t">
      <figcaption>
        <strong id="tipi-t">Errori pubblicati per tipo</strong>
        <span>Il colore dice da dove viene la norma e quale analisi ha trovato l&apos;errore</span>
      </figcaption>
      <ol className={styles.kinds}>
        {rows.map((row) => (
          <li key={row.key}>
            <span className={styles.kindLabel}>
              {row.label}
              <small>{row.meaning}</small>
            </span>
            <span className={styles.kindPlot}>
              <span className={styles.stack} style={{ width: `${Math.max((row.total / max) * 82, row.total ? 0.8 : 0)}%` }}>
                {BLOCKS.filter((b) => row.v1ByBlock[b] > 0).map((b) => (
                  <span
                    key={b}
                    className={`${styles.segment} ${BLOCK_TONE[b]}`}
                    style={{ flexGrow: row.v1ByBlock[b] }}
                    title={`${BLOCK_LABEL[b]}: ${integer.format(row.v1ByBlock[b])}`}
                  />
                ))}
                {row.v2Confirmed > 0 ? (
                  <span className={`${styles.segment} ${styles.toneV2}`} style={{ flexGrow: row.v2Confirmed }} title={`Seconda analisi: ${integer.format(row.v2Confirmed)}`} />
                ) : null}
              </span>
              <b>{integer.format(row.total)}</b>
            </span>
          </li>
        ))}
      </ol>
      <details className={styles.tableView}>
        <summary>Tabella</summary>
        <div className={styles.tableScroll} role="region" aria-label="Errori per tipo e provenienza" tabIndex={0}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Tipo</th>
                {BLOCKS.map((b) => (
                  <th key={b} scope="col" className={styles.num}>
                    {BLOCK_LABEL[b]}
                  </th>
                ))}
                <th scope="col" className={styles.num}>
                  Seconda analisi
                </th>
                <th scope="col" className={styles.num}>
                  Totale
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <th scope="row">{row.label}</th>
                  {BLOCKS.map((b) => (
                    <td key={b} className={styles.num}>
                      {integer.format(row.v1ByBlock[b])}
                    </td>
                  ))}
                  <td className={styles.num}>{integer.format(row.v2Confirmed)}</td>
                  <td className={styles.num}>
                    <b>{integer.format(row.total)}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

function VerificationChart({ data }: { data: DvnsLawData }) {
  const { dueAnalisi, secondAnalysis } = data;
  const max = dueAnalisi.seconda.segnalazioni;
  const table = v2OutcomeTable(secondAnalysis);
  const totalByEsito = dueAnalisi.seconda.perEsito;

  return (
    <>
      <ol className={styles.kinds}>
        {V2_OUTCOMES.map((outcome) => {
          const n = totalByEsito[outcome];
          return (
            <li key={outcome}>
              <span className={styles.kindLabel}>
                {V2_OUTCOME_LABEL[outcome]}
                <small>{outcomeText(outcome, dueAnalisi)}</small>
              </span>
              <span className={styles.kindPlot}>
                <span className={styles.stack} style={{ width: `${Math.max((n / max) * 82, n ? 0.8 : 0)}%` }}>
                  <span
                    className={`${styles.segment} ${outcome === "confermato" ? styles.toneV2 : styles.toneGrey}`}
                    style={{ flexGrow: n }}
                  />
                </span>
                <b>{integer.format(n)}</b>
              </span>
            </li>
          );
        })}
      </ol>
      <details className={styles.tableView}>
        <summary>Tabella tipo per esito</summary>
        <div className={styles.tableScroll} role="region" aria-label="Segnalazioni per tipo ed esito" tabIndex={0}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Tipo</th>
                {V2_OUTCOMES.map((o) => (
                  <th key={o} scope="col" className={styles.num}>
                    {V2_OUTCOME_LABEL[o]}
                  </th>
                ))}
                <th scope="col" className={styles.num}>
                  Totale
                </th>
              </tr>
            </thead>
            <tbody>
              {table.map((row) => (
                <tr key={row.categoria}>
                  <th scope="row">{row.label}</th>
                  {V2_OUTCOMES.map((o) => (
                    <td key={o} className={styles.num}>
                      {integer.format(row.byEsito[o])}
                    </td>
                  ))}
                  <td className={styles.num}>
                    <b>{integer.format(row.total)}</b>
                  </td>
                </tr>
              ))}
              <tr>
                <th scope="row">Totale</th>
                {V2_OUTCOMES.map((o) => (
                  <td key={o} className={styles.num}>
                    <b>{integer.format(totalByEsito[o])}</b>
                  </td>
                ))}
                <td className={styles.num}>
                  <b>{integer.format(dueAnalisi.seconda.segnalazioni)}</b>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

export default async function DvnsLawPage({ searchParams }: { searchParams: SearchParams }) {
  await searchParams;
  let data: DvnsLawData;
  try {
    data = await loadDvnsLaw();
  } catch (error) {
    if (error instanceof DvnsLawUnavailableError) return <Unavailable title={title} />;
    throw error;
  }
  const { dueAnalisi, esempi, findings } = data;
  const byId = new Map(findings.map((f) => [f.id, f]));
  const v2ById = new Map(data.v2Segnalazioni.map((r) => [r.id, r]));
  const atRef = atDate(dueAnalisi.dataRiferimento);
  const mediana = dueAnalisi.rinviiStataliVigenti.medianaAnni;

  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Esperimento</p>
        <h1>{title}</h1>
        <p className={styles.dek}>Rinvii a norme abrogate, date sbagliate e refusi nelle leggi italiane. Li abbiamo contati.</p>
        <p className={styles.meta}>Dati aggiornati {atRef}</p>
        <aside className={styles.experiment} aria-label="Avviso">
          <p>
            <strong>Esperimento.</strong> Gli errori «certi» sono confermati sul testo ufficiale. Quelli «probabili» vanno ancora verificati. I
            dati sono su{" "}
            <a href={dueAnalisi.dati.repository} target="_blank" rel="noreferrer">
              GitHub
            </a>
            .
          </p>
        </aside>
      </header>

      <div className={styles.layout}>
        <nav className={`page-index ${styles.toc}`} aria-labelledby="page-index-title">
          <h2 id="page-index-title">In questa pagina</h2>
          <ul>
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`}>{s.label}</a>
              </li>
            ))}
          </ul>
        </nav>

        <div className={styles.body}>
          <section className={styles.intro} aria-label="Introduzione">
            <p>
              Una legge spesso rimanda a un&apos;altra. Se la norma citata viene abrogata e nessuno aggiorna il rinvio, il comma continua a
              richiamare una disposizione che non c&apos;è più, e resta così anche nel testo in vigore.
            </p>
            <p>
              La prima volta abbiamo controllato {integer.format(dueAnalisi.prima.attiAnalizzati)} leggi e decreti dello Stato, dal 1861, e delle
              Regioni, e pubblicato {integer.format(dueAnalisi.prima.pubblicati)} errori, quasi tutti rinvii a norme abrogate. Poi siamo tornati
              sulle leggi dello Stato, tutti i {integer.format(dueAnalisi.seconda.commiAnalizzati)} commi, cercando anche le leggi citate con la
              data o il numero sbagliati. Per una parte della lettura abbiamo usato modelli di intelligenza artificiale.
            </p>
            <p>
              Ne sono uscite {integer.format(dueAnalisi.seconda.segnalazioni)} segnalazioni. Le abbiamo aperte una per una su Normattiva, sul
              testo in vigore {atRef}: {integer.format(dueAnalisi.seconda.confermati)} sono errori, e nessuno era già tra i{" "}
              {integer.format(dueAnalisi.prima.pubblicati)}. In tutto fanno {integer.format(dueAnalisi.totalePubblicati)}, ognuno con la frase
              esatta e il link alla fonte ufficiale.
            </p>
          </section>

          <dl className={styles.stats}>
            <div>
              <dt>Errori pubblicati</dt>
              <dd>{integer.format(dueAnalisi.totalePubblicati)}</dd>
              <span>dalle due analisi</span>
            </div>
            <div>
              <dt>Prima analisi</dt>
              <dd>{integer.format(dueAnalisi.prima.pubblicati)}</dd>
              <span>
                {integer.format(dueAnalisi.prima.certi)} certi, {integer.format(dueAnalisi.prima.probabili)} probabili
              </span>
            </div>
            <div>
              <dt>Seconda analisi</dt>
              <dd>{integer.format(dueAnalisi.seconda.confermati)}</dd>
              <span>su {integer.format(dueAnalisi.seconda.segnalazioni)} segnalazioni controllate</span>
            </div>
            <div>
              <dt>Da quanto è rotto un rinvio</dt>
              <dd>{one.format(mediana)} anni</dd>
              <span>valore mediano, leggi dello Stato in vigore</span>
            </div>
          </dl>

          <DotMatrix data={data} />

          <section id="tipi" className={styles.section}>
            <p className={styles.eyebrow}>Tipi di errore</p>
            <h2>Quasi quattro su cinque sono rinvii a norme che non esistono più</h2>
            <p className={styles.prose}>
              Nella seconda analisi sono comparse molte date sbagliate:{" "}
              {integer.format(data.secondAnalysis.byCategoriaConfermato.data_atto_citato_errata)} leggi citate con un giorno o un mese che non è
              il loro.
            </p>
            <PublishedTypesChart data={data} />
          </section>

          <section id="verifica" className={styles.section}>
            <p className={styles.eyebrow}>La verifica</p>
            <h2>
              Delle {integer.format(dueAnalisi.seconda.segnalazioni)} segnalazioni, {integer.format(dueAnalisi.seconda.confermati)} erano errori
            </h2>
            <p className={styles.prose}>
              Abbiamo aperto su Normattiva l&apos;articolo di ogni segnalazione della seconda analisi, nel testo in vigore {atRef}, e contato solo i
              casi in cui l&apos;errore c&apos;è ancora. In {integer.format(dueAnalisi.seconda.perEsito.condizionato)} il
              rinvio è salvato da una clausola della legge che ha abrogato la norma citata. In{" "}
              {integer.format(dueAnalisi.seconda.perEsito.non_piu_nel_vigente)} il comma è stato riscritto nel frattempo.
            </p>
            <VerificationChart data={data} />
          </section>

          <section id="esempi" className={styles.section}>
            <p className={styles.eyebrow}>Esempi</p>
            <h2>Sette esempi</h2>
            <p className={styles.prose}>La frase è copiata dalla fonte ufficiale. I link aprono la norma.</p>
            <div className={styles.examples}>
              {esempi.map((esempio) => {
                if (esempio.analisi === "prima") {
                  const f = byId.get(esempio.id);
                  if (!f) return null;
                  return <ExampleCardPrima key={esempio.id} f={f} titolo={esempio.titolo} />;
                }
                const row = v2ById.get(esempio.id);
                if (!row) return null;
                return <ExampleCardSeconda key={esempio.id} row={row} esempio={esempio} />;
              })}
            </div>
          </section>

          <section id="dati" className={styles.section}>
            <p className={styles.eyebrow}>Dati e codice</p>
            <h2>Scarica i dati</h2>
            <p className={styles.prose}>
              L&apos;elenco della prima analisi è in{" "}
              <a href={dueAnalisi.dati.prima} target="_blank" rel="noreferrer">
                risultati/errori.csv
              </a>
              . Le {integer.format(dueAnalisi.seconda.segnalazioni)} segnalazioni della seconda sono in{" "}
              <a href={dueAnalisi.dati.seconda} target="_blank" rel="noreferrer">
                audit_3034_completo.tsv
              </a>
              , con l&apos;esito della verifica e il link alla pagina di Normattiva che abbiamo controllato. Licenza {dueAnalisi.dati.licenza}.
            </p>
            <p>
              <a href={dueAnalisi.dati.repository} className="btn btn-secondary" target="_blank" rel="noreferrer">
                Vai al repository
              </a>
            </p>
          </section>

          <section id="newsletter" className={styles.section}>
            <StudyNewsletterCta
              title="Il report completo arriva venerdì con la newsletter"
              text={`Esce in PDF con il numero ${integer.format(dueAnalisi.newsletter.numero)}, ${newsletterWhen(dueAnalisi.newsletter.uscita)}, e racconta tutto il lavoro dall'inizio, compresi i casi che non siamo riusciti a chiudere.`}
            />
          </section>
        </div>
      </div>
    </main>
  );
}