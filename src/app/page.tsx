import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { BrandIcon } from "@/components/brand-icons";
import { HomePathways } from "@/components/home-pathways";
import { PeriodSelector } from "@/components/period-selector";
import { getHomeAnomalySignals, type AuditSignal } from "@/lib/audit-data";
import { eurostatCofogData } from "@/lib/eurostat-cofog-snapshot";
import {
  billions,
  integer,
  longDate,
  percent,
} from "@/lib/format";
import { buildHomeItalyFunnel, type HomeItalyFunnel } from "@/lib/home-italy-funnel";
import {
  availableSiopeYears,
  getSiopeMunicipalSnapshot,
} from "@/lib/siope-snapshot";
import { SiteDirectory } from "@/components/site-directory";
import { HOME_ASSISTANT_EXAMPLES, HOME_QUESTION_MAX, assistantHref } from "@/lib/assistant-home";
import { CHATGPT_PLUGIN_URL, CLAUDE_PLUGIN_URL } from "@/lib/site";
import { IMMERSIVE_MAPS } from "@/lib/immersive-maps";
import { HomeStudiesRail } from "@/components/home-studies-rail";
import { HOME_STUDIES } from "@/lib/home-studies";
import Image from "next/image";
import styles from "./home.module.css";

export const metadata: Metadata = {
  title: {
    absolute: "DoveVannoINostriSoldi",
  },
  description:
    "Spesa pubblica, imprese e territori: dati ufficiali italiani con fonti e perimetri espliciti.",
};

/** Static previews captured from the live maps: no map code or data is loaded on the home page. */
const HOME_MAP_PREVIEWS = {
  mobilita: { image: "/home/mappa-mobilita.webp", width: 900, height: 528, tile: "small" },
  politica: { image: "/home/mappa-politica.webp", width: 900, height: 528, tile: "small" },
  comuni: { image: "/home/mappa-comuni.webp", width: 900, height: 726, tile: "small" },
  "ex-ilva": { image: "/home/mappa-ex-ilva.webp", width: 900, height: 528, tile: "small" },
} as const;
/** Names and lines come from the maps' own registry, the same the map bars read. */
const HOME_MAPS = IMMERSIVE_MAPS.map((map) => ({ ...map, ...HOME_MAP_PREVIEWS[map.id] }));

const HOME_ANOMALY_PRESENTATION = {
  "procurement-direct-awards-2025": {
    title: "Affidamenti diretti",
    kind: "Dato osservato",
    period: "2025 · procedure da 40.000 € in su",
  },
  "gdf-public-spending-fraud": {
    title: "Frodi accertate nei controlli",
    kind: "Esito dei controlli",
    period: "dal 1 gen 2025 al 31 mag 2026",
  },
  "pnrr-beyond-2026": {
    title: "Risorse PNRR oltre il 2026",
    kind: "Previsione",
    period: "febbraio 2026",
  },
} as const;

function anomalyValue(signal: AuditSignal): string {
  let formatted: string;
  if (signal.unit === "percent") {
    formatted = percent(signal.value);
  } else if (signal.unit === "billion-euro") {
    formatted = `${signal.value.toLocaleString("it-IT", {
      maximumFractionDigits: 1,
    })} mld €`;
  } else if (signal.unit === "million-euro") {
    formatted = `${signal.value.toLocaleString("it-IT", {
      maximumFractionDigits: 1,
    })} mln €`;
  } else {
    formatted = integer(signal.value);
  }

  if (signal.valueQualifier === "over") return `oltre ${formatted}`;
  if (signal.valueQualifier === "about") return `circa ${formatted}`;
  return formatted;
}

function selectedSiopeYear(value: string | string[] | undefined): number {
  const parsed = Number.parseInt(Array.isArray(value) ? value[0] ?? "" : value ?? "", 10);
  return availableSiopeYears.includes(parsed) ? parsed : availableSiopeYears[0];
}

function selectedPaYear(value: string | string[] | undefined): number {
  const parsed = Number.parseInt(Array.isArray(value) ? value[0] ?? "" : value ?? "", 10);
  const { from, to } = eurostatCofogData.period;
  return Number.isSafeInteger(parsed) && parsed >= from && parsed <= to ? parsed : to;
}

const SHARE_COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)"];

