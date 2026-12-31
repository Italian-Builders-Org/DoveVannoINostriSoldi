import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import { ContoPerEnte, SiRipaga, SuperbolloPerAuto } from "@/app/simulatori/superbollo/SuperbolloClient";
import type { SimulatoriSuperbolloSnapshot } from "@/lib/simulatori/contract";
import { parametroMap, parametroNumeric } from "@/lib/simulatori/contract";
import { costoStaticoDaQuota, REGOLA_SCONTO_200, superbolloAuto } from "@/lib/simulatori/superbollo-engine";
import { quotaOltre130, quotaSegmenti, radiazioniEsportazione } from "@/lib/simulatori/superbollo-contesto";
import { verificaLeggeSuperbollo } from "@/lib/simulatori/superbollo-scenarios";
import {
  loadSimulatoriSuperbollo,
  SimulatoriSuperbolloUnavailableError,
} from "@/lib/simulatori/superbollo-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "../simulatori.module.css";

const PATH = "/simulatori/superbollo";
const title = "Superbollo: quanto costa abolirlo allo Stato";
const description =
  "Il superbollo ha reso 283,9 milioni nel 2025. Quanto paga la tua auto, quanto costano lo sconto 2027 e l'abolizione e quante auto in più servirebbero per ripagarli.";

export const metadata = publicPageMetadata({
  path: "/simulatori/superbollo",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
});

// One verified snapshot per instance, read at request time from dvns_snapshots.
export const dynamic = "force-dynamic";

const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const pct = new Intl.NumberFormat("it-IT", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 2 });
/** Articolo determinativo davanti a una percentuale scritta in cifre: lo 0,29%, l'8%, l'11%, il 19,76%. */
function conArticolo(valore: string): string {
  const intero = valore.split(/[,%\s]/)[0];
  if (intero === "0") return `lo ${valore}`;
  if (intero === "1" || intero === "11" || intero.startsWith("8")) return `l'${valore}`;
  return `il ${valore}`;
}

const pct1 = new Intl.NumberFormat("it-IT", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });

// Peer-reviewed estimate of how the superbollo changed the power and CO2 of new cars.
const STUDIO_URL = "https://iris.unibocconi.it/handle/11565/4044370";

type RigaQuota = { anno: number; principale: number; secondaria?: number };

function QuotaChart({
  id,
  titolo,
  sottotitolo,
  righe,
  legenda,
}: {
  id: string;
  titolo: string;
  sottotitolo: string;
  righe: RigaQuota[];
  legenda: [string, string?];
}) {
  const max = Math.max(...righe.map((r) => r.principale + (r.secondaria ?? 0)));
  return (
    <figure className={styles.figure} aria-labelledby={`${id}-caption`}>
      <figcaption id={`${id}-caption`}>
        <strong>{titolo}</strong>
        <span>{sottotitolo}</span>
      </figcaption>
      <ul className={styles.legend}>
        <li><span className={styles.swatch} aria-hidden="true" />{legenda[0]}</li>
        {legenda[1] && <li><span className={`${styles.swatch} ${styles.swatchLight}`} aria-hidden="true" />{legenda[1]}</li>}
      </ul>
      <div className={styles.bars}>
        {righe.map((r) => (
          <div className={styles.barRow} key={r.anno}>
            <span>{r.anno}</span>
            <strong>
              {pct1.format(r.principale)}
              {r.secondaria !== undefined && ` + ${pct1.format(r.secondaria)}`}
            </strong>
            <span className={styles.track} aria-hidden="true">
              <span className={styles.trackMain} style={{ width: `${(r.principale / max) * 100}%` }} />
              {r.secondaria !== undefined && (
                <span className={styles.trackRest} style={{ width: `${(r.secondaria / max) * 100}%` }} />
              )}
            </span>
          </div>
        ))}
      </div>
    </figure>
  );
}

