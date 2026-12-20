import Link from "next/link";

import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { integer, one, pct, two } from "@/components/corte-dei-conti/format";
import { DATA_PATH, STUDY_PATH, entePath } from "@/lib/corte-dei-conti";
import { CorteDeiContiUnavailableError, loadCorteDeiContiStudy } from "@/lib/corte-dei-conti-store";
import { publicPageMetadata } from "@/lib/page-metadata";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "./study.module.css";
import {
  ComuniBucketsChart,
  CriticitaTrendChart,
  GravitaChart,
  RegioniTable,
  SanitaYearChart,
  YearTypeChart,
} from "./study-charts";

const title = "Corte dei conti e bilanci locali: 10.758 delibere primarie in numeri";
const description =
  "PRSE, PRSP e PRSS dal 2020 al 2026: serie storica, gravità, 15 filoni di criticità, geografia delle Sezioni regionali, Comuni recidivi, dissesti ufficiali e focus sanità, con grafici e tabelle collegati all'archivio DVNS.";

export const metadata = publicPageMetadata({
  path: STUDY_PATH,
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${STUDY_PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${STUDY_PATH}`, locale: "it_IT" },
});

export const dynamic = "force-dynamic";

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <p className="eyebrow">Studio · Controlli</p>
        <h1>Bilanci locali sotto controllo</h1>
        <p>Dati temporaneamente non disponibili.</p>
      </div>
    </main>
  );
}

export default async function CorteDeiContiStudyPage() {
  let data;
  try {
    data = await loadCorteDeiContiStudy();
  } catch (error) {
    if (error instanceof CorteDeiContiUnavailableError) return <Unavailable />;
    throw error;
  }
  const t = data.summary.totals;
  const d = data.summary.dissesto;
  const gravita5 = data.summary.byAnno.reduce((s, r) => s + r.gravita[5], 0);
  const diniego = data.summary.byAnno.reduce((s, r) => s + (r.esiti.diniego_riequilibrio_o_dissesto ?? 0), 0);
  const blocco = data.summary.byAnno.reduce((s, r) => s + (r.esiti.blocco_spesa_148bis ?? 0), 0);
  const surgeTags = ["pnrr", "ritardi_pagamenti_fgdc", "partecipate"] as const;
  const surgeStart = surgeTags.map((tag) => data.criticita.find((c) => c.tag === tag && c.anno === 2020)?.pctPrimarie ?? 0);
  const surgeEnd = surgeTags.map((tag) => data.criticita.find((c) => c.tag === tag && c.anno === 2026)?.pctPrimarie ?? 0);

  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Corte dei conti</p>
        <h1>I controlli sui bilanci degli enti locali, dal 2020 al 2026</h1>
        <p className={styles.dek}>
          La Corte dei conti emette pareri su equilibrio (PRSE), disavanzo (PRSP) e contabilità sanitaria (PRSS). Abbiamo
          messo in fila ogni delibera primaria pubblicata in banca dati, estratto il P.Q.M. e classificato gravità e
          criticità, per confrontare testo, grafici e database senza salti.
        </p>
        <dl className={styles.stats}>
          <div>
            <dt>Atti in archivio</dt>
            <dd>{integer.format(t.record)}</dd>
          </div>
          <div>
            <dt>Primarie</dt>
            <dd>{integer.format(t.primarie)}</dd>
          </div>
          <div>
            <dt>Comuni toccati</dt>
            <dd>{integer.format(t.comuniCoperti)}</dd>
          </div>
        </dl>
        <div className={styles.ctaPanel}>
          <p>Vuoi cercare un Comune, leggere un P.Q.M. o filtrare per PNRR e cassa?</p>
          <Link className="btn" href={DATA_PATH}>
            Apri l&apos;archivio interattivo
          </Link>
        </div>
      </header>

      <section className={styles.section} id="perimetro">
        <h2>1. Perimetro e linguaggio</h2>
        <div className={styles.prose}>
          <p>
            <strong>PRSE</strong> valuta l&apos;equilibrio di bilancio e la sostenibilità del debito;{" "}
            <strong>PRSP</strong> guarda disavanzo e squilibri di cassa; <strong>PRSS</strong> riguarda aziende sanitarie
            e gestioni commissariali. Nel periodo abbiamo {integer.format(t.record)} record ({integer.format(t.primarie)}{" "}
            primarie, {integer.format(t.allegati)} allegati, {integer.format(t.duplicati)} duplicato di fonte su un atto
            2021).
          </p>
          <p>
            I Comuni con codice ISTAT riconosciuto sono {integer.format(t.comuniCoperti)}, circa{" "}
            {one.format((100 * t.comuniCoperti) / t.comuniIstatItalia)}% dei {integer.format(t.comuniIstatItalia)} Comuni
            italiani. Le {data.regioni.length} Sezioni regionali di controllo coprono tutte le regioni. L&apos;abbinamento
            a ISTAT riesce nel {two.format(t.matchIstatPct)}% delle righe su Comuni; il P.Q.M. è leggibile nel{" "}
            {two.format(t.pqmPct)}% delle primarie.
          </p>
        </div>
      </section>

      <section className={styles.section} id="serie">
        <h2>2. Serie storica 2020-2026</h2>
        <div className={styles.prose}>
          <p>
            Il volume resta intorno a 1.400-1.700 delibere primarie l&apos;anno, con una ripresa delle PRSE nel 2025-2026.
            Sulle primarie, {integer.format(t.criticheG4Plus)} atti hanno gravità g≥4 (
            {pct((100 * t.criticheG4Plus) / t.primarie)}). Alla gravità massima (g5) arrivano {integer.format(gravita5)}{" "}
            atti: {integer.format(diniego)} dinieghi di riequilibrio o dissesto e {integer.format(blocco)} blocchi di spesa
            ex art. 148-bis.
          </p>
        </div>
        <YearTypeChart data={data} />
        <GravitaChart data={data} />
      </section>

      <section className={styles.section} id="criticita">
        <h2>3. Quindici filoni di criticità</h2>
        <div className={styles.prose}>
          <p>
            Ogni delibera può portare più tag (indebitamento, FCDE, entrate, cassa, partecipate, ritardi pagamenti/FGDC,
            disavanzo, debiti fuori bilancio, omesso invio, PNRR, sanità, personale, predissesto, dissesto, vincoli FAL).
            La tabella annua nel database riporta quante primarie citano ciascun filone.
          </p>
          <p>
            Tra le tendenze più nette: <strong>PNRR</strong> dal {two.format(surgeStart[0])}% (2020) al{" "}
            {two.format(surgeEnd[0])}% (2026); <strong>ritardi pagamenti / FGDC</strong> dal {two.format(surgeStart[1])}%
            al {two.format(surgeEnd[1])}%; <strong>partecipate</strong> dal {two.format(surgeStart[2])}% al{" "}
            {two.format(surgeEnd[2])}%.
          </p>
        </div>
        <CriticitaTrendChart data={data} tags={[...surgeTags, "indebitamento", "cassa_tesoreria"]} />
      </section>

      <section className={styles.section} id="geografia">
        <h2>4. Geografia dei controlli</h2>
        <div className={styles.prose}>
          <p>
            Le Sezioni non usano lo stesso mix PRSE/PRSP: in Sicilia e Calabria dominano spesso i pareri sul disavanzo,
            mentre in Abruzzo, Veneto, Sardegna o Trento compaiono più PRSE. Confrontare regioni solo contando codici
            rischia di confondere: meglio guardare tasso di criticità (g≥4), filoni ricorrenti e copertura dei Comuni.
          </p>
          <aside className={styles.callout}>
            L&apos;Abruzzo mostra talvolta un Comune in più rispetto ai Comuni ISTAT per un codice storico pre-fusione o
            al confine: una riga su migliaia, ma la segnaliamo per trasparenza.
          </aside>
        </div>
        <RegioniTable data={data} />
      </section>

      <section className={styles.section} id="comuni">
        <h2>5. Comuni recidivi e dissesti ufficiali</h2>
        <div className={styles.prose}>
          <p>
            {integer.format(d.comuniUfficiali)} Comuni risultano in dissesto o riequilibrio ufficiale ({integer.format(d.proceduraD)}{" "}
            dissesto, {integer.format(d.proceduraR)} riequilibrio). La media di delibere primarie è{" "}
            {d.mediaPrimarieDissesto !== null ? one.format(d.mediaPrimarieDissesto) : "n.d."} contro{" "}
            {d.mediaPrimarieAltri !== null ? one.format(d.mediaPrimarieAltri) : "n.d."} per gli altri Comuni in archivio
            {d.mediaPrimarieDissesto !== null && d.mediaPrimarieAltri
              ? ` (+${one.format((100 * (d.mediaPrimarieDissesto - d.mediaPrimarieAltri)) / d.mediaPrimarieAltri)}%)`
              : ""}
            . {integer.format(d.comuniPrseEPrsp)} Comuni hanno ricevuto sia PRSE sia PRSP; {integer.format(d.comuniAvvisoPrimaDissesto)}{" "}
            hanno delibere in o prima dell&apos;anno di dissesto/riequilibrio, di cui {integer.format(d.comuniPrsePrimaDissesto)} con
            PRSE.
          </p>
        </div>
        <ComuniBucketsChart data={data} />
        <h3>Comuni con più delibere primarie</h3>
        <ol className={styles.rankList}>
          {data.topComuni.map((c) => (
            <li key={c.enteKey}>
              <Link href={entePath(c.enteKey)}>{c.enteNormalizzato}</Link>: {integer.format(c.totalePrimarie)} primarie,{" "}
              {integer.format(c.criticheG4Plus)} critiche g≥4
            </li>
          ))}
        </ol>
      </section>

      <section className={styles.section} id="sanita">
        <h2>6. Focus sanità (PRSS)</h2>
        <div className={styles.prose}>
          <p>
            Le PRSS primarie sono {integer.format(data.sanita.primarie)} ({integer.format(data.sanita.totali)} includendo
            allegati). Crescono da {integer.format(data.sanita.byAnno[0]?.primarie ?? 0)} nel 2020 a{" "}
            {integer.format(data.sanita.byAnno.at(-1)?.primarie ?? 0)} nel 2026. I filoni più frequenti su tutto il
            periodo restano indebitamento, ritardi pagamenti/FGDC, cassa, disavanzo, PNRR, personale e partecipate.
          </p>
        </div>
        <SanitaYearChart data={data} />
        <h3>ASL e aziende ospedaliere più presenti in archivio</h3>
        <ol className={styles.rankList}>
          {data.sanita.topAsl.map((e) => (
            <li key={e.enteKey}>
              <Link href={entePath(e.enteKey)}>{e.enteNormalizzato}</Link>: {integer.format(e.totalePrimarie)} primarie
            </li>
          ))}
        </ol>
      </section>

      <section className={styles.section} id="metodo">
        <h2>7. Metodo e limiti</h2>
        <div className={styles.prose}>
          <ul>
            <li>
              <strong>Fonte:</strong> banca dati pubblica{" "}
              <a href="https://banchedati.corteconti.it/" rel="noopener noreferrer" target="_blank">
                banchedati.corteconti.it
              </a>
              , acquisizione DVNS con deduplicazione allegati e del duplicato SRCMAR/55/2021/PRSE.
            </li>
            <li>
              <strong>ISTAT:</strong> match automatico sul codice catastale/comunale; restano poche righe multi-ente o
              troncate (circa 35 casi) senza codice affidabile.
            </li>
            <li>
              <strong>P.Q.M. e gravità:</strong> estrazione testuale del dispositivo; rubrica g0-g5 da esito e lessico
              (g5 per diniego dissesto/riequilibrio o blocco spesa 148-bis).
            </li>
            <li>
              <strong>Confronti regionali:</strong> usare tassi e temi, non solo il conteggio PRSE vs PRSP.
            </li>
          </ul>
          <p>
            Ogni grafico e tabella di questa pagina legge le stesse tabelle pubbliche dell&apos;archivio{" "}
            <Link href={DATA_PATH}>/corte-dei-conti</Link>. Per una verifica puntuale apri la scheda ente e l&apos;atto
            ufficiale.
          </p>
        </div>
      </section>

      <StudyNewsletterCta />
    </main>
  );
}