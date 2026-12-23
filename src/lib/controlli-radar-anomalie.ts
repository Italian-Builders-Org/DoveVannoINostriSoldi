import "server-only";

import {
  filterIndicatori,
  findIndicatore,
  formatIndicatoreValore,
  type AppaltiConcorrenzaData,
  type AppaltiConcorrenzaFonte,
  type AppaltiConcorrenzaIndicatore,
} from "@/lib/appalti-concorrenza";
import { tryLoadAppaltiConcorrenza } from "@/lib/appalti-concorrenza-store";
import { getMedicalDeviceSpendingHistory } from "@/lib/medical-device-editorial";
import { pnrrProjectMetadata } from "@/lib/pnrr-projects-index";
import { integer } from "@/lib/format";

function cell(row: AppaltiConcorrenzaIndicatore | undefined): string {
  return row ? formatIndicatoreValore(row) : "n.d.";
}

export const RADAR_DISCLAIMER =
  "Gli indicatori qui mostrati sono screening statistici su dati pubblici ufficiali. " +
  "Segnalano dove conviene approfondire, non accuse di illecito né sprechi accertati.";

const AFFIDAMENTI_FONTE = "anac_od_affidamenti_diretti";
const OFFERTA_UNICA_FONTE = "anac_od_offerta_unica";
const AGGIUDICATARI_FONTE = "anac_od_aggiudicatari";
const PERIODO_DIRETTI = "2019-2025";
const ANNI_OFFERTA = ["2019", "2020", "2021", "2022", "2023", "2024", "2025"] as const;
const SOGLIA_SERVIZI_EURO = 140_000;

export type RadarMetric = Readonly<{
  label: string;
  display: string;
  hint?: string;
}>;

export type RadarTableRow = Readonly<{
  key: string;
  primary: string;
  secondary?: string;
  cells: readonly string[];
}>;

export type RadarSeriesPoint = Readonly<{
  label: string;
  value: number;
  display: string;
}>;

export type RadarPillar = Readonly<{
  id: string;
  title: string;
  lead: string;
  period: string;
  limits: string;
  falsePositiveNotes: readonly string[];
  deepenHref: string;
  deepenLabel: string;
  extraLinks: readonly { href: string; label: string }[];
  metrics: readonly RadarMetric[];
  series?: readonly RadarSeriesPoint[];
  table?: Readonly<{ caption: string; headers: readonly string[]; rows: readonly RadarTableRow[] }>;
}>;

export type RadarFonteRef = Readonly<{
  id: string;
  nome: string;
  url: string;
  periodo: string;
}>;

export type ControlliRadarModel = Readonly<{
  available: boolean;
  disclaimer: string;
  reviewedNote: string;
  pillars: readonly RadarPillar[];
  fonti: readonly RadarFonteRef[];
  gaps: readonly string[];
}>;

function fasciaDa(categoria: string): number {
  return Number(categoria.split("-")[0]?.replace(/\./g, "").replace(/[^\d]/g, "") ?? Number.NaN);
}

function sumAffidamentiVicinoSoglia(
  rows: readonly AppaltiConcorrenzaIndicatore[],
  sottocategoria: string,
  soglia: number,
  bandEuro: number,
): number {
  return filterIndicatori(rows, {
    fonteId: AFFIDAMENTI_FONTE,
    periodo: "2023-2025",
    dimensione: "diretti_vicino_soglia",
    indicatore: "affidamenti",
  })
    .filter((row) => row.sottocategoria === sottocategoria)
    .reduce((sum, row) => {
      const da = fasciaDa(row.categoria);
      if (!Number.isFinite(da) || da < soglia - bandEuro || da >= soglia) return sum;
      return sum + (row.valore ?? 0);
    }, 0);
}

