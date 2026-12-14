import type { Metadata } from "next";
import Link from "next/link";

import { SuperbolloClient, type FonteBreve } from "@/app/simulatori/superbollo/SuperbolloClient";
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
const title = "Superbollo: quanto costa abolirlo e quanto rientra nelle casse pubbliche";
const description =
  "Il superbollo ha reso 283,9 milioni nel 2025. Simulatore dello sconto 2027 per le auto tra 185 e 200 kW e dell'abolizione: costo per lo Stato, auto in più necessarie e gettito diviso tra Stato, Regioni e Province.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
};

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
        <p className={styles.eyebrow}>Simulatore · Fisco auto</p>
        <h1>Superbollo</h1>
        <p>Dati temporaneamente non disponibili: senza lo snapshot verificato non mostriamo numeri.</p>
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
              ? `Nel ${p.anno} lo Stato aveva previsto in bilancio ${integer.format(Math.round(p.valore))} milioni e ne ha incassati ${integer.format(Math.round(r.ordinario + (r.ruoli ?? 0)))}.`
              : null;
          })
          .filter(Boolean)
          .join(" ")}{" "}
        La colonna del 2027 è una previsione con le regole attuali, non un incasso.
      </p>
      <p className={styles.note}>
        Dal 2012 al 2018 il Rendiconto non separa il recupero a mezzo ruoli: la barra comprende tutto il capitolo 1221. Dal
        2019 i ruoli (cap. 1221 art. 02) sono indicati a parte. Il confronto tra i due periodi va letto con questa cautela.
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
  const fontiClient: Record<string, FonteBreve> = Object.fromEntries(
    parametri.flatMap((p) => {
      const f = p.fonteId ? fontiById.get(p.fonteId) : undefined;
      return f ? [[f.id, { titolo: f.titolo, url: f.url }]] : [];
    }),
  );

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/simulatori">Simulatori</Link> / Superbollo
      </nav>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Simulatore · Fisco auto</p>
        <h1>{title}</h1>
        <p className={styles.dek}>
          Il superbollo costa {integer.format(n("euro_per_kw"))} euro per ogni kW oltre {integer.format(n("soglia_kw"))}. La Camera discute uno sconto per il solo 2027 sulle auto tra
          185 e 200 kW, mentre sui social si discute se abolirlo convenga, perché farebbe rientrare in Italia auto oggi
          immatricolate all&apos;estero. Qui puoi rifare i conti con dati ufficiali e ipotesi dichiarate.
        </p>
        <dl className={styles.stats}>
          <div>
            <dt>Incassato nel {ultimo.anno}</dt>
            <dd>{one.format(ultimo.ordinario)} mln</dd>
            <span>riscossione ordinaria, Rendiconto dello Stato</span>
          </div>
          <div>
            <dt>Con il recupero a ruoli</dt>
            <dd>{one.format(ultimo.ordinario + (ultimo.ruoli ?? 0))} mln</dd>
            <span>cartelle relative ad anni precedenti</span>
          </div>
          <div>
            <dt>Costo dello sconto 2027</dt>
            <dd>{one.format(n("costo_emendamento_2027_mln") + n("mancati_accertamenti_mln"))} mln</dd>
            <span>{one.format(n("costo_emendamento_2027_mln"))} di incassi più {one.format(n("mancati_accertamenti_mln"))} di accertamenti</span>
          </div>
          <div>
            <dt>Auto che lo pagano</dt>
            <dd>{integer.format(n("veicoli_soggetti_2025"))}</dd>
            <span>nel 2025, di cui {integer.format(n("veicoli_banda_185_200"))} tra 185 e 200 kW</span>
          </div>
        </dl>
      </header>

      <section className={styles.section} aria-labelledby="gettito">
        <p className={styles.eyebrow}>Il gettito</p>
        <h2 id="gettito">Dal {serie[0].anno} al {ultimo.anno} l&apos;incasso è stato moltiplicato per {one.format(ultimo.ordinario / serie[0].ordinario)}</h2>
        <div className={styles.prose}>
          <p>
            Il superbollo è stato introdotto nel 2011 e dal 2012 vale {integer.format(n("euro_per_kw"))} euro per ogni kW oltre
            i {integer.format(n("soglia_kw"))}. L&apos;incasso cala nel primo anno, poi cresce insieme al numero di auto sopra i{" "}
            {integer.format(n("soglia_kw"))} kW in circolazione: {one.format(serie[0].ordinario)} milioni nel{" "}
            {serie[0].anno}, {one.format(ultimo.ordinario)} nel {ultimo.anno}.
          </p>
        </div>
        <GettitoChart
          serie={serie}
          previsioni={snapshot.serie
            .filter((r) => r.metrica === "superbollo_previsione_rendiconto")
            .sort((a, b) => a.anno - b.anno)
            .map((r) => ({ anno: r.anno, valore: r.valore }))}
          previsione2027={n("gettito_previsto_2027_mln")}
        />
        {discrepanza && (
          <div className={styles.callout}>
            <h3>Perché i giornali riportano cifre diverse per il 2025</h3>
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
              La cifra di riferimento è quella del Rendiconto. I ruoli sono incassi di anni precedenti. Lo scarto di circa{" "}
              {one.format(n("gettito_quattroruote_2025_mln") - ultimo.ordinario - (ultimo.ruoli ?? 0))} milioni con
              Quattroruote non è spiegato dalle fonti. Il dovuto è un importo teorico: non tutti pagano.
            </p>
          </div>
        )}
      </section>

      {immatricolazioni.length > 0 && segmenti.length > 0 && (
        <section className={styles.section} aria-labelledby="contesto">
          <p className={styles.eyebrow}>Il mercato dell&apos;auto</p>
          <h2 id="contesto">Auto sopra i 130 kW: vendite, circolazione e segmenti</h2>
          <div className={styles.prose}>
            <p>
              Per capire se il superbollo influisce sulle scelte d&apos;acquisto bisogna guardare il mercato: quante auto di
              potenza elevata vengono immatricolate, quante sono in circolazione e quanto pesano i segmenti di fascia alta.
              ACI classifica le auto per potenza solo fino alla fascia «oltre 130 kW» (non 185) e i dati disponibili partono
              dal {immatricolazioni[0].anno}: mostrano la tendenza recente, non il confronto tra prima e dopo il 2012.
            </p>
          </div>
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
                  ? `Per il ${anniMancanti[0]} mancano i dati per potenza: non li abbiamo stimati.`
                  : `Per gli anni ${anniMancanti.join(", ")} mancano i dati per potenza: non li abbiamo stimati.`}
              </li>
            )}
            {parcoPrimo && parcoUltimo && (
              <li>
                Le auto in circolazione sopra 130 kW sono passate dal {pct1.format(parcoPrimo.quota)} del{" "}
                {parcoPrimo.anno} al {pct1.format(parcoUltimo.quota)} del {parcoUltimo.anno}. La loro quota sul parco circolante
                cresce, e con essa l&apos;incasso del superbollo.
              </li>
            )}
            <li>
              Dal {segmenti[0].anno} al {segmenti.at(-1)!.anno} l&apos;alta gamma{" "}
              {pct1.format(segmenti[0].altaGamma) === pct1.format(segmenti.at(-1)!.altaGamma)
                ? `resta al ${pct1.format(segmenti[0].altaGamma)}`
                : `passa dal ${pct1.format(segmenti[0].altaGamma)} al ${pct1.format(segmenti.at(-1)!.altaGamma)}`}{" "}
              del mercato, i SUV medi dal {pct1.format(segmenti[0].dSuv)} al{" "}
              {pct1.format(segmenti.at(-1)!.dSuv)}. I segmenti non indicano la potenza: un SUV medio può essere sopra o sotto
              la soglia.
            </li>
            {radiazioni.length > 1 && (
              <li>
                Le auto radiate per esportazione, di tutte le potenze, erano {integer.format(radiazioni[0].valore)} nel{" "}
                {radiazioni[0].anno} e {integer.format(radiazioni.at(-1)!.valore)} nel {radiazioni.at(-1)!.anno}. Il
                dato non distingue per potenza
                {export2011 && export2012 ? (
                  <>
                    ; per il solo 2012 la filiera dell&apos;auto, parte interessata, stimava che l&apos;usato sopra 185 kW
                    esportato fosse passato da circa {integer.format(export2011.valore)} a {integer.format(export2012.valore)} auto
                  </>
                ) : null}
                .
              </li>
            )}
            <li>Queste serie si muovono nella stessa direzione, ma non dimostrano che la causa sia il superbollo.</li>
          </ul>
        </section>
      )}

      <section className={styles.section} aria-labelledby="sconto">
        <p className={styles.eyebrow}>Lo sconto 2027</p>
        <h2 id="sconto">Da dove vengono i {one.format(n("costo_emendamento_2027_mln"))} milioni</h2>
        <ol className={styles.prose}>
          <li>
            Nel 2025 le auto tra 185 e 200 kW dovevano {one.format(perditaSuDovuto.valore)} milioni su{" "}
            {one.format(n("gettito_dovuto_2025_mln"))} di superbollo dovuto: {conArticolo(pct.format(ricostruzione.quota))}.
          </li>
          <li>
            La stessa quota applicata ai {one.format(n("gettito_previsto_2027_mln"))} milioni previsti per il 2027 dà{" "}
            {one.format(ricostruzione.senzaIncremento)} milioni.
          </li>
          <li>
            Con un aumento delle auto soggette del {pct.format(n("incremento_base_2027"))} (ipotesi) si arriva a{" "}
            {one.format(ricostruzione.conIncremento)} milioni
            {one.format(ricostruzione.conIncremento) === one.format(n("costo_emendamento_2027_mln"))
              ? ", come nella stima riportata dal Sole 24 Ore."
              : `, a fronte dei ${one.format(n("costo_emendamento_2027_mln"))} della stima riportata dal Sole 24 Ore.`}
          </li>
        </ol>
        <p className={styles.note}>
          Per chi compra un&apos;auto da {one.format(kwBanda)} kW lo sconto vale {integer.format(risparmioSconto)} euro, una
          volta sola: {conArticolo(pct.format(risparmioSconto / n("prezzo_banda_185_200")))} del prezzo medio di quella
          fascia. È improbabile che basti ad aumentare in modo sensibile le vendite.
        </p>
      </section>

      <SuperbolloClient parametri={parametri} fonti={fontiClient} />

      <section className={styles.section} aria-labelledby="iva">
        <p className={styles.eyebrow}>Il nodo dell&apos;IVA</p>
        <h2 id="iva">Perché l&apos;IVA di solito non va contata</h2>
        <div className={styles.prose}>
          <p>
            Chi sostiene che l&apos;abolizione del superbollo si ripaghi da sola conta spesso l&apos;IVA sul prezzo di ogni
            auto venduta in più. Ma quell&apos;IVA è un&apos;entrata nuova solo se, senza l&apos;abolizione, l&apos;acquisto
            non sarebbe avvenuto.
          </p>
          <ul>
            <li>
              Chi sceglie un&apos;auto da 250 kW invece di una da 180 kW avrebbe comunque pagato l&apos;IVA sull&apos;altra
              auto. Per questo nel simulatore la quota di IVA aggiuntiva parte da zero, ma puoi modificarla.
            </li>
            <li>
              Chi compra un&apos;auto nuova in un altro Stato dell&apos;Unione e la porta in Italia paga già l&apos;IVA in
              Italia, anche da privato (<a href={NORME.iva} target="_blank" rel="noreferrer">DL 331/1993, art. 38</a>). Lo
              stesso vale per il noleggio a lungo termine a un residente (
              <a href={NORME.noleggio} target="_blank" rel="noreferrer">DPR 633/1972, art. 7-sexies</a>). Se quell&apos;auto
              torna con targa italiana, lo Stato guadagna solo il superbollo che prima non incassava; con l&apos;abolizione
              non guadagna nulla.
            </li>
            <li>
              Restano il bollo, che va alle Regioni, e l&apos;imposta provinciale di trascrizione (IPT), che va alle
              Province. Sono entrate pubbliche a tutti gli effetti, ma non entrano nel bilancio dello Stato, che è quello che
              perde il superbollo. Chi risiede in Italia, in ogni caso, non può circolare a lungo con targa estera (
              <a href={NORME.targhe} target="_blank" rel="noreferrer">Codice della strada, art. 93-bis</a>).
            </li>
          </ul>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="oltre">
        <p className={styles.eyebrow}>Effetti non economici</p>
        <h2 id="oltre">Cosa il simulatore non calcola</h2>
        <div className={styles.prose}>
          <p>
            Il superbollo non incide solo sui conti pubblici: influisce anche sul tipo di auto acquistate. Abolirlo
            farebbe venire meno anche questo effetto, che il simulatore non traduce in euro.
          </p>
        </div>
        {studio && (
          <div className={styles.study}>
            <h3>Cosa dice lo studio</h3>
            <p>
              <a href={studio.url} target="_blank" rel="noreferrer">{studio.titolo}</a>
              {studio.editore ? ` · ${studio.editore}` : ""}
              {studio.anno ? `, ${studio.anno}` : ""}.
            </p>
            <p>
              Gli autori confrontano le immatricolazioni dal 2008 al 2017, prima e dopo l&apos;introduzione del superbollo.
              Nella fascia tra 150 e 200 kW stimano che le auto nuove abbiano dall&apos;1 al 4% di potenza in meno e dal 5
              all&apos;8% di emissioni di CO2 per km in meno. È l&apos;effetto ambientale che verrebbe meno con
              l&apos;abolizione.
            </p>
          </div>
        )}
        <div className={styles.prose}>
          <ul>
            <li>
              <strong>Sicurezza e spazio stradale.</strong> La composizione del parco auto, con più SUV pesanti o più
              utilitarie, incide su incidentalità, occupazione di suolo e parcheggi. Non abbiamo trovato dati ufficiali
              suddivisi per potenza, quindi qui non li stimiamo.
            </li>
            <li>
              <strong>Libertà di scelta.</strong> Un&apos;imposta che orienta gli acquisti verso auto di potenza minore limita
              in parte la libertà di chi compra. Quanto pesi questa libertà rispetto agli effetti sui conti pubblici e
              sull&apos;ambiente è una valutazione politica: il simulatore mostra i numeri, ma non le attribuisce un peso.
            </li>
          </ul>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="fonti">
        <p className={styles.eyebrow}>Fonti e limiti</p>
        <h2 id="fonti">Da dove vengono i numeri</h2>
        <div className={styles.prose}>
          <p>
            I valori segnati come ipotesi (elasticità, quota di IVA aggiuntiva, auto dall&apos;estero, potenza e prezzo
            dell&apos;auto tipo) non sono dati osservati: servono a vedere quanto conta ciascuna scelta. L&apos;elasticità
            fino a 1,8 viene dal calo delle immatricolazioni del 2012, anno in cui pesano anche la crisi e il cambio di
            soglia. Il simulatore calcola solo effetti economici misurabili: alla libertà di chi compra il modello non dà un
            prezzo, e il peso da attribuirle è una scelta politica. Questo simulatore non sostituisce la relazione tecnica della manovra.
          </p>
        </div>
        <ol className={styles.sources}>
          {fonti.map((f) => (
            <li key={f.id}>
              <a href={f.url} target="_blank" rel="noreferrer">{f.titolo}</a>
              {f.editore ? ` · ${f.editore}` : ""}
              {f.anno ? `, ${f.anno}` : ""}
            </li>
          ))}
        </ol>
        <p className={styles.note}>Dati aggiornati al {snapshot.observedAt.slice(0, 10).split("-").reverse().join("/")}.</p>
      </section>
    </main>
  );
}
