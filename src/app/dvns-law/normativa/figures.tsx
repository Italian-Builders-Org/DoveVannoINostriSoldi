import { HorizontalScrollRegion } from "@/components/horizontal-scroll-region";

import { integer, one } from "../shared";
import { LAW_NOTES, REPEALER_NOTES, TYPE_NOTES } from "./glossary";
import styles from "./normativa.module.css";
import { constitutionalReforms, formatDate, shortSource, studio, type Example } from "./studio";

const SQUARE = 50;
const PER_ROW = 10;
const COLUMN = PER_ROW + 2;

/** One path per decade: a square every 50 acts, filled from the bottom. */
function squares(count: number, column: number, height: number) {
  let path = "";
  for (let i = 0; i < count; i += 1) {
    path += `M${column * COLUMN + 1 + (i % PER_ROW)} ${height - 1 - Math.floor(i / PER_ROW)}h.8v.8h-.8z`;
  }
  return path;
}

const listed = new Intl.ListFormat("it-IT", { type: "conjunction" });

export function DecadeMosaic({ compact = false }: { compact?: boolean }) {
  const rows = studio.by_decade;
  const height = Math.ceil(Math.max(...rows.map((r) => r.acts)) / SQUARE / PER_ROW);
  const mosaic = (
    <div className={compact ? undefined : styles.mosaic}>
      <svg viewBox={`0 0 ${rows.length * COLUMN} ${height}`} className={styles.mosaicSvg} role="img"
        aria-label="Atti dello Stato per decennio: il massimo è negli anni Venti e Trenta del Novecento, poi il numero scende fino a oggi.">
        {rows.map((r, i) => (
          <path key={r.decade} d={squares(Math.round(r.acts / SQUARE), i, height)}>
            <title>{`Anni ${r.decade}: ${integer.format(r.acts)} atti`}</title>
          </path>
        ))}
      </svg>
      {compact ? null : (
        <ol className={styles.mosaicLabels} style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))` }}>
          {rows.map((r) => (
            <li key={r.decade}><b>{integer.format(r.acts)}</b><span>{r.decade}</span></li>
          ))}
        </ol>
      )}
    </div>
  );
  if (compact) return mosaic;
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>Un quadratino ogni {SQUARE} atti</strong>
        <span id="mosaico-nota">Atti dello Stato pubblicati su Normattiva, per decennio. L&apos;ultimo decennio è ancora in corso.<span className={styles.swipe}> Scorri il grafico di lato.</span></span>
      </figcaption>
      <HorizontalScrollRegion ariaLabel="Atti per decennio" ariaDescribedBy="mosaico-nota" className={styles.scroll}>{mosaic}</HorizontalScrollRegion>
      <p className={styles.note}>{integer.format(studio.without_date)} atti non hanno una data nella fonte e non sono nel grafico.</p>
    </figure>
  );
}

export function TypeBars() {
  const { rows, total } = studio.by_type;
  const all = [...rows, { type: "Tutti gli altri", acts: total - rows.reduce((sum, r) => sum + r.acts, 0) }];
  const max = Math.max(...all.map((r) => r.acts));
  return (
    <figure className={styles.figure}>
      <figcaption><strong>I tipi di atto</strong><span>Quota degli atti per tipo</span></figcaption>
      <ul className={`${styles.bars} ${styles.explained}`}>
        {all.map((r) => (
          <li key={r.type}>
            <span>{r.type}<small>{TYPE_NOTES[r.type]}</small></span>
            <i aria-hidden="true"><i style={{ width: `${(r.acts / max) * 100}%` }} /></i>
            <b>{one.format((r.acts / total) * 100)}%</b>
          </li>
        ))}
      </ul>
      <p className={styles.note}>Il tipo è ricavato dal codice ufficiale di ogni atto.</p>
    </figure>
  );
}

export function RepealedWaffle() {
  const { repealed, lapsed, repealed_later: later, none } = studio.status;
  const share = (acts: number) => Math.round((acts / studio.corpus.acts) * 100);
  const groups = [...Array(share(repealed)).fill(3), ...Array(share(lapsed)).fill(2)];
  return (
    <figure className={styles.figure}>
      <figcaption><strong>{share(repealed)} atti su 100 sono stati abrogati</strong><span>Ogni quadrato vale l&apos;1% dell&apos;archivio</span></figcaption>
      <div className={styles.waffle} aria-hidden="true">
        {Array.from({ length: 100 }, (_, i) => <i key={i} data-level={groups[i] ?? 1} />)}
      </div>
      <dl className={styles.legend}>
        <div>
          <dt><i data-level={3} /> Abrogati <b>{integer.format(repealed)}</b></dt>
          <dd>Eliminati da un atto successivo. Di solito restano validi solo per i fatti avvenuti prima.</dd>
        </div>
        <div>
          <dt><i data-level={2} /> Decreti-legge decaduti <b>{integer.format(lapsed)}</b></dt>
          <dd>Il Parlamento non li ha convertiti in legge in tempo, quindi hanno perso effetto.</dd>
        </div>
        <div>
          <dt><i data-level={1} /> Nessuna abrogazione trovata <b>{integer.format(none)}</b></dt>
          <dd>La fonte non indica un&apos;abrogazione. Alcuni potrebbero comunque non servire più, per esempio perché riguardavano un singolo evento.</dd>
        </div>
      </dl>
      <p className={styles.note}>Per altri {later} atti l&apos;abrogazione è già decisa ma avrà effetto più avanti.</p>
    </figure>
  );
}

const FIRST_YEAR = 1930;
const LAST_YEAR = Number(studio.as_of.slice(0, 4));
const SPAN = LAST_YEAR + 1 - FIRST_YEAR;
const yearOf = (iso: string) => {
  const start = Date.UTC(Number(iso.slice(0, 4)), 0, 1);
  return Number(iso.slice(0, 4)) + (Date.parse(`${iso}T00:00:00Z`) - start) / (366 * 86_400_000);
};
const position = (year: number) => ((year - FIRST_YEAR) / SPAN) * 1000;
const TICKS = [1940, 1960, 1980, 2000, 2020];

export function LawStripes() {
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>Ogni riga verticale è una nuova versione del testo</strong>
        <span id="righe-nota">Dalla pubblicazione al {formatDate(studio.as_of)}. Il numero a destra indica quante volte il testo è cambiato.</span>
      </figcaption>
      <HorizontalScrollRegion ariaLabel="Versioni di undici leggi nel tempo" ariaDescribedBy="righe-nota" className={styles.scroll}>
        <ul className={styles.stripes}>
          {studio.laws.map((law) => {
            const start = position(yearOf(law.since));
            return (
              <li key={law.codice}>
                <span>{law.name}<small>dal {law.since.slice(0, 4)} · {LAW_NOTES[law.codice]}</small></span>
                <svg viewBox="0 0 1000 30" preserveAspectRatio="none" aria-hidden="true">
                  <rect x={start} width={1000 - start} height={30} className={styles.life} />
                  <path className={styles.ticks} d={law.changes.map((date) => `M${position(yearOf(date)).toFixed(1)} 0v30`).join("")} />
                </svg>
                <b>{integer.format(law.changes.length)}</b>
              </li>
            );
          })}
          <li className={styles.stripesAxis} aria-hidden="true">
            <span />
            <span>{TICKS.map((year) => <i key={year} style={{ left: `${position(year) / 10}%` }}>{year}</i>)}</span>
            <b />
          </li>
        </ul>
      </HorizontalScrollRegion>
    </figure>
  );
}

const CODE = studio.laws[0];
const MONTHS = ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"];
const LEVELS = [1, 2, 3];

/** The contribution calendar of GitHub, applied to a law: columns are years, rows are months. */
export function ChangeCalendar() {
  const first = Number(CODE.since.slice(0, 4));
  const years = LAST_YEAR - first + 1;
  const byMonth = new Map<string, number>();
  for (const date of CODE.changes) byMonth.set(date.slice(0, 7), (byMonth.get(date.slice(0, 7)) ?? 0) + 1);
  const cell = (year: number, month: number) => `M${(year - first) * 10} ${month * 10}h8v8h-8z`;
  const levels = LEVELS.map((level) =>
    [...byMonth].filter(([, n]) => Math.min(n, 3) === level).map(([key]) => cell(Number(key.slice(0, 4)), Number(key.slice(5)) - 1)).join(""));
  const empty = Array.from({ length: years * 12 }, (_, i) => cell(first + Math.floor(i / 12), i % 12)).join("");
  const decades = Array.from({ length: Math.ceil(years / 10) }, (_, i) => first + i * 10);
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>Il {CODE.name}, mese per mese</strong>
        <span id="calendario-nota">Una colonna per anno, una riga per mese. {integer.format(CODE.changes.length)} modifiche al testo dal {first} a oggi.<span className={styles.swipe}> Scorri di lato fino a oggi.</span></span>
      </figcaption>
      <HorizontalScrollRegion ariaLabel={`Calendario delle modifiche al ${CODE.name}`} ariaDescribedBy="calendario-nota" className={styles.scroll}>
        <div className={styles.calendar}>
          <ol aria-hidden="true">{MONTHS.map((m, i) => <li key={m}>{i % 3 === 0 ? m : ""}</li>)}</ol>
          <svg viewBox={`0 0 ${years * 10 - 2} 118`} role="img" aria-label={`Le modifiche al ${CODE.name} si concentrano dagli anni Settanta in poi.`}>
            <path d={empty} data-level={0} />
            {levels.map((d, i) => <path key={i} d={d} data-level={i + 1} />)}
          </svg>
          <p aria-hidden="true">{decades.map((y) => <i key={y} style={{ left: `${((y - first) / years) * 100}%` }}>{y}</i>)}</p>
        </div>
      </HorizontalScrollRegion>
      <ul className={styles.levels}>
        <li><i data-level={0} /> Nessuna modifica</li>
        {LEVELS.map((n) => <li key={n}><i data-level={n} /> {n === 3 ? "3 o più" : n}</li>)}
      </ul>
    </figure>
  );
}

export function ConstitutionMap() {
  const changed = new Map(studio.constitution.changed.map((a) => [a.article, a.changes]));
  const reforms = constitutionalReforms();
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>I {studio.constitution.articles} articoli della Costituzione</strong>
        <span>Il colore è più intenso se l&apos;articolo è cambiato più volte dal 1948. Quelli senza colore non sono mai cambiati.</span>
      </figcaption>
      <ol className={styles.articles}>
        {Array.from({ length: studio.constitution.articles }, (_, i) => {
          const changes = changed.get(i + 1) ?? [];
          const text = changes.length
            ? `Articolo ${i + 1}: ${changes.map((c) => c.date.slice(0, 4)).join(", ")}`
            : `Articolo ${i + 1}: mai modificato`;
          return <li key={i} data-level={Math.min(changes.length, 3)} title={text}><span className="sr-only">{text}</span><span aria-hidden="true">{i + 1}</span></li>;
        })}
      </ol>
      <ul className={styles.levels}>
        <li><i data-level="never" /> Mai</li>
        {LEVELS.map((n) => <li key={n}><i data-level={n} /> {n === 1 ? "1 volta" : n === 3 ? "3 o 4 volte" : `${n} volte`}</li>)}
      </ul>
      <details className={styles.details}>
        <summary>Tutte le {reforms.length} date in cui è cambiata</summary>
        <div className="table-scroll" role="region" aria-label="Modifiche alla Costituzione" tabIndex={0}>
          <table className="table">
            <thead><tr><th scope="col">In vigore dal</th><th scope="col">Articoli</th><th scope="col">Per effetto di</th></tr></thead>
            <tbody>
              {reforms.map((r) => (
                <tr key={r.date}><th scope="row">{formatDate(r.date)}</th><td>{r.articles.join(", ")}</td><td>{r.by || "Non indicato nei dati"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** The same history as a commit log: one row per day on which the Constitution changed. */
export function CommitLog({ limit }: { limit: number }) {
  return (
    <figure className={styles.figure}>
      <figcaption><strong>La storia della Costituzione, come su GitHub</strong><span>Le ultime {limit} modifiche al testo</span></figcaption>
      <ol className={styles.log}>
        {constitutionalReforms().slice(0, limit).map((r) => (
          <li key={r.date}>
            <p><strong>{r.articles.length > 1 ? `Modificati gli articoli ${listed.format(r.articles.map(String))}` : `Modificato l'articolo ${r.articles[0]}`}</strong></p>
            <p><span>{r.by}</span> · <time dateTime={r.date}>{formatDate(r.date)}</time></p>
            <Counts added={r.added} deleted={r.deleted} />
          </li>
        ))}
      </ol>
    </figure>
  );
}

