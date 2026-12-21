import type { Metadata } from "next";
import { mergePublicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { displayCompanyName, displayEntityName } from "@/lib/entity-display-name";
import { integer, longDate } from "@/lib/format";
import { mefParticipationsSnapshot as participations } from "@/lib/mef-participations-snapshot";
import { siopeMunicipalSnapshot } from "@/lib/siope-snapshot";
import {
  getIpaCentralAdministrations,
  getIpaRegistryStats,
  IPA_ENTI_DATASET_URL,
  IPA_ENTI_RESOURCE_ID,
  IPA_LICENSE,
  searchIpaEntities,
  type IpaSearchResult,
} from "@/lib/ipa";
import { getIpaTypeDistribution, type IpaTypeStat } from "@/lib/ipa-stats";
import {
  findSiopeNonMunicipalEntities,
  getSiopeNonMunicipalTypeLabel,
  type SiopeNonMunicipalEntity,
} from "@/lib/siope-nonmunicipal";
import { RegistrySummary } from "./registry-summary";
import styles from "./enti.module.css";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

const PAGE_DATA_BUDGET_MS = 6_000;

type PageProps = {
  searchParams: Promise<{
    q?: string | string[];
  }>;
};

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const query = first((await searchParams).q).trim();
  return mergePublicPageMetadata("/enti", {
    title: "Registro degli enti pubblici",
    description: "Cerca enti pubblici nel registro IPA e consulta tipologia, sede e dati disponibili.",
    ...(query ? { robots: { index: false, follow: false } } : {}),
  });
}

// The SIOPE list is grouped by type in <details> rather than filtered with a
// ?tipo= parameter: this page is dynamic and calls IPA live on every request,
// so each extra URL variant would multiply those calls for crawlers.
const SIOPE_TYPE_GROUPS: ReadonlyArray<{
  type: SiopeNonMunicipalEntity["entityType"];
  label: string;
  singular: string;
}> = [
  { type: "REGIONE", label: "Regioni e Province autonome", singular: "Regione" },
  { type: "CITTA_METROP", label: "Città metropolitane", singular: "Città metropolitana" },
  { type: "PROVINCIA", label: "Province e liberi consorzi", singular: "Provincia" },
  { type: "ASL", label: "Aziende sanitarie", singular: "Azienda sanitaria locale" },
];

// One row of an entity list: the whole row is the link to the entity page,
// with a trailing chevron so it reads as navigable, not as a static name.
function EntityRow({ code, name, meta }: { code: string; name: string; meta?: string }) {
  return (
    <Link prefetch={false} href={`/enti/${encodeURIComponent(code)}`}>
      <span className={styles.entityText}>
        <span className={styles.entityName}>{name}</span>
        <small className={styles.code}>
          IPA <code>{code}</code>
          {meta ? ` · ${meta}` : ""}
        </small>
      </span>
      <Icon name="chevron-right" size={18} className={styles.rowChevron} />
    </Link>
  );
}

// Rows shown before "Mostra tutti" on phones; on wider screens the rest are
// shown too (enti.module.css), so the full list is one grid.
const CENTRAL_VISIBLE_ON_PHONES = 6;

function SiopeEntityList({
  entities,
  singular,
}: {
  entities: readonly SiopeNonMunicipalEntity[];
  singular: string | null;
}) {
  return (
    <ul className={styles.entityList}>
      {entities.map((entity) => {
        const type = getSiopeNonMunicipalTypeLabel(entity);
        return (
          <li key={entity.codiceIpa}>
            <EntityRow
              code={entity.codiceIpa}
              name={displayEntityName(entity.entityName)}
              meta={type !== singular ? type : undefined}
            />
          </li>
        );
      })}
    </ul>
  );
}

function locationLabel(indirizzo: string | null, cap: string | null): string {
  if (indirizzo && cap) return `${indirizzo} · ${cap}`;
  return indirizzo ?? cap ?? "Sede non indicata nel record IPA";
}

