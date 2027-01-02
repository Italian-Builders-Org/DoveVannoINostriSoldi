import type { Metadata } from "next";
import type { ReactElement } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { integer } from "@/lib/format";
import {
  anacAwardYearOptions,
  filterAnacProcurementByAwardYear,
  parseAnacAwardYearFilter,
  clampEntityProcurementPage,
  countAnacAwardAttributions,
  decodeEntityProcurementRouteCode,
  loadAnacEntityProcurementPage,
  type AnacEntityProcurementPageView,
} from "@/lib/data/anac-entity-procurement-page";
import {
  selectAnacConcentrationAwards,
  type AnacConcentrationDrilldown,
  type AnacConcentrationSelection,
} from "@/lib/data/anac-concentration-drilldown";
import { anacCpvOptions, anacCpvSource, filterAnacProcurementByCpv, loadAnacCpvRecord, normalizeAnacCpv, parseAnacCpvFilter, type AnacCpvRecord } from "@/lib/data/anac-procurement-cpv";
import { getSiopeMunicipalityDetailByIpaCode } from "@/lib/siope-municipality-detail";
import { anacOperatorPageHref } from "@/lib/anac-operator-link";
import { loadAnacEntityNationalRefs } from "@/lib/data/anac-entity-operator-refs";
import { EntityProcurementSection, EntityProcurementSourceDetails, EntityProcurementConcentration } from "../entity-procurement-section";
import { EnteDellAnno, leggiEnte } from "@/components/dvns-appalti/soggetto";
import { normalizzaCig, percorsoContratto } from "@/lib/dvns-appalti/anni";
import { nomeLeggibile } from "@/lib/dvns-appalti/testo";
import { appaltiConfigurati } from "@/lib/dvns-appalti-store";
import styles from "./appalti.module.css";
import { EntityProcurementCoverage } from "../entity-procurement-coverage";

