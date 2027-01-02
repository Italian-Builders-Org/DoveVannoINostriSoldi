import Link from "next/link";
import { compactEuroFromCents } from "@/lib/format";
import { aslCentralSummary, type SsnCentraliSnapshot } from "@/lib/siope-ssn-centrali";
import { getSiopeNonMunicipalPeriodStatus, getSiopeNonMunicipalTypeLabel, selectSiopeNonMunicipalYear, type SiopeNonMunicipalEntity } from "@/lib/siope-nonmunicipal";
import styles from "./scheda.module.css";

const MONTH_NAME_FMT = new Intl.DateTimeFormat("it-IT", { month: "long", timeZone: "UTC" });
const LONG_DATE_FMT = new Intl.DateTimeFormat("it-IT", { dateStyle: "long", timeZone: "UTC" });

function monthLabel(months: readonly number[]): string {
  if (months.length === 0) return "Nessun mese osservato";
  return months.map((month) => MONTH_NAME_FMT.format(new Date(Date.UTC(2024, month - 1, 1)))).join(", ");
}

function acquisitionLabel(value: string): string {
  return LONG_DATE_FMT.format(new Date(value));
}

/** Payments made for the ASL by the regional centre (Lazio) or by a regional pool not split by ASL (Campania). */
function CentralPayments({ central, entity, year, ownCents }: { central: SsnCentraliSnapshot; entity: SiopeNonMunicipalEntity; year: number; ownCents: number | null }) {
  const summary = aslCentralSummary(central, entity.codiceIpa, year, ownCents);
  if (!summary) return null;
  const source = central.sources[`uscite${year}`];
  return <div className={styles.centralPayments} data-central-payments>
    <h3>Pagamenti della centrale regionale</h3>
    {summary.attributedCents !== null ? <>
      <p className={styles.readingGuide}>Una parte dei fornitori di questa ASL è pagata dalla centrale pagamenti della Regione, registrata in SIOPE come ente a sé ({summary.payer}). Quei pagamenti non compaiono nel totale qui sopra.</p>
      <dl className={`${styles.paymentSummary} ${styles.centralSummary}`}>
        {summary.knownTotalCents !== null ? <div className={styles.paymentTotal} data-known-total><dt>Totale noto</dt><dd>{compactEuroFromCents(summary.knownTotalCents)}</dd><small>Pagamenti dell&apos;ASL più quelli della centrale</small></div> : null}
        <div data-central-amount><dt>Pagato dalla centrale per conto dell&apos;ASL</dt><dd>{compactEuroFromCents(summary.attributedCents)}</dd><small>Mesi osservati: {monthLabel(summary.attributedMonths)}</small></div>
      </dl>
      {summary.knownTotalCents === null ? <p className={styles.readingGuide}>Anno in corso: le due rilevazioni SIOPE hanno date diverse, quindi non le sommiamo.</p> : null}
    </> : null}
    {summary.pooled.map((pool) => <p className="notice" key={pool.name} data-central-pooled>{pool.note} Nel {year} la gestione unica{pool.region ? ` della Regione ${pool.region}` : ""} ha pagato {compactEuroFromCents(pool.amountCents ?? 0)} per tutte le aziende interessate: non si può attribuire a questa ASL e non è compresa nei totali della scheda.</p>)}
    <p className={styles.sourceLine}>Fonte: {source ? <a className="link-external" href={source.url} target="_blank" rel="noreferrer">SIOPE {year}</a> : `SIOPE ${year}`}, enti di tipo «gestione pagamenti SSN». Rilevazione del {LONG_DATE_FMT.format(new Date(`${source?.lastModified ?? central.observedAt}T00:00:00Z`))}.</p>
  </div>;
}

