import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { PeriodSelector } from "@/components/period-selector";
import { RegionCrest, RegionCrestAttribution } from "@/components/region-crest";
import { publicPageMetadata } from "@/lib/page-metadata";
import { compactEuro, exactEuro, integer, longDate, siopePeriod } from "@/lib/format";
import { municipalityName } from "@/lib/municipality-name";
import { istatCodeOfRegion } from "@/lib/italy-regions";
import {
  availableSiopeYears,
  getSiopeMunicipalSnapshot,
  partialMonth,
} from "@/lib/siope-snapshot";
import { getSiopeMunicipalityPeerObservations } from "@/lib/siope-municipality-detail";
import {
  municipalityFromSlug,
  regionNameFromSlug,
  regionTerritoryPath,
  territoriLegacyRedirectPath,
} from "@/lib/territory-slugs";
import styles from "../../territori.module.css";

type PageProps = {
  params: Promise<{ regione: string; comune: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function selectedYear(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] ?? "" : value ?? "";
  const parsed = /^\d{4}$/.test(raw) ? Number(raw) : Number.NaN;
  return availableSiopeYears.includes(parsed) ? parsed : availableSiopeYears[0];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { regione, comune } = await params;
  const regionName = regionNameFromSlug(regione);
  if (!regionName) {
    return publicPageMetadata({
      path: `/territori/${regione}/${comune}`,
      title: "Territorio non trovato",
      description: "Il Comune richiesto non è presente nel perimetro SIOPE di DVNS.",
    });
  }
  const year = availableSiopeYears[0];
  const municipality = municipalityFromSlug(year, regionName, comune);
  const displayName = municipality ? municipalityName(municipality.name) : comune;
  const path = `/territori/${regione}/${comune}` as const;
  const title = `Bilancio del Comune di ${displayName} | Dove Vanno I Nostri Soldi`;
  const description = `Pagamenti di cassa del Comune di ${displayName} (${regionName}): totali, valore per abitante e confronto con la regione. Dati SIOPE verificati.`;
  return publicPageMetadata({ path, title, description, alternates: { canonical: path } });
}

export default async function TerritoryMunicipalityPage({ params, searchParams }: PageProps) {
  const [{ regione, comune }, query] = await Promise.all([params, searchParams]);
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

  const municipality = municipalityFromSlug(year, regionName, comune);
  if (!municipality) notFound();

  const observation = getSiopeMunicipalityPeerObservations(year).find(
    (item) => item.taxCode === municipality.taxCode,
  );
  if (!observation) notFound();

  const displayName = municipalityName(municipality.name);
  const total = observation.totalCents / 100;
  const perCapita = observation.perCapitaCents === null ? null : observation.perCapitaCents / 100;
  const perSquareKm = observation.perSquareKmCents / 100;
  const population = observation.geography.residentPopulation;
  const surface = observation.geography.surfaceSquareKilometres;
  const regionCode = istatCodeOfRegion(regionName);

  return (
    <main className={`shell page ${styles.page}`}>
      <div className={styles.intro}>
        <div className="page-intro">
          <p className="eyebrow">
            <Link prefetch={false} href={regionTerritoryPath(regionName)}>{regionName}</Link> · SIOPE
          </p>
          <h1>Bilancio del Comune di {displayName}</h1>
          <p>
            Pagamenti di cassa osservati per {displayName} ({municipality.province}) ·{" "}
            <strong>{siopePeriod(data.year, data.latestMonth, isPartialYear)}</strong>
          </p>
        </div>
        <PeriodSelector activeYear={year} years={availableSiopeYears} pathname={`/territori/${regione}/${comune}`} />
      </div>

      <dl className="stat-strip stat-strip-3 stat-overview" aria-label={`Sintesi ${displayName}`}>
        <div>
          <dt>Totale pagamenti</dt>
          <dd>{compactEuro(total)}</dd>
        </div>
        <div>
          <dt>Per abitante</dt>
          <dd title={perCapita === null ? undefined : exactEuro(perCapita)}>
            {perCapita === null ? "Non disponibile" : `${integer(Math.round(perCapita))} €/abitante`}
          </dd>
        </div>
        <div>
          <dt>Per km²</dt>
          <dd>{integer(Math.round(perSquareKm))} €/km²</dd>
        </div>
      </dl>

      <section className="panel">
        <h2 className="panel-title">
          <RegionCrest regionCode={regionCode} regionName={regionName} decorative /> Contesto
        </h2>
        <p>
          {displayName} ha {population === null ? "popolazione non disponibile" : `${integer(population)} residenti`} su{" "}
          {surface.toLocaleString("it-IT", { maximumFractionDigits: 1 })} km². I valori riguardano i pagamenti SIOPE del periodo selezionato,
          non l&apos;intero bilancio comunale.
        </p>
        <p>
          <Link prefetch={false} className="link-arrow" href={`/territori/${regione}`}>Tutti i Comuni in {regionName}</Link>
          {" · "}
          <Link prefetch={false} className="link-arrow" href={`/territori/irpef?comune=${encodeURIComponent(displayName)}&regione=${encodeURIComponent(regionName)}`}>Redditi e IRPEF</Link>
        </p>
      </section>

      <div className="notice">
        <strong>Come leggere i dati</strong>
        <p>
          Turismo, pendolarismo e grandi cantieri possono alzare i pagamenti per abitante senza indicare sprechi.
          Confronta con Comuni simili su{" "}
          <Link prefetch={false} className="link-arrow" href="/territori/confronto">OpenCivitas</Link>.
        </p>
      </div>
      <RegionCrestAttribution />
      <p className={styles.note}>
        Fonte SIOPE · {data.source.siopeOwner}, scaricata il {longDate(data.source.observedAt)}.
      </p>
    </main>
  );
}