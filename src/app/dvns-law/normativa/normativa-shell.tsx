import Link from "next/link";

import {
  loadDvnsLawFeaturedAct,
  loadDvnsLawFeaturedActIndex,
  loadDvnsLawGlobalStats,
  loadDvnsLawVersioningMeta,
} from "@/lib/dvns-law-versioning";
import { NormativaExplorer } from "@/components/dvns-law-normativa/explorer";

import styles from "../dvns-law.module.css";
import { HUB_PATH, integer, NORMATIVA_PATH } from "../shared";
import { NormativaGlobalStats } from "./global-stats";

export function NormativaShell({ selectedCodice }: { selectedCodice: string | null }) {
  const meta = loadDvnsLawVersioningMeta();
  const stats = loadDvnsLawGlobalStats();
  const index = loadDvnsLawFeaturedActIndex();
  const act = selectedCodice ? loadDvnsLawFeaturedAct(selectedCodice) : null;

  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>
          <Link href={HUB_PATH}>DVNS Law</Link> · Archivio normativa
        </p>
        <h1>Il GitHub della normativa italiana</h1>
        <p className={styles.dek}>
          Un archivio storico versionato della normativa dello Stato, costruito solo con dati pubblici di Normattiva e verifiche ripetibili sul
          corpus.
        </p>
        <p className={styles.meta}>Dataset di vetrina aggiornato il {meta.generated_at.slice(0, 10)}</p>
      </header>

      <div className={styles.body}>
        <section className={styles.section} aria-labelledby="dentro-title">
          <p className={styles.eyebrow}>Cosa c&apos;è dentro</p>
          <h2 id="dentro-title">Numeri reali sull&apos;intero corpus</h2>
          <p className={styles.prose}>
            L&apos;archivio copre {integer.format(meta.corpus_acts)} atti normativi da Normattiva, con{" "}
            {integer.format(meta.corpus_versions)} versioni storiche ricostruite, {integer.format(meta.corpus_unique_nodes)} nodi strutturati
            unici (articoli, commi, lettere), {integer.format(meta.corpus_diffs)} confronti parola per parola tra versioni successive,{" "}
            {integer.format(meta.corpus_inverse_links)} collegamenti inversi e {integer.format(meta.distinct_modifying_acts)} atti modificatori
            distinti che spiegano chi ha cambiato cosa.
          </p>
          <dl className={styles.stats}>
            <div>
              <dt>Atti normativi</dt>
              <dd>{integer.format(meta.corpus_acts)}</dd>
              <span>da Normattiva</span>
            </div>
            <div>
              <dt>Versioni storiche</dt>
              <dd>{integer.format(meta.corpus_versions)}</dd>
              <span>timeline di vigenza</span>
            </div>
            <div>
              <dt>Nodi strutturati</dt>
              <dd>{integer.format(meta.corpus_unique_nodes)}</dd>
              <span>articoli, commi, lettere</span>
            </div>
            <div>
              <dt>Diff testuali</dt>
              <dd>{integer.format(meta.corpus_diffs)}</dd>
              <span>parola per parola</span>
            </div>
          </dl>
        </section>

        <section className={styles.section}>
          <p className={styles.eyebrow}>Cosa abbiamo fatto</p>
          <h2>Metodo pubblico e trasparente</h2>
          <p className={styles.prose}>
            Abbiamo scaricato e allineato il materiale pubblico di Normattiva, ricostruito le catene di vigenza nel tempo, scomposto ogni atto in
            nodi strutturati, calcolato i diff tra versioni successive e collegato le fonti modificatrici, anche al contrario. Ogni passaggio
            è controllato sull&apos;intero corpus con criteri ripetibili: niente numeri stimati e niente scorciatoie opache.
          </p>
        </section>

        <section className={styles.section}>
          <p className={styles.eyebrow}>Perché è diverso</p>
          <h2>Non solo PDF e pagine statiche</h2>
          <p className={styles.prose}>
            In Italia la normativa è consultabile da decenni come testo aggiornato o come raccolta di atti scollegati. Qui la stessa disposizione
            esiste come sequenza di versioni confrontabili: puoi aprire una legge a una data, vedere cosa è cambiato rispetto alla versione
            precedente e risalire all&apos;atto che ha introdotto la modifica. Puoi anche partire da un decreto o da una legge omnibus e vedere
            quali altri atti ha toccato.
          </p>
        </section>

        <section className={styles.section}>
          <p className={styles.eyebrow}>Perimetro oggi</p>
          <h2>Statistiche su tutto, esploratore su una vetrina</h2>
          <p className={styles.prose}>
            Le classifiche e i grafici di questa pagina riguardano tutti i {integer.format(meta.corpus_acts)} atti. L&apos;esploratore
            interattivo sotto mostra oggi {integer.format(meta.featured_acts_count)} leggi simbolo (Costituzione integrale, Codici, Appalti, TUEL,
            CAD, Statuto dei Lavoratori, leggi di bilancio e altre norme di riferimento). L&apos;apertura dell&apos;archivio completo è prevista a
            gennaio.
          </p>
          <UnpublishedNote />
        </section>

        <NormativaGlobalStats stats={stats} />

        <section className={styles.section} id="esploratore">
          <p className={styles.eyebrow}>Esploratore</p>
          <h2>Le leggi simbolo, una per una</h2>
          <p className={styles.prose}>
            Cerca per titolo o codice, apri una scheda con URL condivisibile sotto{" "}
            <code>{NORMATIVA_PATH}/[codice]</code> e passa tra timeline, testo vigente, diff ed effetti inversi.
          </p>
          {selectedCodice && !act ? (
            <p className={styles.note} role="status">
              Il codice «{selectedCodice}» non fa parte della vetrina corrente. Scegli un atto dall&apos;elenco.
            </p>
          ) : null}
          <NormativaExplorer index={index} act={act} selectedCodice={selectedCodice} />
        </section>
      </div>
    </main>
  );
}

function UnpublishedNote() {
  return (
    <aside className={styles.callout}>
      <h3>Gennaio 2026</h3>
      <p className={styles.prose}>
        Le interfacce qui sotto sono già collegate al corpus verificato; a gennaio collegheremo lo stesso percorso all&apos;archivio completo,
        senza riscrivere la parte pubblica.
      </p>
    </aside>
  );
}