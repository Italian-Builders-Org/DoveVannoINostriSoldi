import { anniDisponibili, CIG, EDIZIONI, edizione, ENTE, IMPRESA, type Edizione } from "@/lib/dvns-appalti/anni";
import * as m from "@/lib/dvns-appalti/modello";
import * as Q from "@/lib/dvns-appalti/query";
import { pagina, parametri, testoUtile, type Filtri } from "@/lib/dvns-appalti/ricerca";
import { classificaEnti, classificaImprese, fasciaEnte, offertaUnica } from "@/lib/dvns-appalti/selettori";
import { TIPI_ENTE, tipoEnte } from "@/lib/dvns-appalti/voci";

export type Leggi = (q: Q.Query) => Promise<unknown[]>;
/** Esegue un gruppo di letture in una sola transazione di sola lettura. */
export type Esegui = <T>(lavoro: (leggi: Leggi) => Promise<T>, limiteMs: number) => Promise<T>;

export class AppaltiNonDisponibili extends Error {
  constructor(motivo = "dati non disponibili") {
    super(`DVNS Appalti: ${motivo}`);
    this.name = "AppaltiNonDisponibili";
  }
}
const scaduta = (e: unknown) => (e as { code?: string } | null)?.code === "57014";

type Opzioni = {
  now?: () => number; ttlMs?: number; pausaErroreMs?: number; maxVoci?: number; edizioni?: readonly Edizione[];
  /** Cache condivisa tra istanze per i riepiloghi nazionali. */
  condivisa?: <T>(chiave: string, carica: () => Promise<T>) => Promise<T>;
};

export type Risultati =
  | { esito: "lenta" }
  | { esito: "ok"; tipo: "contratti"; righe: m.Contratto[]; altre: boolean; limite: boolean; parziale: boolean; imprese: m.Impresa[]; enti: m.Ente[] }
  | { esito: "ok"; tipo: "imprese"; righe: m.Impresa[]; altre: boolean; limite: boolean }
  | { esito: "ok"; tipo: "enti"; righe: m.Ente[]; altre: boolean; limite: boolean };

