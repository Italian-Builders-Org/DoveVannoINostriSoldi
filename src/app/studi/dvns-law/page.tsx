import type { Metadata } from "next";
import Link from "next/link";

import {
  applyFilters,
  BLOCK_LABEL,
  BLOCKS,
  CATEGORIES,
  CATEGORY_GROUPS,
  CATEGORY_LABEL,
  CATEGORY_MEANING,
  GRADES,
  errorCount,
  hasActiveFilters,
  percentArticle,
  quoteRepeatsReference,
  atDate,
  italianDate,
  parseFilters,
  type Block,
  type Filters,
  type Finding,
} from "@/lib/dvns-law";
import { DvnsLawUnavailableError, loadDvnsLaw, type DvnsLawData } from "@/lib/dvns-law-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "./dvns-law.module.css";
import { CHECK_LABEL, hundred, integer, one, PATH, pct, REPORT_PATH, Unavailable } from "./shared";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

const title = "DVNS Law";
const description =
  "Errori logici nel diritto italiano trovati con metodi formali: rinvii a norme abrogate, date impossibili, refusi e numerazioni doppie nelle leggi dello Stato e delle Regioni. Ogni errore con la frase esatta e i link alla fonte ufficiale.";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// Findings change only when the study is re-run: one bounded read per instance, filters in memory.
export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const query = await searchParams;
  // Filtered and paginated views are the same page: keep them out of the index.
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

/** Editorial choice of examples, one per kind of error; the text and links come from the data. */
const EXAMPLES: { id: string; heading: string }[] = [
  { id: "E00405", heading: "Un rinvio rotto da quasi settant'anni" },
  { id: "E00907", heading: "Un rinvio che si romperà il 1° gennaio 2027" },
  { id: "E00420", heading: "Un comma che non c'è" },
  { id: "D006", heading: "Il 31 febbraio" },
  { id: "E00773", heading: "Un termine scaduto prima della pubblicazione" },
  { id: "E00767", heading: "Due articoli 298-bis" },
  { id: "E00803", heading: "Una una pianta speciale" },
];


const TEXT_KIND_LABEL: Record<NonNullable<Finding["textKind"]>, string> = {
  consolidato: "testo aggiornato",
  originale: "solo testo originale",
  non_noto: "tipo di testo non indicato",
};

const SECTIONS = [
  { id: "tipi", label: "Tipi di errore" },
  { id: "esempi", label: "Esempi" },
  { id: "quando", label: "Da quanto sono rotti" },
  { id: "dove", label: "Regioni" },
  { id: "semplificare", label: "Cosa semplificare" },
  { id: "peso", label: "Peso burocratico" },
  { id: "elenco", label: "Tutti gli errori" },
];


function Links({ f }: { f: Finding }) {
  return (
    <ul className={styles.links}>
      {f.links.citing ? (
        <li>
          <a href={f.links.citing} target="_blank" rel="noreferrer">Norma che contiene l&apos;errore</a>
        </li>
      ) : null}
      {f.links.target ? (
        <li>
          <a href={f.links.target} target="_blank" rel="noreferrer">Norma citata</a>
        </li>
      ) : null}
      {f.links.repealing ? (
        <li>
          <a href={f.links.repealing} target="_blank" rel="noreferrer">Norma che l&apos;ha abrogata</a>
        </li>
      ) : null}
    </ul>
  );
}

function where(f: Finding): string {
  return f.where ? `${f.act.label}, ${f.where}` : f.act.label;
}

function brokenSentence(f: Finding, referenceDate: string): string | null {
  if (!f.brokenOn) return null;
  if (f.category === "rinvio_che_si_rompera_il_2027") return `Si romperà il ${italianDate(f.brokenOn)}.`;
  if (f.category === "termine_scaduto_alla_pubblicazione") return `Termine: ${italianDate(f.brokenOn)}.`;
  if (f.category === "numerazione_doppia") return `Numero duplicato dal ${italianDate(f.brokenOn)}.`;
  if (f.block === "statale_abrogati" && f.citingRepealedOn) {
    return `Rotto dal ${italianDate(f.brokenOn)} fino all'abrogazione della norma che lo conteneva, il ${italianDate(f.citingRepealedOn)}.`;
  }
  return `Rotto dal ${italianDate(f.brokenOn)}, ancora in vigore ${atDate(referenceDate)}.`;
}