function Counts({ added, deleted }: { added: number; deleted: number }) {
  return (
    <span className={styles.counts}>
      <span data-op="ins">+{integer.format(added)}</span> <span data-op="del">−{integer.format(deleted)}</span> <span>parole</span>
    </span>
  );
}

/** Long unchanged passages are cut to the words next to the change. */
function context(text: string, isFirst: boolean) {
  if (!isFirst || text.length <= 260) return text;
  const tail = text.slice(-170);
  return `[…] ${tail.slice(tail.indexOf(" ") + 1)}`;
}

export function DiffCard({ example, title }: { example: Example; title?: string }) {
  return (
    <figure className={styles.diff}>
      <figcaption>
        <strong>{title ?? `Costituzione, articolo ${example.article}`}</strong>
        <span>{shortSource(example.by)} · in vigore dal {formatDate(example.date)}</span>
        <Counts added={example.added} deleted={example.deleted} />
      </figcaption>
      <p>
        {example.diff.map(([op, text], i) =>
          op === "ins" ? <ins key={i}>{text}</ins> : op === "del" ? <del key={i}>{text}</del> : <span key={i}>{context(text, i === 0)}</span>)}
      </p>
    </figure>
  );
}

function ReachBars({ rows }: { rows: readonly { key: string; label: string; note: string; acts: number }[] }) {
  const max = Math.max(...rows.map((r) => r.acts));
  return (
    <ul className={`${styles.bars} ${styles.explained}`}>
      {rows.map((r) => (
        <li key={r.key}><span>{r.label}<small>{r.note}</small></span><i aria-hidden="true"><i style={{ width: `${(r.acts / max) * 100}%` }} /></i><b>{integer.format(r.acts)}</b></li>
      ))}
    </ul>
  );
}