function SpendingBreakdown({ pa, overview }: { pa: HomeItalyFunnel["pa"]; overview: string }) {
  const main = pa.slices.slice(0, SHARE_COLORS.length);
  const remaining = pa.slices.slice(main.length);
  const allCategories = `${overview}#pa-split-title`;
  const groups = [
    ...main.map((slice, index) => ({ ...slice, color: SHARE_COLORS[index] })),
    {
      id: "other",
      label: "Altre voci",
      amountEuro: remaining.reduce((sum, slice) => sum + slice.amountEuro, 0),
      sharePercent: remaining.reduce((sum, slice) => sum + slice.sharePercent, 0),
      color: "var(--chart-context)",
      href: allCategories,
    },
  ];

  return (
    <figure className={styles.breakdown} aria-label={`Spesa pubblica italiana per funzione nel ${pa.year}`}>
      <div className={styles.ring}>
        <svg viewBox="-100 -100 200 200" fill="none" aria-hidden="true">
          {groups.map((group, index) => {
            const start = groups.slice(0, index).reduce((sum, item) => sum + item.sharePercent, 0);
            return (
              <g key={group.id} transform={`rotate(${start * 3.6 - 90})`}>
                <circle r="78" pathLength="100" stroke={group.color} strokeWidth="28"
                  strokeDasharray={`${group.sharePercent} 100`} />
                <path d="M62 0H94" stroke="var(--color-raised)" strokeWidth="1.5" />
              </g>
            );
          })}
          <circle r="97" pathLength="100" stroke="currentColor" strokeWidth="3" strokeDasharray=".18 .82" />
        </svg>
        <span><span className={styles.subject}>Spesa pubblica · </span>{pa.year}</span>
        <strong>{billions(pa.totalEuro)}</strong>
        <span className={styles.unit}>miliardi di euro</span>
        <abbr title="miliardi di euro">mld €</abbr>
      </div>
      <ul className={styles.legend}>
        {groups.map((group) => (
          <li key={group.id}>
            <Link prefetch={false} href={group.href ?? allCategories}>
              <span aria-hidden="true" className={styles.swatch} style={{ background: group.color }} />
              <span className={styles.category}>{group.label}</span>
              <span className={styles.amount}>{billions(group.amountEuro)} mld €</span>
              <strong>{percent(group.sharePercent)}</strong>
            </Link>
          </li>
        ))}
      </ul>
      <figcaption>
        <a className="link-external" href={pa.source.href} target="_blank" rel="noopener noreferrer">{pa.source.label}</a>
        {" · "}SEC 2010 · pubblicato il {longDate(pa.source.observedAt)}
      </figcaption>
    </figure>
  );
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ anno?: string | string[]; comuni?: string | string[] }>;
}) {
  const params = await searchParams;
  const paYear = selectedPaYear(params.anno);
  const year = selectedSiopeYear(params.comuni ?? params.anno);
  const funnel = buildHomeItalyFunnel(paYear);
  const overview = `/spese/panoramica?anno=${paYear}&comuni=${year}`;
  const previous = funnel.pa.trend.find((point) => point.year === paYear - 1);
  const difference = previous && funnel.pa.totalEuro - previous.totalEuro;
  const siope = getSiopeMunicipalSnapshot(year);
  const anomalySignals = getHomeAnomalySignals();

  return (
    <main className={`shell ${styles.hub}`} data-home-editorial="true">
      <header className={styles.intro}>
        <div className={styles.opening}>
          <div className={styles.headline}>
            <h1 className={styles.pageTitle}>Dove vanno <span>i nostri soldi<span className={styles.questionMark}>?</span></span></h1>
            <PeriodSelector
              activeYear={paYear}
              years={[...funnel.pa.availableYears]}
              pathname="/"
              query={{ comuni: String(year) }}
              recentLimit={4}
              circular
              label="Anno della spesa pubblica (Eurostat COFOG)"
            />
            <dl className={styles.metrics}>
              <div>
                <dt>Spesa pubblica sul PIL</dt>
                <dd>{percent(funnel.pa.gdpSharePercent)}</dd>
              </div>
              {previous && difference !== undefined && (
                <div>
                  <dt>Rispetto al {previous.year}</dt>
                  <dd>{difference > 0 ? "+" : ""}{billions(difference)} <span>mld €</span></dd>
                </div>
              )}
            </dl>
            <div className={styles.actions}>
              <Link prefetch={false} href={overview} className={styles.explore}>
                <Icon name="arrow-right" size={24} /> Esplora la spesa
              </Link>
              <Link prefetch={false} href="/comuni" className={styles.municipalities}>
                <Icon name="map" /> Mappa dei Comuni
              </Link>
            </div>
          </div>
          <SpendingBreakdown pa={funnel.pa} overview={overview} />
        </div>
        <div className={styles.ask}>
          <div className={styles.askIntro}>
            <label htmlFor="home-assistant-question" className={styles.askLabel}>
              <Icon name="assistant" size={24} />Chiedi ai dati
            </label>
            <p>L’assistente AI cita le fonti. Hai 10 domande gratuite al giorno.</p>
          </div>
          <form className={styles.askBar} action="/assistente" method="get" role="search" aria-label="Chiedi ai dati con l'assistente">
            <input id="home-assistant-question" name="q" type="text" required maxLength={HOME_QUESTION_MAX} autoComplete="off"
              placeholder="Quanto spende il mio Comune?" />
            <button type="submit" aria-label="Invia la domanda all'assistente">
              <Icon name="arrow-right" size={22} />
            </button>
          </form>
          <div className={styles.askApps}>
            <a className={styles.askApp} href={CHATGPT_PLUGIN_URL} target="_blank" rel="noopener noreferrer" aria-label="Usa DVNS su ChatGPT (nuova scheda)" title="Usa DVNS su ChatGPT">
              <BrandIcon name="chatgpt" size={24} />
            </a>
            <a className={styles.askApp} href={CLAUDE_PLUGIN_URL} target="_blank" rel="noopener noreferrer" aria-label="Usa DVNS su Claude (nuova scheda)" title="Usa DVNS su Claude">
              <BrandIcon name="claude" size={24} />
            </a>
          </div>
          <details className={styles.examples}>
            <summary>Domande di esempio</summary>
            <ul className={styles.askExamples}>
              {HOME_ASSISTANT_EXAMPLES.map((example) => (
                <li key={example}><Link prefetch={false} href={assistantHref(example)}>{example}</Link></li>
              ))}
            </ul>
          </details>
        </div>
        <div className={styles.launches}>
          <Link prefetch={false} href="/dvns-index" className={styles.indexLaunch} data-dvns-index-launch>
            <Icon name="chart-column" size={28} />
            <span>
              <strong>DVNS Index</strong>
              La classifica di oltre 6.000 Comuni e la mappa delle Regioni
            </span>
            <Icon name="chevron-right" />
          </Link>
          <Link prefetch={false} href="/studi/dvns-law" className={styles.indexLaunch} data-dvns-law-launch>
            <Icon name="book-open" size={28} />
            <span>
              <strong>DVNS Law</strong>
              Errori e rinvii a norme abrogate nelle leggi italiane
            </span>
            <Icon name="chevron-right" />
          </Link>
        </div>
      </header>
      <HomeStudiesRail studies={HOME_STUDIES} />
      <HomePathways funnel={funnel} siope={siope}>
      <section className={`panel ${styles.anomaliesPanel}`} aria-labelledby="anomalies-title">
        <div className={styles.anomaliesHeader}>
          <div className={styles.headingWithTooltip}>
            <h3 id="anomalies-title" className="panel-title">
              Controlli sulla spesa
            </h3>

          </div>
          <Link prefetch={false} className={styles.anomaliesLink} href="/controlli">
            Tutti i controlli
            <Icon name="chevron-right" data-link-arrow="true" size={16} />
          </Link>
        </div>
        <div className={styles.anomalyGallery}>
          {anomalySignals.map((signal) => {
            const presentation =
              HOME_ANOMALY_PRESENTATION[signal.id as keyof typeof HOME_ANOMALY_PRESENTATION];
            if (!presentation) return null;

            return (
              <article
                className={styles.anomalyItem}
                data-signal={signal.id}
                key={signal.id}
              >
                <div className={styles.anomalyItemHead}>
                  <span className={styles.anomalyArea}>{presentation.kind} · {signal.area}</span>
                </div>
                <h3>{presentation.title}</h3>
                <strong className={styles.anomalyValue}>{anomalyValue(signal)}</strong>
                <p className={styles.anomalyMeta}>
                  <span>{presentation.period}</span>
                  <a
                    href={signal.source.url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Fonte ${signal.source.institution}: ${signal.source.title}`}
                  >
                    {signal.source.institution}
                    <Icon name="arrow-up-right" size={14} />
                  </a>
                </p>
              </article>
            );
          })}
        </div>
        <p className={styles.anomalyCaveat}>I tre valori descrivono fenomeni diversi e non sono sommabili. Un affidamento diretto non indica, da solo, un’irregolarità.</p>
        {anomalySignals.length < 3 ? (
          <p className={styles.anomalyFallback}>
            Mostriamo solo i segnali con fonte verificata.{" "}
            <Link prefetch={false} href="/controlli">Esplora gli altri controlli</Link>.
          </p>
        ) : null}
      </section>

      </HomePathways>

      <section className={styles.mapsFeature} aria-labelledby="home-maps-title">
        <div className={styles.mapsCopy}>
          <h2 id="home-maps-title">Le mappe</h2>
          <p>Territorio e istituzioni a colpo d&apos;occhio.</p>
          <ul className={styles.mapsList}>
            {HOME_MAPS.map((map) => (
              <li key={map.href}>
                <Link prefetch={false} href={map.href}>
                  <span><strong>{map.title}</strong>{map.text}</span>
                  <Icon name="chevron-right" size={18} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <ul className={styles.mapsMosaic} aria-label="Anteprime delle mappe">
          {HOME_MAPS.map((map) => (
            <li key={map.href} data-home-map={map.href} data-tile={map.tile}>
              <Link prefetch={false} href={map.href} tabIndex={-1} aria-hidden="true">
                <Image src={map.image} alt="" width={map.width} height={map.height} sizes="(max-width: 900px) 50vw, 320px" />
                <span className={styles.mapsTag}>{map.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section id="esplora" className={styles.exploration} aria-labelledby="exploration-title">
        <div className={styles.explorationHeading}>
          <h2 id="exploration-title">Esplora i dati</h2>
        </div>
        <SiteDirectory showMaps />
      </section>
    </main>
  );
}