function ExampleCard({ f, heading, referenceDate }: { f: Finding; heading: string; referenceDate: string }) {
  const broken = brokenSentence(f, referenceDate);
  return (
    <article className={`${styles.example} ${BLOCK_TONE[f.block]}`} id={`esempio-${f.id}`}>
      <p className={styles.exampleKind}>
        {CATEGORY_LABEL[f.category]} · {f.grade === "certo" ? "certo" : "probabile"}
      </p>
      <h3>{heading}</h3>
      <p className={styles.exampleWhere}>{where(f)}</p>
      {f.quote ? <blockquote className={styles.quote}>{f.quote}</blockquote> : null}
      <dl className={styles.exampleFacts}>
        <dt>Cosa non va</dt>
        <dd>
          {CATEGORY_MEANING[f.category]}
        </dd>
        {f.officialNote ? (
          <>
            <dt>Nota ufficiale</dt>
            <dd>{f.officialNote}</dd>
          </>
        ) : null}
        {broken ? (
          <>
            <dt>Quando</dt>
            <dd>{broken}</dd>
          </>
        ) : null}
      </dl>
      <Links f={f} />
    </article>
  );
}

/** One square per finding, grouped by kind of error and coloured by block. */
function DotMatrix({ findings }: { findings: Finding[] }) {
  return (
    <figure className={styles.matrix} aria-labelledby="matrice-t">
      <figcaption>
        <strong id="matrice-t">Ogni quadrato è un errore pubblicato</strong>
        <span>Il colore dice da dove viene la norma</span>
      </figcaption>
      <div className={styles.matrixGroups}>
        {CATEGORY_GROUPS.map((g) => {
          const rows = findings.filter((f) => g.categories.includes(f.category));
          return (
            <div key={g.key} className={styles.matrixGroup}>
              <p>
                <b>{g.label}</b> {integer.format(rows.length)} <small>{g.hint}</small>
              </p>
              <div className={styles.dots} aria-hidden="true">
                {BLOCKS.flatMap((b) => rows.filter((f) => f.block === b)).map((f) => (
                  <i key={f.id} className={BLOCK_TONE[f.block]} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <BlockLegend />
    </figure>
  );
}

function BlockLegend({ counts }: { counts?: Record<Block, number> }) {
  return (
    <ul className={styles.legend}>
      {BLOCKS.map((b) => (
        <li key={b} className={BLOCK_TONE[b]}>
          <span className={styles.swatch} aria-hidden="true" />
          {BLOCK_LABEL[b]}
          {counts ? <b>{integer.format(counts[b])}</b> : null}
        </li>
      ))}
    </ul>
  );
}

/** Horizontal stacked bars: one row per kind of error, segments by block, total written at the end. */
function KindsChart({ data }: { data: DvnsLawData }) {
  const max = Math.max(...data.view.byCategory.map((c) => c.total));
  return (
    <figure className={styles.chart} aria-labelledby="tipi-t">
      <figcaption>
        <strong id="tipi-t">Errori pubblicati per tipo</strong>
        <span>Il colore dice da dove viene la norma</span>
      </figcaption>
      {CATEGORY_GROUPS.map((g) => (
        <div key={g.key} className={styles.kindGroup}>
          <h3>{g.label}</h3>
          <ol className={styles.kinds}>
            {g.categories.map((category) => {
              const c = data.view.byCategory.find((x) => x.category === category)!;
              return (
                <li key={category}>
                  <span className={styles.kindLabel}>
                    {CATEGORY_LABEL[category]}
                    <small>{CATEGORY_MEANING[category]}</small>
                  </span>
                  <span className={styles.kindPlot}>
                    <span className={styles.stack} style={{ width: `${Math.max((c.total / max) * 82, 0.8)}%` }}>
                      {BLOCKS.filter((b) => c.byBlock[b] > 0).map((b) => (
                        <span
                          key={b}
                          className={`${styles.segment} ${BLOCK_TONE[b]}`}
                          style={{ flexGrow: c.byBlock[b] }}
                          title={`${BLOCK_LABEL[b]}: ${integer.format(c.byBlock[b])}`}
                        />
                      ))}
                    </span>
                    <b>{integer.format(c.total)}</b>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      ))}
      <BlockLegend counts={data.view.byBlock} />
      <details className={styles.tableView}>
        <summary>Tabella</summary>
        <div className={styles.tableScroll} role="region" aria-label="Errori per tipo e provenienza" tabIndex={0}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Tipo</th>
                {BLOCKS.map((b) => (
                  <th key={b} scope="col" className={styles.num}>{BLOCK_LABEL[b]}</th>
                ))}
                <th scope="col" className={styles.num}>Totale</th>
              </tr>
            </thead>
            <tbody>
              {data.view.byCategory.map((c) => (
                <tr key={c.category}>
                  <th scope="row">{CATEGORY_LABEL[c.category]}</th>
                  {BLOCKS.map((b) => (
                    <td key={b} className={styles.num}>{integer.format(c.byBlock[b])}</td>
                  ))}
                  <td className={styles.num}><b>{integer.format(c.total)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** Year a reference broke, grouped by decade, stacked by block. */
function YearsChart({ data }: { data: DvnsLawData }) {
  const decades = new Map<number, Record<Block, number>>();
  for (const row of data.view.brokenByYear) {
    const d = Math.floor(row.year / 10) * 10;
    const bucket = decades.get(d) ?? { statale_vigente: 0, statale_abrogati: 0, regionale: 0 };
    for (const b of BLOCKS) bucket[b] += row.byBlock[b];
    decades.set(d, bucket);
  }
  const rows = [...decades.entries()].sort((a, b) => a[0] - b[0]);
  const total = (r: Record<Block, number>) => r.statale_vigente + r.statale_abrogati + r.regionale;
  const max = Math.max(...rows.map(([, r]) => total(r)));
  return (
    <figure className={styles.chart} aria-labelledby="anni-t">
      <figcaption>
        <strong id="anni-t">Quando si sono rotti i rinvii</strong>
        <span>Rinvii a norme abrogate, per decennio in cui la norma citata è stata abrogata</span>
      </figcaption>
      <ol className={styles.cols} style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))` }}>
        {rows.map(([decade, r]) => (
          <li key={decade} title={`Anni ${decade}: ${integer.format(total(r))}`}>
            <span className={styles.colPlot}>
              <b>{integer.format(total(r))}</b>
              <span className={styles.colStack} style={{ height: `${Math.max((total(r) / max) * 100, 1)}%` }}>
                {BLOCKS.filter((b) => r[b] > 0).map((b) => (
                  <span key={b} className={`${styles.colSegment} ${BLOCK_TONE[b]}`} style={{ flexGrow: r[b] }} />
                ))}
              </span>
            </span>
            <span className={styles.colLabel}>{String(decade).slice(2)}</span>
          </li>
        ))}
      </ol>
      <p className={styles.axisNote}>Decenni: 50 = anni 1950, 00 = anni 2000, 20 = anni 2020.</p>
      <BlockLegend />
    </figure>
  );
}

function FilterForm({ filters, data }: { filters: Filters; data: DvnsLawData }) {
  return (
    // The selects are uncontrolled: the key remounts them when a link (a region in the table)
    // changes the filters without a full reload, so they show the filter actually applied.
    <form key={pageHref(filters, 1)} className={styles.filters} method="get" action={`${PATH}#elenco`}>
      <label>
        Tipo
        <select name="categoria" defaultValue={filters.categoria ?? ""}>
          <option value="">Tutti</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>
          ))}
        </select>
      </label>
      <label>
        Provenienza
        <select name="blocco" defaultValue={filters.blocco ?? ""}>
          <option value="">Tutte</option>
          {BLOCKS.map((b) => (
            <option key={b} value={b}>{BLOCK_LABEL[b]}</option>
          ))}
        </select>
      </label>
      <label>
        Ente
        <select name="ente" defaultValue={filters.ente ?? ""}>
          <option value="">Tutti</option>
          {data.view.entities.map((e) => (
            <option key={e} value={e}>{e}</option>
          ))}
        </select>
      </label>
      <label>
        Grado
        <select name="grado" defaultValue={filters.grado ?? ""}>
          <option value="">Tutti</option>
          {GRADES.map((g) => (
            <option key={g} value={g}>{g === "certo" ? "Certo" : "Probabile"}</option>
          ))}
        </select>
      </label>
      <label>
        Anno della norma
        <select name="anno" defaultValue={filters.anno ? String(filters.anno) : ""}>
          <option value="">Tutti</option>
          {[...data.view.years].reverse().map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      </label>
      <label className={styles.search}>
        Cerca nel testo
        <input type="search" name="q" defaultValue={filters.q ?? ""} maxLength={80} placeholder="es. 152/2006, privacy, E00405" />
      </label>
      <div className={styles.filterActions}>
        <button type="submit" className="btn btn-primary">Filtra</button>
        {hasActiveFilters(filters) ? <Link href={`${PATH}#elenco`}>Togli i filtri</Link> : null}
      </div>
    </form>
  );
}

function pageHref(filters: Filters, page: number): string {
  const params = new URLSearchParams();
  if (filters.categoria) params.set("categoria", filters.categoria);
  if (filters.blocco) params.set("blocco", filters.blocco);
  if (filters.ente) params.set("ente", filters.ente);
  if (filters.grado) params.set("grado", filters.grado);
  if (filters.anno) params.set("anno", String(filters.anno));
  if (filters.q) params.set("q", filters.q);
  if (page > 1) params.set("pagina", String(page));
  const query = params.toString();
  return `${PATH}${query ? `?${query}` : ""}#elenco`;
}

function FindingRow({ f, referenceDate }: { f: Finding; referenceDate: string }) {
  const broken = brokenSentence(f, referenceDate);
  return (
    <li className={`${styles.finding} ${BLOCK_TONE[f.block]}`}>
      <details>
        <summary>
          <span className={styles.findingMeta}>
            <code>{f.id}</code> · {CATEGORY_LABEL[f.category]} · {f.grade}
          </span>
          <span className={styles.findingAct}>{where(f)}</span>
          {f.reference ? <span className={styles.findingRef}>cita: {f.reference}</span> : null}
        </summary>
        <div className={styles.findingBody}>
          {f.act.title ? <p className={styles.findingTitle}>{f.act.title}</p> : null}
          {f.quote && !quoteRepeatsReference(f.quote, f.reference) ? <blockquote className={styles.quote}>{f.quote}</blockquote> : null}
          <dl className={styles.exampleFacts}>
            <dt>Cosa non va</dt>
            <dd>{CATEGORY_MEANING[f.category]}</dd>
            {f.officialNote ? (
              <>
                <dt>Nota ufficiale</dt>
                <dd>{f.officialNote}</dd>
              </>
            ) : null}
            {broken ? (
              <>
                <dt>Quando</dt>
                <dd>{broken}</dd>
              </>
            ) : null}
            <dt>Verifica</dt>
            <dd>
              {CHECK_LABEL[f.check]}
              {f.textKind ? `, ${TEXT_KIND_LABEL[f.textKind]}` : ""}
            </dd>
          </dl>
          <Links f={f} />
        </div>
      </details>
    </li>
  );
}

export default async function DvnsLawPage({ searchParams }: { searchParams: SearchParams }) {
  let data: DvnsLawData;
  try {
    data = await loadDvnsLaw();
  } catch (error) {
    if (error instanceof DvnsLawUnavailableError) return <Unavailable title={title} />;
    throw error;
  }
  const { view, summary, findings } = data;
  const filters = parseFilters(await searchParams, view);
  const list = applyFilters(findings, filters);
  const byId = new Map(findings.map((f) => [f.id, f]));
  const examples = EXAMPLES.flatMap((e) => {
    const f = byId.get(e.id);
    return f ? [{ f, heading: e.heading }] : [];
  });
  const atRef = atDate(view.referenceDate);
  const cov = summary.coverage;
  const est = summary.estimate.inForce;
  const inForce = view.brokenInForce;
  const toFix = summary.simplify.referencesToFix;
  const business = summary.burden.businessReferences;
  const businessMax = Math.max(...business.byArea.map((a) => a.state + a.regional));

  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Esperimento</p>
        <h1>{title}</h1>
        <p className={styles.dek}>Il diritto italiano ha i link rotti. Li abbiamo cercati con metodi formali.</p>
        <p className={styles.meta}>Dati aggiornati {atRef}</p>
        <aside className={styles.experiment} aria-label="Avviso">
          <p>
            <strong>Esperimento.</strong> Gli errori «certi» sono confermati sul testo ufficiale. Quelli «probabili» vanno ancora verificati.{" "}
            <Link href={REPORT_PATH}>Come abbiamo lavorato</Link>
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
            <li>
              <Link href={REPORT_PATH}>Il report completo</Link>
            </li>
          </ul>
        </nav>

        <div className={styles.body}>
          <section className={styles.intro} aria-label="Introduzione">
            <p>
              Una legge spesso rimanda a un&apos;altra. Se la norma citata viene abrogata e nessuno aggiorna il rinvio, il testo punta a
              qualcosa che non esiste più: un link rotto, pubblicato in Gazzetta Ufficiale.
            </p>
            <p>
              Abbiamo controllato {integer.format(cov.analyzedTotal)} leggi e decreti dello Stato, dal 1861, e delle Regioni. Ogni errore
              ha la frase esatta e il link alla fonte ufficiale.
            </p>
          </section>

          <dl className={styles.stats}>
            <div>
              <dt>Errori trovati</dt>
              <dd>{integer.format(view.total)}</dd>
              <span>
                {integer.format(view.byGrade.certo)} certi, {integer.format(view.byGrade.probabile)} probabili
              </span>
            </div>
            <div>
              <dt>Leggi controllate</dt>
              <dd>{pct(cov.analyzedShareAll)}</dd>
              <span>di tutte quelle esistenti</span>
            </div>
            <div className={styles.estimateStat}>
              <dt>Errori in tutto il diritto in vigore <em>stima</em></dt>
              <dd>circa {hundred(est.central)}</dd>
              <span>tra {hundred(est.low)} e {hundred(est.high)}</span>
            </div>
            <div>
              <dt>Da quanto è rotto un rinvio</dt>
              <dd>{one.format(inForce.statale_vigente.median)} anni</dd>
              <span>valore mediano, leggi dello Stato in vigore</span>
            </div>
          </dl>

          <DotMatrix findings={findings} />

          <section id="tipi" className={styles.section}>
            <p className={styles.eyebrow}>Tipi di errore</p>
            <h2>Quasi tutti sono rinvii a norme che non esistono più</h2>
            <KindsChart data={data} />
          </section>

          <section id="esempi" className={styles.section}>
            <p className={styles.eyebrow}>Esempi</p>
            <h2>Sette errori, uno per tipo</h2>
            <p className={styles.prose}>La frase è copiata dalla fonte ufficiale. I link aprono la norma.</p>
            <div className={styles.examples}>
              {examples.map(({ f, heading }) => (
                <ExampleCard key={f.id} f={f} heading={heading} referenceDate={view.referenceDate} />
              ))}
            </div>
          </section>

          <section id="quando" className={styles.section}>
            <p className={styles.eyebrow}>Da quanto sono rotti</p>
            <h2>In mediana, un rinvio resta rotto {one.format(inForce.statale_vigente.median)} anni</h2>
            <p className={styles.prose}>
              {integer.format(inForce.statale_vigente.overTen)} rinvii nelle leggi dello Stato in vigore sono rotti da più di dieci anni.
            </p>
            <YearsChart data={data} />
          </section>

          <section id="dove" className={styles.section}>
            <p className={styles.eyebrow}>Regioni e Province autonome</p>
            <h2>{integer.format(view.byBlock.regionale)} errori nelle leggi regionali</h2>
            <p className={styles.prose}>
              Non è una classifica: i numeri dipendono anche da quanto è leggibile la banca dati di ogni Regione.
            </p>
            <div className={styles.tableScroll} role="region" aria-label="Errori per Regione" tabIndex={0}>
              <table className={styles.table}>
                <caption>Errori per ente</caption>
                <thead>
                  <tr>
                    <th scope="col">Ente</th>
                    <th scope="col" className={styles.num}>Rinvii rotti</th>
                    <th scope="col" className={styles.num}>Refusi</th>
                    <th scope="col" className={styles.num}>Date</th>
                    <th scope="col" className={styles.num}>Totale</th>
                  </tr>
                </thead>
                <tbody>
                  {view.regions.map((r) => (
                    <tr key={r.entity}>
                      <th scope="row">
                        <Link href={pageHref({ categoria: null, blocco: "regionale", grado: null, anno: null, q: null, ente: r.entity, pagina: 1 }, 1)}>
                          {r.entity}
                        </Link>
                      </th>
                      <td className={styles.num}>{integer.format(r.references)}</td>
                      <td className={styles.num}>{integer.format(r.typos)}</td>
                      <td className={styles.num}>{integer.format(r.dates)}</td>
                      <td className={styles.num}><b>{integer.format(r.total)}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section id="semplificare" className={styles.section}>
            <p className={styles.eyebrow}>Cosa si potrebbe semplificare</p>
            <h2>Tre interventi che non cambiano nessuna regola</h2>
            <ol className={styles.proposals}>
              <li>
                <h3>Correggere {integer.format(toFix.state + toFix.regional)} rinvii rotti</h3>
                <p>Molti nascono dalla stessa abrogazione: una sola norma di coordinamento ne chiude decine.</p>
                <ul className={styles.repealers}>
                  {summary.simplify.topRepealingActs.slice(0, 3).map((a) => (
                    <li key={a.note}>
                      <b>{integer.format(a.count)}</b> <span>{a.note.replace(/^\(\(|\)\)$/gu, "")}</span>
                    </li>
                  ))}
                </ul>
              </li>
              <li>
                <h3>
                  Abrogare circa {integer.format(summary.simplify.onlyExpiredTerms.estimated)} articoli esauriti <em className={styles.tag}>stima</em>
                </h3>
                <p>Contengono solo scadenze già passate.</p>
              </li>
              <li>
                <h3>Accorciare le catene di rinvii</h3>
                <p>
                  Per {percentArticle(one.format(summary.burden.chainsTwoSteps.shareOverTen * 100))}
                  {one.format(summary.burden.chainsTwoSteps.shareOverTen * 100)}% degli articoli dello Stato bisogna aprire più di dieci
                  altre leggi.
                </p>
              </li>
            </ol>
          </section>

          <section id="peso" className={styles.section}>
            <p className={styles.eyebrow}>Peso burocratico <em className={styles.tag}>stima indiretta</em></p>
            <h2>
              {integer.format(business.business)} rinvii rotti su {integer.format(business.total)} toccano imprese e lavoro
            </h2>
            <p className={styles.prose}>
              Chi applica la norma deve scoprire da solo cosa ha sostituito il testo citato. Non diamo un costo in euro a questi errori.
            </p>
            <figure className={styles.chart} aria-labelledby="peso-t">
              <figcaption>
                <strong id="peso-t">Rinvii rotti in vigore per materia</strong>
              </figcaption>
              <ol className={styles.kinds}>
                {business.byArea.map((a) => (
                  <li key={a.area}>
                    <span className={styles.kindLabel}>
                      {a.area[0].toUpperCase() + a.area.slice(1)}
                      <small>
                        Stato {integer.format(a.state)} · Regioni {integer.format(a.regional)}
                      </small>
                    </span>
                    <span className={styles.kindPlot}>
                      <span className={styles.stack} style={{ width: `${Math.max(((a.state + a.regional) / businessMax) * 82, 0.8)}%` }}>
                        <span className={`${styles.segment} ${styles.toneState}`} style={{ flexGrow: a.state }} />
                        <span className={`${styles.segment} ${styles.toneRegional}`} style={{ flexGrow: a.regional }} />
                      </span>
                      <b>{integer.format(a.state + a.regional)}</b>
                    </span>
                  </li>
                ))}
              </ol>
              <ul className={styles.legend}>
                <li className={styles.toneState}><span className={styles.swatch} aria-hidden="true" />Stato</li>
                <li className={styles.toneRegional}><span className={styles.swatch} aria-hidden="true" />Regioni e Province autonome</li>
              </ul>
            </figure>
          </section>

          <section id="elenco" className={styles.section}>
            <p className={styles.eyebrow}>Tutti gli errori</p>
            <h2>Cerca un errore</h2>
            <FilterForm filters={filters} data={data} />
            <p className={styles.count} aria-live="polite">
              {list.total === view.total ? errorCount(list.total) : errorCount(list.total, view.total)}
              {list.pages > 1 ? ` · pagina ${list.page} di ${list.pages}` : ""}
            </p>
            {list.rows.length === 0 ? (
              <p className={styles.prose}>Nessun errore con questi filtri.</p>
            ) : (
              <ol className={styles.findings}>
                {list.rows.map((f) => (
                  <FindingRow key={f.id} f={f} referenceDate={view.referenceDate} />
                ))}
              </ol>
            )}
            {list.pages > 1 ? (
              <nav className={styles.pager} aria-label="Pagine dell'elenco">
                {list.page > 1 ? <Link href={pageHref(filters, list.page - 1)} rel="prev">Pagina precedente</Link> : <span />}
                {list.page < list.pages ? <Link href={pageHref(filters, list.page + 1)} rel="next">Pagina successiva</Link> : null}
              </nav>
            ) : null}
          </section>

          <aside className={styles.reportCta} aria-labelledby="report-cta">
            <h2 id="report-cta">Il report completo</h2>
            <p>Come abbiamo trovato gli errori, quanto sono affidabili, come è fatta la stima, cosa manca e da quali fonti vengono i testi.</p>
            <Link href={REPORT_PATH} className="btn btn-secondary">Leggi il report</Link>
          </aside>
        </div>
      </div>
      <StudyNewsletterCta />
    </main>
  );
}
