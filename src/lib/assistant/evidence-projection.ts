import type { queryAnacOperatorAwards } from "@/lib/anac-operator-public-view";
import type { DatasetQuery } from "@/lib/mcp/catalog";
import { projectBudgetLawEvidence } from "@/lib/assistant/budget-law-evidence";
import type { BudgetLawMissionSeries } from "@/lib/bdap-legge-bilancio";
import { scaledFieldsAsRead, centsToEuroEvidence, EURO_EVIDENCE_NOTE, projectCentFields, projectEurostatCofogEvidence, projectIstatCofogEvidence, projectSsnEvidence, projectSsnHistoryEvidence } from "@/lib/assistant/monetary-evidence";

type CentralPaymentsCents = { attributedCents: number | null; attributedMonths: number[]; payer: string | null; knownTotalCents: number | null; pooled: { name: string; region: string | null; amountCents: number | null; note: string }[] };
const eurosOrNull = (value: number | null) => value === null ? null : centsToEuroEvidence(value);
function centralPaymentsInEuros({ attributedCents, knownTotalCents, pooled, ...rest }: CentralPaymentsCents) {
  return {
    ...rest,
    attributedEuros: eurosOrNull(attributedCents),
    knownTotalEuros: eurosOrNull(knownTotalCents),
    pooled: pooled.map(({ amountCents, ...pool }) => ({ ...pool, amountEuros: eurosOrNull(amountCents) })),
  };
}

/**
 * Adapt validated public responses to a bounded, unit-explicit model context. Whatever the dataset,
 * no scaled integer (cents, basis points…) reaches the model: asked to convert, it misplaced the decimal point.
 */
export function projectChatEvidence(query: DatasetQuery, data: unknown, prompt = ""): unknown {
  return scaledFieldsAsRead(projectDataset(query, data, prompt));
}

const TOP_MUNICIPALITIES = 10;