function topImprese(
  rows: readonly AppaltiConcorrenzaIndicatore[],
  dimensione: string,
  limit: number,
): RadarTableRow[] {
  const q = { fonteId: AFFIDAMENTI_FONTE, periodo: PERIODO_DIRETTI, dimensione };
  return filterIndicatori(rows, { ...q, indicatore: "affidamenti" })
    .sort((a, b) => (b.valore ?? 0) - (a.valore ?? 0) || a.categoria.localeCompare(b.categoria, "it"))
    .slice(0, limit)
    .map((row) => {
      const valore = findIndicatore(rows, {
        ...q,
        indicatore: "valore",
        categoria: row.categoria,
        sottocategoria: row.sottocategoria,
      });
      const stazioni = findIndicatore(rows, {
        ...q,
        indicatore: "stazioni_distinte",
        categoria: row.categoria,
        sottocategoria: row.sottocategoria,
      });
      return {
        key: `${row.categoria}|${row.sottocategoria}`,
        primary: row.categoria,
        cells: [cell(row), cell(valore), cell(stazioni)],
      };
    });
}

function offertaUnicaPerAnno(rows: readonly AppaltiConcorrenzaIndicatore[]): RadarSeriesPoint[] {
  const q = { fonteId: OFFERTA_UNICA_FONTE, dimensione: "offerta_unica_anno", categoria: "Tutte" };
  return ANNI_OFFERTA.map((anno) => {
    const gare = findIndicatore(rows, { ...q, periodo: anno, indicatore: "gare_offerta_unica" });
    const quota = findIndicatore(rows, { ...q, periodo: anno, indicatore: "quota_offerta_unica" });
    return {
      label: anno,
      value: gare?.valore ?? 0,
      display: quota ? `${cell(gare)} gare · quota ${cell(quota)}` : cell(gare),
    };
  });
}

function fonteRefs(data: AppaltiConcorrenzaData, ids: string[]): RadarFonteRef[] {
  return ids
    .map((id) => data.fonti.find((f) => f.id === id))
    .filter((f): f is AppaltiConcorrenzaFonte => f !== undefined)
    .map((f) => ({ id: f.id, nome: f.nome, url: f.url, periodo: f.periodo }));
}

