/**
 * Motore puro per il simulatore superbollo. Stime e scenari: non presentare l'output come dato osservato.
 * Il simulatore Legge di Bilancio (/spese/legge-di-bilancio) resta separato: lavora su stanziamenti OpenBDAP,
 * non su gettiti fiscali. Qui si modellano tributi e gettiti indotti da nuove immatricolazioni.
 */

export type NaturaValore = "dato" | "derivato" | "stima_fonte" | "ipotesi";

export type RegolaSuperbollo = {
  sogliaKw: number;
  euroPerKw: number;
};

/** Legge vigente e fasce di eta (Agenzia Entrate, ACI; DL 98/2011, DL 201/2011). */
export const LEGGE_SUPERBOLLO = {
  sogliaKw: 185,
  euroPerKw: 20,
  fattoriEta: [
    { daAnni: 0, fattore: 1 },
    { daAnni: 6, fattore: 0.6 },
    { daAnni: 11, fattore: 0.3 },
    { daAnni: 16, fattore: 0.15 },
    { daAnni: 21, fattore: 0 },
  ],
} as const;

export const REGOLA_ATTUALE: RegolaSuperbollo = {
  sogliaKw: LEGGE_SUPERBOLLO.sogliaKw,
  euroPerKw: LEGGE_SUPERBOLLO.euroPerKw,
};

export const REGOLA_SCONTO_200: RegolaSuperbollo = { sogliaKw: 200, euroPerKw: 20 };

export const REGOLA_ABOLIZIONE: RegolaSuperbollo = {
  sogliaKw: Number.POSITIVE_INFINITY,
  euroPerKw: 0,
};

export function fattoreEta(annoPagamento: number, annoCostruzione: number): number {
  const delta = annoPagamento - annoCostruzione;
  let f = 1;
  for (const fascia of LEGGE_SUPERBOLLO.fattoriEta) {
    if (delta >= fascia.daAnni) f = fascia.fattore;
  }
  return f;
}

export function superbolloAuto(params: {
  kw: number;
  annoCostruzione: number;
  annoPagamento: number;
  regola?: RegolaSuperbollo;
}): number {
  const regola = params.regola ?? REGOLA_ATTUALE;
  const eccedenza = Math.max(params.kw - regola.sogliaKw, 0);
  return eccedenza * regola.euroPerKw * fattoreEta(params.annoPagamento, params.annoCostruzione);
}

export type AliquoteIndotte = {
  iva: number;
  iptEuroPerKw: number;
  iptFissoFino53Kw: number;
  iptMaggiorazione: number;
  bolloEuroKwFino100: number;
  bolloEuroKwOltre100: number;
};

export const ALIQUOTE_INDOTTE_DEFAULT: AliquoteIndotte = {
  iva: 0.22,
  iptEuroPerKw: 3.51,
  iptFissoFino53Kw: 150.81,
  iptMaggiorazione: 0.3,
  bolloEuroKwFino100: 2.58,
  bolloEuroKwOltre100: 3.87,
};

export function bolloRegionale(kw: number, aliquote: AliquoteIndotte = ALIQUOTE_INDOTTE_DEFAULT): number {
  return (
    Math.min(kw, 100) * aliquote.bolloEuroKwFino100 +
    Math.max(kw - 100, 0) * aliquote.bolloEuroKwOltre100
  );
}

export function ipt(kw: number, aliquote: AliquoteIndotte = ALIQUOTE_INDOTTE_DEFAULT): number {
  const base = kw <= 53 ? aliquote.iptFissoFino53Kw : aliquote.iptEuroPerKw * kw;
  return base * (1 + aliquote.iptMaggiorazione);
}

/** Prezzo al cliente IVA inclusa -> IVA (stima se il prezzo include anche IPT). */
export function ivaDaPrezzoIvato(
  prezzoIvato: number,
  aliquotaIva = ALIQUOTE_INDOTTE_DEFAULT.iva,
): number {
  return (prezzoIvato * aliquotaIva) / (1 + aliquotaIva);
}

export type SimulazioneSuperbolloInput = {
  regolaMisura: RegolaSuperbollo;
  /** Anni offset 0.. orizzonte-1 in cui la misura e attiva */
  anniMisura: number[];
  orizzonteAnni: number;
  annoInizio: number;
  /** Costo statico per anno (mln euro) */
  costoStaticoMlnPerAnno: number[];
  mancatiAccertamentiMln: number;
  kw: number;
  prezzoIvato: number;
  immatricolazioniBase: number;
  elasticita: number;
  periodoDetenzioneAnni: number;
  autoEsteroRecuperate: number;
  aliquote?: AliquoteIndotte;
};

export type SimulazioneSuperbolloOutput = {
  costoStaticoMln: number;
  autoAggiuntiveAnno: number;
  autoDaElasticita: number;
  autoDaEstero: number;
  gettitoIndottoMln: number;
  saldoNettoMln: number;
  valorePerAutoPrimoAnno: number;
  valorePerAutoOrizzonte: number;
  pareggioAutoAnno: number | null;
  note: string[];
};

function regolaAnno(input: SimulazioneSuperbolloInput, offset: number): RegolaSuperbollo {
  return input.anniMisura.includes(offset) ? input.regolaMisura : REGOLA_ATTUALE;
}

