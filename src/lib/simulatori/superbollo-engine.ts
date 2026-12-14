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

/** Prezzo al cliente IVA inclusa -> IVA. Se il prezzo comprende anche l'IPT, il risultato e un limite superiore. */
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
  /**
   * true se la misura resta in vigore anche dopo l'orizzonte (abolizione), false se scade
   * (lo sconto 185-200 kW vale solo per il 2027). Serve a calcolare quanto risparmia chi compra.
   */
  misuraPermanente: boolean;
  orizzonteAnni: number;
  annoInizio: number;
  /** Costo statico per anno a carico dello Stato (mln euro) */
  costoStaticoMlnPerAnno: number[];
  mancatiAccertamentiMln: number;
  kw: number;
  prezzoIvato: number;
  immatricolazioniBase: number;
  elasticita: number;
  periodoDetenzioneAnni: number;
  /** Auto oggi intestate o immatricolate all'estero che tornano con targa italiana, per anno. */
  autoEsteroRecuperate: number;
  /**
   * Quota dell'IVA sul prezzo davvero aggiuntiva per lo Stato (0-1). Chi compra un'auto in piu
   * spesso rinuncia a un'altra auto o ad altre spese che pagano comunque IVA: per questo il
   * default e 0 e il valore e un'ipotesi dell'utente.
   */
  quotaIvaAggiuntiva: number;
  aliquote?: AliquoteIndotte;
};

/** Euro incassati per auto, divisi per chi li incassa. */
export type GettitoPerEnte = {
  /** Superbollo e IVA: entrate erariali. */
  stato: number;
  /** Tassa automobilistica (bollo). */
  regioni: number;
  /** Imposta provinciale di trascrizione (IPT). */
  province: number;
};

/**
 * "italia": un'auto in più venduta in Italia per effetto della misura.
 * "estero": un'auto che oggi circola con targa estera e torna in Italia. L'IVA non si conta: su un
 * mezzo nuovo comprato in un altro Stato UE da un residente e dovuta in Italia (DL 331/1993 art. 38
 * c. 3 lett. e) e sul noleggio a lungo termine a un residente pure (DPR 633/1972 art. 7-sexies).
 */
export type CanaleAuto = "italia" | "estero";

export type PareggioCanale = {
  /** Auto in più all'anno perché lo Stato rientri del costo; null se non rientra mai. */
  stato: number | null;
  /** Auto in più all'anno perché Stato, Regioni e Province insieme rientrino; null se mai. */
  pubblico: number | null;
};

export type SimulazioneSuperbolloOutput = {
  /** Costo statico della misura, tutto a carico dello Stato. */
  costoStatoMln: number;
  autoAggiuntiveAnno: number;
  autoDaElasticita: number;
  autoDaEstero: number;
  gettitoIndottoMln: GettitoPerEnte & { totale: number };
  saldoStatoMln: number;
  saldoPubblicoMln: number;
  /** Euro per auto sull'orizzonte, sommati sulle coorti in cui la misura e attiva. */
  valorePerAuto: Record<CanaleAuto, GettitoPerEnte>;
  pareggio: Record<CanaleAuto, PareggioCanale>;
  note: string[];
};

function regolaAnno(input: SimulazioneSuperbolloInput, offset: number): RegolaSuperbollo {
  return input.anniMisura.includes(offset) ? input.regolaMisura : REGOLA_ATTUALE;
}

