import { publicPageMetadata } from "@/lib/page-metadata";
import { anagrafeSummaryByIpa } from "@/lib/comuni-anagrafe-store";
import Link from "next/link";
import {
  DEFAULT_COMUNI_IPA,
  displayMunicipalityName,
  featuredComuni,
  getComuniFootprintByIpaCode,
  searchComuni,
} from "@/lib/comuni-footprint";
import { loadDvnsIndex } from "@/lib/dvns-index-store";
import { municipalityView } from "@/lib/comuni-dissesto";
import { loadComuniDissesto } from "@/lib/comuni-dissesto-store";
import type { IndexEntry } from "@/lib/dvns-index";
import { ComuniDossier } from "./comuni-dossier";
import { ComuniSearch } from "./comuni-search";
import { ComuniSources } from "./comuni-sources";
import { ImmersiveBar } from "@/components/immersive-bar";
import { SitePageLink } from "@/components/site-page-link";
import styles from "./comuni.module.css";

export const metadata = publicPageMetadata({
  path: "/comuni",
  title: "Impronta finanziaria dei Comuni",
  description:
    "Esplora i pagamenti di cassa SIOPE di ogni Comune italiano, confrontali con territori simili e consulta le fonti ufficiali collegate. Nessun voto opaco.",
});

type ComuniPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function ComuniPage({ searchParams }: ComuniPageProps) {
  const params = await searchParams;
  const requestedEnte = first(params.ente).trim();
  const query = first(params.q).trim().slice(0, 120);
  const searching = query.length >= 2;
  const ente = requestedEnte || (searching ? "" : DEFAULT_COMUNI_IPA);
  // Load footprint and optional DVNS Index snapshot concurrently when displaying a dossier.
  // The dissesto snapshot is optional too: without it the dossier shows its panel as unavailable.
  const [footprint, dvnsIndexData, dissestoData] = await Promise.all([
    ente ? getComuniFootprintByIpaCode(ente) : Promise.resolve(null),
    !searching ? loadDvnsIndex().catch(() => null) : Promise.resolve(null),
    !searching ? loadComuniDissesto().catch(() => null) : Promise.resolve(null),
  ]);
  const defaultFootprint = !footprint && !searching && !requestedEnte
    ? await getComuniFootprintByIpaCode(DEFAULT_COMUNI_IPA)
    : null;
  const shown = footprint ?? defaultFootprint;
  // The DVNS Index badge is optional: without the snapshot the dossier renders as before.
  const indexEntry: IndexEntry | null =
    shown && !searching && dvnsIndexData ? dvnsIndexData.byTaxCode.get(shown.taxCode) ?? null : null;
  const indexRanked =
    shown && !searching && dvnsIndexData ? dvnsIndexData.snapshot.summary.ranked : 0;
  const dissesto = shown && !searching && dissestoData ? municipalityView(dissestoData, shown.taxCode) : null;
  const anagrafe = shown && !searching ? anagrafeSummaryByIpa(shown.codiceIpa) : null;
  const searchHits = searching ? searchComuni(query, 14) : [];
  const featured = featuredComuni();
  const missingRequested = Boolean(requestedEnte && !footprint);

  return (
    <main className={styles.immersivePage} data-immersive-page="comuni">
      <a className={styles.skipLink} href="#comuni-contenuto">Vai al contenuto</a>
      <ImmersiveBar
        map="comuni"
        tools={<ComuniSearch initialQuery={query} />}
        actions={<SitePageLink className="header-action" href={`/comuni/mappa${shown?.istatCodes ? `?scelto=${shown.istatCodes.current}` : ""}`}>Mappa d&apos;Italia</SitePageLink>}
        sourcesTitle="Cosa misura questa pagina"
        sources={<ComuniSources />}
      />

      <div id="comuni-contenuto" className={styles.stage} tabIndex={-1}>
        {missingRequested ? (
          <p className={styles.searchHint} role="status">
            Nessun profilo SIOPE per il Codice IPA «{requestedEnte}». Prova un altro Comune dalla ricerca.
          </p>
        ) : null}

        {searching ? (
          <section className={styles.resultsBlock} aria-labelledby="comuni-results-title">
            <h2 id="comuni-results-title" className={styles.sectionLabel}>
              Risultati per «{query}»
            </h2>
            {searchHits.length > 0 ? (
              <ul className={styles.resultList}>
                {searchHits.map((hit) => (
                  <li key={hit.codiceIpa}>
                    <Link prefetch={false} href={`/comuni?ente=${encodeURIComponent(hit.codiceIpa)}`}>
                      <strong>{displayMunicipalityName(hit.name)}</strong>
                      <span>Codice IPA {hit.codiceIpa}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.searchHint} role="status">
                Nessun Comune trovato per «{query}» nello snapshot SIOPE.
              </p>
            )}
            <div className={styles.featuredBlock}>
              <h2 className={styles.sectionLabel}>Oppure scegli</h2>
              <ul className={styles.featuredGrid}>
                {featured.map((hit) => (
                  <li key={hit.codiceIpa}>
                    <Link prefetch={false} href={`/comuni?ente=${encodeURIComponent(hit.codiceIpa)}`}>
                      <strong>{displayMunicipalityName(hit.name)}</strong>
                      <span>
                        {[hit.province, hit.region].filter(Boolean).join(" · ") || hit.codiceIpa}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}

        {shown && !searching ? <ComuniDossier footprint={shown} dvnsIndex={indexEntry ? { entry: indexEntry, ranked: indexRanked } : null} dissesto={dissesto} anagrafe={anagrafe} /> : null}
      </div>
    </main>
  );
}
