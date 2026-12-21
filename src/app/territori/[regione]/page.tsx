import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { PeriodSelector } from "@/components/period-selector";
import { RegionCrest, RegionCrestAttribution } from "@/components/region-crest";
import { publicPageMetadata } from "@/lib/page-metadata";
import { compactEuro, integer, longDate, siopePeriod } from "@/lib/format";
import { municipalityName } from "@/lib/municipality-name";
import { cptRegionAnchorOf, istatCodeOfRegion } from "@/lib/italy-regions";
import {
  eurosPerSquareKilometreCents,
  getRegionGeography,
} from "@/lib/municipality-geography";
import {
  availableSiopeYears,
  getSiopeMunicipalSnapshot,
  partialMonth,
  regionsByPerCapita,
} from "@/lib/siope-snapshot";
import { getSiopeMunicipalityPeerObservations } from "@/lib/siope-municipality-detail";
import {
  allRegionSlugs,
  municipalityTerritoryPath,
  regionNameFromSlug,
  territoriLegacyRedirectPath,
} from "@/lib/territory-slugs";
import styles from "../territori.module.css";

type PageProps = {
  params: Promise<{ regione: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function selectedYear(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] ?? "" : value ?? "";
  const parsed = /^\d{4}$/.test(raw) ? Number(raw) : Number.NaN;
  return availableSiopeYears.includes(parsed) ? parsed : availableSiopeYears[0];
}

export function generateStaticParams() {
  return allRegionSlugs().map((regione) => ({ regione }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { regione } = await params;
  const regionName = regionNameFromSlug(regione);
  if (!regionName) {
    return publicPageMetadata({
      path: `/territori/${regione}`,
      title: "Territorio non trovato",
      description: "La regione richiesta non è presente nel perimetro SIOPE di DVNS.",
    });
  }
  const path = `/territori/${regione}` as const;
  const title = `Spesa pubblica in ${regionName}: dati per Comune`;
  const description = `Pagamenti di cassa dei Comuni in ${regionName}: totali, valori per abitante e confronto con gli altri Comuni della regione. Fonti SIOPE e ISTAT.`;
  return publicPageMetadata({ path, title, description, alternates: { canonical: path } });
}

export default async function TerritoryRegionPage({ params, searchParams }: PageProps) {
  const [{ regione }, query] = await Promise.all([params, searchParams]);
  const legacyRegion = (Array.isArray(query.regione) ? query.regione[0] : query.regione)?.trim();
  const legacyComune = (Array.isArray(query.comune) ? query.comune[0] : query.comune)?.trim();
  const legacyComuneRegion = (Array.isArray(query.comune_regione) ? query.comune_regione[0] : query.comune_regione)?.trim();
  if (legacyRegion || legacyComune || legacyComuneRegion) {
    const redirectTarget = territoriLegacyRedirectPath(query);
    if (redirectTarget) permanentRedirect(redirectTarget);
  }

  const regionName = regionNameFromSlug(regione);
  if (!regionName) notFound();

  const year = selectedYear(query.anno);
  const data = getSiopeMunicipalSnapshot(year);
  const isPartialYear = partialMonth(data) !== null;
  const regionRow = regionsByPerCapita(data).find((region) => region.region === regionName);
  if (!regionRow) notFound();

  const regionCode = istatCodeOfRegion(regionName);
  const geography = regionCode ? getRegionGeography(year, regionCode) : null;
  const perSquareKmCents = geography
    ? eurosPerSquareKilometreCents(Math.round(regionRow.value * 100), geography.surfaceSquareMetres)
    : null;
  const perSquareKm = perSquareKmCents === null ? null : perSquareKmCents / 100;

  const topMunicipalities = getSiopeMunicipalityPeerObservations(year)
    .filter((item) => item.region === regionName)
    .map((item) => ({
      name: item.name,
      province: item.province,
      total: item.totalCents / 100,
      perCapita: item.perCapitaCents === null ? null : item.perCapitaCents / 100,
    }))
    .sort((left, right) => right.total - left.total)
    .slice(0, 12);

  const cptAnchor = cptRegionAnchorOf(regionName);
  const explorerHref = `/territori?anno=${year}&misura=per-abitante&regione=${encodeURIComponent(regionName)}`;

  return (
    <main className={`shell page ${styles.page}`}>
      <div className={styles.intro}>
        <div className="page-intro">
          <p className="eyebrow">SIOPE · ${regionName}</p>
          <h1>Spesa pubblica in {regionName}: dati per Comune</h1>
          <p>
            Pagamenti di cassa dei Comuni per sede amministrativa ·{" "}
            <strong>{siopePeriod(data.year, data.latestMonth, isPartialYear)}</strong>
          </p>
        </div>
        <PeriodSelector activeYear={year} years={availableSiopeYears} pathname={`/territori/${regione}`} />
      </div>

      <dl className="stat-strip stat-strip-3 stat-overview" aria-label={`Sintesi ${regionName}`}>
        <div>
          <dt>Totale regione</dt>
          <dd>{compactEuro(regionRow.value)}</dd>
        </div>
        <div>
          <dt>Per abitante</dt>
          <dd>{regionRow.perCapita === null ? "Non disponibile" : `${integer(Math.round(regionRow.perCapita))} €/abitante`}</dd>
        </div>
        <div>
          <dt>Comuni nel rapporto</dt>
          <dd>{integer(regionRow.municipalitiesWithPopulation)} / {integer(regionRow.municipalities)}</dd>
        </div>
      </dl>

      <section className="panel">
        <h2 className="panel-title">
          <RegionCrest regionCode={regionCode} regionName={regionName} decorative /> {regionName}
        </h2>
        <p>
          In {regionName} i Comuni con movimenti SIOPE hanno pagato {compactEuro(regionRow.value)} nel periodo osservato.
          {perSquareKm !== null ? <> Sul territorio corrisponde a circa {integer(Math.round(perSquareKm))} € per km².</> : null}
        </p>
        <p>
          <Link prefetch={false} className="link-arrow" href={explorerHref}>Apri il grafico comparativo su tutti i Comuni</Link>
          {cptAnchor ? (
            <>
              {" · "}
              <Link prefetch={false} className="link-arrow" href={`/territori/fisco#${cptAnchor}`}>Conti Pubblici Territoriali 2023</Link>
            </>
          ) : null}
        </p>
      </section>

      <section className={`panel ${styles.municipalityPanel}`}>
        <h2 className="panel-title">Comuni con i pagamenti più alti</h2>
        <div className="table-scroll" role="region" aria-label={`Comuni di ${regionName} per totale pagamenti`} tabIndex={0}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Comune</th>
                <th scope="col" className="num">Totale</th>
                <th scope="col" className="num">Per abitante</th>
              </tr>
            </thead>
            <tbody>
              {topMunicipalities.map((municipality) => (
                <tr key={municipality.name}>
                  <th scope="row">
                    <Link prefetch={false} href={municipalityTerritoryPath(regionName, municipality.name)}>
                      {municipalityName(municipality.name)}
                    </Link>
                    <small>{municipality.province}</small>
                  </th>
                  <td className="num">{compactEuro(municipality.total)}</td>
                  <td className="num">
                    {municipality.perCapita === null ? "Non disponibile" : `${integer(Math.round(municipality.perCapita))} €/abitante`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="notice">
        <strong>Altri strumenti sul territorio</strong>
        <p>
          <Link prefetch={false} className="link-arrow" href={`/territori/irpef?regione=${encodeURIComponent(regionName)}`}>Redditi e IRPEF per Comune</Link>
          {" · "}
          <Link prefetch={false} className="link-arrow" href="/territori/confronto">Confronta Comuni simili</Link>
          {" · "}
          <Link prefetch={false} className="link-arrow" href="/territori">Mappa di tutte le regioni</Link>
        </p>
      </div>
      <RegionCrestAttribution />
      <p className={styles.note}>
        Fonte SIOPE · {data.source.siopeOwner}, scaricata il {longDate(data.source.observedAt)}.
      </p>
    </main>
  );
}
