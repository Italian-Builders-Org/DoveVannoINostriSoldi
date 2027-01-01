import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import dossier from "@/components/dossier/dossier.module.css";
import { euro, importo, miliardi, numero, pct, uno } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { BarreCifre, ColonneCifre, SceltaAnno } from "@/components/grafici-cifre";
import { exactEuro, siopePeriod } from "@/lib/format";
import { readableName } from "@/lib/readable-case";
import { availableSiopeReceiptsYears, getSiopeMunicipalReceiptsSnapshot, querySiopeMunicipalReceipts } from "@/lib/siope-receipts";
import { receiptsPageFilters, receiptsPageHref, receiptsPeriodLabel } from "./receipts-view";
import { nomeVoce } from "./voci";
import styles from "./entrate.module.css";

export const metadata = publicPageMetadata({
  path: "/entrate",
  title: "Incassi comunali",
  description: "Quanto incassano i Comuni italiani: totale nazionale, voci, mesi, Regioni e ricerca per Comune, dal 2024 al 2026. Il periodo più recente può essere parziale.",
  alternates: { canonical: "/entrate" },
});

const cents = (euros: number) => Math.round(euros * 100);
const RICERCA = "#comuni-incassi";

export default async function ReceiptsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  let result: ReturnType<typeof querySiopeMunicipalReceipts>;
  try {
    result = querySiopeMunicipalReceipts(receiptsPageFilters(params));
  } catch (error) {
    return (
      <main className="shell page">
        <div className="page-intro"><h1>Quanto incassano i Comuni</h1></div>
        <section className="notice" role="alert" aria-labelledby="receipts-error-title">
          <h2 id="receipts-error-title">Impossibile mostrare questa selezione</h2>
          <p>{error instanceof Error ? error.message : "Controlla anno, Regione e nome del Comune."}</p>
          <p><Link href="/entrate">Torna ai filtri degli incassi comunali</Link></p>
        </section>
      </main>
    );
  }
  const { national: data, period, filters, selection, pagination } = result;
  const parziale = period.completeness === "partial";
  const totale = cents(data.totalCollected);
  const anni = [...availableSiopeReceiptsYears].sort((a, b) => a - b).map((anno) => {
    const s = anno === data.year ? data : getSiopeMunicipalReceiptsSnapshot(anno);
    // A year is over only when its file was built after 31 December.
    const chiuso = s.latestMonth === 12 && new Date(s.generatedAt).getUTCFullYear() > s.year;
    return { anno, valore: cents(s.totalCollected), parziale: anno === data.year ? parziale : !chiuso };
  });
  const alfabetiche = [...data.regions].sort((left, right) => left.region.localeCompare(right.region, "it-IT"));
  const regioni = [...data.regions].sort((left, right) => (right.perCapita ?? -1) - (left.perCapita ?? -1));
  const voci = [...data.titles].sort((left, right) => right.value - left.value);
  const conteTerzi = data.titles.find((title) => title.code === "9");
  const currentPage = pagination.offset / pagination.limit + 1;
  const totalPages = Math.max(1, Math.ceil(pagination.total / pagination.limit));
  const pageHref = (page: number) => receiptsPageHref({ year: data.year, ...filters, page });
  const filtrata = Boolean(filters.region || filters.query || filters.code);

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Quanto incassano i Comuni</h1>
        <p>
          Il denaro entrato nelle casse dei Comuni italiani{" "}
          {siopePeriod(period.year, period.endMonth, parziale)}
          {parziale ? "" : " Anno completo."}
        </p>
      </header>
      <SceltaAnno anni={availableSiopeReceiptsYears} scelto={data.year} parziale={anni.find((a) => a.parziale)?.anno} href={(anno) => receiptsPageHref({ year: anno, ...filters })} />
      <dl className="stat-strip">
        <div><dt>Totale {data.year}{parziale ? ", parziale" : ""}</dt><dd>{importo(totale)}</dd><span className="stat-note">{exactEuro(data.totalCollected)}</span></div>
        <div><dt>Per abitante</dt><dd>{data.nationalPerCapita === null ? "Non disponibile" : exactEuro(data.nationalPerCapita)}</dd><span className="stat-note">media dei Comuni con popolazione nota</span></div>
        <div><dt>Voce più grande</dt><dd>{pct(voci[0].value, data.totalCollected)}</dd><span className="stat-note">{nomeVoce(voci[0].code, voci[0].label)}</span></div>
        <div><dt>Comuni con incassi</dt><dd>{numero(data.coverage.withMovements)}</dd><span className="stat-note">su {numero(data.coverage.activeSiopeMunicipalities)}</span></div>
      </dl>
      <Indice voci={[["voci", "Da dove arrivano"], ["tempo", "Mesi e anni"], ["regioni", "Regioni"], ["comuni-incassi", "Cerca il Comune"], ["metodo", "Fonti"]]} />

      <Sezione id="voci" titolo="Da dove arrivano i soldi">
        <ul className={dossier.barre}>
          {voci.map((title) => (
            <li key={title.code} data-voce={title.code}><span>{nomeVoce(title.code, title.label)}</span><strong>{importo(cents(title.value))}</strong><i><b style={{ width: `${Math.max(0, (100 * title.value) / voci[0].value)}%` }} /></i><small>{pct(title.value, data.totalCollected)} del totale</small></li>
          ))}
        </ul>
        {conteTerzi && (
          <p className={dossier.nota}>
            Le somme incassate per conto di altri, come le ritenute sugli stipendi, passano dalle casse del Comune e ne escono subito dopo. Anche gli anticipi della banca e i prestiti vanno restituiti.
          </p>
        )}
        <details className="data-details">
          <summary>Importi esatti e nomi ufficiali</summary>
          <div className="table-scroll" role="region" aria-label="Incassi nazionali per voce" tabIndex={0}>
            <table className="table">
              <caption>{receiptsPeriodLabel(period)}</caption>
              <thead><tr><th scope="col">Voce nei bilanci comunali</th><th scope="col" className="num">Incassato</th></tr></thead>
              <tbody>{voci.map((title) => <tr key={title.code}><th scope="row">{title.label}</th><td className="num">{exactEuro(title.value)}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="tempo" titolo="Mese per mese e anno per anno">
        <h3>Incassi di ogni mese del {data.year}</h3>
        <ColonneCifre etichetta={`Incassi mensili dei Comuni nel ${data.year}, miliardi di euro`} punti={data.monthly.map((m) => ({ id: m.month, sotto: m.label.slice(0, 3).toLocaleLowerCase("it-IT"), valore: Math.max(0, m.flow), cifra: uno(m.flow / 1e9), parziale: parziale && m.month === period.endMonth }))} />
        <p className={dossier.nota}>Miliardi di euro.{parziale ? ` * Il mese di ${data.latestMonthLabel.toLocaleLowerCase("it-IT")} è ancora parziale.` : ""}</p>
        <h3>I totali degli ultimi anni</h3>
        <ColonneCifre etichetta="Incassi annuali dei Comuni" punti={anni.map((a) => ({ id: a.anno, sotto: String(a.anno), valore: a.valore, cifra: miliardi(a.valore).replace(" miliardi", ""), parziale: a.parziale, scelta: a.anno === data.year }))} />
        <p className={dossier.nota}>
          Miliardi di euro, senza correzione per l&apos;aumento dei prezzi.
          {anni.some((a) => a.parziale) ? ` * Anno parziale, da non confrontare con gli anni interi.` : ""}
        </p>
        <details className="data-details">
          <summary>Tutti i mesi del {data.year}</summary>
          <div className="table-scroll" role="region" aria-label="Incassi nazionali mensili" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Mese</th><th scope="col" className="num">Incassi del mese</th><th scope="col" className="num">Da gennaio</th></tr></thead>
              <tbody>{data.monthly.map((month) => <tr key={month.month}><th scope="row">{month.label}{parziale && month.month === period.endMonth ? " (parziale)" : ""}</th><td className="num">{exactEuro(month.flow)}</td><td className="num">{exactEuro(month.cumulative)}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="regioni" titolo="Quanto incassano i Comuni per abitante">
        <p>Somma degli incassi dei Comuni di ogni Regione, divisa per gli abitanti. Scegli una Regione per vedere i suoi Comuni.</p>
        <BarreCifre etichetta={`Incassi dei Comuni per abitante e per Regione, ${data.year}`} righe={regioni.map((row) => ({ id: row.region, nome: row.region.split("/")[0], href: `${receiptsPageHref({ year: data.year, region: row.region })}${RICERCA}`, valore: row.perCapita ?? 0, cifra: row.perCapita === null ? "n.d." : `${numero(row.perCapita)} €`, nota: importo(cents(row.value)) }))} />
        <p className={dossier.nota}>
          Il secondo importo è il totale della Regione. In alcune autonomie speciali i Comuni svolgono compiti e ricevono fondi diversi dagli altri.
          {data.coverage.withoutRegion > 0 && ` ${numero(data.coverage.withoutRegion)} Comuni senza Regione nell'anagrafica, con ${importo(cents(data.coverage.receiptsWithoutRegion))} di incassi, sono solo nel totale nazionale.`}
        </p>
        <details className="data-details">
          <summary>Importi esatti per Regione</summary>
          <div className="table-scroll" role="region" aria-label="Incassi comunali per Regione" tabIndex={0}>
            <table className="table">
              <caption>{receiptsPeriodLabel(period)}</caption>
              <thead><tr><th scope="col">Regione</th><th scope="col" className="num">Incassato</th><th scope="col" className="num">Per abitante</th></tr></thead>
              <tbody>{alfabetiche.map((row) => <tr key={row.region}><th scope="row">{row.region}</th><td className="num">{exactEuro(row.value)}</td><td className="num">{row.perCapita === null ? "Non disponibile" : exactEuro(row.perCapita)}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="comuni-incassi" titolo={`Cerca il tuo Comune, ${data.year}`}>
        <form action={`/entrate${RICERCA}`} method="get" className={styles.filters}>
          <input type="hidden" name="anno" value={data.year} />
          <label htmlFor="receipts-region">Regione
            <select id="receipts-region" name="regione" defaultValue={filters.region ?? ""} key={filters.region ?? ""}>
              <option value="">Tutte le Regioni</option>
              {alfabetiche.map((row) => <option key={row.region} value={row.region}>{row.region}</option>)}
            </select>
          </label>
          <label htmlFor="receipts-name">Nome del Comune
            <input id="receipts-name" name="q" type="search" maxLength={120} defaultValue={filters.query ?? ""} key={filters.query ?? ""} placeholder="Es. Bologna" />
          </label>
          {filters.code ? <input type="hidden" name="codice" value={filters.code} /> : null}
          <button className="btn btn-primary" type="submit">Mostra incassi</button>
        </form>
        <p>
          {filters.region ?? "Tutte le Regioni"}{filters.query ? `, nome che contiene “${filters.query}”` : ""}{filters.code ? `, codice ${filters.code}` : ""}:{" "}
          {numero(selection.municipalities)} {selection.municipalities === 1 ? "Comune" : "Comuni"}, {numero(selection.withMovements)} con incassi.
          {" "}Totale della selezione{parziale ? `, ${data.year} parziale` : ""}: <strong>{selection.totalCents === null ? "nessun incasso registrato" : euro(selection.totalCents)}</strong>.
          {filtrata && <>{" "}<Link href={`${receiptsPageHref({ year: data.year })}${RICERCA}`}>Azzera i filtri</Link></>}
        </p>
        {result.municipalities.length ? (
          <div className="table-scroll" role="region" aria-label="Incassi dei singoli Comuni" tabIndex={0}>
            <table role="table" className={`table table-stack ${styles.comuni}`}>
              <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Comune</th><th role="columnheader" scope="col">Regione</th><th role="columnheader" scope="col" className="num">Incassato</th><th role="columnheader" scope="col" className="num">Per abitante</th><th role="columnheader" scope="col" className="num">Per km²</th></tr></thead>
              <tbody role="rowgroup">{result.municipalities.map((row) => <tr role="row" key={row.taxCode}>
                <th role="rowheader" scope="row">{row.codiceIpa ? <Link href={`/enti/${encodeURIComponent(row.codiceIpa)}#dati-incassi`} prefetch={false}>{readableName(row.name)}</Link> : readableName(row.name)}{" "}({row.province})</th>
                <td role="cell">{row.region ?? "Non disponibile"}</td>
                <td role="cell" className="num"><span className="cell-label" aria-hidden="true">Incassato</span>{row.totalCents === null ? "Nessun incasso registrato" : euro(row.totalCents)}</td>
                <td role="cell" className="num"><span className="cell-label" aria-hidden="true">Per abitante</span>{row.perCapitaCents === null ? "Non disponibile" : euro(row.perCapitaCents)}</td>
                <td role="cell" className="num"><span className="cell-label" aria-hidden="true">Per km²</span>{row.perSquareKmCents === null ? "Non disponibile" : euro(row.perSquareKmCents)}</td>
              </tr>)}</tbody>
            </table>
          </div>
        ) : <p>{pagination.total === 0 ? "Nessun Comune corrisponde ai filtri scelti." : "Questa pagina non contiene Comuni."} <Link href={pageHref(1)}>Torna alla prima pagina della selezione</Link> oppure <Link href={receiptsPageHref({ year: data.year })}>azzera i filtri</Link>.</p>}
        <nav className={styles.pagination} aria-label="Pagine degli incassi comunali">
          {/* Native navigation reapplies the anchor when only query parameters change. */}
          {currentPage > 1 ? <a href={`${pageHref(currentPage - 1)}${RICERCA}`} rel="prev">← Pagina precedente</a> : <span />}
          <span>Pagina {numero(currentPage)} di {numero(totalPages)}</span>
          {pagination.offset + pagination.returned < pagination.total ? <a className="link-arrow" href={`${pageHref(currentPage + 1)}${RICERCA}`} rel="next">Pagina successiva</a> : <span />}
        </nav>
        <p className={dossier.nota}>“Nessun incasso registrato” vuol dire che la fonte non riporta movimenti per quel Comune. L&apos;importo per km² usa la superficie misurata dall&apos;ISTAT.</p>
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          Gli importi contano i soldi arrivati in cassa nel periodo, anche se dovuti per anni precedenti. Le tasse accertate e non ancora pagate restano fuori.
          Nel totale ci sono anche trasferimenti da altri enti pubblici, prestiti e somme di passaggio: per questo non misura quanto i cittadini versano al Comune.
        </p>
        {parziale && <p>I dati del {data.year} vanno da gennaio a {data.latestMonthLabel.toLocaleLowerCase("it-IT")} e possono ancora aumentare.</p>}
        <p>
          Il valore per abitante usa i {numero(data.populationCovered)} residenti ISTAT al {data.methodology.populationReference} di {numero(data.coverage.withPopulation)} Comuni.
          Le uscite sono nella pagina sui <Link href={`/spese?anno=${data.year}`} prefetch={false}>pagamenti dei Comuni</Link>.
        </p>
        <Fonti
          aggiornato={data.source.acquisitionDate}
          fonti={[
            { id: "movimenti", nome: "Incassi dei Comuni", ente: data.source.siopeOwner, url: data.source.siopeMovementsUrl, periodo: receiptsPeriodLabel(period) },
            { id: "anagrafica", nome: "Anagrafica degli enti", ente: data.source.siopeOwner, url: data.source.siopeRegistryUrl, periodo: "enti attivi" },
            { id: "popolazione", nome: "Popolazione residente", ente: "ISTAT", url: "https://situas.istat.it/web/#/territorio", periodo: data.methodology.populationReference },
            { id: "ipa", nome: "Indice delle pubbliche amministrazioni", ente: "Agenzia per l'Italia digitale", url: data.source.ipaUrl, periodo: "Regione di ogni Comune" },
          ]}
        />
      </Sezione>
    </main>
  );
}