// Official norms that settle where VAT is due when a resident buys or rents a car abroad.
const NORME = {
  iva: "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legge:1993-08-30;331~art38!vig=2026-12-14",
  noleggio:
    "https://www.normattiva.it/uri-res/N2Ls?urn:nir:presidente.repubblica:decreto:1972-10-26;633~art7sexies!vig=2026-12-14",
  targhe:
    "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:1992-04-30;285~art93bis!vig=2026-12-14",
} as const;

function Unavailable() {
  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Fisco auto</p>
        <h1>Superbollo</h1>
        <p>Dati non disponibili in questo momento.</p>
        <p>
          <Link href="/simulatori">Torna ai simulatori</Link>
        </p>
      </header>
    </main>
  );
}

type AnnoGettito = { anno: number; ordinario: number; ruoli: number | null; fonteId: string };

function serieGettito(snapshot: SimulatoriSuperbolloSnapshot): AnnoGettito[] {
  const valore = (metrica: string, anno: number) =>
    snapshot.serie.find((s) => s.metrica === metrica && s.anno === anno);
  return snapshot.serie
    .filter((s) => s.metrica === "superbollo_versato_cassa")
    .sort((a, b) => a.anno - b.anno)
    .map((s) => {
      const conRuoli = valore("superbollo_versato_cassa_incl_ruoli", s.anno);
      return {
        anno: s.anno,
        ordinario: s.valore,
        ruoli: conRuoli ? conRuoli.valore - s.valore : null,
        fonteId: s.fonteId,
      };
    });
}

type Previsione = { anno: number; valore: number };