export function BudgetReach() {
  const rows = studio.budget_laws;
  const max = Math.max(...rows.map((r) => r.acts));
  return (
    <figure className={styles.figure}>
      <figcaption>
        <strong>Quanti altri atti ha modificato ogni legge di bilancio</strong>
        <span id="bilancio-nota">Ogni anno questa legge decide entrate e spese dello Stato. Fino al 2010 si chiamava legge finanziaria, dal 2011 al 2016 legge di stabilità.<span className={styles.swipe}> Scorri il grafico di lato.</span></span>
      </figcaption>
      <HorizontalScrollRegion ariaLabel="Atti modificati da ogni legge di bilancio" ariaDescribedBy="bilancio-nota" className={styles.scroll}>
        <ol className={styles.columns}>
          {rows.map((r) => (
            <li key={r.codice}><span><b>{r.acts}</b><i aria-hidden="true" style={{ height: `${(r.acts / max) * 100}%` }} /></span><small>{r.year}</small></li>
          ))}
        </ol>
      </HorizontalScrollRegion>
      <p className={styles.note}>Contiamo gli atti con almeno una modifica al testo in vigore al {formatDate(studio.as_of)}.</p>
    </figure>
  );
}

export function BulkRepeal() {
  return (
    <figure className={styles.figure}>
      <figcaption><strong>I tre provvedimenti che hanno abrogato più atti</strong><span>Numero di atti abrogati</span></figcaption>
      <ReachBars rows={studio.bulk_repealers.map((r) => ({ key: r.codice, label: r.name, note: REPEALER_NOTES[r.codice], acts: r.acts }))} />
      <p className={styles.note}>Sono provvedimenti «taglia-norme»: contengono lunghi elenchi di atti vecchi, abrogati tutti insieme.</p>
    </figure>
  );
}
