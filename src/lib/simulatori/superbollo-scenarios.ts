import type { SimulatoriParametro } from "@/lib/simulatori/contract";
import { parametroMap, parametroNumeric } from "@/lib/simulatori/contract";
import {
  LEGGE_SUPERBOLLO,
  REGOLA_ABOLIZIONE,
  REGOLA_SCONTO_200,
  simulaSuperbollo,
  type SimulazioneSuperbolloInput,
} from "@/lib/simulatori/superbollo-engine";

export type ScenarioPresetId =
  | "sconto_185_200"
  | "abolizione"
  | "abolizione_recupero_estero";

export type ScenarioPreset = {
  id: ScenarioPresetId;
  titolo: string;
  /** Short label for the scenario switch. */
  etichetta: string;
  descrizione: string;
  /** Chiavi parametro da sovrascrivere rispetto ai default del dataset */
  override?: Partial<Record<string, number>>;
  regolaMisura: SimulazioneSuperbolloInput["regolaMisura"];
  anniMisura: number[];
  misuraPermanente: boolean;
  costoStaticoAnno0: "emendamento" | "abolizione" | "zero";
};

/** Which yearly revenue an abolition loses: the sources disagree, so the reader picks. */
export type BaseCostoAbolizione = "previsione_2027" | "incassato_2025" | "incassato_2025_ruoli";

export const BASI_COSTO_ABOLIZIONE: { id: BaseCostoAbolizione; etichetta: string; spiegazione: string }[] = [
  { id: "previsione_2027", etichetta: "Previsione 2027", spiegazione: "quanto lo Stato prevede di incassare nel 2027 con le regole attuali" },
  { id: "incassato_2025", etichetta: "Incassato 2025", spiegazione: "quanto lo Stato ha effettivamente incassato nel 2025 secondo il Rendiconto, escluse le cartelle" },
  { id: "incassato_2025_ruoli", etichetta: "Incassato 2025 con cartelle", spiegazione: "l'incassato 2025 più quanto recuperato con le cartelle da chi non aveva pagato negli anni precedenti" },
];

export function costoAnnuoAbolizione(parametri: SimulatoriParametro[], base: BaseCostoAbolizione): number {
  const map = parametroMap(parametri);
  const n = (chiave: string) => parametroNumeric(map, chiave);
  switch (base) {
    case "incassato_2025":
      return n("gettito_versato_2025_mln");
    case "incassato_2025_ruoli":
      return n("gettito_versato_2025_mln") + n("gettito_ruoli_2025_mln");
    default:
      return n("gettito_previsto_2027_mln");
  }
}

