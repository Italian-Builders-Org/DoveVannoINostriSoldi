import { CatalogFilters } from "@/components/catalog-filters";
import catalog from "@/components/catalog-search.module.css";
import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import { readableTitle } from "@/lib/readable-case";
import { integer, longDate, compactEuro } from "@/lib/format";
import { IntegratedQueryError } from "@/lib/integrated-public-view";
import {
  CONSIP_BANDI_ACQUISITION_DATE,
  CONSIP_INSTRUMENTS,
  getConsipBandiPage,
} from "@/lib/consip-bandi-programma";
import { italyRegionGeometry } from "@/data/generated/italy-regions";
import styles from "./mepa.module.css";

export const metadata = publicPageMetadata({
  path: "/appalti/mepa",
  title: "MePA e bandi Consip",
  description:
    "I bandi Consip per gli acquisti di tutte le amministrazioni: MePA, convenzioni e altri strumenti, con importi e scadenze.",
});

const PLACES = new RegExp(`\\b(${["italia", "roma", "milano", "torino", "napoli", "trento", "trentino", "bolzano", "matera", "potenza", "palermo", "bari", "firenze", "bologna", "genova", "venezia", "cagliari", ...italyRegionGeometry.flatMap(({ name }) => name.split(/[/-]/u)), "emilia romagna", "trentino alto adige", "friuli venezia giulia", "valle d.aosta", "val d.aosta"].join("|")})\\b`, "giu");
/** Lot titles come in capitals: sentence case, with the places back in capitals. */
const testo = (raw: string) => readableTitle(raw).replace(PLACES, (place) => place.replace(/(^|[ '’])(\p{L})/gu, (all) => all.toLocaleUpperCase("it-IT")).replace(/ D(?=['’])/u, " d"));

type Search = Record<string, string | string[] | undefined>;