function buildPillars(data: AppaltiConcorrenzaData): RadarPillar[] {
  const rows = data.indicatori;
  const frazGruppi = findIndicatore(rows, {
    fonteId: AFFIDAMENTI_FONTE,
    indicatore: "gruppi",
    periodo: "2024-2025",
    dimensione: "diretti_frazionamento",
    categoria: "Tutte le stazioni",
  });
  const frazAff = findIndicatore(rows, {
    fonteId: AFFIDAMENTI_FONTE,
    indicatore: "affidamenti",
    periodo: "2024-2025",
    dimensione: "diretti_frazionamento",
    categoria: "Tutte le stazioni",
  });
  const sotto140 = findIndicatore(rows, {
    fonteId: AFFIDAMENTI_FONTE,
    indicatore: "affidamenti",
    periodo: "2023-2025",
    dimensione: "diretti_vicino_soglia",
    categoria: "139.000-139.999 €",
    sottocategoria: "Servizi e forniture",
  });
  const a140 = findIndicatore(rows, {
    fonteId: AFFIDAMENTI_FONTE,
    indicatore: "affidamenti",
    periodo: "2023-2025",
    dimensione: "diretti_vicino_soglia",
    categoria: "140.000-140.999 €",
    sottocategoria: "Servizi e forniture",
  });
  const ultimi5k = sumAffidamentiVicinoSoglia(rows, "Servizi e forniture", SOGLIA_SERVIZI_EURO, 5_000);
  const diretti40000 = ["2019", "2020", "2021", "2022", "2023", "2024", "2025"].reduce(
    (sum, anno) =>
      sum +
      (findIndicatore(rows, {
        fonteId: AFFIDAMENTI_FONTE,
        indicatore: "diretti_da_40000",
        periodo: anno,
        dimensione: "diretti_anno",
      })?.valore ?? 0),
    0,
  );
  const sanitaTop = topImprese(rows, "diretti_impresa_sanita", 8);
  const impreseTop = topImprese(rows, "diretti_impresa", 6);

  const history = getMedicalDeviceSpendingHistory();
  const lastSpending = history.at(-1);
  const firstSpending = history[0];
  const spendingGrowth =
    firstSpending && lastSpending
      ? Number(lastSpending.spending) / Number(firstSpending.spending)
      : null;

  const offertaSerie = offertaUnicaPerAnno(rows);
  const offerta2025 = offertaSerie.at(-1);
  const offerta2019 = offertaSerie[0];
  const riaffLavori = findIndicatore(rows, {
    fonteId: AGGIUDICATARI_FONTE,
    indicatore: "quota_riaffidamento_stesso_operatore",
    periodo: "2026-Q1",
    dimensione: "natura",
    categoria: "Lavori",
  });

  const pnrr = pnrrProjectMetadata.coverage;

  return [
    {
      id: "sottosoglia",
      title: "Affidamenti diretti sotto soglia e frazionamento",
      lead:
        "Controlli ricorrenti su addensamento appena sotto la soglia legale, ripetizioni nello stesso mese e concentrazione verso poche imprese. I numeri arrivano dal dataset BDNCP elaborato da DVNS, con esclusioni esplicite (in house, adesioni, CIG cancellati).",
      period: "Affidamenti diretti 2019-2025 · fasce importo luglio 2023-2025 · frazionamento 2024-2025",
      limits:
        "La soglia varia per natura e per data di pubblicazione. Le ditte individuali sono contate ma non nominate. Un picco in fascia non prova elusione: può riflettere mercati omogenei o errori di importo.",
      falsePositiveNotes: [
        "Gli affidamenti in house sono esclusi dal perimetro ANAC usato qui; restano altrove nel contenzioso e nelle eccezioni.",
        "Grandi fornitori di sanità e energia possono comparire in classifica per volumi leciti: servono il dettaglio per CIG e il titolo del CPV.",
        "Accordi quadro e rinnovi pluriennali non sono distinti in questa tabella aggregata.",
      ],
      deepenHref: "/appalti/concorrenza#senza-gara-title",
      deepenLabel: "Tabelle complete su affidamenti senza gara",
      extraLinks: [
        { href: "/appalti/affidamenti-diretti", label: "Cerca un CIG o un affidamento diretto" },
        { href: "/dati", label: "Catalogo dati integrato" },
      ],
      metrics: [
        {
          label: "Affidamenti diretti da 40.000 € (2019-2025)",
          display: integer(Math.round(diretti40000)),
          hint: "Somma annuale, stesso perimetro ANAC",
        },
        {
          label: "Gruppi con più di un affidamento nello stesso mese (2024-2025)",
          display: cell(frazGruppi),
          hint: frazAff ? `${cell(frazAff)} affidamenti nei gruppi` : undefined,
        },
        {
          label: "Ultimi 5.000 € sotto i 140.000 € (servizi e forniture)",
          display: integer(Math.round(ultimi5k)),
          hint: "Somma delle fasce da 1.000 € tra 135.000 € e 139.999 €, luglio 2023-2025",
        },
        {
          label: "Fascia 139.000-139.999 € vs 140.000-140.999 €",
          display: `${cell(sotto140)} / ${cell(a140)}`,
          hint: "Affidamenti per fascia, servizi e forniture",
        },
      ],
      table: {
        caption: "Imprese con più affidamenti diretti da 40.000 € in sanità (CPV farmaci e dispositivi), 2019-2025",
        headers: ["Impresa", "Affidamenti", "Valore", "Stazioni appaltanti"],
        rows: sanitaTop,
      },
    },
    {
      id: "dispositivi",
      title: "Spesa per dispositivi medici e protesi per ASL",
      lead:
        "Confronti per territorio, dispositivo e fabbricante sulla spesa rilevata dal Ministero della Salute e sull'anagrafica BD/RDM. La spesa pubblicata è quella delle aziende sanitarie, non il fatturato dei produttori.",
      period: "Spesa rilevata 2018-2021 · anagrafica BD/RDM aggiornata al 14 settembre 2026",
      limits:
        "Ogni anno ha rettifiche e zeri distinti dagli importi mancanti. Il collegamento BD/RDM misura la qualità dell'anagrafica, non la spesa totale nazionale. Non esistono ancora file ministeriali pubblici post-2021 nel corpus DVNS.",
      falsePositiveNotes: [
        "Un dispositivo costoso può essere appropriato clinicamente: servono protocolli e volumi, non solo l'importo.",
        "Fabbricante e assemblatore nel dato ministeriale non coincidono sempre con il fornitore del CIG.",
        "SIOPE+ descrive pagamenti di cassa con perimetro diverso dalla spesa per dispositivo.",
      ],
      deepenHref: "/spese/sanita/dispositivi",
      deepenLabel: "Cerca dispositivi e aggregati per ASL",
      extraLinks: [
        { href: "/spese/sanita", label: "Panoramica spesa sanità" },
        { href: "/dati/salute-dispositivi-bdrdm", label: "Dataset anagrafica BD/RDM" },
      ],
      metrics: [
        {
          label: `Spesa rilevata nazionale (${lastSpending?.year ?? "2021"})`,
          display: lastSpending
            ? `${(Number(lastSpending.spending) / 1_000_000_000).toLocaleString("it-IT", { maximumFractionDigits: 2 })} mld €`
            : "n.d.",
          hint: "Somma delle righe nel perimetro ministeriale, prima delle rettifiche locali",
        },
        {
          label: "Variazione 2018-2021",
          display: spendingGrowth
            ? `×${spendingGrowth.toLocaleString("it-IT", { maximumFractionDigits: 2 })}`
            : "n.d.",
          hint: "Rapporto tra totali pubblicati, non deflazione né popolazione",
        },
        {
          label: "Righe spesa 2021 nel corpus",
          display: integer(846_878),
          hint: "Da snapshot editoriale verificato in repository",
        },
      ],
      series: history.map((point) => ({
        label: String(point.year),
        value: Number(point.spending),
        display: `${(Number(point.spending) / 1_000_000_000).toLocaleString("it-IT", { maximumFractionDigits: 2 })} mld €`,
      })),
    },
    {
      id: "salti",
      title: "Salti anno su anno, micro-imprese e gare con una sola offerta",
      lead:
        "Screening sulle gare con confronto tra operatori (escluse le negoziate senza pubblicazione e gli affidamenti diretti). L'incrocio con dimensione d'impresa dal Registro Imprese non è ancora nel corpus open: qui usiamo serie ANAC e avvertenze esplicite sui falsi positivi.",
      period: "Gare con esito 2019-2025 · riaffidamenti CPV 2025 vs gen-apr 2026",
      limits:
        "Un salto di valore può dipendere da un lotto unico grande, da un accordo quadro o da un rinnovo triennale. La quota di offerta unica non dimostra collusione.",
      falsePositiveNotes: [
        "Registro Imprese: accesso contrattuale, non redistribuito in DVNS (vedi docs/DATA_SOURCES.md).",
        "ATI e RTI mostrano il capogruppo: il dettaglio dei mandanti richiede il CIG.",
        "Società in house e partecipate possono vincere gare in posizione dominante legittima.",
        "Big Four e grandi studi professionali compaiono spesso in consulenze PA: confrontare capienza e regolamenti, non solo l'importo (studio società partecipate).",
      ],
      deepenHref: "/appalti/concorrenza#offerta-unica-title",
      deepenLabel: "Classifiche offerta unica e sanità",
      extraLinks: [
        { href: "/appalti/fornitori", label: "Cerca fornitori per ente" },
        { href: "/appalti/operatori", label: "Cerca un operatore economico" },
        { href: "/studi/societa-partecipate", label: "Studio consulenze e perdite partecipate" },
      ],
      metrics: [
        {
          label: "Gare con una sola offerta (2025)",
          display: offerta2025?.display ?? "n.d.",
        },
        {
          label: "Gare con una sola offerta (2019)",
          display: offerta2019?.display ?? "n.d.",
          hint: "Stesso perimetro ANAC, per confronto lungo",
        },
        {
          label: "Lotti lavori riaffidati allo stesso operatore del 2025 (gen-apr 2026)",
          display: cell(riaffLavori),
          hint: "Quota su lotti con stesso CPV, non tutti i contratti",
        },
      ],
      series: offertaSerie,
      table: {
        caption: "Imprese con più affidamenti diretti da 40.000 € (tutti i settori), per contestualizzare i salti",
        headers: ["Impresa", "Affidamenti", "Valore", "Stazioni"],
        rows: impreseTop,
      },
    },
    {
      id: "pnrr",
      title: "Catena PNRR: CUP, progetto, gara e aggiudicatario",
      lead:
        "Il catalogo PNRR su DVNS permette di partire dal codice CUP e risalire a finanziamenti dichiarati; OpenCUP e ANAC BDNCP completano il percorso verso appalti e soggetti quando i collegamenti esistono nel dato.",
      period: `Progetti ReGiS al ${pnrrProjectMetadata.referenceDate} · ${integer(pnrr.projectRows)} righe catalogo`,
      limits:
        "Finanziamento PNRR non è pagamento. CUP mancanti o misure non mappate restano visibili nei contatori di copertura. OpenCUP è in integrazione progressiva.",
      falsePositiveNotes: [
        "Un progetto PNRR può affidare tramite ente terzo: il CIG non compare sempre nello stesso record del CUP.",
        "Intermediari e ATI richiedono lettura del lotto e non del solo aggiudicatario di testa.",
        "Codici fiscali mascherati nel catalogo limitano l'incrocio automatico con il Registro Imprese.",
      ],
      deepenHref: "/pnrr",
      deepenLabel: "Esplora tutti i progetti PNRR",
      extraLinks: [
        { href: "/progetti", label: "Cerca per codice CUP" },
        { href: "/appalti/dettaglio", label: "Dettaglio appalto e fornitori" },
        { href: "/incarichi/pnrr", label: "Incarichi PNRR INDIRE" },
      ],
      metrics: [
        {
          label: "Registrazioni progetti PNRR",
          display: integer(pnrr.projectRows),
          hint: `${integer(pnrr.uniqueCups)} CUP distinti`,
        },
        {
          label: "Localizzazioni dichiarate",
          display: integer(pnrr.locationRows),
          hint: `${integer(pnrr.withoutLocations)} progetti senza localizzazione`,
        },
        {
          label: "CUP da collegare",
          display: integer(pnrr.missingCups),
          hint: "Nel catalogo integrato, non eliminati in silenzio",
        },
      ],
    },
  ];
}