function projectDataset(query: DatasetQuery, data: unknown, prompt: string): unknown {
  if (!data || typeof data !== "object" || Array.isArray(data)) return data;
  if (query.dataset === "openbdap_legge_bilancio_storico") {
    return projectBudgetLawEvidence(query, data as BudgetLawMissionSeries, prompt);
  }
  // Public adapters validate these contracts before projection. Keep each unit
  // conversion tied to its dataset instead of guessing from arbitrary numbers.
  switch (query.dataset) {
    case "openbdap_ssn_conto_economico": return projectSsnEvidence(data as Parameters<typeof projectSsnEvidence>[0]);
    case "openbdap_ssn_storico_nazionale": return projectSsnHistoryEvidence(data as Parameters<typeof projectSsnHistoryEvidence>[0]);
    case "istat_cofog": return projectIstatCofogEvidence(data as Parameters<typeof projectIstatCofogEvidence>[0]);
    case "eurostat_cofog": return projectEurostatCofogEvidence(data as Parameters<typeof projectEurostatCofogEvidence>[0]);
  }
  if (query.dataset === "anac_operatori") {
    const result = data as ReturnType<typeof queryAnacOperatorAwards>;
    if (result.mode !== "detail") return data;
    return {
      ...result,
      rows: result.rows.map((row) => ({
        ...row,
        awards: row.awards.slice(0, 3),
        awardsReturned: Math.min(row.awards.length, 3),
        awardsOmittedFromPublished: row.awardsOmittedFromPublished + Math.max(0, row.awards.length - 3),
      })),
      chatProjection: {
        awardsLimit: 3,
        caveat: "La chat mostra al massimo 3 CIG recenti della scheda. awardsOmittedFromPublished conta i CIG pubblicati omessi; awardCount e attributedValue restano i valori completi dello snapshot. Non ricostruire il totale sommando questo campione.",
      },
    };
  }
  if (query.dataset === "mef_irpef_comunale") {
    return {
      ...projectCentFields(data) as Record<string, unknown>,
      chatProjection: {
        monetaryUnit: "EUR",
        caveat: `${EURO_EVIDENCE_NOTE} knownAmountEuros resta un importo noto parziale: non è il totale completo.`,
      },
    };
  }
  if (query.dataset === "siope_asl" || query.dataset === "siope_province" || query.dataset === "siope_regioni" || query.dataset === "siope_citta_metropolitane") {
    const result = data as { entityTotals?: { matched: number; entities: { amountCents: number | null; topTitles: { amountCents: number }[] }[]; caveat: string }; matchedRows?: number };
    if (!result.entityTotals) return data;
    // The yearly total answers «quanto spende»; monthly rows next to it invite a wrong partial sum.
    const { rows: _rows, ...rest } = data as Record<string, unknown>;
    void _rows;
    return {
      ...rest,
      entityTotals: {
        ...result.entityTotals,
        // The caveat names the fields of the projected evidence, which speaks euros.
        caveat: result.entityTotals.caveat.replaceAll("Cents", "Euros").replaceAll("in centesimi", "in euro"),
        entities: result.entityTotals.entities.map(({ amountCents, topTitles, centralPayments, ...entity }: { amountCents: number | null; topTitles: { amountCents: number }[]; centralPayments?: CentralPaymentsCents }) => ({
          ...entity,
          ...(centralPayments ? { centralPayments: centralPaymentsInEuros(centralPayments) } : {}),
          amountEuros: amountCents === null ? null : centsToEuroEvidence(amountCents),
          topTitles: topTitles.map(({ amountCents: titleCents, ...title }) => ({ ...title, amountEuros: centsToEuroEvidence(titleCents) })),
        })),
      },
      chatProjection: {
        monetaryUnit: "EUR",
        omittedSections: ["rows"],
        caveat: `${EURO_EVIDENCE_NOTE} Le righe mensili sono omesse: usa amountEuros di entityTotals per il totale annuo. Se c'è centralPayments, per «quanto spende» usa knownTotalEuros e spiega che comprende i pagamenti della centrale regionale; pooled è una gestione unica regionale da citare come avviso, mai da attribuire o sommare all'ASL.`,
      },
    };
  }
  const namedReceipts = query.dataset === "siope_entrate_comuni" && Boolean(query.query?.trim() || query.code?.trim());
  if (query.dataset === "openbdap_spesa_stato") {
    const asOf = (data as { verifiedCopyAsOf?: unknown }).verifiedCopyAsOf;
    if (typeof asOf === "string") {
      // Served from the receipt-pinned copy during an OpenBDAP outage: the date
      // must travel into the answer, or the reading pretends to be live.
      return { ...data, chatProjection: {
        caveat: `OpenBDAP non era raggiungibile: questi dati sono la copia verificata DVNS acquisita il ${asOf}. Cita la data della copia invece di presentare il dato come in tempo reale.`,
      } };
    }
    return data;
  }
  if (query.dataset !== "siope_comuni" && !namedReceipts) return data;
  if (Object.hasOwn(data, "municipalities")) {
    const result = data as { municipalities: { totalCents: number | null; perCapitaCents: number | null; perSquareKmCents: number | null; titles: { amountCents: number }[] }[] };
    const euros = (value: number | null) => value === null ? null : centsToEuroEvidence(value);
    // A named Comune needs its own receipts: the national block would only crowd the context.
    const { national: _national, ...rest } = data as Record<string, unknown>;
    void _national;
    return {
      ...(namedReceipts ? rest : data),
      municipalities: result.municipalities.map(({ totalCents, perCapitaCents, perSquareKmCents, titles, ...municipality }) => ({
        ...municipality,
        totalEuros: euros(totalCents),
        perCapitaEuros: euros(perCapitaCents),
        perSquareKmEuros: euros(perSquareKmCents),
        titles: titles.map(({ amountCents, ...title }) => ({ ...title, amountEuros: centsToEuroEvidence(amountCents) })),
      })),
      chatProjection: namedReceipts
        ? { monetaryUnit: "EUR", omittedSections: ["national"], caveat: `${EURO_EVIDENCE_NOTE} Sono gli incassi dei Comuni elencati: il totale nazionale è omesso.` }
        : { monetaryUnit: "EUR", caveat: EURO_EVIDENCE_NOTE },
    };
  }
  const omitted = new Set(["topMunicipalities", "topMunicipalitiesByValue", "topMunicipalitiesByPerCapita", "distribution", "territorialNormalization"]);
  const entries = Object.entries(data);
  const first = (key: string) => {
    const rows = (data as Record<string, unknown>)[key];
    return Array.isArray(rows) && rows.length ? (rows as Record<string, unknown>[]).slice(0, TOP_MUNICIPALITIES).map(({ name, province, region, population, value, perCapita }) => ({ name, province, region, population, value, perCapita })) : undefined;
  };
  const primiPerImporto = first("topMunicipalitiesByValue");
  const primiPerAbitante = first("topMunicipalitiesByPerCapita");
  return {
    ...Object.fromEntries(entries.filter(([key]) => !omitted.has(key))),
    ...(primiPerImporto ? { primiComuniPerImporto: primiPerImporto } : {}),
    ...(primiPerAbitante ? { primiComuniPerAbitante: primiPerAbitante } : {}),
    chatProjection: {
      omittedSections: entries.filter(([key]) => omitted.has(key)).map(([key]) => key),
      caveat: "Estratto degli aggregati contabili. primiComuniPerImporto e primiComuniPerAbitante sono solo i primi 10 (con filtro regionale, i Comuni della regione presenti tra i primi 100 nazionali): non sono una classifica di efficienza. I valori per abitante più alti vengono da Comuni molto piccoli, dove poche opere pesano molto: riporta sempre la popolazione. Mancano distribuzioni e misure per km². I conteggi activeSiopeMunicipalities, matchedToIpaRegion e unmatchedToIpaRegion si riferiscono all’anagrafica attiva; withMovements, withRegion e withoutRegion agli enti con movimenti. Non usare il denominatore degli enti attivi per withoutRegion. Con filtro regionale, totalPaid resta nazionale: il valore regionale è in regions. Non ricavare queste misure o classifiche dalle righe mancanti.",
    },
  };
}
