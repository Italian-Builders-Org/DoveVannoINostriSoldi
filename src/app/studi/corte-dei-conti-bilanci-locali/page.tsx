import Link from "next/link";

import { CorteGlossario } from "@/components/corte-dei-conti/glossario";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { integer, one, pct, two } from "@/components/corte-dei-conti/format";
import { DATA_PATH, STUDY_PATH, entePath, studyChartData } from "@/lib/corte-dei-conti";
import { CorteDeiContiUnavailableError, loadCorteDeiContiStudy } from "@/lib/corte-dei-conti-store";
import { publicPageMetadata } from "@/lib/page-metadata";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "./study.module.css";
import {
  ComuniBucketsChart,
  CoperturaChart,
  CriticitaTrendChart,
  DissestoConfronto,
  EsitiGraviChart,
  GravitaChart,
  RegioniTable,
  SanitaYearChart,
  TemiHeatmap,
  YearTypeChart,
} from "./study-charts";

const title = "Corte dei conti e bilanci locali: le delibere 2020-2026 in numeri";
const description =
  "I pareri delle Sezioni regionali di controllo sui bilanci di Comuni, Province e aziende sanitarie dal 2020 al 2026: esiti, temi citati, differenze tra regioni, Comuni con più controlli, dissesti e sanità.";

