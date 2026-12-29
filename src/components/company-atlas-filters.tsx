"use client";

import { useTransition } from "react";
import atlas from "./atlas-filters.module.css";
import { ActiveFilters } from "./active-filters";
import { usePathname, useRouter } from "next/navigation";
import type { CompanyAtlasFilters as AtlasFilters } from "@/lib/company-atlas";
import { longDate } from "@/lib/format";

type SelectOption = Readonly<{ id: string; label: string }>;

function sectorChoiceLabel(id: string, label: string) {
  if (id.toLowerCase() === "all") return label;
  if (id.localeCompare(label, "it", { sensitivity: "accent" }) === 0) return label;
  return `${id} · ${label}`;
}

const ISTAT_METRIC_IDS = new Set([
  "turnover",
  "istat_local_units",
  "istat_employees",
  "istat_value_added",
  "istat_value_added_per_employee",
  "istat_turnover_per_employee",
]);

type CompanyAtlasFiltersProps = Readonly<{
  filters: Required<Pick<AtlasFilters, "metric" | "period" | "region" | "sector" | "band">>;
  metrics: SelectOption[];
  periods: SelectOption[];
  regions: SelectOption[];
  sectors: SelectOption[];
  bands: SelectOption[];
  showBand: boolean;
  sectorLabel?: string;
}>;

export function CompanyAtlasFilters({
  filters,
  metrics,
  periods,
  regions,
  sectors,
  bands,
  showBand,
  sectorLabel = "Settore ATECO 2025",
}: CompanyAtlasFiltersProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  function updateFilter(key: string, value: string) {
    const params = new URLSearchParams(window.location.search);
    if (!value || value === "all") params.delete(key);
    else params.set(key, value);

    if (key === "metric") {
      params.delete("period");
      params.delete("band");
      // ATECO 2025 sections and ISTAT macro-sectors are different domains.
      if (ISTAT_METRIC_IDS.has(value) !== ISTAT_METRIC_IDS.has(filters.metric)) {
        params.delete("sector");
      }
    }

    const query = params.toString();
    startTransition(() => router.push(query ? `${pathname}?${query}` : pathname, { scroll: false }));
  }

  function resetFilters() {
    const params = new URLSearchParams(window.location.search);
    for (const key of ["region", "sector", "band"]) params.delete(key);
    const query = params.toString();
    startTransition(() => router.push(query ? `${pathname}?${query}` : pathname, { scroll: false }));
  }

  return (
    <section aria-busy={pending} className={atlas.filters} aria-label="Filtra i dati delle imprese">
      <div className={`filter-grid ${atlas.controlGrid}`}>
        <label>
          <span>Dato da confrontare</span>
          <select
            disabled={pending}
            value={filters.metric}
            onChange={(event) => updateFilter("metric", event.target.value)}
            data-atlas-filter="metric"
          >
            {metrics.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
        <label>
          <span>Periodo</span>
          <select
            disabled={pending}
            value={filters.period}
            onChange={(event) => updateFilter("period", event.target.value)}
            data-atlas-filter="period"
          >
            {periods.map((option) => <option key={option.id} value={option.id}>{/^\d{4}-\d{2}-\d{2}$/.test(option.label) ? longDate(option.label) : option.label}</option>)}
          </select>
        </label>
        <label>
          <span>Regione</span>
          <select
            disabled={pending}
            value={filters.region}
            onChange={(event) => updateFilter("region", event.target.value)}
            data-atlas-filter="region"
          >
            <option value="all">Tutta Italia</option>
            {regions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
        <label>
          <span>{sectorLabel}</span>
          <select
            disabled={pending}
            value={filters.sector}
            onChange={(event) => updateFilter("sector", event.target.value)}
            data-atlas-filter="sector"
          >
            <option value="all">Tutti i settori</option>
            {sectors.filter((option) => option.id.toLowerCase() !== "all").map((option) => (
              <option key={option.id} value={option.id}>
                {sectorChoiceLabel(option.id, option.label)}
              </option>
            ))}
          </select>
        </label>
        {showBand ? (
          <label>
            <span>Fascia valore produzione</span>
            <select
            disabled={pending}
              value={filters.band}
              onChange={(event) => updateFilter("band", event.target.value)}
              data-atlas-filter="band"
            >
              <option value="all">Tutte le fasce</option>
              {bands.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </label>
        ) : null}
      </div>
      <ActiveFilters pending={pending} onRemove={(key) => updateFilter(key, "all")} onReset={resetFilters}
        filters={[
          { key: "region", value: filters.region, options: regions },
          { key: "sector", value: filters.sector, options: sectors },
          { key: "band", value: filters.band, options: bands }
        ].filter((item) => item.value !== "all" && (item.key !== "band" || showBand)).map((item) => ({
          key: item.key, label: item.options.find((option) => option.id === item.value)?.label ?? item.value,
        }))} />
    </section>
  );
}