type PageProps = {
  params: Promise<{ codice: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  snapshotCache?: boolean;
};

export const dynamic = "force-dynamic";
export const maxDuration = 15;

const entityRobots = { index: false, follow: false } as const;
const IT_COLLATOR = new Intl.Collator("it");
const DEFAULT_COLLATOR = new Intl.Collator();

type ProcurementView = "summary" | "operators" | "procedures" | "awards" | "operator" | "concentration";
type RankingMetric = "count" | "value";

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function formatDecimalEuro(value: string | null): string {
  if (value === null) return "non disponibile";
  const negative = value.startsWith("-");
  const unsigned = negative ? value.slice(1) : value;
  const [whole, rawFraction = ""] = unsigned.split(".");
  const digits = `${rawFraction}000`.slice(0, 3);
  let cents = Number(digits.slice(0, 2));
  let wholeValue = BigInt(whole || "0");
  if (Number(digits[2] ?? "0") >= 5) cents += 1;
  if (cents >= 100) {
    cents -= 100;
    wholeValue += BigInt(1);
  }
  const grouped = wholeValue.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${negative ? "-" : ""}${grouped},${cents.toString().padStart(2, "0")} €`;
}

function attributionLabel(value: AnacEntityProcurementPageView["awards"][number]["attribution"]): string {
  switch (value) {
    case "single-operator": return "aggiudicatario singolo";
    case "multipart": return "più aggiudicatari · valore non attribuito";
    case "ambiguous": return "identità aggiudicatario ambigua · valore non attribuito";
    case "no-awardee": return "nessun aggiudicatario pubblicato";
  }
}

function amountStatusLabel(value: AnacEntityProcurementPageView["awards"][number]["amountStatus"]): string {
  switch (value) {
    case "positive-exact-cent": return "importo positivo ai centesimi";
    case "positive-subcent": return "importo positivo con frazioni di centesimo";
    case "zero": return "importo zero";
    case "negative": return "importo negativo";
    case "missing": return "importo mancante";
    case "invalid": return "importo non valido";
    case "conflicting": return "importo in conflitto";
  }
}

function awardStatusLabel(award: AnacEntityProcurementPageView["awards"][number]): string {
  const attribution = attributionLabel(award.attribution);
  return award.amountStatus === "conflicting"
    ? `${attribution}; importo in conflitto, escluso dal valore`
    : `${attribution}; ${amountStatusLabel(award.amountStatus)}`;
}

function pageSize(value: string): 25 | 50 {
  return value === "50" ? 50 : 25;
}

function totalRowsForView(
  profile: AnacEntityProcurementPageView,
  selectedView: ProcurementView,
  operatorRef: string | undefined,
  metric: RankingMetric,
): number {
  if (selectedView === "operators") {
    return profile.operators.filter((operator) => metric === "count" || operator.rankByValue !== null).length;
  }
  if (selectedView === "procedures") return profile.procedures.length;
  if (selectedView === "operator") return profile.awards.filter((award) => !operatorRef || award.operatorRefs.includes(operatorRef)).length;
  if (selectedView === "awards") return profile.awards.length;
  return 1;
}

function view(value: string): ProcurementView {
  return value === "operators" || value === "procedures" || value === "awards" || value === "operator" || value === "concentration"
    ? value
    : "summary";
}

function href(codice: string, values: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (key === "operator" && values.view !== "operator") continue;
    if (key === "metric" && values.view !== "operators" && values.view !== "concentration") continue;
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const query = params.toString();
  return "/enti/" + encodeURIComponent(codice) + "/appalti" + (query ? "?" + query : "");
}

function CpvFilter({ codice, record, selected, matched, awardYear }: { codice: string; record: AnacCpvRecord; selected: string; matched: number; awardYear: string }) {
  const { options, unclassified } = anacCpvOptions(record);
  const selectedOption = options.find((option) => option.code === selected);
  return (
    <section className="panel" aria-labelledby="cpv-filter-title">
      <h2 className="panel-title" id="cpv-filter-title">Esplora per categoria CPV</h2>
      <p className={styles.note}>Il CPV descrive l’oggetto dell’acquisto. Il filtro usa il codice dichiarato da ANAC: conteggi, importi, aggiudicatari e indicatori riguardano le stesse procedure. Una categoria comune non rende automaticamente confrontabili enti o mercati.</p>
      <form action={href(codice, {})} method="get" className={styles.cpvForm}>
        <input type="hidden" name="view" value="summary" />
        <input type="hidden" name="awardYear" value={awardYear} />
        <label htmlFor="anac-cpv">Categoria CPV</label>
        <select id="anac-cpv" name="cpv" defaultValue={selected}>
          <option value="">Tutte le categorie ({integer(record.procedures.length)} procedure)</option>
          {options.map((option) => <option key={option.code} value={option.code}>{option.code} · {option.descriptions[0] || "Descrizione non disponibile"} ({integer(option.procedures)})</option>)}
          <option value="unclassified">CPV mancante o non interpretabile ({integer(unclassified)})</option>
          {selected && selected !== "unclassified" && !selectedOption ? <option value={selected}>{selected} · nessuna procedura</option> : null}
        </select>
        <div className={styles.cpvActions}>
          <button type="submit" className="btn btn-primary">Applica filtro</button>
          {selected ? <Link prefetch={false} href={href(codice, { view: "summary", awardYear })} className="btn btn-secondary">Rimuovi filtro</Link> : null}
        </div>
      </form>
      <p id="cpv-scope" className={styles.note}><strong>{selected ? `CPV selezionato: ${selected === "unclassified" ? "mancante o non interpretabile" : selected}` : "Tutte le categorie"}</strong> · {integer(matched)} procedure su {integer(record.procedures.length)} nel profilo dell’ente{awardYear ? ", prima del filtro anno" : ""}.</p>
      {selectedOption && selectedOption.descriptions.length > 1 ? <details className={styles.selection}><summary>Descrizioni ANAC del codice</summary><ul>{selectedOption.descriptions.map((description) => <li key={description}>{description}</li>)}</ul></details> : null}
      <p className={styles.note}>Il confronto usa le otto cifre del codice, con o senza cifra di controllo nella fonte. La verifica del formato non certifica la nomenclatura. Il codice originale è visibile nella vista Procedure.</p>
    </section>
  );
}

function AwardYearFilter({ codice, profile, selected, matched, cpv }: {
  codice: string; profile: AnacEntityProcurementPageView; selected: string; matched: number; cpv: string;
}) {
  const { years, undated } = anacAwardYearOptions(profile);
  return (
    <section className="panel" aria-labelledby="award-year-title">
      <h2 className="panel-title" id="award-year-title">Anno di aggiudicazione</h2>
      <p className={styles.note}>Anno dell’aggiudicazione definitiva, non della pubblicazione del CIG. Solo coorte CIG 2025: copertura variabile tra anni, non l’intero mercato.</p>
      <form action={href(codice, {})} method="get" className={styles.cpvForm}>
        <input type="hidden" name="view" value="summary" />
        <input type="hidden" name="cpv" value={cpv} />
        <label htmlFor="anac-award-year">Periodo delle aggiudicazioni</label>
        <select id="anac-award-year" name="awardYear" defaultValue={selected} aria-describedby="award-year-coverage">
          <option value="">Tutti gli anni ({integer(profile.awards.length)})</option>
          {years.map(({ year, awards }) => <option key={year} value={year}>{year} ({integer(awards)} aggiudicazioni)</option>)}
          <option value="undated">Data non disponibile ({integer(undated)})</option>
          {selected && selected !== "undated" && !years.some(({ year }) => year === selected) ? <option value={selected}>{selected} · nessuna aggiudicazione</option> : null}
        </select>
        <div className={styles.cpvActions}>
          <button type="submit" className="btn btn-primary">Applica periodo</button>
          {selected ? <Link prefetch={false} className="btn btn-secondary" href={href(codice, { cpv, view: "summary" })}>Tutti gli anni</Link> : null}
        </div>
      </form>
      <p id="award-year-coverage" className={styles.note}><strong>{selected === "undated" ? "Data non disponibile" : selected ? `Anno ${selected}` : "Tutti gli anni"}</strong> · {integer(matched)} aggiudicazioni su {integer(profile.awards.length)}{cpv ? " nella categoria CPV selezionata" : " nel profilo"}. Date non disponibili: {integer(undated)} (mancanti, non interpretabili o in conflitto), incluse in «Tutti gli anni».</p>
    </section>
  );
}

/** Il profilo dell'ente copre i CIG del 2025, lo stesso anno predefinito di DVNS Appalti. */
function SchedaLink({ cig }: { cig: string }) {
  if (!appaltiConfigurati() || !normalizzaCig(cig)) return null;
  return <div><Link prefetch={false} href={percorsoContratto(cig)}>Scheda</Link></div>;
}

function scopeLine(): ReactElement {
  return (
    <p className={styles.scopeLine}>
      <strong>CIG pubblicati 2025</strong>
      <span aria-hidden="true">·</span>
      <span>snapshot cross-temporale</span>
      <span aria-hidden="true">·</span>
      <span>non è copertura nazionale corrente</span>
    </p>
  );
}

function Pager({
  codice,
  currentPage,
  total,
  size,
  values,
}: {
  codice: string;
  currentPage: number;
  total: number;
  size: 25 | 50;
  values: Record<string, string | number | undefined>;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages < 2) return null;
  return (
    <nav className={styles.pager} aria-label="Paginazione">
      {currentPage > 1 ? <Link prefetch={false} href={href(codice, { ...values, page: currentPage - 1, pageSize: size })}>← Precedente</Link> : <span aria-disabled="true">← Precedente</span>}
      <span>Pagina {currentPage} di {pages}</span>
      {currentPage < pages ? <Link className="link-arrow" prefetch={false} href={href(codice, { ...values, page: currentPage + 1, pageSize: size })}>Successiva</Link> : <span aria-disabled="true">Successiva →</span>}
    </nav>
  );
}

function Views({ codice, active, operator, metric, cpv, awardYear }: { codice: string; active: ProcurementView; operator?: string; metric: RankingMetric; cpv?: string; awardYear?: string }) {
  const links: Array<[ProcurementView, string]> = [
    ["summary", "Sintesi"],
    ["operators", "Aggiudicatari"],
    ["procedures", "Procedure"],
    ["awards", "Aggiudicazioni"],
  ];
  return (
    <nav className={styles.views} aria-label="Vista dati ANAC">
      {links.map(([key, label]) => (
        <Link prefetch={false} key={key} className={active === key ? styles.activeView : undefined} href={href(codice, { cpv, awardYear, view: key, operator, metric })} aria-current={active === key ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

function RankingMetricToggle({ codice, metric, size, cpv, awardYear }: { codice: string; metric: RankingMetric; size: 25 | 50; cpv?: string; awardYear?: string }) {
  return (
    <nav className={styles.views} aria-label="Ordine della classifica aggiudicatari">
      <span>Ordina per:</span>
      <Link prefetch={false}
        className={metric === "count" ? styles.activeView : undefined}
        href={href(codice, { cpv, awardYear, view: "operators", metric: "count", pageSize: size })}
        aria-current={metric === "count" ? "page" : undefined}
        aria-label="Numero di aggiudicazioni"
      >
        Numero
      </Link>
      <Link prefetch={false}
        className={metric === "value" ? styles.activeView : undefined}
        href={href(codice, { cpv, awardYear, view: "operators", metric: "value", pageSize: size })}
        aria-current={metric === "value" ? "page" : undefined}
        aria-label="Valore attribuibile"
      >
        Valore
      </Link>
    </nav>
  );
}

function Summary({ profile, codice }: { profile: AnacEntityProcurementPageView; codice: string }) {
  const cpv = profile.cpvFilter;
  const awardYear = profile.awardYearFilter;
  const s = profile.summary;
  const attributionCounts = countAnacAwardAttributions(profile.awards);
  return (
    <section className="panel" aria-labelledby="summary-title">
      <h2 className="panel-title" id="summary-title">Sintesi del perimetro</h2>
      <div className={styles.summaryGrid}>
        <Link prefetch={false} href={href(codice, { cpv, awardYear, view: "procedures" })}><span>Procedure (CIG)</span><strong>{integer(s.procedureCount)}</strong></Link>
        <Link prefetch={false} href={href(codice, { cpv, awardYear, view: "awards" })}><span>Aggiudicazioni</span><strong>{integer(s.awardCount)}</strong></Link>
        <Link prefetch={false} href={href(codice, { cpv, awardYear, view: "awards" })}><span>Valore dichiarato</span><strong>{formatDecimalEuro(s.awardValue)}</strong></Link>
        <Link prefetch={false} href={href(codice, { cpv, awardYear, view: "operators" })} aria-describedby="operators-definition"><span>Operatori economici identificati</span><strong>{integer(s.awardeeCount)}</strong></Link>
      </div>
      <p className={styles.note}>
        L&apos;importo di aggiudicazione è dichiarato nella fonte e non equivale a un pagamento.
        {attributionCounts.notAttributed > 0 ? <> {integer(attributionCounts.notAttributed)} casi non hanno un valore attribuibile individualmente: {integer(attributionCounts.multipart)} multipartiti, {integer(attributionCounts.ambiguous)} con identità ambigua e {integer(attributionCounts.noAwardee)} senza aggiudicatario pubblicato.</> : ""}
      </p>
      <p className={styles.note} id="operators-definition">
        Operatori economici unici identificati nelle relazioni pubblicate; nei casi multipartiti o ambigui il conteggio non attribuisce individualmente il valore.
      </p>
    </section>
  );
}

function Operators({
  profile,
  codice,
  currentPage,
  size,
  metric,
}: {
  profile: AnacEntityProcurementPageView;
  codice: string;
  currentPage: number;
  size: 25 | 50;
  metric: RankingMetric;
}) {
  const cpv = profile.cpvFilter;
  const awardYear = profile.awardYearFilter;
  const rows = [...profile.operators]
    .filter((operator) => metric === "count" || operator.rankByValue !== null)
    .sort((left, right) => {
      const leftRank = metric === "value" ? left.rankByValue ?? Number.MAX_SAFE_INTEGER : left.rankByCount;
      const rightRank = metric === "value" ? right.rankByValue ?? Number.MAX_SAFE_INTEGER : right.rankByCount;
      return leftRank - rightRank || IT_COLLATOR.compare(left.name, right.name);
    });
  const pageRows = rows.slice((currentPage - 1) * size, currentPage * size);
  return (
    <section className="panel" aria-labelledby="operators-title">
      <h2 className="panel-title" id="operators-title">Ranking completo degli aggiudicatari · {metric === "value" ? "valore" : "numero di aggiudicazioni"}</h2>
      <div className="table-scroll" role="region" aria-label="Ranking completo degli aggiudicatari" tabIndex={0}>
        <p className={styles.tableHint}>Scorri la tabella verso destra →</p>
        <table className="table">
          <caption>Aggiudicatari ordinati per {metric === "value" ? "valore attribuibile" : "numero di aggiudicazioni"}</caption>
          <thead><tr><th scope="col">Pos.</th><th scope="col">Aggiudicatario</th><th scope="col" className="num">Aggiudicazioni</th><th scope="col" className="num">Valore attribuibile</th></tr></thead>
          <tbody>
            {pageRows.map((operator) => (
              <tr key={operator.ref}>
                <td className="num"><Link prefetch={false} href={href(codice, { cpv, awardYear, view: "operator", operator: operator.ref, metric })}>{metric === "value" ? operator.rankByValue : operator.rankByCount}</Link></td>
                <th scope="row"><Link prefetch={false} href={href(codice, { cpv, awardYear, view: "operator", operator: operator.ref })}>{operator.name}</Link></th>
                <td className="num"><Link prefetch={false} href={href(codice, { cpv, awardYear, view: "operator", operator: operator.ref })}>{integer(operator.awardCount)}</Link></td>
                <td className="num"><Link prefetch={false} href={href(codice, { cpv, awardYear, view: "operator", operator: operator.ref })}>{formatDecimalEuro(operator.attributedValue)}</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager codice={codice} currentPage={currentPage} total={rows.length} size={size} values={{ cpv, awardYear, view: "operators", metric }} />
    </section>
  );
}

function Procedures({
  profile,
  codice,
  currentPage,
  size,
  cpvRecord,
}: {
  profile: AnacEntityProcurementPageView;
  codice: string;
  currentPage: number;
  size: 25 | 50;
  cpvRecord: AnacCpvRecord | null;
}) {
  const cpv = profile.cpvFilter;
  const awardYear = profile.awardYearFilter;
  const classifications = new Map(cpvRecord?.procedures.map((procedure) => [procedure.cig, procedure]));
  const rows = [...profile.procedures].sort((left, right) => DEFAULT_COLLATOR.compare(right.publishedAt ?? "", left.publishedAt ?? "") || DEFAULT_COLLATOR.compare(left.cig, right.cig));
  const pageRows = rows.slice((currentPage - 1) * size, currentPage * size);
  return (
    <section className="panel" aria-labelledby="procedures-title">
      <h2 className="panel-title" id="procedures-title">{awardYear ? "Procedure delle aggiudicazioni selezionate" : "Procedure pubblicate"}</h2>
      <div className="table-scroll" role="region" aria-label="Procedure ANAC" tabIndex={0}>
        <p className={styles.tableHint}>Scorri la tabella verso destra →</p>
        <table className="table">
          <caption>CIG pubblicati nel 2025{awardYear === "undated" ? " con aggiudicazioni senza data disponibile" : awardYear ? ` con aggiudicazioni del ${awardYear}` : ""}</caption>
          <thead><tr><th scope="col">CIG</th><th scope="col">Pubblicato</th><th scope="col">CPV originale ANAC</th><th scope="col">Descrizione ANAC</th><th scope="col">Fonte</th></tr></thead>
          <tbody>
            {pageRows.map((procedure) => {
              const classification = classifications.get(procedure.cig);
              const code = classification ? normalizeAnacCpv(classification.rawCode) : null;
              return (
              <tr key={procedure.cig}>
                <th scope="row"><a className="link-external" href={"https://dati.anticorruzione.it/superset/dashboard/dettaglio_cig/?cig=" + encodeURIComponent(procedure.cig)} target="_blank" rel="noreferrer">{procedure.cig}</a><SchedaLink cig={procedure.cig} /></th>
                <td>{procedure.publishedAt ?? "non disponibile"}</td>
                <td>{code ? <Link prefetch={false} href={href(codice, { view: "procedures", cpv: code, awardYear })}>{classification!.rawCode}</Link> : classification?.rawCode || (cpvRecord ? "mancante" : "non verificabile")}</td>
                <td>{classification?.description || "non disponibile"}</td>
                <td>ANAC · dettaglio CIG</td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pager codice={codice} currentPage={currentPage} total={rows.length} size={size} values={{ cpv, awardYear, view: "procedures" }} />
    </section>
  );
}

function Awards({
  profile,
  codice,
  currentPage,
  size,
  operator,
  concentration,
}: {
  profile: Pick<AnacEntityProcurementPageView, "awards" | "cpvFilter" | "awardYearFilter">;
  codice: string;
  currentPage: number;
  size: 25 | 50;
  operator?: string;
  concentration?: AnacConcentrationDrilldown;
}) {
  const cpv = profile.cpvFilter;
  const awardYear = profile.awardYearFilter;
  const selectedOperatorRefs = new Set(concentration?.operators.map((operator) => operator.ref));
  const rows = [...(concentration?.awards ?? profile.awards)]
    .filter((award) => !operator || award.operatorRefs.includes(operator))
    .sort((left, right) => DEFAULT_COLLATOR.compare(right.awardedAt ?? "", left.awardedAt ?? "") || DEFAULT_COLLATOR.compare(left.cig, right.cig) || DEFAULT_COLLATOR.compare(left.awardId, right.awardId));
  const pageRows = rows.slice((currentPage - 1) * size, currentPage * size);
  return (
    <section className="panel" aria-labelledby="awards-title">
      <h2 className="panel-title" id="awards-title">{concentration ? "Aggiudicazioni incluse nell’indicatore" : operator ? "Aggiudicazioni dell’aggiudicatario" : "Aggiudicazioni pubblicate"}</h2>
      <div className="table-scroll" role="region" aria-label="Aggiudicazioni ANAC" tabIndex={0}>
        <p className={styles.tableHint}>Scorri la tabella verso destra →</p>
        <table className="table">
          <caption>Aggiudicazioni distinte per coppia CIG e identificativo</caption>
          <thead><tr><th scope="col">CIG</th><th scope="col">Data</th><th scope="col" className="num">Importo</th><th scope="col">Stato</th>{concentration ? <th scope="col">Relazioni selezionate</th> : null}</tr></thead>
          <tbody>
            {pageRows.map((award) => (
              <tr key={award.cig + ":" + award.awardId}>
                <th scope="row"><a className="link-external" href={"https://dati.anticorruzione.it/superset/dashboard/dettaglio_cig/?cig=" + encodeURIComponent(award.cig)} target="_blank" rel="noreferrer">{award.cig}</a><SchedaLink cig={award.cig} /><details className="table-details"><summary>ID aggiudicazione</summary>{award.awardId}</details></th>
                <td>{award.awardedAt ?? "non disponibile"}</td>
                <td className="num">{formatDecimalEuro(award.amount)}</td>
                <td>{awardStatusLabel(award)}</td>
                {concentration ? <td>{award.operatorRefs.filter((ref) => selectedOperatorRefs.has(ref)).length}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager codice={codice} currentPage={currentPage} total={rows.length} size={size} values={concentration ? { cpv, awardYear, view: "concentration", metric: concentration.metric.dimension, selection: concentration.selection } : { cpv, awardYear, view: operator ? "operator" : "awards", operator }} />
    </section>
  );
}

function ConcentrationDetail({ detail, codice, currentPage, size, cpv, awardYear }: {
  cpv?: string;
  awardYear?: string;
  detail: AnacConcentrationDrilldown;
  codice: string;
  currentPage: number;
  size: 25 | 50;
}) {
  const byValue = detail.metric.dimension === "value";
  const label = detail.selection === "top1" ? "Top 1" : detail.selection === "top10" ? "Top 10" : "HHI · perimetro completo";
  return (
    <>
      <section className="panel" aria-labelledby="concentration-detail-title">
        <h2 className="panel-title" id="concentration-detail-title">Contratti dell’indicatore · {label} · {byValue ? "valore" : "numero"}</h2>
        <p>Operatori selezionati: {integer(detail.operators.length)} · Aggiudicazioni distinte: {integer(detail.awards.length)} · Relazioni operatore-aggiudicazione: {integer(detail.relationCount)} nell’intera selezione.</p>
        <p>{byValue
          ? "Solo importi positivi attribuiti a un unico aggiudicatario risolto. Sono esclusi importi non positivi, mancanti o in conflitto e casi multipartiti o ambigui."
          : "Ogni aggiudicazione compare una sola volta. Se coinvolge più operatori selezionati, contribuisce con più relazioni al conteggio. Gli importi di questa vista non vanno sommati per ricostruire le quote per numero."}</p>
        <p className={styles.note}>Peso della selezione: <strong>{byValue ? formatDecimalEuro(detail.weight) : integer(Number(detail.weight))}</strong> su {byValue ? formatDecimalEuro(detail.metric.marketTotal) : integer(Number(detail.metric.marketTotal))} {byValue ? "attribuibili" : "relazioni"} nel denominatore completo del perimetro selezionato.</p>
        {byValue ? <p className={styles.note}>Importi esatti in euro (punto decimale): selezione <code>{detail.weight}</code>; denominatore <code>{detail.metric.marketTotal}</code>. Gli importi in tabella sono mostrati ai centesimi.</p> : null}
        <p className={styles.note}>{detail.selection === "all" ? "La selezione HHI comprende tutte le quote del relativo perimetro; l’indice è la somma dei loro quadrati sulla scala da 0 a 10.000. " : ""}Questi indicatori descrittivi non indicano illecito.</p>
        {detail.selection !== "all" ? (
          <details className={styles.selection}>
            <summary>Operatori nella selezione ({detail.operators.length})</summary>
            <ul>{detail.operators.map((operator) => <li key={operator.ref}><Link prefetch={false} href={href(codice, { cpv, awardYear, view: "operator", operator: operator.ref })}>{operator.name}</Link></li>)}</ul>
          </details>
        ) : <p><Link className="link-arrow" prefetch={false} href={href(codice, { cpv, awardYear, view: "operators", metric: detail.metric.dimension })}>Consulta tutti gli operatori del perimetro</Link></p>}
        <Link prefetch={false} className="btn btn-secondary" href={href(codice, { cpv, awardYear, view: "summary" })}>← Torna agli indicatori</Link>
      </section>
      <Awards profile={{ awards: detail.awards, cpvFilter: cpv, awardYearFilter: awardYear }} codice={codice} currentPage={currentPage} size={size} concentration={detail} />
    </>
  );
}

function OperatorDetail({ profile, codice, operatorRef, nationalHref, currentPage, size }: {
  profile: AnacEntityProcurementPageView;
  codice: string;
  operatorRef: string;
  nationalHref: `/appalti/operatori/${string}` | null;
  currentPage: number;
  size: 25 | 50;
}) {
  const cpv = profile.cpvFilter;
  const awardYear = profile.awardYearFilter;
  const operator = profile.operators.find((candidate) => candidate.ref === operatorRef);
  if (!operator) return <div className="notice warning-notice"><strong>Aggiudicatario non trovato</strong><p>Il riferimento richiesto non appartiene al profilo pubblicato.</p></div>;
  return (
    <>
      <section className="panel" aria-labelledby="operator-title">
        <h2 className="panel-title" id="operator-title">{operator.name}</h2>
        <div className={styles.operatorFacts}>
          <div><span>Aggiudicazioni</span><Link prefetch={false} href={href(codice, { cpv, awardYear, view: "operator", operator: operatorRef })}><strong>{integer(operator.awardCount)}</strong></Link></div>
          <div><span>Aggiudicazioni con valore attribuito</span><Link prefetch={false} href={href(codice, { cpv, awardYear, view: "operator", operator: operatorRef })}><strong>{integer(operator.attributedAwardCount)}</strong></Link></div>
          <div><span>Valore attribuibile</span><Link prefetch={false} href={href(codice, { cpv, awardYear, view: "operator", operator: operatorRef })}><strong>{formatDecimalEuro(operator.attributedValue)}</strong></Link></div>
        </div>
        {operator.nameVariants > 1 ? <p className={styles.note}>Il dataset segnala {operator.nameVariants} denominazioni osservate; una canonica è pubblicata, senza elencare le varianti né usarle come identificativi.</p> : null}
        {nationalHref ? <p className={styles.note}><Link prefetch={false} href={nationalHref}>Tutte le aggiudicazioni dell’operatore in Italia</Link></p> : null}
      </section>
      <Awards profile={profile} codice={codice} currentPage={currentPage} size={size} operator={operatorRef} />
    </>
  );
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { codice } = await params;
  const normalizedCode = decodeEntityProcurementRouteCode(codice);
  if (!normalizedCode) notFound();
  const municipality = getSiopeMunicipalityDetailByIpaCode(normalizedCode);
  return {
    title: "Appalti · " + (municipality?.name ?? normalizedCode),
    robots: entityRobots,
  };
}

export default async function EntityProcurementPage({ params, searchParams, snapshotCache = false }: PageProps) {
  const [{ codice }, query] = await Promise.all([params, searchParams]);
  const normalizedCode = decodeEntityProcurementRouteCode(codice);
  if (!normalizedCode) notFound();
  let cpv: string;
  let awardYear: string;
  try { cpv = parseAnacCpvFilter(query.cpv); awardYear = parseAnacAwardYearFilter(query.awardYear); } catch { notFound(); }
  const municipality = getSiopeMunicipalityDetailByIpaCode(normalizedCode);
  const selectedView = view(first(query.view));
  const operatorRef = selectedView === "operator" ? first(query.operator) || undefined : undefined;
  const [state, nationalRefs, dellAnno] = await Promise.all([
    loadAnacEntityProcurementPage({
      codiceIpa: normalizedCode,
      currentEntityCf: null,
      verifyLiveFiscalCode: false,
    }),
    selectedView === "operator" && operatorRef
      ? loadAnacEntityNationalRefs(normalizedCode)
      : Promise.resolve<Map<string, string> | null>(null),
    selectedView === "summary" && !cpv && !awardYear ? leggiEnte(normalizedCode) : null,
  ]);
  const heading = dellAnno && dellAnno !== "guasto" ? nomeLeggibile(dellAnno.ente.nome) : municipality?.name ?? normalizedCode;
  if (state.status !== "available") {
    // ISR for /snapshot-pages must not persist a 500 or an empty shell when the
    // ANAC artifact is missing or invalid: throwing keeps the previous good page.
    if (snapshotCache && state.status === "unavailable") throw new Error(`ANAC snapshot unavailable: ${state.reason}`);
    return (
      <main className={"shell page " + styles.page}>
        <p><Link prefetch={false} href={"/enti/" + encodeURIComponent(normalizedCode)}>← Torna alla scheda ente</Link></p>
        <div className="notice">
          <strong>Dati acquisiti dalla fonte</strong>
          <p>{"Dati IPA verificati al momento dell’acquisizione. Consulta Indice PA per eventuali aggiornamenti."}</p>
        </div>
        <EntityProcurementSection state={state} />
      </main>
    );
  }
  let cpvRecord: AnacCpvRecord | null = null;
  try { cpvRecord = await loadAnacCpvRecord(state.profile); }
  catch (error) {
    // ISR must retain its previous valid response on a failed regeneration.
    if (snapshotCache) throw error;
  }
  if (cpv && !cpvRecord) return (
    <main className={"shell page " + styles.page}>
      <h1>Aggiudicazioni ANAC · {heading}</h1>
      <div className="notice"><strong>Filtro CPV non disponibile</strong><p>La classificazione non è verificabile. I risultati del filtro non vengono pubblicati.</p></div>
      <Link prefetch={false} href={href(normalizedCode, { view: "summary", awardYear })}>Rimuovi solo il filtro CPV</Link>
    </main>
  );
  const cpvProfile = cpv && cpvRecord ? filterAnacProcurementByCpv(state.profile, cpvRecord, cpv) : state.profile;
  const profile = filterAnacProcurementByAwardYear(cpvProfile, awardYear);
  const metric: RankingMetric = (selectedView === "operators" || selectedView === "concentration") && first(query.metric) === "value" ? "value" : "count";
  const size = pageSize(first(query.pageSize));
  let selection: AnacConcentrationSelection | undefined;
  if (selectedView === "concentration") {
    if (Object.entries(query).some(([key, value]) => !["view", "metric", "selection", "page", "pageSize", "cpv", "awardYear"].includes(key) || Array.isArray(value))
      || (query.metric !== "count" && query.metric !== "value")
      || (query.selection !== "top1" && query.selection !== "top10" && query.selection !== "all")
      || query.operator !== undefined) notFound();
    selection = query.selection;
  }
  const concentration = selection ? selectAnacConcentrationAwards(profile, metric, selection) : null;
  const currentPage = clampEntityProcurementPage(
    first(query.page),
    selectedView === "concentration" ? concentration?.awards.length ?? 0 : totalRowsForView(profile, selectedView, operatorRef, metric),
    size,
  );
  return (
    <main className={"shell page " + styles.page}>
      <p><Link prefetch={false} href={"/enti/" + encodeURIComponent(normalizedCode)}>← Torna alla scheda ente</Link></p>
      <div className="page-intro">
        <h1>Aggiudicazioni ANAC · {heading}</h1>
        <p>Procedure, aggiudicazioni e aggiudicatari collegati a questo ente.</p>
      </div>
      <EnteDellAnno d={dellAnno} ipa={normalizedCode} />
      <div className="notice">
        <strong>Dati acquisiti dalla fonte</strong>
        <p>{"Dati IPA verificati al momento dell’acquisizione. Consulta Indice PA per eventuali aggiornamenti."}</p>
      </div>
      {scopeLine()}
      <EntityProcurementCoverage />
      <AwardYearFilter codice={normalizedCode} profile={cpvProfile} selected={awardYear} matched={profile.awards.length} cpv={cpv} />
      {awardYear && profile.awards.length === 0 ? <div className="notice"><strong>Nessuna aggiudicazione nel periodo selezionato</strong><p>Questo risultato riguarda solo il profilo acquisito e la categoria selezionata.</p></div> : null}
      {cpvRecord ? <CpvFilter codice={normalizedCode} record={cpvRecord} selected={cpv} matched={cpvProfile.procedures.length} awardYear={awardYear} />
        : <div className="notice"><strong>Filtro CPV non disponibile</strong><p>La classificazione non è verificabile; il profilo completo resta consultabile.</p></div>}
      {cpv && cpvProfile.procedures.length === 0 ? <div className="notice"><strong>Nessuna procedura per questo CPV</strong><p>Il codice non compare nelle procedure di questo ente nello snapshot.</p></div> : null}
      <Views codice={normalizedCode} active={selectedView} operator={operatorRef} metric={metric} cpv={cpv} awardYear={awardYear} />
      {selectedView === "operators" ? <RankingMetricToggle codice={normalizedCode} metric={metric} size={size} cpv={cpv} awardYear={awardYear} /> : null}
      <div className={styles.pageSize}>
        <span>Righe per pagina:</span>
        <Link prefetch={false} href={href(normalizedCode, { cpv, awardYear, view: selectedView, operator: operatorRef, metric, selection, pageSize: 25 })} aria-current={size === 25 ? "page" : undefined}>25</Link>
        <Link prefetch={false} href={href(normalizedCode, { cpv, awardYear, view: selectedView, operator: operatorRef, metric, selection, pageSize: 50 })} aria-current={size === 50 ? "page" : undefined}>50</Link>
      </div>
      {selectedView === "summary" ? (
        <>
          <Summary profile={profile} codice={normalizedCode} />
          <EntityProcurementConcentration profile={profile} className="panel" />
          {!cpv && !awardYear ? <p><Link className="link-arrow" prefetch={false} href={href(normalizedCode, {}) + "/confronti"}>Confronta con Comuni simili</Link></p> : null}
        </>
      ) : null}
      {selectedView === "operators" ? <Operators profile={profile} codice={normalizedCode} currentPage={currentPage} size={size} metric={metric} /> : null}
      {selectedView === "procedures" ? <Procedures profile={profile} codice={normalizedCode} currentPage={currentPage} size={size} cpvRecord={cpvRecord} /> : null}
      {selectedView === "awards" ? <Awards profile={profile} codice={normalizedCode} currentPage={currentPage} size={size} /> : null}
      {selectedView === "concentration" ? concentration
        ? <ConcentrationDetail detail={concentration} cpv={cpv} awardYear={awardYear} codice={normalizedCode} currentPage={currentPage} size={size} />
        : <div className="notice"><strong>Indicatore non pubblicato</strong><p>Il perimetro non soddisfa i requisiti di pubblicazione. Nessun valore viene trasformato in zero.</p></div>
        : null}
      {selectedView === "operator" && operatorRef ? <OperatorDetail profile={profile} codice={normalizedCode} operatorRef={operatorRef} nationalHref={anacOperatorPageHref(nationalRefs?.get(operatorRef) ?? "")} currentPage={currentPage} size={size} /> : null}
      <section className="panel" aria-labelledby="method-title">
        <h2 className="panel-title" id="method-title">Fonte e limiti</h2>
        <p className={styles.note}>Snapshot CIG pubblicati 2025, cross-temporale: non è copertura nazionale corrente. L&apos;importo di aggiudicazione è dichiarato e non è un pagamento. L’identità dell’ente è verificata nel registro IPA. I codici fiscali degli aggiudicatari/operatori non sono pubblicati.</p>
        <p className={styles.note}>La tabella indica identità ambigue e importi non attribuibili. Quote Top 1 / Top 10 e HHI sono descrittivi e non indicano illecito.</p>
        <dl className={styles.sourceList}>
          <div><dt>Generato</dt><dd>{profile.meta.generatedAt}</dd></div>
          <div><dt>Perimetro temporale</dt><dd>File CIG dei dodici mesi del 2025 · copertura del singolo ente non accertata · snapshot cross-temporale</dd></div>
          <EntityProcurementSourceDetails profile={profile} />
          {cpvRecord ? <div><dt>Classificazione CPV</dt><dd><a href="https://dati.anticorruzione.it/opendata/dataset/cig-2025" target="_blank" rel="noreferrer">ANAC · CIG anno 2025</a> · file acquisiti il {anacCpvSource.acquiredAt}. Licenza CC BY-SA 4.0.</dd></div> : null}
        </dl>
      </section>
    </main>
  );
}