export function buildInputFromParams(
  parametri: SimulatoriParametro[],
  preset: ScenarioPreset,
  base: BaseCostoAbolizione = "previsione_2027",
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
    case "abolizione": {
      const annuo = costoAnnuoAbolizione(parametri, base);
      costoPerAnno = Array.from({ length: orizzonte }, () => annuo);
      break;
    }
    case "zero":
      costoPerAnno = Array.from({ length: orizzonte }, () => 0);
      break;
    default:
      costoPerAnno = [0];
  }

  const mancati =
    preset.costoStaticoAnno0 === "emendamento" ? n("mancati_accertamenti_mln") : 0;

  const esteroEsempio = preset.id === "abolizione_recupero_estero";
  const immatricolazioniBase =
    preset.id === "sconto_185_200"
      ? n("immatricolazioni_nuove_banda_185_200")
      : esteroEsempio
        ? 0
        : n("immatricolazioni_nuove_soggette");

  return {
    regolaMisura: preset.regolaMisura,
    // Una misura permanente vale in ogni anno dell'orizzonte scelto, anche oltre i tre del preset.
    anniMisura: preset.misuraPermanente
      ? Array.from({ length: orizzonte }, (_, anno) => anno)
      : preset.anniMisura.filter((a) => a < orizzonte),
    misuraPermanente: preset.misuraPermanente,
    orizzonteAnni: orizzonte,
    annoInizio: 2027,
    costoStaticoMlnPerAnno: costoPerAnno,
    mancatiAccertamentiMln: mancati,
    kw:
      preset.id === "sconto_185_200"
        ? n("kw_auto_tipo_banda")
        : esteroEsempio
          ? n("kw_esempio_estero")
          : n("kw_auto_tipo"),
    prezzoIvato: esteroEsempio
      ? n("prezzo_esempio_estero")
      : preset.id === "sconto_185_200"
          ? n("prezzo_banda_185_200")
          : n("prezzo_tassate_proxy"),
    immatricolazioniBase,
    elasticita: esteroEsempio ? 0 : n("elasticita"),
    periodoDetenzioneAnni: Math.round(n("periodo_detenzione_anni")),
    autoEsteroRecuperate: esteroEsempio ? n("auto_estero_esempio") : n("auto_estero_recuperate"),
    quotaIvaAggiuntiva: n("quota_iva_aggiuntiva"),
    aliquote: {
      iva: n("iva_aliquota"),
      iptEuroPerKw: n("ipt_euro_per_kw"),
      iptFissoFino53Kw: n("ipt_fisso_fino_53kw"),
      iptMaggiorazione: n("ipt_maggiorazione"),
      bolloEuroKwFino100: n("bollo_euro_kw_fino_100"),
      bolloEuroKwOltre100: n("bollo_euro_kw_oltre_100"),
    },
  };
}

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: "sconto_185_200",
    titolo: "Sconto 185-200 kW (legge di bilancio, solo 2027)",
    etichetta: "Sconto 185-200 kW",
    descrizione:
      "Nel 2027 le auto tra 185 e 200 kW non pagano il superbollo. Il costo è quello stimato dalla relazione tecnica e riportato dal Sole 24 Ore, che non considera effetti sulle vendite. Lo prevede la legge di bilancio 2027, comma 147.",
    regolaMisura: REGOLA_SCONTO_200,
    anniMisura: [0],
    misuraPermanente: false,
    costoStaticoAnno0: "emendamento",
  },
  {
    id: "abolizione",
    titolo: "Abolizione del superbollo",
    etichetta: "Abolizione",
    descrizione:
      "Il superbollo viene abolito per tutte le auto. Il costo dipende dalla stima di gettito che scegli: le fonti non coincidono, quindi puoi scegliere tu la base di calcolo.",
    regolaMisura: REGOLA_ABOLIZIONE,
    anniMisura: [0, 1, 2],
    misuraPermanente: true,
    costoStaticoAnno0: "abolizione",
  },
  {
    id: "abolizione_recupero_estero",
    titolo: "Abolizione: e se tornassero le auto con targa estera?",
    etichetta: "Abolizione e auto dall'estero",
    descrizione:
      "È la tesi circolata sui social: nessuna vendita in più, ma il ritorno in Italia di auto che oggi circolano con targa estera. Potenza, prezzo e numero delle auto sono valori di esempio, che puoi modificare.",
    regolaMisura: REGOLA_ABOLIZIONE,
    anniMisura: [0, 1, 2],
    misuraPermanente: true,
    costoStaticoAnno0: "abolizione",
  },
];

/**
 * The engine encodes the law (threshold, euro per kW, age brackets) as constants; the snapshot
 * carries the same values with their sources. A mismatch means one of the two is stale, so the
 * page refuses to compute instead of showing numbers built on a different rule than it cites.
 */
export function verificaLeggeSuperbollo(parametri: SimulatoriParametro[]): void {
  const map = parametroMap(parametri);
  const attesi: Record<string, number> = {
    soglia_kw: LEGGE_SUPERBOLLO.sogliaKw,
    soglia_kw_emendamento_2027: REGOLA_SCONTO_200.sogliaKw,
    euro_per_kw: LEGGE_SUPERBOLLO.euroPerKw,
    fattore_anni_0_5: LEGGE_SUPERBOLLO.fattoriEta[0].fattore,
    fattore_anni_6_10: LEGGE_SUPERBOLLO.fattoriEta[1].fattore,
    fattore_anni_11_15: LEGGE_SUPERBOLLO.fattoriEta[2].fattore,
    fattore_anni_16_20: LEGGE_SUPERBOLLO.fattoriEta[3].fattore,
    fattore_anni_21_piu: LEGGE_SUPERBOLLO.fattoriEta[4].fattore,
  };
  for (const [chiave, atteso] of Object.entries(attesi)) {
    const valore = parametroNumeric(map, chiave);
    if (valore !== atteso) {
      throw new Error(`parametro ${chiave}: snapshot ${valore}, motore ${atteso}`);
    }
  }
}

export type RigaCosaCambia = {
  voce: "Regola ordinaria" | "Con questa misura" | "Per quanto tempo" | "Quanto costa allo Stato" | "Effetti non economici";
  testo: string;
};