export const metadata = publicPageMetadata({
  path: STUDY_PATH,
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${STUDY_PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${STUDY_PATH}`, locale: "it_IT" },
});

// Lo studio legge tabelle aggiornate di rado: la pagina resta in cache un'ora.
export const revalidate = 3_600;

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
  const gravita4 = data.summary.byAnno.reduce((s, r) => s + r.gravita[4], 0);
  const istruttorie = data.summary.byAnno.reduce((s, r) => s + (r.esiti.istruttoria_o_deferimento ?? 0), 0);
  const primoAnno = data.summary.byAnno[0]?.anno;
  const ultimoAnno = data.summary.byAnno.at(-1)?.anno;
  const volumi = data.summary.byAnno.map((r) => r.totalePrimarie);
  const volumeMin = Math.min(...volumi);
  const volumeMax = Math.max(...volumi);
  // Il confronto esclude le Sezioni con poche delibere, dove una quota non è stabile.
  const regioniConfrontabili = data.regioni.filter((r) => r.totalePrimarie >= 100);
  const tassi = regioniConfrontabili.map((r) => r.tassoCritichePct);
  const tassoMin = regioniConfrontabili.find((r) => r.tassoCritichePct === Math.min(...tassi));
  const tassoMax = regioniConfrontabili.find((r) => r.tassoCritichePct === Math.max(...tassi));
  const quotaTema = (tag: string, anno: number | undefined) =>
    data.criticita.find((c) => c.tag === tag && c.anno === anno)?.pctPrimarie ?? 0;
  const surgeTags = ["pnrr", "ritardi_pagamenti_fgdc", "partecipate"] as const;
  const surgeStart = surgeTags.map((tag) => quotaTema(tag, primoAnno));
  const surgeEnd = surgeTags.map((tag) => quotaTema(tag, ultimoAnno));
  const quotaIndebitamento =
    data.criticita.filter((c) => c.tag === "indebitamento").reduce((s, c) => s + c.totalePrimarie, 0) / t.primarie;
  const chart = studyChartData(data);
  const copertura = data.regioni.filter((r) => r.comuniTotaliIstat > 0);
  const coperturaMin = copertura.reduce((a, b) => (b.coperturaComuniPct < a.coperturaComuniPct ? b : a), copertura[0]);
  const coperturaMax = copertura.reduce((a, b) => (b.coperturaComuniPct > a.coperturaComuniPct ? b : a), copertura[0]);
  const sanitaPrimo = data.sanita.byAnno[0]?.primarie ?? 0;
  const sanitaUltimo = data.sanita.byAnno.at(-1)?.primarie ?? 0;
  const scartoDissesto =
    d.mediaPrimarieDissesto !== null && d.mediaPrimarieAltri
      ? (100 * (d.mediaPrimarieDissesto - d.mediaPrimarieAltri)) / d.mediaPrimarieAltri
      : null;

  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Corte dei conti</p>
        <h1>I controlli sui bilanci degli enti locali, dal 2020 al 2026</h1>
        <p className={styles.dek}>
          Ogni anno le Sezioni regionali della Corte dei conti esaminano i bilanci di Comuni, Province e aziende
          sanitarie. Abbiamo raccolto le delibere pubblicate dal {primoAnno} al {ultimoAnno}, letto il dispositivo di
          ciascuna e contato esiti e temi citati.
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

      <nav className={styles.toc} aria-label="Indice dello studio">
        <a href="#parole">Le parole</a>
        <a href="#sintesi">Cosa abbiamo trovato</a>
        <a href="#serie">Serie storica</a>
        <a href="#criticita">Temi</a>
        <a href="#geografia">Geografia</a>
        <a href="#comuni">Comuni e dissesti</a>
        <a href="#sanita">Sanità</a>
        <a href="#metodo">Metodo</a>
      </nav>

      <section className={styles.section} id="parole">
        <h2>Le parole per leggere lo studio</h2>
        <CorteGlossario className={styles.glossary} />
      </section>

      <section className={styles.section} id="sintesi">
        <h2>Cosa abbiamo trovato</h2>
        <p className={styles.prose}>
          Sei risultati dal {primoAnno} al {ultimoAnno}. Ogni numero rimanda alla sezione con grafici e dettagli.
        </p>
        <ol className={styles.findings}>
          <li>
            <span className={styles.findingNumber}>{one.format((100 * t.comuniCoperti) / t.comuniIstatItalia)}%</span>
            <p>
              dei Comuni italiani ha ricevuto almeno una delibera. Si va dal {one.format(coperturaMax?.coperturaComuniPct ?? 0)}% in{" "}
              {coperturaMax?.sezioneRegionale} al {one.format(coperturaMin?.coperturaComuniPct ?? 0)}% in{" "}
              {coperturaMin?.sezioneRegionale}.
            </p>
            <a href="#geografia">Copertura per regione</a>
          </li>
          <li>
            <span className={styles.findingNumber}>{integer.format(diniego)}</span>
            <p>
              piani di riequilibrio respinti o dissesti presi d&apos;atto, contro {integer.format(istruttorie)} delibere che
              chiedono documenti o rinviano la decisione.
            </p>
            <a href="#serie">Esiti per anno</a>
          </li>
          <li>
            <span className={styles.findingNumber}>
              {scartoDissesto !== null ? `+${Math.round(scartoDissesto)}%` : "n.d."}
            </span>
            <p>
              delibere per i Comuni in dissesto o riequilibrio rispetto agli altri. {integer.format(d.comuniAvvisoPrimaDissesto)}{" "}
              su {integer.format(d.comuniUfficiali)} ne avevano ricevuta una entro l&apos;anno della procedura.
            </p>
            <a href="#comuni">Comuni e dissesti</a>
          </li>
          <li>
            <span className={styles.findingNumber}>
              {Math.round(surgeStart[0])}% → {Math.round(surgeEnd[0])}%
            </span>
            <p>
              quota di delibere che citano il PNRR tra il {primoAnno} e il {ultimoAnno}. È una citazione nel testo, non un
              rilievo sui progetti.
            </p>
            <a href="#criticita">Temi citati</a>
          </li>
          <li>
            <span className={styles.findingNumber}>
              {integer.format(sanitaPrimo)} → {integer.format(sanitaUltimo)}
            </span>
            <p>
              delibere annue sugli enti sanitari. Quelle sugli enti locali passano da{" "}
              {integer.format((data.summary.byAnno[0]?.prse ?? 0) + (data.summary.byAnno[0]?.prsp ?? 0))} a{" "}
              {integer.format((data.summary.byAnno.at(-1)?.prse ?? 0) + (data.summary.byAnno.at(-1)?.prsp ?? 0))}.
            </p>
            <a href="#sanita">Focus sanità</a>
          </li>
          <li>
            <span className={styles.findingNumber}>
              {one.format(tassoMin?.tassoCritichePct ?? 0)}% → {one.format(tassoMax?.tassoCritichePct ?? 0)}%
            </span>
            <p>
              quota di esiti di livello 4 o 5 tra le Sezioni: ogni Sezione scrive il dispositivo a modo suo, quindi le regioni
              non si possono mettere in classifica.
            </p>
            <a href="#geografia">Differenze tra Sezioni</a>
          </li>
        </ol>
      </section>

      <section className={styles.section} id="perimetro">
        <h2>1. Perimetro e linguaggio</h2>
        <div className={styles.prose}>
          <p>
            Le sigle sono quelle della banca dati della Corte. <strong>PRSE</strong> e <strong>PRSP</strong> raccolgono i
            controlli sui rendiconti e sui bilanci degli enti locali, compresi i piani di riequilibrio; ogni Sezione le usa
            in modo diverso, quindi non vanno lette come due tipi di problema distinti. <strong>PRSS</strong> raccoglie i
            controlli sugli enti del servizio sanitario. In archivio ci sono {integer.format(t.record)} atti:{" "}
            {integer.format(t.primarie)} delibere, {integer.format(t.allegati)} allegati e {integer.format(t.duplicati)}{" "}
            atto pubblicato due volte.
          </p>
          <p>
            Le delibere riguardano {integer.format(t.comuniCoperti)} Comuni, il{" "}
            {one.format((100 * t.comuniCoperti) / t.comuniIstatItalia)}% dei {integer.format(t.comuniIstatItalia)} Comuni
            italiani, distribuiti su {data.regioni.length} Sezioni regionali. Il{" "}
            {two.format(t.matchIstatPct)}% delle delibere sui Comuni è collegato al codice ISTAT; il dispositivo è
            leggibile nel {two.format(t.pqmPct)}% delle delibere.
          </p>
        </div>
      </section>

      <section className={styles.section} id="serie">
        <h2>2. Serie storica 2020-2026</h2>
        <div className={styles.prose}>
          <p>
            Ogni anno le Sezioni depositano tra {integer.format(volumeMin)} e {integer.format(volumeMax)} delibere.
            L&apos;esito più frequente è l&apos;accertamento di irregolarità con la richiesta di misure correttive (livello
            4): riguarda {integer.format(gravita4)} delibere, il {pct((100 * gravita4) / t.primarie)}. È l&apos;esito
            ordinario di un controllo che trova qualcosa da correggere, non un segnale di crisi.
          </p>
          <p>
            Il livello 5 comprende le decisioni più pesanti: {integer.format(diniego)} piani di riequilibrio respinti o
            prese d&apos;atto di dissesto e {integer.format(blocco)} blocchi della spesa (art. 148-bis del Testo unico
            degli enti locali), in tutto {integer.format(gravita5)} delibere. Le {integer.format(istruttorie)} delibere
            che chiedono documenti o rinviano la decisione sono contate a parte.
          </p>
        </div>
        <YearTypeChart data={chart} />
        <GravitaChart data={chart} />
        <EsitiGraviChart data={chart} />
      </section>

      <section className={styles.section} id="criticita">
        <h2>3. I temi citati</h2>
        <div className={styles.prose}>
          <p>
            Per ogni delibera abbiamo cercato nel testo quindici temi: indebitamento, fondo crediti di dubbia esigibilità,
            entrate, cassa, società partecipate, ritardi nei pagamenti, disavanzo, debiti fuori bilancio, mancato invio dei
            dati, PNRR, sanità, personale, predissesto, dissesto e vincoli sull&apos;avanzo. Un tema conta quando il testo
            lo nomina, anche solo per richiamare la norma: l&apos;indebitamento compare nel{" "}
            {pct(100 * quotaIndebitamento)} delle delibere. Le quote misurano quanto un tema entra nei controlli, non
            quante irregolarità sono state accertate.
          </p>
          <p>
            Le variazioni più ampie tra il {primoAnno} e il {ultimoAnno}: <strong>PNRR</strong> da{" "}
            {two.format(surgeStart[0])}% a {two.format(surgeEnd[0])}%; <strong>ritardi nei pagamenti</strong> da{" "}
            {two.format(surgeStart[1])}% a {two.format(surgeEnd[1])}%; <strong>società partecipate</strong> da{" "}
            {two.format(surgeStart[2])}% a {two.format(surgeEnd[2])}%.
          </p>
        </div>
        <CriticitaTrendChart data={chart} tags={[...surgeTags, "indebitamento", "cassa_tesoreria"]} />
        <TemiHeatmap data={chart} />
      </section>

      <section className={styles.section} id="geografia">
        <h2>4. Geografia dei controlli</h2>
        <div className={styles.prose}>
          <p>
            Le Sezioni non classificano gli atti allo stesso modo. Tra le Sezioni con almeno 100 delibere, la quota di livello 4 o 5
            va da {pct(tassoMin?.tassoCritichePct ?? 0)} in {tassoMin?.sezioneRegionale} a{" "}
            {pct(tassoMax?.tassoCritichePct ?? 0)} in {tassoMax?.sezioneRegionale}: la differenza dipende soprattutto da
            come ogni Sezione scrive il dispositivo, non da bilanci più o meno sani. Per confrontare due regioni conviene
            leggere i temi citati e la copertura dei Comuni.
          </p>
        </div>
        <CoperturaChart data={chart} />
        <RegioniTable data={chart} />
      </section>

      <section className={styles.section} id="comuni">
        <h2>5. Comuni con più controlli e dissesti</h2>
        <div className={styles.prose}>
          <p>
            {integer.format(d.comuniUfficiali)} Comuni in archivio compaiono nell&apos;elenco ufficiale dei dissesti e dei
            piani di riequilibrio ({integer.format(d.proceduraD)} dissesti, {integer.format(d.proceduraR)} riequilibri).
            In media ricevono{" "}
            {d.mediaPrimarieDissesto !== null ? one.format(d.mediaPrimarieDissesto) : "n.d."} delibere, contro{" "}
            {d.mediaPrimarieAltri !== null ? one.format(d.mediaPrimarieAltri) : "n.d."} per gli altri Comuni in archivio
            {d.mediaPrimarieDissesto !== null && d.mediaPrimarieAltri
              ? ` (+${one.format((100 * (d.mediaPrimarieDissesto - d.mediaPrimarieAltri)) / d.mediaPrimarieAltri)}%)`
              : ""}
            . {integer.format(d.comuniAvvisoPrimaDissesto)} di questi Comuni hanno ricevuto almeno una delibera nell&apos;anno
            della procedura o prima.
          </p>
        </div>
        <DissestoConfronto data={chart} />
        <ComuniBucketsChart data={chart} />
        <h3>I {data.topComuni.length} Comuni con più delibere</h3>
        <ol className={styles.rankList}>
          {data.topComuni.map((c) => (
            <li key={c.enteKey}>
              <Link href={entePath(c.enteKey)}>{c.enteNormalizzato}</Link>: {integer.format(c.totalePrimarie)} delibere,{" "}
              {integer.format(c.criticheG4Plus)} di livello 4 o 5
            </li>
          ))}
        </ol>
        {data.topComuniPariMerito > 0 ? (
          <p className={styles.prose}>
            A parità di delibere l&apos;ordine segue il numero di quelle di livello 4 o 5. Altri{" "}
            {integer.format(data.topComuniPariMerito)} Comuni hanno lo stesso numero di delibere dell&apos;ultimo in elenco.
          </p>
        ) : null}
      </section>

      <section className={styles.section} id="sanita">
        <h2>6. Focus sanità (PRSS)</h2>
        <div className={styles.prose}>
          <p>
            Le delibere sugli enti sanitari sono {integer.format(data.sanita.primarie)}: da{" "}
            {integer.format(data.sanita.byAnno[0]?.primarie ?? 0)} nel {primoAnno} a{" "}
            {integer.format(data.sanita.byAnno.at(-1)?.primarie ?? 0)} nel {ultimoAnno}. I temi citati più spesso sono
            indebitamento, ritardi nei pagamenti, cassa, disavanzo, PNRR, personale e società partecipate.
          </p>
        </div>
        <SanitaYearChart data={chart} />
        <h3>ASL e aziende ospedaliere più presenti in archivio</h3>
        <ol className={styles.rankList}>
          {data.sanita.topAsl.map((e) => (
            <li key={e.enteKey}>
              <Link href={entePath(e.enteKey)}>{e.enteNormalizzato}</Link>: {integer.format(e.totalePrimarie)} delibere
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
              . Gli allegati sono collegati alla delibera principale; l&apos;atto SRCMAR/55/2021/PRSE, pubblicato due volte,
              è contato una sola volta.
            </li>
            <li>
              <strong>Comuni:</strong> il codice ISTAT è assegnato confrontando il nome del destinatario e la provincia
              con l&apos;elenco dei Comuni; il codice corrisponde alla provincia e alla Sezione che ha emesso l&apos;atto, salvo i Comuni passati da una regione all&apos;altra.
              Resta senza codice il {pct(100 - t.matchIstatPct)} delle delibere sui Comuni, indirizzate a più enti o con il
              nome incompleto.
            </li>
            <li>
              <strong>Esito e livello:</strong> ricavati dalle parole del dispositivo (accerta, prende atto, non approva,
              dispone). Il livello 5 è riservato ai piani respinti, alle prese d&apos;atto di dissesto e ai blocchi della
              spesa; le richieste di documenti restano al livello 2 anche quando riguardano un piano di riequilibrio.
            </li>
            <li>
              <strong>Temi:</strong> contano le parole presenti nel testo, comprese quelle che richiamano una norma.
            </li>
          </ul>
          <p>
            Grafici e tabelle usano gli stessi dati dell&apos;<Link href={DATA_PATH}>archivio delle delibere</Link>. Per
            ogni ente si può aprire la scheda e, da lì, l&apos;atto ufficiale.
          </p>
        </div>
      </section>

      <StudyNewsletterCta />
    </main>
  );
}