export default async function EntiPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const query = first(params.q).trim().slice(0, 180);
  const canSearch = query.length >= 2;
  const nonMunicipalEntities = findSiopeNonMunicipalEntities(canSearch ? query : "");
  const signal = AbortSignal.timeout(PAGE_DATA_BUDGET_MS);

  let stats: Awaited<ReturnType<typeof getIpaRegistryStats>> | null = null;
  let distribution: IpaTypeStat[] = [];
  let distributionObservedAt: string | null = null;
  let result: IpaSearchResult | null = null;
  let centralAdministrations: IpaSearchResult | null = null;
  let upstreamError = false;

  const [statsResult, distributionResult, centralResult, searchResult] = await Promise.allSettled([
    getIpaRegistryStats(signal),
    getIpaTypeDistribution(8, { signal }),
    getIpaCentralAdministrations(signal),
    canSearch ? searchIpaEntities({ query, limit: 30, signal }) : Promise.resolve(null),
  ]);

  if (statsResult.status === "fulfilled") {
    stats = statsResult.value;
  }

  if (distributionResult.status === "fulfilled") {
    distribution = distributionResult.value.records;
    distributionObservedAt = distributionResult.value.observedAt;
  }

  if (centralResult.status === "fulfilled") {
    centralAdministrations = centralResult.value;
  }

  if (
    statsResult.status === "rejected" &&
    distributionResult.status === "rejected" &&
    centralResult.status === "rejected"
  ) {
    upstreamError = true;
  }

  if (canSearch) {
    if (searchResult.status === "fulfilled") {
      result = searchResult.value;
      upstreamError = false;
    } else {
      upstreamError = true;
    }
  }

  return (
    <main className="shell page">
      <div className="page-intro">
        <h1>Chi spende: enti e società</h1>
        <p>
          Registro nazionale degli enti (IPA) e partecipazioni dichiarate al MEF per il{" "}
          {participations.referenceYear}, pubblicate il {longDate(participations.publishedAt)}.
        </p>
      </div>

      <div className={`stat-strip ${styles.fiveUp}`}>
        <div>
          {/* The value is the SIOPE registry count (activeSiopeMunicipalities);
              withMovements counts the Comuni with at least one payment in the
              payments snapshot for the year, so the label must not say
              "attivi" and the note gives the second figure. */}
          <span className="stat-label">Comuni in SIOPE</span>
          <span className="stat-value">
            {integer(siopeMunicipalSnapshot.coverage.activeSiopeMunicipalities)}
          </span>
          <span className="stat-note">
            {integer(siopeMunicipalSnapshot.coverage.withMovements)} con pagamenti nel{" "}
            {siopeMunicipalSnapshot.year}
          </span>
        </div>
        <div>
          <span className="stat-label">Società partecipate</span>
          <span className="stat-value">
            {integer(participations.totals.participatedOrganizations)}
          </span>
          <span className="stat-note">dichiarate per il {participations.referenceYear}</span>
        </div>
        <div>
          <span className="stat-label">Enti che dichiarano quote</span>
          <span className="stat-value">
            {integer(participations.totals.declaringAdministrations)}
          </span>
          <span className="stat-note">su tutta Italia</span>
        </div>
        <div>
          <span className="stat-label">Quote dirette</span>
          <span className="stat-value">
            {integer(participations.totals.directParticipationRecords)}
          </span>
          <span className="stat-note">partecipazioni di primo livello</span>
        </div>
        <div>
          <span className="stat-label">Quote indirette</span>
          <span className="stat-value">
            {integer(participations.totals.indirectParticipationRecords)}
          </span>
          <span className="stat-note">attraverso altre società</span>
        </div>
      </div>

      <section className="panel">
        <h2 className="panel-title">Cerca nel registro ufficiale</h2>
        <form className={styles.searchForm} action="/enti" method="get">
          <label className={styles.visuallyHidden} htmlFor="q">
            Cerca un ente
          </label>
          <input
            className="input"
            id="q"
            name="q"
            type="search"
            defaultValue={query}
            placeholder="es. Comune di Milano"
            autoComplete="off"
          />
          <button className="btn btn-primary" type="submit">
            <Icon name="search" size={16} />
            Cerca ente
          </button>
        </form>
      </section>

      {query && !canSearch && (
        <div className="notice warning-notice">
          <strong>Scrivi almeno due caratteri</strong>
          <p>Inserisci il nome o il codice IPA dell’ente.</p>
        </div>
      )}

      {upstreamError && canSearch && !result && (
        <div className="notice warning-notice">
          <strong>La fonte IPA non risponde in questo momento</strong>
          <p>
            Riprova più tardi oppure consulta i dati AgID.
          </p>
        </div>
      )}

      {result && (
        <section className="panel">
          <div className={styles.resultsHead}>
            <h2 className="panel-title">
              {integer(result.total)} corrispondenze per “{query}”
            </h2>
            <span>Fino a 30 risultati per richiesta</span>
          </div>

          {result.records.length > 0 ? (
            <div className="table-scroll" role="region" aria-label="Risultati della ricerca enti" tabIndex={0}>
              <table className={`table ${styles.entities} ${styles.edgeTable}`}>
                <thead className={styles.mobileHiddenHead}>
                  <tr>
                    <th scope="col">Ente</th>
                    <th scope="col" className={styles.typeCell}>Tipologia</th>
                    <th scope="col">Sede</th>

                  </tr>
                </thead>
                <tbody>
                  {result.records.map((entity) => (
                    <tr key={entity.codiceIpa}>
                      <th scope="row">
                        <Link prefetch={false} href={`/enti/${encodeURIComponent(entity.codiceIpa)}`}>
                          {displayEntityName(entity.denominazione)}
                        </Link>
                        <small className={styles.code}>IPA <code>{entity.codiceIpa}</code></small>
                        <span className={styles.typeChip}>{entity.tipologia ?? "Non indicata"}</span>
                        {entity.acronimo || entity.inLiquidazione ? (
                          <small>
                            {entity.acronimo}
                            {entity.acronimo && entity.inLiquidazione ? " · " : ""}
                            {entity.inLiquidazione ? "in liquidazione" : ""}
                          </small>
                        ) : null}
                      </th>
                      <td className={styles.typeCell}>{entity.tipologia ?? "Non indicata"}</td>
                      <td>{locationLabel(entity.sede.indirizzo, entity.sede.cap)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.note}>
              La ricerca non ha trovato corrispondenze nel registro IPA.
            </p>
          )}
        </section>
      )}

      {(!query || canSearch) && (
        <section className="panel" aria-labelledby="siope-territoriali-title">
          <div className={styles.resultsHead}>
            <h2 className="panel-title" id="siope-territoriali-title">
              {query ? "Enti SIOPE pubblicati" : "Enti territoriali e sanitari"}
            </h2>
            <span>
              {integer(nonMunicipalEntities.length)} {query ? "corrispondenze" : "enti"} · rilascio SIOPE verificato
            </span>
          </div>
          {nonMunicipalEntities.length === 0 ? (
            <p className={styles.note}>Nessun ente SIOPE corrisponde alla ricerca.</p>
          ) : query ? (
            <SiopeEntityList entities={nonMunicipalEntities} singular={null} />
          ) : (
            <div className={styles.typeGroups}>
              {SIOPE_TYPE_GROUPS.map((group) => {
                const members = nonMunicipalEntities.filter((entity) => entity.entityType === group.type);
                if (members.length === 0) return null;
                return (
                  <details key={group.type} className={styles.typeGroup}>
                    <summary>
                      <span>{group.label}</span>
                      <span className={styles.typeCount}>{integer(members.length)}</span>
                    </summary>
                    <SiopeEntityList entities={members} singular={group.singular} />
                  </details>
                );
              })}
            </div>
          )}
        </section>
      )}

      {!query && centralAdministrations && (
        <section className="panel" id="amministrazioni-centrali">
          <div className={styles.resultsHead}>
            <h2 className="panel-title">Ministeri, Presidenza e Avvocatura</h2>
            <span>
              {integer(centralAdministrations.total)} enti · amministrazioni centrali · aggiornamento giornaliero
            </span>
          </div>
          {/* Every record here is IPA category C1, so the category is said once
              in the heading line instead of as a chip on each row. */}
          <ul className={styles.entityList} aria-label="Amministrazioni centrali">
            {centralAdministrations.records.slice(0, CENTRAL_VISIBLE_ON_PHONES).map((entity) => (
              <li key={entity.codiceIpa}>
                <EntityRow code={entity.codiceIpa} name={displayEntityName(entity.denominazione)} />
              </li>
            ))}
          </ul>
          {centralAdministrations.records.length > CENTRAL_VISIBLE_ON_PHONES ? (
            <details className={styles.moreEntities}>
              <summary className="disclosure-more">
                <span className={styles.moreClosed}>
                  Mostra tutti ({integer(centralAdministrations.records.length)})
                </span>
                <span className={styles.moreOpen}>Riduci</span>
                <Icon name="chevron-down" size={16} className={styles.moreChevron} />
              </summary>
              <ul className={styles.entityList} aria-label="Altre amministrazioni centrali">
                {centralAdministrations.records.slice(CENTRAL_VISIBLE_ON_PHONES).map((entity) => (
                  <li key={entity.codiceIpa}>
                    <EntityRow code={entity.codiceIpa} name={displayEntityName(entity.denominazione)} />
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>
      )}

      {!query && !centralAdministrations && (
        <div className="notice warning-notice">
          <strong>L&apos;elenco delle amministrazioni centrali non è disponibile ora</strong>
          <p>
            Puoi cercare l’ente nel registro IPA.
          </p>
        </div>
      )}

      <div className={styles.split}>
        <section className="panel">
          <div className={styles.resultsHead}>
            <h2 className="panel-title">Il registro IPA in numeri</h2>
            <span>dati AgID</span>
          </div>
          <RegistrySummary
            total={stats ? stats.total : null}
            observedAt={stats?.observedAt ?? distributionObservedAt}
            distribution={distribution}
          />
        </section>

        <section className="panel">
          <h2 className="panel-title">Cosa dichiarano gli enti</h2>
          <dl className={styles.evidence}>
            <div>
              <dt>Quote con controllo diretto (analogo)</dt>
              <dd>{integer(participations.declaredEvidence.analogControlRecords)}</dd>
            </div>
            <div>
              <dt>Quote con affidamenti diretti</dt>
              <dd>{integer(participations.declaredEvidence.directAwardRecords)}</dd>
            </div>
            <div>
              <dt>Entrambi i segnali</dt>
              <dd>{integer(participations.declaredEvidence.bothSignalsRecords)}</dd>
            </div>
          </dl>
          <p className={styles.note}>{participations.declaredEvidence.legalMeaning}</p>

          <details className={styles.details}>
            <summary>Cosa sono le partecipate</summary>
            <p>
              Sono società di cui un ente pubblico possiede una quota: acquedotti, rifiuti,
              trasporti, informatica. Ogni anno gli enti dichiarano le loro quote al MEF; questa è
              la fotografia al {longDate(participations.referenceDate)} (
              {integer(participations.totals.participationRecords)} dichiarazioni).
            </p>
          </details>
        </section>
      </div>

      <section className="panel">
        <div className={styles.resultsHead}>
          <h2 className="panel-title">Le società con più enti soci</h2>
          {/* Wide screens: beside the title. Phones: a full-width row at
              the end of the card (below), after the table it leads to. */}
          <Link className={`link-arrow ${styles.allLink} ${styles.headLink}`} href="/partecipazioni">Tutte le partecipazioni</Link>
        </div>
        <div className="table-scroll" role="region" aria-label="Partecipazioni pubbliche" tabIndex={0}>
          <table className={`table ${styles.edgeTable}`}>
            <thead>
              <tr>
                <th scope="col">Società</th>

                <th scope="col" className="num">Enti soci</th>
              </tr>
            </thead>
            <tbody>
              {participations.topCompaniesByDeclaringAdministrations.map((company) => (
                <tr key={company.taxCode}>
                  <th scope="row">{displayCompanyName(company.name)}<small className={styles.code}>CF <code>{company.taxCode}</code></small></th>
                  <td className="num">{integer(company.declaringAdministrations)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.note}>
          Quasi tutte gestiscono servizi condivisi tra molti Comuni: acqua, energia, informatica,
          riscossione. Per questo hanno centinaia di enti soci.
        </p>
        <Link className={`${styles.allLink} ${styles.endLink}`} href="/partecipazioni">
          Tutte le partecipazioni
          <Icon name="chevron-right" size={18} />
        </Link>
      </section>

      <section className="panel">
        <h2 className="panel-title">Fonti</h2>
        <dl className={styles.sourceGrid}>
          <div>
            <dt>Registro degli enti</dt>
            <dd>
              <a className="link-external" href={IPA_ENTI_DATASET_URL} target="_blank" rel="noreferrer">
                IPA · AgID
              </a>
            </dd>
          </div>
          <div>
            <dt>Identificativo del file</dt>
            <dd>
              <code>{IPA_ENTI_RESOURCE_ID}</code>
            </dd>
          </div>
          <div>
            <dt>Licenza IPA</dt>
            <dd>{IPA_LICENSE}</dd>
          </div>
          <div>
            <dt>Partecipazioni</dt>
            <dd>
              <a className="link-external" href={participations.source.landingUrl} target="_blank" rel="noreferrer">
                MEF · open data {participations.referenceYear}
              </a>
            </dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
