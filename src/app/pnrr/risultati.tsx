import Link from "next/link";
import type { selectPnrrProjects } from "@/lib/integrated-public-view";
import type { PnrrFilters } from "@/lib/pnrr-projects-index";
import { pnrrFunding, pnrrLocations } from "@/lib/pnrr-projects-view";
import { integer } from "@/lib/format";
import { readableName, readableTitle } from "@/lib/readable-case";
import styles from "./pnrr.module.css";

type Risultato = Awaited<ReturnType<typeof selectPnrrProjects>>;

export function queryLink(filters: PnrrFilters, cursor?: string | null) {
  const params = new URLSearchParams(filters);
  if (cursor) params.set("cursor", cursor);
  return `/pnrr${params.size ? `?${params}` : ""}`;
}

/** "TRENTINO-ALTO ADIGE/SÜDTIROL" → "Trentino-Alto Adige". */
export const nomeRegione = (name: string) => readableName(name).split("/")[0]!.replace(/-(\p{L})/gu, (_, letter: string) => `-${letter.toUpperCase()}`);

/** One page of registrations, as the source states them. */
export function Risultati({ result, cursor }: Readonly<{ result: Risultato; cursor?: string }>) {
  return (
    <section aria-labelledby="results-title" className={styles.results}>
        <div className={styles.resultHeading}><div><h2 id="results-title">{integer(result.matchedRows)} {result.matchedRows === 1 ? "progetto trovato" : "progetti trovati"}</h2><p>{result.rows.length > 0 ? `Mostrate ${integer(result.pagination.start + 1)} a ${integer(result.pagination.start + result.rows.length)}, in ordine di codice.` : "Nessun progetto corrisponde alla ricerca. Prova a togliere un filtro."}</p></div><a href={`/api/pnrr/progetti?${new URLSearchParams({ ...result.filters, limit: "25", ...(cursor ? { cursor } : {}) })}`}>Dati JSON</a></div>
        {result.matchedRows > 0 && (result.paymentSummary ? <dl className={styles.summary} aria-label="Totali delle registrazioni trovate">
          <div><dt>Assegnati</dt><dd>{pnrrFunding(result.paymentSummary.fundingPnrr)}</dd></div>
          <div><dt>Pagati</dt><dd>{result.paymentSummary.paymentPnrr === null ? "Non presenti nel file dei pagamenti" : pnrrFunding(result.paymentSummary.paymentPnrr)}</dd></div>
          <div><dt>Pagati con ogni fondo</dt><dd>{result.paymentSummary.paymentTotal === null ? "Non presenti nel file dei pagamenti" : pnrrFunding(result.paymentSummary.paymentTotal)}</dd></div>
          <p>{integer(result.paymentSummary.withPaymentRow)} progetti su {integer(result.paymentSummary.registrations)} compaiono nel file dei pagamenti. Per gli altri il dato manca, non è zero.</p>
        </dl> : <p className={styles.summaryNote}>Quando cerchi un luogo non sommiamo gli importi: un progetto che ne tocca più di uno verrebbe contato per intero in ognuno.</p>)}
        <div className={styles.projectList}>{result.rows.map((row, rowIndex) => {
          const cells = row.cells;
          const payment = result.payments[rowIndex];
          const locations = pnrrLocations(cells.Localizzazioni);
          const regions = [...new Set(locations.flatMap((location) => location[1] ?? []))];
          const validCup = /^[A-Z0-9]{15}$/.test(cells.CUP ?? "");
          return <article className={styles.project} key={row.id}>
            <p className={styles.projectMeta}><span>{cells["Descrizione Missione"] || cells.Missione}</span><span>{readableTitle((cells["Stato Avanzamento Progetto"] || "Stato non disponibile").toUpperCase())}</span></p>
            <h3>{cells["Titolo Progetto"] ? readableTitle(cells["Titolo Progetto"]) : "Titolo non disponibile"}</h3>
            <p className={styles.measure}>{cells["Descrizione Submisura"]}</p>
            <dl className={styles.facts}>
              <div><dt>CUP</dt><dd>{validCup ? <Link href={queryLink({ cup: cells.CUP! })}>{cells.CUP}</Link> : "Non indicato dalla fonte"}</dd></div>
              <div><dt>Chi lo realizza</dt><dd>{cells["Soggetto Attuatore"] ? readableName(cells["Soggetto Attuatore"]) : "Non disponibile"}</dd></div>
              <div><dt>Assegnato</dt><dd>{pnrrFunding(cells["Finanziamento PNRR"])}</dd></div>
              <div><dt>Pagato</dt><dd>{payment.paymentPnrr === null ? "Non presente nel file dei pagamenti" : pnrrFunding(payment.paymentPnrr)}</dd></div>
              <div><dt>Dove</dt><dd>{regions.length ? regions.map((name) => nomeRegione(name)).join(" · ") : "Non disponibile"}</dd></div>
            </dl>
            <details className={styles.detail}><summary>Altri dati</summary>
              <dl className={styles.facts}>
                <div><dt>Submisura</dt><dd>{cells["Codice Univoco Submisura"]}</dd></div>
                <div><dt>Codice locale progetto</dt><dd>{cells["Codice Locale Progetto"]}</dd></div>
                <div><dt>Assegnato da ogni fondo</dt><dd>{pnrrFunding(cells["Finanziamento Totale"])}</dd></div>
                <div><dt>Pagato da tutte le fonti</dt><dd>{payment.paymentTotal === null ? "Non presente nel file dei pagamenti" : pnrrFunding(payment.paymentTotal)}</dd></div>
                <div><dt>Codice fiscale di chi lo realizza</dt><dd>{cells["Codice Fiscale Soggetto Attuatore"] === "****************" ? "Oscurato dalla fonte" : cells["Codice Fiscale Soggetto Attuatore"] || "Non disponibile"}</dd></div>
                <div><dt>Ultimo controllo dello Stato</dt><dd>{cells["Esito Ultima Validazione"] || "Non disponibile"}</dd></div>
              </dl>
              <h4>I luoghi indicati ({integer(locations.length)})</h4>
              {locations.length === 0 ? <p>La fonte non indica un luogo per questo progetto.</p> : <ul className={styles.locations}>{locations.map((location, index) => <li key={index}>{location[1] ? nomeRegione(location[1]) : "Regione non disponibile"}{location[3] ? ` · ${readableName(location[3])}` : ""}{location[5] ? ` · ${readableName(location[5])}` : ""} · quota dichiarata {location[6] ? `${location[6]}%` : "non disponibile"}{location[2] !== "000" && location[4] !== "000" ? ` · codice ${location[2]}${location[4]}` : " · ambito sovracomunale/nazionale"}</li>)}</ul>}
              <p>Le quote sono quelle scritte dalla fonte.</p>
            </details>
          </article>;
        })}</div>
        {result.pagination.nextCursor && <nav className={styles.pagination} aria-label="Pagine risultati PNRR"><Link className="link-arrow" href={queryLink(result.filters, result.pagination.nextCursor)}>Progetti successivi</Link></nav>}
      </section>
  );
}