/** Gettito portato da un'auto immatricolata nell'anno offset `coorteOffset`, fino alla fine dell'orizzonte. */
export function valorePerAuto(
  input: SimulazioneSuperbolloInput,
  coorteOffset: number,
  canale: CanaleAuto,
): GettitoPerEnte {
  const aliquote = input.aliquote ?? ALIQUOTE_INDOTTE_DEFAULT;
  const quotaIva = canale === "italia" ? Math.min(Math.max(input.quotaIvaAggiuntiva, 0), 1) : 0;
  const valore: GettitoPerEnte = {
    stato: quotaIva * ivaDaPrezzoIvato(input.prezzoIvato, aliquote.iva),
    regioni: 0,
    province: ipt(input.kw, aliquote),
  };
  for (let t = coorteOffset; t < input.orizzonteAnni; t++) {
    valore.regioni += bolloRegionale(input.kw, aliquote);
    valore.stato += superbolloAuto({
      kw: input.kw,
      annoCostruzione: input.annoInizio + coorteOffset,
      annoPagamento: input.annoInizio + t,
      regola: regolaAnno(input, t),
    });
  }
  return valore;
}

function somma(a: GettitoPerEnte, b: GettitoPerEnte): GettitoPerEnte {
  return { stato: a.stato + b.stato, regioni: a.regioni + b.regioni, province: a.province + b.province };
}

const ZERO: GettitoPerEnte = { stato: 0, regioni: 0, province: 0 };

function pareggioAuto(costoMln: number, euroPerAuto: number): number | null {
  // Senza costo da coprire non servono auto in più: mai un numero negativo di auto.
  if (costoMln <= 0) return 0;
  if (euroPerAuto <= 0) return null;
  return (costoMln * 1e6) / euroPerAuto;
}

/**
 * I cursori della pagina restano negli intervalli dello snapshot, ma il motore è usato anche lato
 * server e nei test: un valore non finito o fuori dominio produrrebbe NaN o auto negative mostrati
 * come risultato. Meglio fermarsi con un errore esplicito.
 */
function validaInput(input: SimulazioneSuperbolloInput): void {
  const nonNegativi: [string, number][] = [
    ["kw", input.kw],
    ["prezzoIvato", input.prezzoIvato],
    ["immatricolazioniBase", input.immatricolazioniBase],
    ["elasticita", input.elasticita],
    ["periodoDetenzioneAnni", input.periodoDetenzioneAnni],
    ["autoEsteroRecuperate", input.autoEsteroRecuperate],
    ["quotaIvaAggiuntiva", input.quotaIvaAggiuntiva],
    ["mancatiAccertamentiMln", input.mancatiAccertamentiMln],
  ];
  for (const [nome, v] of nonNegativi) {
    if (!Number.isFinite(v) || v < 0) throw new RangeError(`${nome} non valido: ${v}`);
  }
  if (!Number.isInteger(input.orizzonteAnni) || input.orizzonteAnni < 1) {
    throw new RangeError(`orizzonteAnni non valido: ${input.orizzonteAnni}`);
  }
  if (!Number.isFinite(input.annoInizio)) throw new RangeError(`annoInizio non valido: ${input.annoInizio}`);
  if (input.costoStaticoMlnPerAnno.some((v) => !Number.isFinite(v))) {
    throw new RangeError("costoStaticoMlnPerAnno contiene valori non finiti");
  }
}