export function NonMunicipalEconomics({ entity, year, central = null }: { entity: SiopeNonMunicipalEntity; year: string | string[] | undefined; central?: SsnCentraliSnapshot | null }) {
  const { selected, invalidYear } = selectSiopeNonMunicipalYear(entity, year);
  const label = getSiopeNonMunicipalTypeLabel(entity);
  const period = getSiopeNonMunicipalPeriodStatus(selected);
  const isAsl = entity.entityType === "ASL";
  const categoryTable = <div className="table-scroll" role="region" aria-label={isAsl ? "Voci dei pagamenti SIOPE SAN" : "Categorie dei pagamenti SIOPE"} tabIndex={0}><table className="table"><thead><tr><th scope="col">{isAsl ? "Voce SIOPE SAN" : "Categoria"}</th><th scope="col" className="num">Importo</th></tr></thead><tbody>{selected.titles.map((item) => <tr key={item.code}><th scope="row">{isAsl ? `${item.code} · ` : ""}{item.label}</th><td className="num">{compactEuroFromCents(item.amountCents)}</td></tr>)}</tbody></table></div>;
  return <section className={`panel ${styles.economicSection}`} aria-labelledby="siope-nonmunicipal-title" id="pagamenti-siope">
    <div className={styles.sectionHeading}><div><span className={styles.sectionKicker}>SIOPE · pagamenti di cassa</span><h2 className={styles.sectionTitle} id="siope-nonmunicipal-title">Pagamenti {isAsl ? "dell’" : "della "}{label.toLocaleLowerCase("it-IT")}</h2></div></div>
    <p className={styles.readingGuide}>Pagamenti di cassa dell&apos;amministrazione, non spesa consolidata nel territorio. La sede legale non indica il destinatario del pagamento.</p>
    {isAsl ? <p className={styles.readingGuide}>Sono pagamenti dell’azienda sanitaria locale, distinti dai costi del <Link href="/spese/sanita">Conto Economico SSN</Link>. Le due misure non si sommano. Il dettaglio segue i codici del comparto sanitario SAN.</p> : null}
    <form action="" method="get" className={styles.yearPicker}>
      <label htmlFor="siope-anno">Anno</label><select id="siope-anno" name="siopeAnno" defaultValue={String(selected.year)}>{entity.years.map((item) => <option key={item.year} value={item.year}>{item.year}</option>)}</select><button className="btn" type="submit">Aggiorna</button>
    </form>
    {invalidYear ? <p className="notice">Anno SIOPE non disponibile per questa scheda; mostriamo {selected.year}.</p> : null}
    {selected.status === "available" ? <div className={styles.periodMeta}>
      <span className={period.status === "partial-revisionable" ? styles.partialStatus : styles.completeStatus}>
        {period.status === "partial-revisionable" ? "Periodo parziale e revisionabile" : "Annualità completa e revisionabile"}
      </span>
      {period.latestObservedMonthMayBeIncomplete ? <p>Il mese più recente osservato può essere ancora incompleto.</p> : <p>I dati pubblicati possono essere rettificati dalla fonte.</p>}
    </div> : null}
    {selected.status === "outside_period" ? <p className="notice">Fuori dal periodo di validità dell&apos;ente.</p> : selected.status === "no_movements" ? <p className="notice">Nessun movimento osservato nel periodo; totale n.d., non 0.</p> : <>
      <dl className={`${styles.paymentSummary} ${styles.singlePaymentSummary}`}><div className={styles.paymentTotal}><dt>Totale pagato nel periodo</dt><dd>{compactEuroFromCents(selected.amountCents ?? 0)}</dd><small>Mesi osservati: {monthLabel(selected.monthsObserved)}</small></div></dl>
      <div className={styles.monthlySection}>
        <h3>Importi mensili osservati</h3>
        <div className="table-scroll" role="region" aria-label={`Importi mensili dei pagamenti SIOPE ${selected.year}`} tabIndex={0}><table className="table"><caption>Solo mesi presenti nella fonte; un mese assente non è uno zero.</caption><thead><tr><th scope="col">Mese</th><th scope="col" className="num">Importo</th></tr></thead><tbody>{selected.monthly.map((point) => <tr key={point.month}><th scope="row">{monthLabel([point.month])}</th><td className="num">{compactEuroFromCents(point.amountCents)}</td></tr>)}</tbody></table></div>
      </div>
      {isAsl ? <details className="chart-data"><summary>Consulta tutte le {selected.titles.length} voci SIOPE SAN</summary>{categoryTable}</details> : categoryTable}
    </>}
    {isAsl ? null : <p><Link href={`/debito/enti-territoriali?ente=${entity.codiceIpa}`} prefetch={false}>Interessi e prestiti rimborsati da questo ente</Link></p>}
    {isAsl && central ? <CentralPayments central={central} entity={entity} year={selected.year} ownCents={selected.status === "available" ? selected.amountCents : null} /> : null}
    <p className={styles.sourceLine}>Fonte: <a className="link-external" href={selected.provenance.siopeMovementsUrl} target="_blank" rel="noreferrer">SIOPE {selected.year}</a>. Acquisizione: <time dateTime={selected.provenance.acquisitionDate}>{acquisitionLabel(selected.provenance.acquisitionDate)}</time>. Codici SIOPE inclusi: {entity.includedCodes.join(", ")}.</p>
  </section>;
}
