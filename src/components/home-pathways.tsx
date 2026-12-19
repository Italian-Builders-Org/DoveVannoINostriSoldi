import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { HomeItalyTrendChart } from "./home-italy-charts";
import { Icon } from "@/components/icons";
import { ITALY_REGIONS_VIEWBOX, italyRegionGeometry } from "@/data/generated/italy-regions";
import type { HomeItalyFunnel } from "@/lib/home-italy-funnel";
import { partialMonth, type SiopeMunicipalSnapshot } from "@/lib/siope-snapshot";
import { compactEuro, exactEuro, fromJanuaryTo, integer, longDate, percent } from "@/lib/format";
import { EconomyPreviews, InstitutionsPreview } from "./home-data-previews";
import styles from "./home-pathways.module.css";
import { sectionHue } from "@/lib/section-hues";

function sentenceCase(text: string): string {
  return text.charAt(0).toLocaleUpperCase("it-IT") + text.slice(1);
}

function Arrow() {
  return <Icon name="chevron-right" data-link-arrow="true" size={18} />;
}

function Topic({ id, title, style, children }: Readonly<{
  id: string;
  title: string;
  style?: CSSProperties;
  children: ReactNode;
}>) {
  const heading = `${id}-title`;
  return (
    <section id={id} className={styles.topic} style={style} aria-labelledby={heading}>
      <details>
        <summary><h2 id={heading}>{title}</h2></summary>
        <div className={styles.feature}>{children}</div>
      </details>
    </section>
  );
}

export function HomePathways({ funnel, siope, children }: Readonly<{
  funnel: HomeItalyFunnel;
  siope: SiopeMunicipalSnapshot;
  children: ReactNode;
}>) {
  return (
    <div id="analisi" className={styles.pathways}>
      <Topic id="spesa-pubblica" title="Spesa pubblica" style={sectionHue("money")}>
        <div className={styles.copy}>
          <p>La spesa delle amministrazioni pubbliche per sanità, istruzione, pensioni e altri servizi.</p>
          <Link prefetch={false} href="/spese/panoramica" className={styles.primaryLink}>Esplora la spesa <Arrow /></Link>
          <div className={styles.related}>
            <Link prefetch={false} href="/spese">Pagamenti comunali</Link>
            <Link prefetch={false} href="/spese/legge-di-bilancio">Bilancio dello Stato</Link>
            <Link prefetch={false} href="/busta-paga">La tua busta paga</Link>
          </div>
        </div>
        <div className={styles.preview} aria-label={`Anteprima spesa pubblica ${funnel.pa.year}`}>
          <div className={styles.previewHeader}><span>Spesa pubblica italiana</span><span>{funnel.pa.year}</span></div>
          <strong className={styles.bigNumber}>{compactEuro(funnel.pa.totalEuro)}</strong>
          <p className={styles.metricNote}>Tutte le amministrazioni pubbliche · {percent(funnel.pa.gdpSharePercent)} del PIL</p>
          <HomeItalyTrendChart points={funnel.pa.trend} selectedYear={funnel.pa.year} />
          <p className={styles.source}>Competenza SEC 2010.<br />
            <a href={funnel.pa.source.href} target="_blank" rel="noreferrer">{funnel.pa.source.label}</a> · pubblicato {longDate(funnel.pa.source.observedAt)}
          </p>
        </div>
      </Topic>

      <Topic id="comuni-territori" title="Comuni e territori" style={sectionHue("map")}>
        <div className={styles.copy}>
          <p>Pagamenti e redditi dei Comuni italiani, in totale e per abitante.</p>
          <Link prefetch={false} href="/comuni" className={styles.primaryLink}>Apri la mappa dei Comuni <Arrow /></Link>
          <div className={styles.related}>
            <Link prefetch={false} href={`/territori?anno=${siope.year}`}>Confronta i territori</Link>
            <Link prefetch={false} href="/territori/irpef">Redditi e IRPEF</Link>
          </div>
        </div>
        <div className={`${styles.preview} ${styles.territoryPreview}`}>
          <div className={styles.previewHeader}><span>Pagamenti dei Comuni</span><span>{siope.year}</span></div>
          <div className={styles.territoryBody}>
            {/* Locator illustration only: uniform fill carries no quantitative meaning. */}
            <svg viewBox={ITALY_REGIONS_VIEWBOX} className={styles.italy} aria-hidden="true">
              {italyRegionGeometry.map((region) => <path key={region.code} d={region.path} />)}
            </svg>
            <div className={styles.territoryFacts}>
              <span className={styles.smallLabel}>Comuni con movimenti</span>
              <strong>{integer(siope.coverage.withMovements)}</strong>
              <span className={styles.smallLabel}>Pagamenti per abitante</span>
              <strong>{siope.nationalPerCapita === null ? "Non disponibile" : exactEuro(siope.nationalPerCapita)}</strong>
              <p>{sentenceCase(fromJanuaryTo(siope.latestMonthLabel))} {siope.year}{partialMonth(siope) !== null ? " (parziale)" : ""}.</p>
            </div>
          </div>
          <p className={styles.source}>Cassa dei Comuni, distinta dalla spesa PA.<br /><a href={siope.source.siopeMovementsUrl} target="_blank" rel="noreferrer">SIOPE · RGS / Banca d’Italia</a> · verificato {longDate(siope.source.observedAt)}</p>
        </div>
      </Topic>

      <Topic id="politica-istituzioni" title="Politica e istituzioni" style={sectionHue("institutions")}>
        <div className={styles.copy}>
          <p>Composizione delle istituzioni, incarichi e attività parlamentari.</p>
          {/* Governi and Parlamento sit in the card's link list on the right: one place each. */}
          <Link prefetch={false} href="/politici" className={styles.primaryLink}>Apri la mappa della politica <Arrow /></Link>
        </div>
        <InstitutionsPreview />
      </Topic>

      <Topic id="economia-societa" title="Economia e società">
        <div className={styles.copy}>
          <p>Imprese, lavoro e scuola. Confronta le regioni per numero di attività, addetti e percorsi scolastici, scegliendo il periodo e l’indicatore.</p>
          <Link prefetch={false} href="/imprese" className={styles.primaryLink}>Apri l’atlante delle imprese <Arrow /></Link>
          <div className={styles.related}>
            <Link prefetch={false} href="/istruzione">Istruzione</Link>
            <Link prefetch={false} href="/poverta">Povertà e condizioni di vita</Link>
          </div>
        </div>
        <EconomyPreviews />
      </Topic>

      <Topic id="controlli-analisi" title="Controlli e analisi">
        <div className={styles.copy}>
          <p>Appalti, affidamenti e risultati dei controlli, insieme a studi sulla spesa pubblica.</p>
          <Link prefetch={false} href="/controlli" className={styles.primaryLink}>Apri i controlli <Arrow /></Link>
          <div className={styles.related}>
            <Link prefetch={false} href="/studi">Studi e analisi</Link>
            <Link prefetch={false} href="/studi/presenze-camera">Presenze al voto alla Camera</Link>
          </div>
        </div>
        {children}
      </Topic>
    </div>
  );
}