const GAPS: readonly string[] = [
  "Registro Imprese (dimensione impresa, compagine): fonte ufficiale ma non ingestibile in open secondo la policy DVNS.",
  "Spesa dispositivi medici ministeriale dopo il 2021: verificare periodicamente il portale Salute open data per nuovi CSV.",
  "OpenCUP in produzione completa: join CUP-soggetti già catalogato, integrazione prodotto ancora soggetta a gate G1-G4.",
];

export async function buildControlliRadarAnomalie(): Promise<ControlliRadarModel> {
  const data = await tryLoadAppaltiConcorrenza();
  if (!data) {
    return {
      available: false,
      disclaimer: RADAR_DISCLAIMER,
      reviewedNote: "Indicatori appalti non leggibili in questo ambiente.",
      pillars: [],
      fonti: [],
      gaps: GAPS,
    };
  }

  const fonteIds = [AFFIDAMENTI_FONTE, OFFERTA_UNICA_FONTE, AGGIUDICATARI_FONTE];
  return {
    available: true,
    disclaimer: RADAR_DISCLAIMER,
    reviewedNote: `${integer(data.indicatori.length)} indicatori da ${integer(data.fonti.length)} fonti in dvns_appalti_concorrenza.`,
    pillars: buildPillars(data),
    fonti: fonteRefs(data, fonteIds),
    gaps: GAPS,
  };
}