const numeroIt = (v: number, decimali = 1) =>
  v.toLocaleString("it-IT", { maximumFractionDigits: decimali, useGrouping: "always" });

/**
 * Plain-language explanation of what a scenario changes compared with today.
 * Every number is read from the snapshot parameters so the text can never
 * drift from the values the engine uses.
 */
export function cosaCambia(
  id: ScenarioPresetId,
  parametri: SimulatoriParametro[],
  base: BaseCostoAbolizione = "previsione_2027",
): RigaCosaCambia[] {
  const map = parametroMap(parametri);
  const n = (chiave: string) => parametroNumeric(map, chiave);
  const soglia = numeroIt(n("soglia_kw"));
  const sogliaEmendamento = numeroIt(n("soglia_kw_emendamento_2027"));
  const kwSconto = n("soglia_kw_emendamento_2027") - n("soglia_kw");
  const oggi: RigaCosaCambia = {
    voce: "Regola ordinaria",
    testo: `Chi possiede un'auto con più di ${soglia} kW paga ogni anno ${numeroIt(n("euro_per_kw"))} euro per ogni kW oltre la soglia. L'importo si riduce dopo 5, 10 e 15 anni dalla costruzione e si azzera dopo 20.`,
  };
  const perSempre: RigaCosaCambia = {
    voce: "Per quanto tempo",
    testo: "In modo permanente: il simulatore conta il costo per ogni anno dell'orizzonte scelto, ipotizzando un gettito costante.",
  };
  const baseScelta = BASI_COSTO_ABOLIZIONE.find((b) => b.id === base) ?? BASI_COSTO_ABOLIZIONE[0];
  const costoAbolizione: RigaCosaCambia = {
    voce: "Quanto costa allo Stato",
    testo: `${numeroIt(costoAnnuoAbolizione(parametri, base))} milioni all'anno: ${baseScelta.spiegazione}.`,
  };
  const ambienteAbolizione: RigaCosaCambia = {
    voce: "Effetti non economici",
    testo: "Viene meno l'incentivo a scegliere auto di potenza minore: secondo uno studio il superbollo ha ridotto potenza ed emissioni di CO2 delle auto nuove (vedi più sotto la sezione «Effetti non economici»). Per sicurezza e spazio stradale non esistono dati suddivisi per potenza, quindi il simulatore non li considera.",
  };

  switch (id) {
    case "sconto_185_200":
      return [
        oggi,
        {
          voce: "Con questa misura",
          testo: `La soglia sale a ${sogliaEmendamento} kW. Le auto tra ${soglia} e ${sogliaEmendamento} kW non pagano nulla; quelle oltre i ${sogliaEmendamento} kW pagano su ${numeroIt(kwSconto)} kW in meno, cioè ${numeroIt(n("euro_per_kw") * kwSconto, 0)} euro in meno all'anno se hanno meno di 6 anni. Lo prevede la legge di bilancio 2027, comma 147.`,
        },
        {
          voce: "Per quanto tempo",
          testo: "Solo per il 2027. Dal 2028 tornano le regole ordinarie, quindi chi compra un'auto risparmia un solo anno di superbollo.",
        },
        {
          voce: "Quanto costa allo Stato",
          testo: `${numeroIt(n("costo_emendamento_2027_mln"))} milioni nel 2027, più ${numeroIt(n("mancati_accertamenti_mln"))} milioni di minori accertamenti, secondo i numeri della relazione tecnica riportati dal Sole 24 Ore.`,
        },
        {
          voce: "Effetti non economici",
          testo: "Valendo un solo anno, è difficile che lo sconto cambi il tipo di auto acquistate: anche l'effetto su potenza ed emissioni di CO2 delle auto nuove resta quindi limitato.",
        },
      ];
    case "abolizione":
      return [
        oggi,
        {
          voce: "Con questa misura",
          testo: "Il superbollo viene abolito per tutte le auto. Bollo regionale e IPT restano invariati.",
        },
        perSempre,
        costoAbolizione,
        ambienteAbolizione,
      ];
    case "abolizione_recupero_estero":
      return [
        oggi,
        {
          voce: "Con questa misura",
          testo: `Il superbollo viene abolito. Qui si verifica la tesi circolata sui social: nessuno compra auto in più, ma ogni anno ${numeroIt(n("auto_estero_esempio"), 0)} auto che oggi circolano con targa estera tornano in Italia (esempio: ${numeroIt(n("kw_esempio_estero"), 0)} kW, ${numeroIt(n("prezzo_esempio_estero"), 0)} euro). Su queste auto lo Stato non incassa il superbollo, perché è abolito; Regioni e Province incassano invece bollo e IPT.`,
        },
        perSempre,
        costoAbolizione,
        ambienteAbolizione,
      ];
  }
}