export function valorePerAutoAggiuntiva(input: SimulazioneSuperbolloInput, coorteOffset: number): number {
  const aliquote = input.aliquote ?? ALIQUOTE_INDOTTE_DEFAULT;
  let totale = ivaDaPrezzoIvato(input.prezzoIvato, aliquote.iva) + ipt(input.kw, aliquote);
  for (let t = coorteOffset; t < input.orizzonteAnni; t++) {
    totale += bolloRegionale(input.kw, aliquote);
    totale += superbolloAuto({
      kw: input.kw,
      annoCostruzione: input.annoInizio + coorteOffset,
      annoPagamento: input.annoInizio + t,
      regola: regolaAnno(input, t),
    });
  }
  return totale;
}

export function simulaSuperbollo(input: SimulazioneSuperbolloInput): SimulazioneSuperbolloOutput {
  const note: string[] = [];
  const coorti = input.anniMisura.filter((t) => t < input.orizzonteAnni);

  let deltaSuperbolloPeriodo = 0;
  for (let k = 0; k < input.periodoDetenzioneAnni; k++) {
    const annoPagamento = 2000 + k;
    const attuale = superbolloAuto({
      kw: input.kw,
      annoCostruzione: 2000,
      annoPagamento,
      regola: REGOLA_ATTUALE,
    });
    const conMisura = superbolloAuto({
      kw: input.kw,
      annoCostruzione: 2000,
      annoPagamento,
      regola: input.regolaMisura,
    });
    deltaSuperbolloPeriodo += attuale - conMisura;
  }
  const variazioneRelativa = input.prezzoIvato > 0 ? deltaSuperbolloPeriodo / input.prezzoIvato : 0;
  const autoDaElasticita = input.immatricolazioniBase * input.elasticita * variazioneRelativa;
  const autoDaEstero = input.autoEsteroRecuperate;
  const autoAggiuntiveAnno = autoDaElasticita + autoDaEstero;

  let gettitoIndotto = 0;
  for (const c of coorti) {
    gettitoIndotto += autoAggiuntiveAnno * valorePerAutoAggiuntiva(input, c);
  }

  const costoStaticoMln =
    input.costoStaticoMlnPerAnno.slice(0, input.orizzonteAnni).reduce((a, b) => a + b, 0) +
    input.mancatiAccertamentiMln;

  const valorePrimoAnno = valorePerAutoAggiuntiva({ ...input, orizzonteAnni: 1 }, 0);
  const valoreOrizzonte = coorti.length
    ? coorti.reduce((sum, c) => sum + valorePerAutoAggiuntiva(input, c), 0)
    : 0;
  const pareggioAutoAnno = valoreOrizzonte > 0 ? (costoStaticoMln * 1e6) / valoreOrizzonte : null;

  if (autoDaEstero === 0) {
    note.push(
      "Nessun recupero dall'estero nel default: non esistono stime ufficiali; e un input dello scenario.",
    );
  }
  if (input.elasticita > 1) {
    note.push(
      "Elasticita sopra 1: valore illustrativo, facilmente confuso con altri fattori (crisi 2012, cambio soglia).",
    );
  }

  return {
    costoStaticoMln,
    autoAggiuntiveAnno,
    autoDaElasticita,
    autoDaEstero,
    gettitoIndottoMln: gettitoIndotto / 1e6,
    saldoNettoMln: gettitoIndotto / 1e6 - costoStaticoMln,
    valorePerAutoPrimoAnno: valorePrimoAnno,
    valorePerAutoOrizzonte: valoreOrizzonte,
    pareggioAutoAnno,
    note,
  };
}

/** Ricostruzione costo statico emendamento (Sole 24 Ore): quota persa su dovuto 2025 x previsione 2027. */
export function costoStaticoDaQuota(params: {
  dovuto2025Mln: number;
  persoMln: number;
  previsione2027Mln: number;
  incrementoBase: number;
}): { quota: number; senzaIncremento: number; conIncremento: number } {
  const quota = params.persoMln / params.dovuto2025Mln;
  const senzaIncremento = quota * params.previsione2027Mln;
  const conIncremento = senzaIncremento * (1 + params.incrementoBase);
  return { quota, senzaIncremento, conIncremento };
}

export type IntervalloStima = {
  min: number;
  max: number;
  centrale: number;
};

/** Copia un risultato con parametri estremi nei bounds dichiarati (non e un intervallo di confidenza statistico). */
export function bandaIncertezza(
  base: SimulazioneSuperbolloInput,
  overrides: { elasticita?: [number, number]; prezzoIvato?: [number, number] },
): { basso: SimulazioneSuperbolloOutput; alto: SimulazioneSuperbolloOutput } {
  const [elMin, elMax] = overrides.elasticita ?? [base.elasticita, base.elasticita];
  const [prMin, prMax] = overrides.prezzoIvato ?? [base.prezzoIvato, base.prezzoIvato];
  return {
    basso: simulaSuperbollo({ ...base, elasticita: elMin, prezzoIvato: prMin }),
    alto: simulaSuperbollo({ ...base, elasticita: elMax, prezzoIvato: prMax }),
  };
}

export function saldoNettoIntervallo(
  basso: SimulazioneSuperbolloOutput,
  alto: SimulazioneSuperbolloOutput,
): IntervalloStima {
  const vals = [basso.saldoNettoMln, alto.saldoNettoMln].sort((a, b) => a - b);
  const centrale = (basso.saldoNettoMln + alto.saldoNettoMln) / 2;
  return { min: vals[0], max: vals[1], centrale };
}