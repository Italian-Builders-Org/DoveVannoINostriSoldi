import type { SimulatoriParametro } from "@/lib/simulatori/contract";
import { parametroMap, parametroNumeric } from "@/lib/simulatori/contract";
import {
  REGOLA_ABOLIZIONE,
  REGOLA_ATTUALE,
  REGOLA_SCONTO_200,
  type SimulazioneSuperbolloInput,
} from "@/lib/simulatori/superbollo-engine";

export type ScenarioPresetId =
  | "sconto_185_200"
  | "abolizione_previsione_2027"
  | "abolizione_rgs_cassa"
  | "abolizione_rgs_con_ruoli"
  | "abolizione_recupero_estero";

export type ScenarioPreset = {
  id: ScenarioPresetId;
  titolo: string;
  descrizione: string;
  /** Chiavi parametro da sovrascrivere rispetto ai default del dataset */
  override?: Partial<Record<string, number>>;
  regolaMisura: SimulazioneSuperbolloInput["regolaMisura"];
  anniMisura: number[];
  costoStaticoAnno0: "emendamento" | "previsione310" | "rgs2839" | "rgs3218" | "zero";
};

export function buildInputFromParams(
  parametri: SimulatoriParametro[],
  preset: ScenarioPreset,
): SimulazioneSuperbolloInput {
  const map = parametroMap(parametri);
  const n = (chiave: string) => {
    if (preset.override && chiave in preset.override) {
      return preset.override[chiave] as number;
    }
    return parametroNumeric(map, chiave);
  };

  const orizzonte = Math.round(n("orizzonte_anni"));
  let costoPerAnno: number[];
  switch (preset.costoStaticoAnno0) {
    case "emendamento":
      costoPerAnno = [n("costo_emendamento_2027_mln"), 0, 0].slice(0, orizzonte);
      break;
    case "previsione310":
      costoPerAnno = Array.from({ length: orizzonte }, () => n("gettito_previsto_2027_mln"));
      break;
    case "rgs2839":
      costoPerAnno = Array.from({ length: orizzonte }, () => n("gettito_versato_2025_mln"));
      break;
    case "rgs3218":
      costoPerAnno = Array.from({ length: orizzonte }, () =>
        n("gettito_versato_2025_mln") + n("gettito_ruoli_2025_mln"),
      );
      break;
    case "zero":
      costoPerAnno = Array.from({ length: orizzonte }, () => 0);
      break;
    default:
      costoPerAnno = [0];
  }

  const mancati =
    preset.costoStaticoAnno0 === "emendamento" ? n("mancati_accertamenti_mln") : 0;

  const immatricolazioniBase =
    preset.id === "sconto_185_200"
      ? n("immatricolazioni_nuove_banda_185_200")
      : preset.id === "abolizione_recupero_estero"
        ? 0
        : n("immatricolazioni_nuove_soggette");

  return {
    regolaMisura: preset.regolaMisura,
    anniMisura: preset.anniMisura.filter((a) => a < orizzonte),
    orizzonteAnni: orizzonte,
    annoInizio: 2027,
    costoStaticoMlnPerAnno: costoPerAnno,
    mancatiAccertamentiMln: mancati,
    kw: preset.id === "sconto_185_200" ? n("kw_auto_tipo_banda") : n("kw_auto_tipo"),
    prezzoIvato:
      preset.id === "abolizione_recupero_estero"
        ? 180_000
        : preset.id === "sconto_185_200"
          ? n("prezzo_banda_185_200")
          : n("prezzo_tassate_proxy"),
    immatricolazioniBase,
    elasticita: preset.id === "abolizione_recupero_estero" ? 0 : n("elasticita"),
    periodoDetenzioneAnni: Math.round(n("periodo_detenzione_anni")),
    autoEsteroRecuperate:
      preset.id === "abolizione_recupero_estero" ? n("auto_estero_recuperate") || 1000 : 0,
    aliquote: {
      iva: n("iva_aliquota"),
      iptEuroPerKw: n("ipt_euro_per_kw"),
      iptFissoFino53Kw: 150.81,
      iptMaggiorazione: n("ipt_maggiorazione"),
      bolloEuroKwFino100: n("bollo_euro_kw_fino_100"),
      bolloEuroKwOltre100: n("bollo_euro_kw_oltre_100"),
    },
  };
}

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: "sconto_185_200",
    titolo: "Sconto 185-200 kW (emendamento relatori, solo 2027)",
    descrizione:
      "Costo statico da Sole 24 Ore (64,3 milioni nel 2027, più 5,1 di minori accertamenti). " +
      "La stima ufficiale non include comportamenti. L'emendamento non è ancora legge.",
    regolaMisura: REGOLA_SCONTO_200,
    anniMisura: [0],
    costoStaticoAnno0: "emendamento",
  },
  {
    id: "abolizione_previsione_2027",
    titolo: "Abolizione totale (base: previsione 2027 a legislazione vigente)",
    descrizione:
      "Perdita annua pari alla previsione di 310 milioni citata dalla relazione tecnica (Assestamento 2026). " +
      "Ipotesi: gettito costante per tre anni.",
    regolaMisura: REGOLA_ABOLIZIONE,
    anniMisura: [0, 1, 2],
    costoStaticoAnno0: "previsione310",
  },
  {
    id: "abolizione_rgs_cassa",
    titolo: "Abolizione totale (base: Rendiconto RGS, cassa 2025 art. 01)",
    descrizione:
      "Perdita annua pari ai 283,9 milioni versati nel 2025 sui capitoli 1220 e 1221 art. 01 (serie Rendiconto). " +
      "Esclude il recupero a ruoli. Ipotesi: costante per tre anni.",
    regolaMisura: REGOLA_ABOLIZIONE,
    anniMisura: [0, 1, 2],
    costoStaticoAnno0: "rgs2839",
  },
  {
    id: "abolizione_rgs_con_ruoli",
    titolo: "Abolizione totale (base: RGS cassa 2025 con ruoli)",
    descrizione:
      "Somma del versato ordinario (283,9 milioni) e del recupero a ruoli (37,9 milioni): 321,8 milioni. " +
      "Più vicina ai 326,2 milioni di Quattroruote, ma la differenza residua non è spiegata in questa versione.",
    regolaMisura: REGOLA_ABOLIZIONE,
    anniMisura: [0, 1, 2],
    costoStaticoAnno0: "rgs3218",
  },
  {
    id: "abolizione_recupero_estero",
    titolo: "Abolizione: quante immatricolazioni estero servirebbero?",
    descrizione:
      "Scenario illustrativo dell'argomento su X: nessuna elasticità, solo auto recuperate dall'estero. " +
      "Regola a regime attuale fino all'abolizione; prezzo e kW sono esempi, non medie di mercato.",
    regolaMisura: REGOLA_ABOLIZIONE,
    anniMisura: [0, 1, 2],
    costoStaticoAnno0: "previsione310",
    override: { kw_auto_tipo: 350, auto_estero_recuperate: 1000 },
  },
];

export function superbolloPerAutoOggi(kw: number, annoCostruzione: number, annoPagamento: number): number {
  return (
    Math.max(kw - REGOLA_ATTUALE.sogliaKw, 0) *
    REGOLA_ATTUALE.euroPerKw *
    (annoPagamento - annoCostruzione >= 21
      ? 0
      : annoPagamento - annoCostruzione >= 16
        ? 0.15
        : annoPagamento - annoCostruzione >= 11
          ? 0.3
          : annoPagamento - annoCostruzione >= 6
            ? 0.6
            : 1)
  );
}