export function createAppaltiStore(esegui: Esegui, o: Opzioni = {}) {
  const now = o.now ?? Date.now, ttl = o.ttlMs ?? 6 * 3600_000, pausa = o.pausaErroreMs ?? 15_000, max = o.maxVoci ?? 300;
  const edizioni = o.edizioni ?? EDIZIONI;
  const condivisa = o.condivisa ?? (<T,>(_: string, carica: () => Promise<T>) => carica());

  // Due memorie separate: molte schede diverse non devono sfrattare i riepiloghi nazionali.
  const fisse = new Map<string, { v: Promise<unknown>; scade: number; buono?: unknown }>();
  const mobili = new Map<string, { v: Promise<unknown>; scade: number }>();

  const ed = (anno: number) => {
    const e = edizione(anno, edizioni);
    if (!e) throw new AppaltiNonDisponibili(`anno ${anno} non pubblicato`);
    return e;
  };
  const leggi = async <T,>(lavoro: (l: Leggi) => Promise<T>, ms = 8000): Promise<T> => {
    try { return await esegui(lavoro, ms); } catch (e) {
      if (e instanceof AppaltiNonDisponibili) throw e;
      console.error("dvns-appalti: lettura non riuscita", e instanceof Error ? e.message : e);
      throw Object.assign(new AppaltiNonDisponibili(), { lenta: scaduta(e) });
    }
  };

  function fissa<T>(chiave: string, carica: () => Promise<T>): Promise<T> {
    const c = fisse.get(chiave);
    if (c && c.scade > now()) return c.v as Promise<T>;
    const voce: { v: Promise<unknown>; scade: number; buono?: unknown } = { v: Promise.resolve(), scade: now() + ttl, buono: c?.buono };
    voce.v = condivisa(chiave, carica).then((v) => { voce.buono = v; return v; }, (e) => {
      // Un errore non diventa mai un dato: si tiene l'ultima lettura valida o si riprova a breve.
      voce.scade = now() + pausa;
      if (voce.buono !== undefined) return voce.buono as T;
      throw e instanceof AppaltiNonDisponibili ? e : new AppaltiNonDisponibili();
    });
    voce.v.catch(() => undefined);
    fisse.set(chiave, voce);
    return voce.v as Promise<T>;
  }
  function mobile<T>(chiave: string, carica: () => Promise<T>, durata = 600_000): Promise<T> {
    const c = mobili.get(chiave);
    if (c && c.scade > now()) { mobili.delete(chiave); mobili.set(chiave, c); return c.v as Promise<T>; }
    const v = carica();
    mobili.delete(chiave);
    mobili.set(chiave, { v, scade: now() + durata });
    v.catch(() => { if (mobili.get(chiave)?.v === v) mobili.delete(chiave); });
    while (mobili.size > max) mobili.delete(mobili.keys().next().value!);
    return v;
  }
  const nazionale = <T,>(nome: string, anno: number, lavoro: (l: Leggi, e: Edizione) => Promise<T>): Promise<T> => {
    let e: Edizione;
    try { e = ed(anno); } catch (err) { return Promise.reject(err); }
    return fissa(`${nome}:${anno}`, () => leggi((l) => lavoro(l, e), 10_000));
  };
  const uno = async <T,>(l: Leggi, q: Q.Query, f: (v: unknown) => T | null) => f((await l(q))[0]);
  const molti = async <T,>(l: Leggi, q: Q.Query, f: (v: unknown) => T | null) => m.tutte(await l(q), f);

  const quadro = (anno: number) => nazionale("quadro", anno, async (l, e) => {
    const [kpi, voci, anomalie, ric] = await inFila(l, Q.queryQuadro(e));
    return m.leggiQuadro({ kpi, voci, anomalie, ricevuta: (ric[0] as { payload?: unknown } | undefined)?.payload }, anno);
  });

  const classifiche = (anno: number) => nazionale("classifiche", anno, async (l, e) => {
    const grandi = await molti(l, Q.queryGrandi(e), m.leggiContratto);
    return {
      grandi,
      imprese: classificaImprese(await molti(l, Q.queryPrimeImprese(e, 30), m.leggiImpresa), grandi, 20),
      enti: classificaEnti(await molti(l, Q.queryPrimiEnti(e, 30), m.leggiEnte), grandi, 20),
      concentrazione: await uno(l, Q.queryConcentrazione(e), m.leggiConcentrazione),
      offerta: offertaUnica(await molti(l, Q.queryOffertaUnica(e, true), m.leggiIndicatore)),
    };
  });

  const concentrazione = (anno: number) => nazionale("concentrazione", anno, async (l, e) => ({
    totale: await uno(l, Q.queryConcentrazione(e), m.leggiConcentrazione),
    tipi: await molti(l, Q.queryGruppi(e, "tipo"), m.leggiGruppo),
    regioni: await molti(l, Q.queryGruppi(e, "regione"), m.leggiGruppo),
    enti: await molti(l, Q.queryEntiConcentrati(e, 30), m.leggiEnte),
  }));

  const offerte = (anno: number) => nazionale("offerte", anno, async (l, e) => offertaUnica(await molti(l, Q.queryOffertaUnica(e), m.leggiIndicatore)));

  const ripetuti = (anno: number, f: Q.FiltriRipetuti) => {
    const carica = async (l: Leggi, e: Edizione) => ({
      riepilogo: await uno(l, Q.queryRiepilogoRipetuti(e, f), m.leggiRiepilogoCoppie),
      ...pagina(await molti(l, Q.queryRipetuti(e, f), m.leggiCoppia), f.pagina ?? 1, f.per, 250),
    });
    const chiave = JSON.stringify(f);
    return chiave === "{}" ? nazionale("ripetuti", anno, carica) : mobile(`ripetuti:${anno}:${chiave}`, async () => leggi((l) => carica(l, ed(anno))));
  };

  /** Senza anno cerca in tutte le edizioni, dalla più recente. */
  async function contratto(cig: string, anno?: number) {
    if (!CIG.test(cig)) return null;
    const anni = anno ? [anno] : anniDisponibili(edizioni);
    return mobile(`c:${anno ?? "*"}:${cig}`, () => leggi(async (l) => {
      for (const a of anni) {
        const e = ed(a);
        const c = await uno(l, Q.queryContratto(e, cig), m.leggiContratto);
        if (c) return { anno: a, contratto: c, vincitori: await molti(l, Q.queryVincitori(e, cig), m.leggiVincitore) };
      }
      return null;
    }));
  }

  async function cerca(f: Filtri): Promise<Risultati> {
    try {
      return await mobile(`s:${JSON.stringify(parametri(f))}`, () => leggi(async (l): Promise<Risultati> => {
        const e = ed(f.anno);
        if (f.tipo === "imprese") return { esito: "ok", tipo: "imprese", ...pagina(await molti(l, Q.queryImprese(e, f), m.leggiImpresa), f.pagina) };
        if (f.tipo === "enti") return { esito: "ok", tipo: "enti", ...pagina(await molti(l, Q.queryEnti(e, f), m.leggiEnte), f.pagina) };
        const anteprima = testoUtile(f) && f.pagina === 1 ? { ...f, regione: null, settore: null, cpv: null, min: null, max: null } : null;
        const enti = anteprima ? (await molti(l, Q.queryEnti(e, anteprima, 3), m.leggiEnte)).slice(0, 3) : [];
        const imprese = anteprima ? (await molti(l, Q.queryImprese(e, anteprima, 3), m.leggiImpresa)).slice(0, 3) : [];
        const righe = await l(Q.queryContratti(e, f));
        const parziale = (righe[0] as { parziale?: boolean } | undefined)?.parziale === true;
        return { esito: "ok", tipo: "contratti", ...pagina(m.tutte(righe, m.leggiContratto), f.pagina), parziale, imprese, enti };
      }, 5000));
    } catch (e) {
      if ((e as { lenta?: boolean }).lenta) return { esito: "lenta" };
      throw e;
    }
  }

  const dettagli = async (l: Leggi, e: Edizione, chi: Q.Soggetto, id: string) => ({
    contratti: await molti(l, Q.queryPrimiContratti(e, chi, id, 4), m.leggiContratto),
    mix: await molti(l, Q.queryMix(e, chi, id), m.leggiQuota),
    ripetuti: (await molti(l, Q.queryRipetuti(e, { [chi]: id, ordine: "valore", per: 5 }), m.leggiCoppia)).slice(0, 5),
  });

  async function impresa(ref: string, anno: number) {
    if (!IMPRESA.test(ref)) return null;
    return mobile(`i:${anno}:${ref}`, () => leggi(async (l) => {
      const e = ed(anno), i = await uno(l, Q.queryImpresa(e, ref), m.leggiImpresa);
      return i ? { anno, impresa: i, ...(await dettagli(l, e, "impresa", ref)) } : null;
    }, 4000));
  }

  async function ente(id: string, anno: number) {
    if (!ENTE.test(id)) return null;
    return mobile(`e:${anno}:${id}`, () => leggi(async (l) => {
      const e = ed(anno), a = await uno(l, Q.queryEnte(e, id), m.leggiEnte);
      if (!a) return null;
      const tipo = tipoEnte(a.codiceTipo), fascia = fasciaEnte(a.aggiudicati);
      const simili = tipo && fascia && a.quotaTre !== null
        ? await uno(l, Q.querySimili(e, id, TIPI_ENTE[tipo].codici, fascia.da, fascia.a), m.leggiGruppo) : null;
      return { anno, ente: a, tipo, fascia: fascia?.nome ?? null, simili, ...(await dettagli(l, e, "ente", id)) };
    }, 4000));
  }

  /** Solo l'anagrafica, per dare un nome ai filtri attivi. */
  async function nomi(f: Filtri) {
    if (!f.ente && !f.impresa) return { ente: null, impresa: null };
    return mobile(`n:${f.anno}:${f.ente}:${f.impresa}`, () => leggi(async (l) => ({
      ente: f.ente ? await uno(l, Q.queryEnte(ed(f.anno), f.ente), m.leggiEnte) : null,
      impresa: f.impresa ? await uno(l, Q.queryImpresa(ed(f.anno), f.impresa), m.leggiImpresa) : null,
    }), 3000));
  }

  return { quadro, classifiche, concentrazione, offerte, ripetuti, contratto, cerca, impresa, ente, nomi };
}

async function inFila(l: Leggi, qs: Q.Query[]) {
  const out: unknown[][] = [];
  for (const q of qs) out.push(await l(q));
  return out;
}

export type AppaltiStore = ReturnType<typeof createAppaltiStore>;