export type PuntoCurva = { x: number; saldoStatoMln: number; saldoPubblicoMln: number };

/**
 * Saldo dello Stato e pubblico al variare di un solo parametro, a parità degli altri.
 * Usa l'intervallo dichiarato nello snapshot; se manca restituisce [] invece di inventare una scala.
 */
export function curvaSaldo(
  parametri: SimulatoriParametro[],
  preset: ScenarioPreset,
  valori: Record<string, number>,
  base: BaseCostoAbolizione,
  chiave: string,
  punti = 19,
): PuntoCurva[] {
  const p = parametri.find((x) => x.chiave === chiave);
  if (!p || p.valoreMin === null || p.valoreMax === null || p.valoreMax <= p.valoreMin || punti < 2) return [];
  const { valoreMin: min, valoreMax: max } = p;
  return Array.from({ length: punti }, (_, i) => {
    const x = i === punti - 1 ? max : min + ((max - min) * i) / (punti - 1);
    const out = simulaSuperbollo(buildInputFromParams(parametri, { ...preset, override: { ...valori, [chiave]: x } }, base));
    return { x, saldoStatoMln: out.saldoStatoMln, saldoPubblicoMln: out.saldoPubblicoMln };
  });
}

/** Assumptions about how people react to the abolition; car counts are per year. */
export type IpotesiAbolizione = {
  elasticita: number;
  quotaIva: number;
  /** Cars with foreign plates that come back. */
  autoEstero: number;
  /** Used cars sold in Italy instead of being exported. */
  autoUsate: number;
};
export type NomeIpotesi = "prudente" | "intermedia" | "ottimista";

/**
 * From "nobody changes behaviour" to every range at its most favourable end. The middle case is the
 * arithmetic midpoint, not a forecast: no source says where in the range the truth is.
 */
export function ipotesiAbolizione(
  parametri: SimulatoriParametro[],
  autoUsateMax: number,
): Record<NomeIpotesi, IpotesiAbolizione> {
  if (!Number.isFinite(autoUsateMax) || autoUsateMax < 0) throw new RangeError(`autoUsateMax non valido: ${autoUsateMax}`);
  const max = (chiave: string) => {
    const valore = parametri.find((p) => p.chiave === chiave)?.valoreMax;
    if (valore === null || valore === undefined) throw new Error(`parametro ${chiave}: intervallo mancante`);
    return valore;
  };
  const ottimista = {
    elasticita: max("elasticita"),
    quotaIva: max("quota_iva_aggiuntiva"),
    autoEstero: max("auto_estero_recuperate"),
    autoUsate: autoUsateMax,
  };
  return {
    prudente: { elasticita: 0, quotaIva: 0, autoEstero: 0, autoUsate: 0 },
    intermedia: {
      elasticita: ottimista.elasticita / 2,
      quotaIva: ottimista.quotaIva / 2,
      autoEstero: ottimista.autoEstero / 2,
      autoUsate: ottimista.autoUsate / 2,
    },
    ottimista,
  };
}

export type ContoAbolizione = {
  anni: number;
  statoMln: number;
  regioniMln: number;
  provinceMln: number;
  totaleMln: number;
};

/** Net effect of the abolition for each level of government over the default horizon. */
export function contoAbolizione(parametri: SimulatoriParametro[], ipotesi: IpotesiAbolizione): ContoAbolizione {
  const preset = SCENARIO_PRESETS.find((s) => s.id === "abolizione")!;
  const input = buildInputFromParams(parametri, {
    ...preset,
    override: {
      elasticita: ipotesi.elasticita,
      quota_iva_aggiuntiva: ipotesi.quotaIva,
      // Without the superbollo a used car that stays pays what a returning one pays: registration
      // tax when it changes hands and the regional tax every year. Neither brings new VAT.
      auto_estero_recuperate: ipotesi.autoEstero + ipotesi.autoUsate,
    },
  });
  const out = simulaSuperbollo(input);
  return {
    anni: input.orizzonteAnni,
    statoMln: out.saldoStatoMln,
    regioniMln: out.gettitoIndottoMln.regioni,
    provinceMln: out.gettitoIndottoMln.province,
    totaleMln: out.saldoPubblicoMln,
  };
}