export function simulaSuperbollo(input: SimulazioneSuperbolloInput): SimulazioneSuperbolloOutput {
  validaInput(input);
  const note: string[] = [];
  const coorti = input.anniMisura.filter((t) => t < input.orizzonteAnni);

  // Risparmio dell'acquirente nei primi anni di vita dell'auto, rapportato al prezzo.
  let deltaSuperbolloPeriodo = 0;
  // Per un'auto immatricolata nel primo anno, l'anno di possesso k cade nell'offset k.
  const misuraAttivaIn = (k: number) =>
    k < input.orizzonteAnni ? input.anniMisura.includes(k) : input.misuraPermanente;
  for (let k = 0; k < input.periodoDetenzioneAnni; k++) {
    if (!misuraAttivaIn(k)) continue;
    const attuale = superbolloAuto({ kw: input.kw, annoCostruzione: 2000, annoPagamento: 2000 + k });
    const conMisura = superbolloAuto({
      kw: input.kw,
      annoCostruzione: 2000,
      annoPagamento: 2000 + k,
      regola: input.regolaMisura,
    });
    deltaSuperbolloPeriodo += attuale - conMisura;
  }
  const variazioneRelativa = input.prezzoIvato > 0 ? deltaSuperbolloPeriodo / input.prezzoIvato : 0;
  const autoDaElasticita = input.immatricolazioniBase * input.elasticita * variazioneRelativa;
  const autoDaEstero = input.autoEsteroRecuperate;

  const valoreItalia = coorti.reduce((acc, c) => somma(acc, valorePerAuto(input, c, "italia")), ZERO);
  const valoreEstero = coorti.reduce((acc, c) => somma(acc, valorePerAuto(input, c, "estero")), ZERO);

  const gettito = {
    stato: (autoDaElasticita * valoreItalia.stato + autoDaEstero * valoreEstero.stato) / 1e6,
    regioni: (autoDaElasticita * valoreItalia.regioni + autoDaEstero * valoreEstero.regioni) / 1e6,
    province: (autoDaElasticita * valoreItalia.province + autoDaEstero * valoreEstero.province) / 1e6,
  };
  const totale = gettito.stato + gettito.regioni + gettito.province;

  const costoStatoMln =
    input.costoStaticoMlnPerAnno.slice(0, input.orizzonteAnni).reduce((a, b) => a + b, 0) +
    input.mancatiAccertamentiMln;

  const tot = (v: GettitoPerEnte) => v.stato + v.regioni + v.province;

  if (input.quotaIvaAggiuntiva === 0) {
    note.push(
      "Con la quota di IVA aggiuntiva a zero si assume che chi compra un'auto in più rinunci ad altre spese su cui paga già l'IVA.",
    );
  }
  if (input.elasticita > 1) {
    note.push(
      "Un'elasticità superiore a 1 è un valore illustrativo: nel 2012 pesano insieme la crisi economica e il cambio di soglia.",
    );
  }

  return {
    costoStatoMln,
    autoAggiuntiveAnno: autoDaElasticita + autoDaEstero,
    autoDaElasticita,
    autoDaEstero,
    gettitoIndottoMln: { ...gettito, totale },
    saldoStatoMln: gettito.stato - costoStatoMln,
    saldoPubblicoMln: totale - costoStatoMln,
    valorePerAuto: { italia: valoreItalia, estero: valoreEstero },
    pareggio: {
      italia: {
        stato: pareggioAuto(costoStatoMln, valoreItalia.stato),
        pubblico: pareggioAuto(costoStatoMln, tot(valoreItalia)),
      },
      estero: {
        stato: pareggioAuto(costoStatoMln, valoreEstero.stato),
        pubblico: pareggioAuto(costoStatoMln, tot(valoreEstero)),
      },
    },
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
  if (!Number.isFinite(params.dovuto2025Mln) || params.dovuto2025Mln <= 0) {
    throw new RangeError(`dovuto2025Mln non valido: ${params.dovuto2025Mln}`);
  }
  const quota = params.persoMln / params.dovuto2025Mln;
  const senzaIncremento = quota * params.previsione2027Mln;
  const conIncremento = senzaIncremento * (1 + params.incrementoBase);
  return { quota, senzaIncremento, conIncremento };
}

/** Ricalcola agli estremi degli intervalli dichiarati. Non e un intervallo di confidenza statistico. */
export function bandaIncertezza(
  base: SimulazioneSuperbolloInput,
  overrides: { elasticita?: [number, number]; prezzoIvato?: [number, number] },
): { basso: SimulazioneSuperbolloOutput; alto: SimulazioneSuperbolloOutput } {
  const [elMin, elMax] = overrides.elasticita ?? [base.elasticita, base.elasticita];
  const [prMin, prMax] = overrides.prezzoIvato ?? [base.prezzoIvato, base.prezzoIvato];
  return {
    basso: simulaSuperbollo({ ...base, elasticita: elMin, prezzoIvato: prMax }),
    alto: simulaSuperbollo({ ...base, elasticita: elMax, prezzoIvato: prMin }),
  };
}