function GettitoChart({
  serie,
  previsioni,
  previsione2027,
}: {
  serie: AnnoGettito[];
  previsioni: Previsione[];
  previsione2027: number;
}) {
  const prevPer = new Map(previsioni.map((p) => [p.anno, p.valore]));
  const max = Math.max(previsione2027, ...previsioni.map((p) => p.valore), ...serie.map((r) => r.ordinario + (r.ruoli ?? 0)));
  const h = (v: number) => `${(v / max) * 100}%`;
  return (
    <figure className={styles.figure} aria-labelledby="gettito-caption">
      <figcaption id="gettito-caption">
        <strong>Superbollo incassato dallo Stato e gettito previsto</strong>
        <span>milioni di euro all&apos;anno, riscossi in conto cassa · Rendiconto generale dello Stato</span>
      </figcaption>
      <ul className={styles.legend}>
        <li><span className={styles.swatch} aria-hidden="true" />Riscossione ordinaria</li>
        <li><span className={`${styles.swatch} ${styles.swatchLight}`} aria-hidden="true" />Recupero a mezzo ruoli (separato dal 2019)</li>
        <li><span className={styles.swatchForecast} aria-hidden="true" />Previsione iscritta in bilancio</li>
      </ul>
      <div
        className={styles.columns}
        role="img"
        aria-label={`Milioni incassati per anno: ${serie
          .map((r) => `${r.anno} ${one.format(r.ordinario + (r.ruoli ?? 0))}`)
          .join(", ")}; previsione 2027 ${one.format(previsione2027)}.`}
      >
        {serie.map((r, i) => {
          const tot = r.ordinario + (r.ruoli ?? 0);
          const prev = prevPer.get(r.anno);
          return (
            <div className={styles.column} key={r.anno} title={`${r.anno}: ${one.format(tot)} mln incassati${prev ? `, ${one.format(prev)} previsti` : ""}`}>
              {/* Su un telefono non c'è spazio per tutti i valori: restano il primo e l'ultimo anno. */}
              <span className={`${styles.columnValue} ${i === 0 || i === serie.length - 1 ? styles.columnValueKey : ""}`}>
                {integer.format(Math.round(tot))}
              </span>
              <span className={styles.columnPlot}>
                {prev !== undefined && (
                  // Colonna tratteggiata dietro la barra, alta quanto la previsione: stesso segno del 2027.
                  <span className={styles.forecastGhost} style={{ height: h(prev) }} aria-hidden="true" />
                )}
                <span className={styles.columnStack} style={{ height: h(tot) }}>
                  {r.ruoli !== null && r.ruoli > 0 && <span className={styles.columnRest} style={{ flexGrow: r.ruoli }} />}
                  <span className={styles.columnMain} style={{ flexGrow: r.ordinario }} />
                </span>
              </span>
              <span className={styles.columnYear}>{String(r.anno).slice(2)}</span>
            </div>
          );
        })}
        <div className={`${styles.column} ${styles.columnFuture}`} title={`2027: ${one.format(previsione2027)} mln previsti`}>
          <span className={`${styles.columnValue} ${styles.columnValueKey}`}>{integer.format(Math.round(previsione2027))}</span>
          <span className={styles.columnPlot}>
            <span className={styles.columnForecast} style={{ height: h(previsione2027) }} />
          </span>
          <span className={styles.columnYear}>27</span>
        </div>
      </div>
      <p className={styles.note}>
        {previsioni
          .map((p) => {
            const r = serie.find((x) => x.anno === p.anno);
            return r
              ? `Nel ${p.anno} lo Stato prevedeva ${integer.format(Math.round(p.valore))} milioni e ne ha incassati ${integer.format(Math.round(r.ordinario + (r.ruoli ?? 0)))}.`
              : null;
          })
          .filter(Boolean)
          .join(" ")}
      </p>
      <p className={styles.note}>
        Fino al 2018 le barre comprendono anche le cartelle (ruoli), che dal 2019 il Rendiconto indica a parte.
      </p>
      <details className={styles.details}>
        <summary>I dati in tabella</summary>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Superbollo incassato per anno" tabIndex={0}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Anno</th>
                <th scope="col" className={styles.num}>Ordinario</th>
                <th scope="col" className={styles.num}>Ruoli</th>
                <th scope="col" className={styles.num}>Totale</th>
              </tr>
            </thead>
            <tbody>
              {serie.map((r) => (
                <tr key={r.anno}>
                  <th scope="row">{r.anno}</th>
                  <td className={styles.num}>{one.format(r.ordinario)}</td>
                  <td className={styles.num}>{r.ruoli === null ? "compresi" : one.format(r.ruoli)}</td>
                  <td className={styles.num}>{one.format(r.ordinario + (r.ruoli ?? 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

export default async function SuperbolloSimulatorePage() {
  let snapshot: SimulatoriSuperbolloSnapshot;
  try {
    snapshot = await loadSimulatoriSuperbollo();
    verificaLeggeSuperbollo(snapshot.parametri);
  } catch (error) {
    if (error instanceof SimulatoriSuperbolloUnavailableError) return <Unavailable />;
    console.error("simulatori-superbollo: snapshot rifiutato", error instanceof Error ? error.message : error);
    return <Unavailable />;
  }

  const parametri = snapshot.parametri.filter((p) => p.misuraId === "superbollo");
  const map = parametroMap(parametri);
  const n = (chiave: string) => parametroNumeric(map, chiave);
  const fontiById = new Map(snapshot.fonti.map((f) => [f.id, f] as const));
  const fonteUrl = (url: string) => snapshot.fonti.find((f) => f.url === url);

  const serie = serieGettito(snapshot);
  const ultimo = serie.at(-1);
  const perditaSuDovuto = snapshot.serie.find((s) => s.metrica === "perdita_su_dovuto_2025");
  if (!ultimo || !perditaSuDovuto) return <Unavailable />;

  const ricostruzione = costoStaticoDaQuota({
    dovuto2025Mln: n("gettito_dovuto_2025_mln"),
    persoMln: perditaSuDovuto.valore,
    previsione2027Mln: n("gettito_previsto_2027_mln"),
    incrementoBase: n("incremento_base_2027"),
  });

  const kwBanda = n("kw_auto_tipo_banda");
  const risparmioSconto =
    superbolloAuto({ kw: kwBanda, annoCostruzione: 2027, annoPagamento: 2027 }) -
    superbolloAuto({ kw: kwBanda, annoCostruzione: 2027, annoPagamento: 2027, regola: REGOLA_SCONTO_200 });

  const discrepanza = snapshot.discrepanze.find((d) => d.id === "gettito_2025");

  const immatricolazioni = quotaOltre130(snapshot.serie, "immatricolazioni_autovetture_per_kw");
  const parco = quotaOltre130(snapshot.serie, "parco_autovetture_per_kw");
  const segmenti = quotaSegmenti(snapshot.serie);
  const radiazioni = radiazioniEsportazione(snapshot.serie);
  const exportFiliera = (anno: number) =>
    snapshot.serie.find((x) => x.metrica === `lettera_filiera_2013_export_usato_sopra_185kw_${anno}`);
  const export2011 = exportFiliera(2011);
  const export2012 = exportFiliera(2012);
  const studio = snapshot.fonti.find((f) => f.url === STUDIO_URL);
  const anniMancanti = immatricolazioni.length
    ? Array.from(
        { length: immatricolazioni.at(-1)!.anno - immatricolazioni[0].anno + 1 },
        (_, i) => immatricolazioni[0].anno + i,
      ).filter((anno) => !immatricolazioni.some((r) => r.anno === anno))
    : [];
  const parcoPrimo = parco[0];
  const parcoUltimo = parco.at(-1);

  // Only the sources this page cites: parameters, chart years, the 2025 comparison and the norms.
  const citate = new Set<string>([
    ...parametri.flatMap((p) => (p.fonteId ? [p.fonteId] : [])),
    ...serie.map((r) => r.fonteId),
    perditaSuDovuto.fonteId,
    ...immatricolazioni.map((r) => r.fonteId),
    ...parco.map((r) => r.fonteId),
    ...segmenti.map((r) => r.fonteId),
    ...radiazioni.map((r) => r.fonteId),
    ...(export2012 ? [export2012.fonteId] : []),
    ...(studio ? [studio.id] : []),
    ...(discrepanza?.valori.map((v) => v.fonteId) ?? []),
    ...Object.values(NORME).flatMap((url) => {
      const f = fonteUrl(url);
      return f ? [f.id] : [];
    }),
  ]);
  const fonti = [...citate]
    .map((id) => fontiById.get(id))
    .filter((f): f is NonNullable<typeof f> => Boolean(f))
    .sort((a, b) => (b.anno ?? 0) - (a.anno ?? 0) || a.titolo.localeCompare(b.titolo, "it"));

  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <h1>
          Superbollo: abolirlo costa allo Stato {integer.format(n("gettito_previsto_2027_mln"))} milioni l&apos;anno e non si
          ripaga
        </h1>
      </header>

      <section className={styles.car} aria-labelledby="tua-auto">
        <h2 id="tua-auto">Quanto paga la tua auto</h2>
        <SuperbolloPerAuto />
      </section>

      <p className={styles.dek}>
        È una tassa di {integer.format(n("euro_per_kw"))} euro l&apos;anno per ogni kW oltre i {integer.format(n("soglia_kw"))}; solo per
        il 2027 si paga oltre i {integer.format(n("soglia_kw_emendamento_2027"))}.
        Nel {ultimo.anno} l&apos;hanno pagata {integer.format(n("veicoli_soggetti_2025"))} auto e lo Stato ha incassato{" "}
        {one.format(ultimo.ordinario)} milioni.
      </p>
      <dl className={styles.stats}>
        <div>
          <dt>Incassato nel {ultimo.anno}</dt>
          <dd>{one.format(ultimo.ordinario)} mln</dd>
          <span>Rendiconto dello Stato</span>
        </div>
        <div>
          <dt>Previsto nel 2027</dt>
          <dd>{one.format(n("gettito_previsto_2027_mln"))} mln</dd>
          <span>prima dello sconto</span>
        </div>
        <div>
          <dt>Costo dello sconto 2027</dt>
          <dd>{one.format(n("costo_emendamento_2027_mln") + n("mancati_accertamenti_mln"))} mln</dd>
          <span>auto tra 185 e 200 kW, in tre anni</span>
        </div>
        <div>
          <dt>Auto che lo pagano</dt>
          <dd>{integer.format(n("veicoli_soggetti_2025"))}</dd>
          <span>nel 2025</span>
        </div>
      </dl>

      <section className={styles.section} aria-labelledby="ripaga">
        <h2 id="ripaga">Si ripaga con le auto vendute in più?</h2>
        <div className={styles.prose}>
          <p>
            Senza superbollo le auto potenti costano meno e se ne vendono di più. Ma sulle auto in più lo Stato non incassa
            superbollo: guadagna solo l&apos;IVA, e solo se chi compra non avrebbe speso quei soldi in un&apos;altra auto o in
            altro.
          </p>
        </div>
        <SiRipaga parametri={parametri} />
      </section>

      {export2011 && export2012 && export2012.valore > export2011.valore && (
        <section className={styles.section} aria-labelledby="conto">
          <h2 id="conto">Il conto per Stato, Regioni e Province</h2>
          <div className={styles.prose}>
            <p>
              Con l&apos;abolizione può crescere il mercato in Italia: più auto nuove, meno usato venduto all&apos;estero, auto
              che tornano dalla targa estera. Bollo e imposta di trascrizione vanno però a Regioni e Province, non allo Stato
              che perde il superbollo.
            </p>
          </div>
          <ContoPerEnte parametri={parametri} autoUsateMax={export2012.valore - export2011.valore} />
          <ul className={`${styles.prose} ${styles.note}`}>
            <li>Prudente: nessuno cambia comportamento. Ottimista: tutte le ipotesi al valore più favorevole. Intermedia: a metà.</li>
            <li>
              Il massimo per l&apos;usato, {integer.format(export2012.valore - export2011.valore)} auto l&apos;anno, è l&apos;aumento
              dell&apos;export di auto sopra 185 kW tra 2011 e 2012, il primo anno con la soglia a 185 kW. È una stima delle
              associazioni del settore auto, contrarie alla tassa.
            </li>
            <li>
              Il conto usa un&apos;auto da {integer.format(n("kw_auto_tipo"))} kW e la previsione di gettito per il 2027, uguale ogni
              anno. Non comprende accise e imposta sull&apos;assicurazione.
            </li>
          </ul>
        </section>
      )}

      <section className={styles.section} aria-labelledby="estero">
        <h2 id="estero">E le auto con targa estera?</h2>
        <ul className={styles.prose}>
          <li>
            Chi risiede in Italia e compra un&apos;auto nuova in un altro Paese dell&apos;Unione paga l&apos;IVA in Italia (
            <a href={NORME.iva} target="_blank" rel="noreferrer">DL 331/1993, art. 38</a>). Lo stesso vale per il noleggio a
            lungo termine (<a href={NORME.noleggio} target="_blank" rel="noreferrer">DPR 633/1972, art. 7-sexies</a>).
          </li>
          <li>
            Se quelle auto tornassero con targa italiana dopo l&apos;abolizione, lo Stato non incasserebbe niente di nuovo:
            l&apos;IVA l&apos;ha già, il superbollo non c&apos;è più. Guadagnerebbero solo le Regioni (bollo) e le Province
            (imposta di trascrizione).
          </li>
          <li>
            Chi risiede in Italia non può circolare a lungo con targa estera (
            <a href={NORME.targhe} target="_blank" rel="noreferrer">Codice della strada, art. 93-bis</a>).
          </li>
        </ul>
      </section>

      <section className={styles.section} aria-labelledby="sconto">
        <h2 id="sconto">Lo sconto 2027: da dove vengono i {one.format(n("costo_emendamento_2027_mln"))} milioni</h2>
        <p className={styles.note}>È nella <a href="https://www.gazzettaufficiale.it/eli/id/2026/12/30/26G00262/sg" target="_blank" rel="noreferrer">legge di bilancio 2027</a>, comma 147, e vale solo per il 2027.</p>
        <ol className={styles.prose}>
          <li>
            Nel 2025 le auto tra 185 e 200 kW dovevano {one.format(perditaSuDovuto.valore)} milioni su{" "}
            {one.format(n("gettito_dovuto_2025_mln"))}: {conArticolo(pct.format(ricostruzione.quota))}.
          </li>
          <li>
            La stessa quota dei {one.format(n("gettito_previsto_2027_mln"))} milioni previsti per il 2027 fa{" "}
            {one.format(ricostruzione.senzaIncremento)} milioni.
          </li>
          <li>
            Con il {pct.format(n("incremento_base_2027"))} di auto soggette in più si arriva a{" "}
            {one.format(ricostruzione.conIncremento)} milioni
            {one.format(ricostruzione.conIncremento) === one.format(n("costo_emendamento_2027_mln"))
              ? ", la stima riportata dal Sole 24 Ore."
              : `, contro i ${one.format(n("costo_emendamento_2027_mln"))} della stima riportata dal Sole 24 Ore.`}
          </li>
        </ol>
        <p className={styles.note}>
          Per un&apos;auto da {one.format(kwBanda)} kW lo sconto vale {integer.format(risparmioSconto)} euro, una volta:{" "}
          {conArticolo(pct.format(risparmioSconto / n("prezzo_banda_185_200")))} del prezzo medio di quella fascia.
        </p>
      </section>

      <section className={styles.section} aria-labelledby="gettito">
        <h2 id="gettito">L&apos;incasso dal {serie[0].anno} a oggi</h2>
        <GettitoChart
          serie={serie}
          previsioni={snapshot.serie
            .filter((r) => r.metrica === "superbollo_previsione_rendiconto")
            .sort((a, b) => a.anno - b.anno)
            .map((r) => ({ anno: r.anno, valore: r.valore }))}
          previsione2027={n("gettito_previsto_2027_mln")}
        />
        {discrepanza && (
          <details className={styles.details}>
            <summary>Perché i giornali danno cifre diverse per il 2025</summary>
            <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-label="Gettito 2025 secondo le fonti" tabIndex={0}>
              <table className={styles.table}>
                <tbody>
                  {discrepanza.valori.map((v) => {
                    const f = fontiById.get(v.fonteId);
                    return (
                      <tr key={v.etichetta}>
                        <th scope="row">{f ? <a href={f.url} target="_blank" rel="noreferrer">{v.etichetta}</a> : v.etichetta}</th>
                        <td className={styles.num}>{one.format(v.mln)} mln</td>
                      </tr>
                    );
                  })}
                  <tr>
                    <th scope="row">Dovuto in teoria su {integer.format(n("veicoli_soggetti_2025"))} auto</th>
                    <td className={styles.num}>{one.format(n("gettito_dovuto_2025_mln"))} mln</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className={styles.note}>
              I ruoli sono cartelle di anni precedenti. Il dovuto è teorico: non tutti pagano.
            </p>
          </details>
        )}
      </section>

      {immatricolazioni.length > 0 && segmenti.length > 0 && (
        <section className={styles.section} aria-labelledby="contesto">
          <h2 id="contesto">Il mercato delle auto potenti</h2>
          <p className={styles.note}>
            ACI divide le auto per potenza solo fino a «oltre 130 kW», con dati dal {immatricolazioni[0].anno}.
          </p>
          <div className={styles.contextGrid}>
            <QuotaChart
              id="imm130"
              titolo="Auto nuove sopra 130 kW"
              sottotitolo="quota sulle prime iscrizioni dell'anno · ACI Autoritratto"
              righe={immatricolazioni.map((r) => ({ anno: r.anno, principale: r.quota }))}
              legenda={["Prime iscrizioni sopra 130 kW"]}
            />
            <QuotaChart
              id="segmenti"
              titolo="Segmenti di fascia alta sul mercato"
              sottotitolo="quota sulle immatricolazioni dell'anno · UNRAE"
              righe={segmenti.map((r) => ({ anno: r.anno, principale: r.altaGamma, secondaria: r.dSuv }))}
              legenda={["Alta gamma (E/F e sportive)", "SUV medi (D-SUV)"]}
            />
          </div>
          <ul className={`${styles.prose} ${styles.note}`}>
            {anniMancanti.length > 0 && (
              <li>
                {anniMancanti.length === 1
                  ? `Il ${anniMancanti[0]} manca nei dati ACI.`
                  : `Gli anni ${anniMancanti.join(", ")} mancano nei dati ACI.`}
              </li>
            )}
            {parcoPrimo && parcoUltimo && (
              <li>
                Le auto in circolazione sopra 130 kW sono passate dal {pct1.format(parcoPrimo.quota)} del {parcoPrimo.anno} al{" "}
                {pct1.format(parcoUltimo.quota)} del {parcoUltimo.anno}.
              </li>
            )}
            <li>I segmenti UNRAE non indicano la potenza: un SUV medio può stare sopra o sotto i 185 kW.</li>
            {radiazioni.length > 1 && (
              <li>
                Auto radiate per esportazione, tutte le potenze: {integer.format(radiazioni[0].valore)} nel {radiazioni[0].anno},{" "}
                {integer.format(radiazioni.at(-1)!.valore)} nel {radiazioni.at(-1)!.anno}.
                {export2011 && export2012
                  ? ` Per il 2012 la filiera dell'auto stimava l'usato sopra 185 kW esportato in salita da circa ${integer.format(export2011.valore)} a ${integer.format(export2012.valore)} auto.`
                  : ""}
              </li>
            )}
          </ul>
        </section>
      )}

      {studio && (
        <section className={styles.section} aria-labelledby="ambiente">
          <h2 id="ambiente">L&apos;effetto sulle emissioni</h2>
          <div className={styles.prose}>
            <p>
              Uno studio sulle immatricolazioni dal 2008 al 2017 stima che, nella fascia tra 150 e 200 kW, con il superbollo
              le auto nuove abbiano dall&apos;1 al 4% di potenza in meno e dal 5 all&apos;8% di CO2 per km in meno. Con
              l&apos;abolizione questo effetto sparirebbe.
            </p>
            <p className={styles.note}>
              <a href={studio.url} target="_blank" rel="noreferrer">{studio.titolo}</a>
              {studio.editore ? ` · ${studio.editore}` : ""}
              {studio.anno ? `, ${studio.anno}` : ""}.
            </p>
          </div>
        </section>
      )}

      <section className={styles.section} aria-labelledby="fonti">
        <h2 id="fonti">Fonti</h2>
        <details className={styles.details}>
          <summary>Le {fonti.length} fonti usate</summary>
        <ol className={styles.sources}>
          {fonti.map((f) => (
            <li key={f.id}>
              <a href={f.url} target="_blank" rel="noreferrer">{f.titolo}</a>
              {f.editore ? ` · ${f.editore}` : ""}
              {f.anno ? `, ${f.anno}` : ""}
            </li>
          ))}
        </ol>
        </details>
        <p className={styles.note}>Dati aggiornati al {snapshot.observedAt.slice(0, 10).split("-").reverse().join("/")}.</p>
      </section>
    </main>
  );
}