function param(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function openLabel(status: "aperto" | "scaduto" | "senza-scadenza"): string {
  if (status === "aperto") return "Scadenza non ancora passata";
  if (status === "scaduto") return "Scaduto";
  return "Senza data di scadenza";
}

export default async function MepaPage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const strumento = param(search.strumento);
  const soloAperti = param(search.aperti) === "1";
  let result;
  let queryError: string | null = null;
  try {
    result = await getConsipBandiPage({ q: search.q, cursor: search.cursor, strumento, soloAperti: soloAperti ? "1" : undefined });
  } catch (error) {
    if (error instanceof IntegratedQueryError) {
      queryError = error.message;
      result = await getConsipBandiPage({ strumento, soloAperti: soloAperti ? "1" : undefined });
    } else if (error instanceof Error && error.message.includes("Filtro strumento")) {
      queryError = error.message;
      result = await getConsipBandiPage({ q: search.q, cursor: search.cursor, soloAperti: soloAperti ? "1" : undefined });
    } else {
      throw error;
    }
  }

  const next = new URLSearchParams();
  if (result.query) next.set("q", result.query);
  if (strumento) next.set("strumento", strumento.toLowerCase());
  if (soloAperti) next.set("aperti", "1");
  if (result.pagination.nextCursor) next.set("cursor", result.pagination.nextCursor);

  const filteredTotal = result.matchedRows ?? result.bandi.length;

  const activeFilters = [strumento, soloAperti].filter(Boolean).length;

  return (
    <main className={`shell page ${styles.page}`}>
      <div className="page-intro">
        <h1>MePA e bandi del programma Consip</h1>
        <p>
          I bandi con cui Consip prepara gli acquisti di tutte le amministrazioni: che cosa si compra, fino a quale importo e
          con quale scadenza. Sono i bandi, non gli ordini già fatti.
        </p>
      </div>
      <form key={JSON.stringify(search)} action="/appalti/mepa" method="get" role="search" aria-label="Cerca nei bandi" className={`catalog-search ${catalog.form}`}>
        <label htmlFor="mepa-query">
          Bando, lotto, categoria o identificativo
          <input
            className="input"
            id="mepa-query"
            name="q"
            type="search"
            maxLength={200}
            defaultValue={result.query ?? ""}
            placeholder="Es. MePA oppure autobus"
          />
        </label>
        <CatalogFilters count={activeFilters}>
          <div>
            <label htmlFor="mepa-strumento">Strumento</label>
            <select className="input" id="mepa-strumento" name="strumento" defaultValue={strumento?.toLowerCase() ?? ""}>
              <option value="">Tutti</option>
              {CONSIP_INSTRUMENTS.map((tool) => (
                <option key={tool} value={tool.toLowerCase().replace(" ", "-")}>{tool}</option>
              ))}
            </select>
          </div>
          <label className="checkbox">
            <input type="checkbox" name="aperti" value="1" defaultChecked={soloAperti} />
            Solo con scadenza non ancora passata
          </label>
        </CatalogFilters>
        {(result.query || strumento || soloAperti) ? <Link href="/appalti/mepa">Azzera filtri</Link> : null}
        <button className="btn btn-primary" type="submit">Cerca</button>
      </form>
      {queryError ? <p role="alert" className="notice">{queryError}</p> : null}
      <div className={`stat-strip ${styles.stats}`} aria-label="Perimetro Consip bandi 2026">
        <div>
          <span className="stat-label">Lotti nel file 2026</span>
          <strong className="stat-value">{integer(result.dataset.publicRows)}</strong>
          <span className="stat-note">scaricati il {longDate(CONSIP_BANDI_ACQUISITION_DATE)}</span>
        </div>
        <div>
          <span className="stat-label">Trovati</span>
          <strong className="stat-value">{integer(filteredTotal)}</strong>
          <span className="stat-note">
            {integer(result.bandi.length)} in questa pagina
            {soloAperti ? " · solo con scadenza non ancora passata" : ""}
          </span>
        </div>
      </div>
      <aside className={`notice ${catalog.note}`} aria-labelledby="mepa-limits">
        <details>
          <summary id="mepa-limits">Limiti di lettura</summary>
          <p>
            Il file di Consip non replica la vetrina operativa di acquistinretepa.it in tempo reale. Mancano prezzi d&apos;ordine,
            carrelli e trattative fuori piattaforma. Un lotto <strong>senza data di scadenza</strong> non viene presentata come bando aperto.
          </p>
          <p>
            Gli <Link href="/appalti">ordini storici Consip</Link> misurano acquisti conclusi (MEPA/Convenzioni), non opportunità in corso.
            Per gare sopra soglia UE usa <Link href="/appalti/bandi-aperti">bandi aperti TED</Link>.
          </p>
          <p>
            Quanto ordinano le amministrazioni in licenze software, produttore per produttore:{" "}
            <Link href="/appalti/licenze-software">licenze software della PA</Link>.
          </p>
          <p className={styles.externalLinks}>
            <a href="https://www.acquistinretepa.it/opencms/opencms/vetrina_iniziative.html" rel="noreferrer" target="_blank">
              Vetrina ufficiale MePA
            </a>
            <a href="https://dati.consip.it/dataset/dataset-bandi-e-gare" rel="noreferrer" target="_blank">
              Dataset open data Consip
            </a>
          </p>
        </details>
      </aside>
      <section aria-labelledby="mepa-filters">
        <h2 id="mepa-filters" className="sr-only">Risultati della ricerca</h2>
        <p role="status">
          {filteredTotal === 0
            ? "Nessun bando corrisponde alla ricerca."
            : `${integer(filteredTotal)} ${filteredTotal === 1 ? "lotto" : "lotti"}, ${integer(result.bandi.length)} in questa pagina.`}
        </p>
        <ol className={styles.list} aria-label="Bandi Consip programma">
          {result.bandi.map((row) => (
            <li key={row.rowId} className={styles.item}>
              <div className={styles.itemMeta}>
                <strong>{row.instrument}</strong>
                <span>{openLabel(row.openStatus)}</span>
                {row.deadline ? (
                  <span>Termine <time dateTime={row.deadline}>{longDate(row.deadline)}</time></span>
                ) : null}
                <span>Pubblicato <time dateTime={row.publicationDate}>{longDate(row.publicationDate)}</time></span>
                {row.syntheticId ? <span>Identificativo sintetico</span> : <span>ID {row.lotId}</span>}
              </div>
              <h3>{testo(row.bandTitle)}</h3>
              <p>{testo(row.lotTitle)}</p>
              <dl>
                <div><dt>Categoria</dt><dd>{row.category}</dd></div>
                {row.baseCents !== null ? <div><dt>Base d&apos;asta</dt><dd>{compactEuro(row.baseCents / 100)}</dd></div> : null}
                {row.capCents !== null ? <div><dt>Importo massimo</dt><dd>{compactEuro(row.capCents / 100)}</dd></div> : null}
                <div><dt>Fonte</dt><dd><a href={row.datasetUrl} rel="noreferrer" target="_blank">Consip<span className="sr-only"> (nuova scheda)</span></a></dd></div>
              </dl>
            </li>
          ))}
        </ol>
        <nav className="pagination" aria-label="Scorrimento bandi Consip">
          {result.pagination.nextCursor ? (
            <Link href={`/appalti/mepa?${next.toString()}`}>Altri lotti</Link>
          ) : (
            <span>Fine elenco</span>
          )}
        </nav>
      </section>
    </main>
  );
}
