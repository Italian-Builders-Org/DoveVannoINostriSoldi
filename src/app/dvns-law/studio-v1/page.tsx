import type { Metadata } from "next";

import {
  BLOCK_LABEL,
  BLOCKS,
  CATEGORY_LABEL,
  CATEGORY_MEANING,
  V2_CATEGORY_LABEL,
  V2_OUTCOME_LABEL,
  V2_OUTCOME_MEANING,
  V2_OUTCOMES,
  atDate,
  buildPublishedGroups,
  buildPublishedTypeRows,
  type Block,
  type DueAnalisi,
  type Esempio,
  type ArticoloRichiamato,
  type Finding,
  type ConcentrazioneRinvii,
  type CitazioniLeggibilita,
  type Leggibilita,
  type NormeRichiamate,
  type V2Segnalazione,
  v2OutcomeTable,
} from "@/lib/dvns-law";
import { DvnsLawUnavailableError, loadDvnsLaw, type DvnsLawData } from "@/lib/dvns-law-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "../dvns-law.module.css";
import { integer, one, STUDIO_V1_PATH, Unavailable } from "../shared";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

const title = "DVNS Law";
const description =
  "Rinvii a norme abrogate, date sbagliate e refusi nelle leggi italiane: 4.043 errori trovati in due analisi e verificati su Normattiva.";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const query = await searchParams;
  const filtered = Object.values(query).some((v) => v !== undefined && v !== "");
  return {
    title,
    description,
    alternates: { canonical: `${PUBLIC_SITE_URL}${STUDIO_V1_PATH}` },
    openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${STUDIO_V1_PATH}`, locale: "it_IT" },
    ...(filtered ? { robots: { index: false, follow: true } } : {}),
  };
}

const BLOCK_TONE: Record<Block, string> = {
  statale_vigente: styles.toneState,
  statale_abrogati: styles.toneRepealed,
  regionale: styles.toneRegional,
};

const SECTIONS = [
  { id: "tipi", label: "Tipi di errore" },
  { id: "verifica", label: "La verifica" },
  { id: "esempi", label: "Esempi" },
  { id: "norme-richiamate", label: "Le norme più richiamate" },
  { id: "dati", label: "Dati e codice" },
  { id: "newsletter", label: "Il report completo" },
];

const ARTICOLI_IN_VISTA = 50;

function valore(n: number | null, format: Intl.NumberFormat = integer): string {
  return n === null ? "n.d." : format.format(n);
}

function catena(v: boolean | null): string {
  if (v === null) return "n.d.";
  return v ? "sì" : "no";
}

function RigaArticolo({ a }: { a: ArticoloRichiamato }) {
  return (
    <tr>
      <td className={styles.num}>{integer.format(a.posizione)}</td>
      <th scope="row">
        {a.link ? (
          <a href={a.link} target="_blank" rel="noreferrer">
            {a.articolo}
          </a>
        ) : (
          a.articolo
        )}
        <small>{a.nomeAtto}</small>
        {a.commaPiuCitato && a.commi !== null && a.commi >= 50 ? <small>comma più citato: {a.commaPiuCitato}</small> : null}
      </th>
      <td className={styles.num}>{integer.format(a.leggiCitanti)}</td>
      <td className={styles.num}>{integer.format(a.attiCitanti)}</td>
      <td className={styles.num}>{valore(a.parole)}</td>
      <td className={styles.num}>{valore(a.gulpease, one)}</td>
      <td className={styles.num}>{valore(a.fraseMedia, one)}</td>
      <td className={styles.num}>{valore(a.fraseMax)}</td>
      <td className={styles.num}>{valore(a.rinviiNelTesto)}</td>
      <td className={styles.num}>{valore(a.clausoleDeroga)}</td>
      <td className={styles.catena}>{catena(a.nellaCatena)}</td>
    </tr>
  );
}

function TabellaArticoli({ righe, label }: { righe: ArticoloRichiamato[]; label: string }) {
  return (
    <div className={styles.tableScroll} role="region" aria-label={label} tabIndex={0}>
      <table className={`${styles.table} ${styles.richiami}`}>
        <thead>
          <tr>
            <th scope="col" className={styles.num}>
              #
            </th>
            <th scope="col">Articolo</th>
            <th scope="col" className={styles.num}>
              Leggi che lo citano
            </th>
            <th scope="col" className={styles.num}>
              Atti che lo citano
            </th>
            <th scope="col" className={styles.num}>
              Parole
            </th>
            <th scope="col" className={styles.num}>
              Gulpease
            </th>
            <th scope="col" className={styles.num}>
              Frase media
            </th>
            <th scope="col" className={styles.num}>
              Frase più lunga
            </th>
            <th scope="col" className={styles.num}>
              Rinvii nel testo
            </th>
            <th scope="col" className={styles.num}>
              Clausole di deroga
            </th>
            <th scope="col" className={styles.catena}>
              Catena di rinvii
            </th>
          </tr>
        </thead>
        <tbody>
          {righe.map((a) => (
            <RigaArticolo key={a.id} a={a} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

const pct1 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct2 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rhoFmt = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 3, maximumFractionDigits: 3, signDisplay: "exceptZero" });

function quota(parte: number, totale: number): string {
  return pct1.format((100 * parte) / totale) + "%";
}

function pValue(p: number): string {
  if (p < 0.001) {
    const exp = Math.floor(Math.log10(p));
    const mant = p / 10 ** exp;
    const apice = String(exp).replace("-", "\u2212").replace(/\d/g, (d) => "\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079"[Number(d)]);
    return "p = " + pct1.format(mant) + " \u00d7 10" + apice;
  }
  return "p = " + new Intl.NumberFormat("it-IT", { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(p);
}

/** I quindici articoli più richiamati, con la barra in proporzione alle leggi che li citano. */
function GraficoPrimiArticoli({ articoli }: { articoli: ArticoloRichiamato[] }) {
  const righe = articoli.slice(0, 15);
  if (righe.length < 2) return null;
  const max = Math.max(...righe.map((a) => a.leggiCitanti));
  return (
    <figure className={styles.chart} aria-labelledby="richiami-grafico-primi">
      <figcaption>
        <strong id="richiami-grafico-primi">I {integer.format(righe.length)} articoli più richiamati</strong>
        <span>numero di leggi e atti con forza di legge che citano ciascun articolo</span>
      </figcaption>
      <ol className={styles.kinds + " " + styles.richiamiBars}>
        {righe.map((a) => (
          <li key={a.id}>
            <span className={styles.kindLabel}>
              {a.articolo}
              <small>{a.nomeAtto}</small>
            </span>
            <span className={styles.kindPlot}>
              <span className={styles.stack} style={{ width: Math.max((a.leggiCitanti / max) * 82, 0.8) + "%" }}>
                <span className={styles.segment + " " + styles.toneState} style={{ flexGrow: 1 }} />
              </span>
              <b>{integer.format(a.leggiCitanti)}</b>
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

const CURVA_W = 640;
const CURVA_H = 380;
const CURVA_M = { top: 18, right: 22, bottom: 52, left: 58 };

/** Curva di concentrazione: articoli ordinati dal più richiamato, quota cumulata dei rinvii. */
function GraficoConcentrazione({ c }: { c: ConcentrazioneRinvii }) {
  if (c.curva.length < 3) return null;
  const w = CURVA_W - CURVA_M.left - CURVA_M.right;
  const h = CURVA_H - CURVA_M.top - CURVA_M.bottom;
  const x = (p: number) => CURVA_M.left + (p / 100) * w;
  const y = (p: number) => CURVA_M.top + h - (p / 100) * h;
  const path = c.curva.map((p, i) => (i ? "L" : "M") + x(p.percentoArticoli).toFixed(1) + " " + y(p.percentoRinvii).toFixed(1)).join(" ");
  const uno = c.gruppi.find((g) => g.gruppo === "un_per_cento");
  const dieci = c.gruppi.find((g) => g.gruppo === "dieci_per_cento");
  const ticks = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  const punti = [uno, dieci].filter((g): g is NonNullable<typeof g> => Boolean(g));
  return (
    <figure className={styles.chart} aria-labelledby="richiami-grafico-concentrazione">
      <figcaption>
        <strong id="richiami-grafico-concentrazione">Come si distribuiscono i rinvii tra gli articoli citati</strong>
        <span>
          articoli citati ordinati da quello che riceve più rinvii; in verticale la quota cumulata dei {integer.format(c.rinviiContati)} rinvii
          contati
        </span>
      </figcaption>
      <svg
        className={styles.curva}
        viewBox={"0 0 " + CURVA_W + " " + CURVA_H}
        role="img"
        aria-label={
          "Curva di concentrazione dei rinvii." +
          (uno ? " L'1% degli articoli citati che riceve più rinvii ne raccoglie il " + quota(uno.rinvii, c.rinviiContati) + "." : "") +
          (dieci ? " Il 10% ne raccoglie il " + quota(dieci.rinvii, c.rinviiContati) + "." : "")
        }
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={y(0)} y2={y(100)} stroke="var(--color-neutral-200, #e5e9ee)" />
            <line x1={x(0)} x2={x(100)} y1={y(t)} y2={y(t)} stroke="var(--color-neutral-200, #e5e9ee)" />
            <text x={x(t)} y={y(0) + 20} textAnchor="middle" className={styles.asseTick}>
              {t}%
            </text>
            <text x={x(0) - 8} y={y(t) + 4} textAnchor="end" className={styles.asseTick}>
              {t}%
            </text>
          </g>
        ))}
        <line x1={x(0)} x2={x(100)} y1={y(0)} y2={y(100)} stroke="var(--color-neutral-500, #7b8794)" strokeDasharray="5 5" />
        <text x={x(62)} y={y(55)} className={styles.asseNota} transform={"rotate(-29 " + x(62) + " " + y(55) + ")"}>
          se i rinvii fossero distribuiti in parti uguali
        </text>
        <path d={path} fill="none" stroke="var(--series-1)" strokeWidth={3} />
        {punti.map((g) => {
          const px = (100 * g.articoli) / c.articoliCitati;
          const py = (100 * g.rinvii) / c.rinviiContati;
          return (
            <g key={g.gruppo}>
              <line x1={x(px)} x2={x(px)} y1={y(0)} y2={y(py)} stroke="var(--series-1)" strokeDasharray="2 3" />
              <line x1={x(0)} x2={x(px)} y1={y(py)} y2={y(py)} stroke="var(--series-1)" strokeDasharray="2 3" />
              <circle cx={x(px)} cy={y(py)} r={5} fill="var(--series-1)" />
              <text x={x(px) + 10} y={y(py) + 18} className={styles.curvaLabel}>
                {g.gruppo === "un_per_cento" ? "1%" : "10%"} degli articoli: {quota(g.rinvii, c.rinviiContati)} dei rinvii
              </text>
            </g>
          );
        })}
        <text x={CURVA_M.left + w / 2} y={CURVA_H - 8} textAnchor="middle" className={styles.asseTitolo}>
          quota degli articoli citati, dal più richiamato
        </text>
        <text
          x={16}
          y={CURVA_M.top + h / 2}
          textAnchor="middle"
          className={styles.asseTitolo}
          transform={"rotate(-90 16 " + (CURVA_M.top + h / 2) + ")"}
        >
          quota cumulata dei rinvii
        </text>
      </svg>
      <details className={styles.tableView}>
        <summary>Tabella</summary>
        <div className={styles.tableScroll} role="region" aria-label="Curva di concentrazione dei rinvii" tabIndex={0}>
          <table className={styles.table + " " + styles.richiami}>
            <thead>
              <tr>
                <th scope="col" className={styles.num}>
                  Quota degli articoli citati
                </th>
                <th scope="col" className={styles.num}>
                  Articoli
                </th>
                <th scope="col" className={styles.num}>
                  Rinvii ricevuti
                </th>
                <th scope="col" className={styles.num}>
                  Quota cumulata dei rinvii
                </th>
              </tr>
            </thead>
            <tbody>
              {c.curva
                .filter((p) => p.articoli > 0)
                .map((p) => (
                  <tr key={p.percentoArticoli}>
                    <th scope="row" className={styles.num}>
                      {p.percentoArticoli < 1 ? pct2.format(p.percentoArticoli) : pct1.format(p.percentoArticoli)}%
                    </th>
                    <td className={styles.num}>{integer.format(p.articoli)}</td>
                    <td className={styles.num}>{integer.format(p.rinvii)}</td>
                    <td className={styles.num}>{pct1.format(p.percentoRinvii)}%</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
      {c.citatiDaUnaSolaLegge !== null ? (
        <p className={styles.axisNote}>
          All&apos;altro capo, {integer.format(c.citatiDaUnaSolaLegge)} articoli, cioè il {quota(c.citatiDaUnaSolaLegge, c.articoliCitati)} di
          quelli citati, sono richiamati da una sola legge o atto con forza di legge.
        </p>
      ) : null}
    </figure>
  );
}

const NUV_W = 640;
const NUV_H = 380;
const NUV_M = { top: 26, right: 22, bottom: 56, left: 58 };

function classeLabel(k: { da: number; a: number | null }): string {
  if (k.a === null) return integer.format(k.da) + "+";
  if (k.a === k.da) return integer.format(k.da);
  return integer.format(k.da) + "-" + integer.format(k.a);
}

function classeNome(k: { da: number; a: number | null }): string {
  if (k.a === null) return integer.format(k.da) + " o più";
  if (k.a === k.da) return integer.format(k.da);
  return "da " + integer.format(k.da) + " a " + integer.format(k.a);
}

/**
 * Indice Gulpease per classi di citazioni. I punti singoli sarebbero oltre 30.000, quindi ogni classe
 * mostra la mediana e l'intervallo tra il primo e il terzo quartile. L'asse orizzontale è in scala logaritmica.
 */
function GraficoCitazioniGulpease({ d, leggibilita }: { d: CitazioniLeggibilita; leggibilita: Leggibilita | null }) {
  const classi = d.classi;
  const w = NUV_W - NUV_M.left - NUV_M.right;
  const h = NUV_H - NUV_M.top - NUV_M.bottom;
  const xs = classi.map((k) => Math.sqrt(k.da * (k.a ?? k.da * 2)));
  const lx = xs.map((v) => Math.log10(Math.max(v, 1)));
  const xmin = Math.min(...lx) - 0.25;
  const xmax = Math.max(...lx) + 0.25;
  const gmin = Math.min(...classi.map((k) => k.gulpeaseQ1));
  const gmax = Math.max(...classi.map((k) => k.gulpeaseQ3));
  const ymin = Math.floor((gmin - 2) / 5) * 5;
  const ymax = Math.max(65, Math.ceil((gmax + 2) / 5) * 5);
  const x = (v: number) => NUV_M.left + ((v - xmin) / (xmax - xmin)) * w;
  const y = (v: number) => NUV_M.top + h - ((v - ymin) / (ymax - ymin)) * h;
  const yticks: number[] = [];
  for (let t = ymin; t <= ymax; t += 5) yticks.push(t);
  const medianaTutti = leggibilita?.tuttiArticoliCitati.gulpeaseMediana ?? null;
  const linea = classi.map((k, i) => (i ? "L" : "M") + x(lx[i]).toFixed(1) + " " + y(k.gulpeaseMediana).toFixed(1)).join(" ");
  return (
    <figure className={styles.chart} aria-labelledby="richiami-grafico-gulpease">
      <figcaption>
        <strong id="richiami-grafico-gulpease">Citazioni e indice Gulpease</strong>
        <span>
          per ogni classe di articoli, raggruppati per numero di leggi e atti con forza di legge che li citano, la mediana dell&apos;indice e
          l&apos;intervallo tra il primo e il terzo quartile
        </span>
      </figcaption>
      <ul className={styles.legend} aria-label="Legenda">
        <li className={styles.toneState}>
          <span className={styles.swatch} aria-hidden="true" />
          mediana della classe
        </li>
        <li>
          <span className={styles.swatchLine} aria-hidden="true" />
          dal primo al terzo quartile
        </li>
        {medianaTutti !== null ? (
          <li>
            <span className={styles.swatchDash} aria-hidden="true" />
            mediana di tutti gli articoli citati ({one.format(medianaTutti)})
          </li>
        ) : null}
        <li className={styles.toneWarn}>
          <span className={styles.swatchDash} aria-hidden="true" />
          soglia 60: sotto, testo difficile per chi ha la licenza media
        </li>
      </ul>
      <svg
        className={styles.curva}
        viewBox={"0 0 " + NUV_W + " " + NUV_H}
        role="img"
        aria-label={
          "Indice Gulpease per classi di citazioni. Correlazione di Spearman tra leggi citanti e Gulpease: " +
          rhoFmt.format(d.gulpease.rho) +
          " su " +
          integer.format(d.gulpease.n) +
          " articoli."
        }
      >
        {yticks.map((t) => (
          <g key={t}>
            <line x1={x(xmin)} x2={x(xmax)} y1={y(t)} y2={y(t)} stroke="var(--color-neutral-200, #e5e9ee)" />
            <text x={x(xmin) - 8} y={y(t) + 4} textAnchor="end" className={styles.asseTick}>
              {t}
            </text>
          </g>
        ))}
        {ymax >= 60 && ymin <= 60 ? (
          <g>
            <line x1={x(xmin)} x2={x(xmax)} y1={y(60)} y2={y(60)} stroke="var(--color-warning, #b45309)" strokeDasharray="6 4" />
            <text x={x(xmax)} y={y(60) - 6} textAnchor="end" className={styles.asseNota}>
              soglia 60
            </text>
          </g>
        ) : null}
        {medianaTutti !== null ? (
          <line x1={x(xmin)} x2={x(xmax)} y1={y(medianaTutti)} y2={y(medianaTutti)} stroke="var(--color-neutral-600)" strokeDasharray="3 4" />
        ) : null}
        <path d={linea} fill="none" stroke="var(--series-1)" strokeWidth={2} />
        {classi.map((k, i) => (
          <g key={k.da}>
            <line x1={x(lx[i])} x2={x(lx[i])} y1={y(k.gulpeaseQ1)} y2={y(k.gulpeaseQ3)} stroke="var(--series-1)" strokeWidth={6} opacity={0.35} />
            <circle cx={x(lx[i])} cy={y(k.gulpeaseMediana)} r={5} fill="var(--series-1)" />
            <text x={x(lx[i])} y={NUV_M.top + h + 20} textAnchor="middle" className={styles.asseTick}>
              {classeLabel(k)}
            </text>
          </g>
        ))}
        <text x={NUV_M.left + w / 2} y={NUV_H - 8} textAnchor="middle" className={styles.asseTitolo}>
          leggi e atti con forza di legge che citano l&apos;articolo (scala logaritmica)
        </text>
        <text
          x={16}
          y={NUV_M.top + h / 2}
          textAnchor="middle"
          className={styles.asseTitolo}
          transform={"rotate(-90 16 " + (NUV_M.top + h / 2) + ")"}
        >
          indice Gulpease
        </text>
      </svg>
      <details className={styles.tableView}>
        <summary>Tabella</summary>
        <div className={styles.tableScroll} role="region" aria-label="Indice Gulpease per classi di citazioni" tabIndex={0}>
          <table className={styles.table + " " + styles.richiami}>
            <thead>
              <tr>
                <th scope="col">Leggi e atti con forza di legge che citano l&apos;articolo</th>
                <th scope="col" className={styles.num}>
                  Articoli con testo
                </th>
                <th scope="col" className={styles.num}>
                  Primo quartile
                </th>
                <th scope="col" className={styles.num}>
                  Gulpease mediano
                </th>
                <th scope="col" className={styles.num}>
                  Terzo quartile
                </th>
                <th scope="col" className={styles.num}>
                  Frase media mediana
                </th>
              </tr>
            </thead>
            <tbody>
              {classi.map((k) => (
                <tr key={k.da}>
                  <th scope="row">{classeNome(k)}</th>
                  <td className={styles.num}>{integer.format(k.articoli)}</td>
                  <td className={styles.num}>{one.format(k.gulpeaseQ1)}</td>
                  <td className={styles.num}>{one.format(k.gulpeaseMediana)}</td>
                  <td className={styles.num}>{one.format(k.gulpeaseQ3)}</td>
                  <td className={styles.num}>{k.fraseMediaMediana === null ? "n.d." : one.format(k.fraseMediaMediana)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <p className={styles.axisNote}>
        Correlazione di Spearman tra il numero di leggi e atti con forza di legge che citano un articolo e il suo indice Gulpease:{" "}
        {rhoFmt.format(d.gulpease.rho)} ({pValue(d.gulpease.p)}, {integer.format(d.gulpease.n)} articoli con testo).
        {d.fraseMedia
          ? " Con la lunghezza media delle frasi la correlazione è " + rhoFmt.format(d.fraseMedia.rho) + " (" + pValue(d.fraseMedia.p) + ")."
          : null}{" "}
        Un valore vicino a zero indica che gli articoli più citati non sono né più né meno leggibili degli altri.
      </p>
    </figure>
  );
}

function ConclusioneRichiami({ dati }: { dati: NormeRichiamate }) {
  const { totali, concentrazione: c, leggibilita: l, citazioniLeggibilita: corr } = dati;
  const uno = c?.gruppi.find((g) => g.gruppo === "un_per_cento") ?? null;
  const dieci = c?.gruppi.find((g) => g.gruppo === "dieci_per_cento") ?? null;
  const primo = dati.articoli[0];
  return (
    <div className={styles.callout}>
      <h3>Cosa ci dice l&apos;analisi</h3>
      <p>
        Le leggi italiane si appoggiano a pochi articoli. Su {integer.format(totali.articoliCitati)} articoli richiamati almeno una volta,{" "}
        {integer.format(totali.articoliDaAlmenoDieciLeggi)} sono citati da dieci o più leggi e atti con forza di legge.
        {primo && primo.posizione === 1
          ? " In cima c'è l'articolo 17 della legge 400 del 1988, quello sui regolamenti del Governo, citato da " +
            integer.format(primo.leggiCitanti) +
            " tra leggi e atti con forza di legge."
          : null}
        {uno && dieci && c
          ? " L'1% degli articoli citati che riceve più rinvii, " +
            integer.format(uno.articoli) +
            " articoli, raccoglie il " +
            quota(uno.rinvii, c.rinviiContati) +
            " dei " +
            integer.format(c.rinviiContati) +
            " rinvii contati verso un articolo; il 10%, " +
            integer.format(dieci.articoli) +
            " articoli, ne raccoglie il " +
            quota(dieci.rinvii, c.rinviiContati) +
            "."
          : null}
      </p>
      <p>
        {l
          ? "I testi più richiamati sono scritti in un italiano difficile: nei " +
            integer.format(l.classifica.articoli) +
            " articoli più richiamati l'indice Gulpease mediano è " +
            one.format(l.classifica.gulpeaseMediana) +
            ", sotto 60, la soglia sotto la quale un testo risulta difficile per chi ha la licenza media. Lo stesso però vale per gli altri: su tutti gli articoli citati di cui si legge il testo la mediana è " +
            one.format(l.tuttiArticoliCitati.gulpeaseMediana) +
            (l.articoliInVigoreCorpo
              ? ", e sui " + integer.format(l.articoliInVigoreCorpo.articoli) + " articoli nel corpo degli atti in vigore è " + one.format(l.articoliInVigoreCorpo.gulpeaseMediana)
              : "") +
            ". La frase media mediana è di " +
            one.format(l.classifica.fraseMediaMediana) +
            " parole nei " +
            integer.format(l.classifica.articoli) +
            " più richiamati, di " +
            one.format(l.tuttiArticoliCitati.fraseMediaMediana) +
            " in tutti gli articoli citati" +
            (l.articoliInVigoreCorpo ? " e di " + one.format(l.articoliInVigoreCorpo.fraseMediaMediana) + " negli articoli nel corpo degli atti in vigore" : "") +
            "."
          : null}
        {corr
          ? " Tra il numero di leggi e atti con forza di legge che citano un articolo e il suo indice Gulpease la correlazione di Spearman è " +
            rhoFmt.format(corr.gulpease.rho) +
            " su " +
            integer.format(corr.gulpease.n) +
            " articoli."
          : null}{" "}
        Gli articoli più richiamati non risultano quindi più difficili da leggere degli altri articoli citati. Pochi articoli raccolgono una parte
        ampia dei rinvii, e sono scritti in un italiano difficile quanto quello degli altri.
      </p>
    </div>
  );
}

function NormeRichiamateSection({ dati }: { dati: NormeRichiamate }) {
  const { totali, articoli, atti, mediane } = dati;
  const primi = articoli.slice(0, ARTICOLI_IN_VISTA);
  const altri = articoli.slice(ARTICOLI_IN_VISTA);
  return (
    <section id="norme-richiamate" className={styles.section}>
      <p className={styles.eyebrow}>Le norme più richiamate</p>
      <h2>Gli articoli a cui rimandano più leggi</h2>
      <p className={styles.prose}>
        Abbiamo letto i {integer.format(totali.attiStataliVigenti)} atti dello Stato in vigore, aggiornati {atDate(dati.dataRiferimento)}, e
        contato quali articoli vengono richiamati più spesso dagli altri. Contano solo i rinvii scritti nei commi:{" "}
        {integer.format(totali.rinviiContati)} rinvii verso {integer.format(totali.articoliCitati)} articoli diversi. L&apos;ordine dipende da
        quante leggi, o atti con forza di legge, citano ciascun articolo. Quelli citati da almeno dieci leggi sono{" "}
        {integer.format(totali.articoliDaAlmenoDieciLeggi)}.
      </p>
      {totali.rinviiLetti !== null && totali.rinviiContatiAdAtto !== null ? (
        <p className={styles.prose}>
          I rinvii contati in questa analisi sono tre, e misurano cose diverse. Nei testi degli atti dello Stato in vigore Normattiva segna{" "}
          {integer.format(totali.rinviiLetti)} rinvii, comprese le note redazionali e i rinvii fuori dai commi. Di questi,{" "}
          {integer.format(totali.rinviiContatiAdAtto)} sono scritti nei commi e portano a un altro atto dello Stato ancora in vigore: ogni
          rinvio conta una volta, anche quando lo stesso atto lo ripete. Tra questi, {integer.format(totali.rinviiContati)} indicano un
          articolo preciso e sono quelli usati per la classifica degli articoli; gli altri{" "}
          {integer.format(totali.rinviiContatiAdAtto - totali.rinviiContati)} rimandano a un atto nel suo insieme, senza indicare l&apos;articolo.
          In tutti e tre i conteggi entrano i rinvii scritti da qualunque atto dello Stato, anche da regolamenti e decreti. Le leggi e gli
          atti con forza di legge si contano a parte, e servono a ordinare la classifica.
        </p>
      ) : null}
      <p className={styles.prose}>
        Accanto a ogni articolo mettiamo alcune misure del suo testo: quanto è lungo, quanto sono lunghe le frasi, quanti rinvii e quante deroghe
        contiene. Sono misure separate, non un voto, e non dicono se una norma è scritta bene o male. L&apos;indice Gulpease va da 0 a 100 e sale
        quando il testo è più facile da leggere: qui serve solo a confrontare un articolo con l&apos;altro.
        {mediane
          ? ` Nei ${integer.format(totali.articoliInClassifica)} articoli più citati il valore mediano dell'indice è ${one.format(mediane.gulpease)}; quello della lunghezza media delle frasi è ${integer.format(Math.round(mediane.fraseMedia))} parole.`
          : null}
      </p>

      <dl className={styles.stats}>
        <div>
          <dt>Atti dello Stato letti</dt>
          <dd>{integer.format(totali.attiStataliVigenti)}</dd>
          <span>tutti quelli in vigore</span>
        </div>
        <div>
          <dt>Rinvii contati</dt>
          <dd>{integer.format(totali.rinviiContati)}</dd>
          <span>verso un articolo preciso</span>
        </div>
        <div>
          <dt>Articoli citati</dt>
          <dd>{integer.format(totali.articoliCitati)}</dd>
          <span>almeno una volta</span>
        </div>
        <div>
          <dt>Citati da dieci leggi o più</dt>
          <dd>{integer.format(totali.articoliDaAlmenoDieciLeggi)}</dd>
          <span>articoli</span>
        </div>
      </dl>

      <GraficoPrimiArticoli articoli={articoli} />
      {dati.concentrazione ? <GraficoConcentrazione c={dati.concentrazione} /> : null}
      {dati.citazioniLeggibilita ? <GraficoCitazioniGulpease d={dati.citazioniLeggibilita} leggibilita={dati.leggibilita} /> : null}

      <h3 className={styles.richiamiTitle}>I {integer.format(primi.length)} articoli più richiamati</h3>
      <TabellaArticoli righe={primi} label={`I ${primi.length} articoli più richiamati`} />
      {altri.length > 0 ? (
        <details className={styles.tableView}>
          <summary>
            Mostra gli articoli dal {integer.format(ARTICOLI_IN_VISTA + 1)}° al {integer.format(articoli.length)}°
          </summary>
          <TabellaArticoli righe={altri} label={`Articoli dal ${ARTICOLI_IN_VISTA + 1}° al ${articoli.length}°`} />
        </details>
      ) : null}
      <p className={styles.note}>
        Leggi che lo citano: leggi, decreti legislativi, decreti-legge e altri atti con forza di legge. Atti che lo citano: anche regolamenti e
        decreti. Le frasi sono misurate in parole. Catena di rinvii: «sì» se, seguendo i rinvii dell&apos;articolo, si arriva al grande gruppo di norme
        collegate tra loro. N.d. indica una misura che non abbiamo potuto calcolare.
      </p>

      <h3 className={styles.richiamiTitle}>Gli atti più richiamati</h3>
      <div className={styles.tableScroll} role="region" aria-label="Gli atti più richiamati" tabIndex={0}>
        <table className={`${styles.table} ${styles.richiami}`}>
          <thead>
            <tr>
              <th scope="col" className={styles.num}>
                #
              </th>
              <th scope="col">Atto</th>
              <th scope="col" className={styles.num}>
                Leggi che lo citano
              </th>
              <th scope="col" className={styles.num}>
                Atti che lo citano
              </th>
              <th scope="col" className={styles.num}>
                Articoli citati
              </th>
              <th scope="col" className={styles.num}>
                Parole
              </th>
              <th scope="col" className={styles.num}>
                Gulpease
              </th>
              <th scope="col" className={styles.num}>
                Frase media
              </th>
              <th scope="col" className={styles.num}>
                Clausole di deroga
              </th>
            </tr>
          </thead>
          <tbody>
            {atti.map((a) => (
              <tr key={a.codice}>
                <td className={styles.num}>{integer.format(a.posizione)}</td>
                <th scope="row">
                  {a.link ? (
                    <a href={a.link} target="_blank" rel="noreferrer">
                      {a.nomeAtto}
                    </a>
                  ) : (
                    a.nomeAtto
                  )}
                  {a.nomeAtto !== a.atto ? <small>{a.atto}</small> : null}
                </th>
                <td className={styles.num}>{integer.format(a.leggiCitanti)}</td>
                <td className={styles.num}>{integer.format(a.attiCitanti)}</td>
                <td className={styles.num}>{integer.format(a.articoliCitati)}</td>
                <td className={styles.num}>{valore(a.parole)}</td>
                <td className={styles.num}>{valore(a.gulpease, one)}</td>
                <td className={styles.num}>{valore(a.fraseMedia, one)}</td>
                <td className={styles.num}>{valore(a.clausoleDeroga)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.note}>
        Le misure del testo mancano per gli atti il cui testo sta in un allegato, come il Codice civile o alcune leggi di conversione. Per i codici
        si possono guardare i singoli articoli nella tabella sopra.
      </p>

      <ConclusioneRichiami dati={dati} />

      <h3 className={styles.richiamiTitle}>Come abbiamo contato</h3>
      <ul className={styles.gaps}>
        {dati.metodo.map((riga) => (
          <li key={riga}>{riga}</li>
        ))}
        {totali.rinviiLetti !== null && totali.rinviiContatiAdAtto !== null ? (
          <li>
            I {integer.format(totali.rinviiLetti)} rinvii letti sono tutti quelli segnati nei testi, note comprese. I{" "}
            {integer.format(totali.rinviiContatiAdAtto)} rinvii contati a livello di atto sono quelli scritti nei commi che portano a un altro
            atto dello Stato in vigore. I {integer.format(totali.rinviiContati)} rinvii contati a livello di articolo sono la parte di questi
            che indica un articolo preciso.
          </li>
        ) : null}
      </ul>
      <h3 className={styles.richiamiTitle}>Limiti</h3>
      <ul className={styles.gaps}>
        {dati.limiti.map((riga) => (
          <li key={riga}>{riga}</li>
        ))}
      </ul>
    </section>
  );
}

function outcomeText(outcome: (typeof V2_OUTCOMES)[number], due: DueAnalisi): string {
  if (outcome === "falso_positivo") {
    const total = due.seconda.perEsito.falso_positivo;
    const conv = due.seconda.falsiPositiviDaLeggeDiConversione;
    return `${integer.format(conv)} su ${integer.format(total)} dipendono da una legge di conversione.`;
  }
  return V2_OUTCOME_MEANING[outcome];
}

function Links({ f }: { f: Finding }) {
  return (
    <ul className={styles.links}>
      {f.links.citing ? (
        <li>
          <a href={f.links.citing} target="_blank" rel="noreferrer">
            Norma che contiene l&apos;errore
          </a>
        </li>
      ) : null}
      {f.links.target ? (
        <li>
          <a href={f.links.target} target="_blank" rel="noreferrer">
            Norma citata
          </a>
        </li>
      ) : null}
      {f.links.repealing ? (
        <li>
          <a href={f.links.repealing} target="_blank" rel="noreferrer">
            Norma che l&apos;ha abrogata
          </a>
        </li>
      ) : null}
    </ul>
  );
}

function where(f: Finding): string {
  return f.where ? `${f.act.label}, ${f.where}` : f.act.label;
}

function ExampleCardPrima({ f, titolo }: { f: Finding; titolo: string }) {
  return (
    <article className={`${styles.example} ${BLOCK_TONE[f.block]}`} id={`esempio-${f.id}`}>
      <p className={styles.exampleKind}>
        {CATEGORY_LABEL[f.category]} · {f.grade === "certo" ? "certo" : "probabile"} · prima analisi
      </p>
      <h3>{titolo}</h3>
      <p className={styles.exampleWhere}>{where(f)}</p>
      {f.quote ? <blockquote className={styles.quote}>{f.quote}</blockquote> : null}
      <dl className={styles.exampleFacts}>
        <dt>Cosa non va</dt>
        <dd>{CATEGORY_MEANING[f.category]}</dd>
        {f.officialNote ? (
          <>
            <dt>Nota ufficiale</dt>
            <dd>{f.officialNote}</dd>
          </>
        ) : null}
      </dl>
      <Links f={f} />
    </article>
  );
}

function ExampleCardSeconda({ row, esempio }: { row: V2Segnalazione; esempio: Extract<Esempio, { analisi: "seconda" }> }) {
  return (
    <article className={`${styles.example} ${styles.toneV2}`} id={`esempio-${row.id}`}>
      <p className={styles.exampleKind}>
        {V2_CATEGORY_LABEL[row.categoria]} · seconda analisi
      </p>
      <h3>{esempio.titolo}</h3>
      <p className={styles.exampleWhere}>{esempio.dove}</p>
      {row.citazione ? <blockquote className={styles.quote}>{row.citazione}</blockquote> : null}
      <dl className={styles.exampleFacts}>
        <dt>Cosa non va</dt>
        <dd>{esempio.cosaNonVa}</dd>
      </dl>
      <ul className={styles.links}>
        <li>
          <a href={row.link} target="_blank" rel="noreferrer">
            Norma che contiene l&apos;errore
          </a>
        </li>
        {esempio.linkExtra ? (
          <li>
            <a href={esempio.linkExtra.url} target="_blank" rel="noreferrer">
              {esempio.linkExtra.etichetta}
            </a>
          </li>
        ) : null}
      </ul>
    </article>
  );
}

function DotMatrix({ data }: { data: DvnsLawData }) {
  const groups = buildPublishedGroups(data.view, data.secondAnalysis);
  const v2ByCategory = new Map<string, V2Segnalazione[]>();
  for (const row of data.v2Segnalazioni) {
    const list = v2ByCategory.get(row.categoria) ?? [];
    list.push(row);
    v2ByCategory.set(row.categoria, list);
  }

  const v1GroupCategories: Record<string, string[]> = {
    rinvii: ["rinvio_a_norma_abrogata", "rinvio_a_disposizione_inesistente", "rinvio_che_si_rompera_il_2027"],
    date: ["data_impossibile", "termine_scaduto_alla_pubblicazione"],
    atti: [],
    testo: ["parola_ripetuta"],
    numerazione: ["numerazione_doppia"],
  };
  const v2GroupCategories: Record<string, string[]> = {
    rinvii: ["rinvio_a_norma_abrogata", "rinvio_a_disposizione_inesistente"],
    date: ["data_atto_citato_errata"],
    atti: ["atto_citato_inesistente"],
    testo: ["parola_ripetuta"],
    numerazione: [],
  };

  return (
    <figure className={styles.matrix} aria-labelledby="matrice-t">
      <figcaption>
        <strong id="matrice-t">Ogni quadrato è un errore pubblicato</strong>
        <span>Il colore dice da dove viene la norma e quale analisi ha trovato l&apos;errore</span>
      </figcaption>
      <div className={styles.matrixGroups}>
        {groups.map((g) => {
          const v1Cats = v1GroupCategories[g.key] ?? [];
          const v2Cats = v2GroupCategories[g.key] ?? [];
          const v1Rows = data.findings.filter((f) => v1Cats.includes(f.category));
          const v2Rows = v2Cats.flatMap((c) => v2ByCategory.get(c) ?? []);
          return (
            <div key={g.key} className={styles.matrixGroup}>
              <p>
                <b>{g.label}</b> {integer.format(g.total)} <small>{g.hint}</small>
              </p>
              <div className={styles.dots} aria-hidden="true">
                {BLOCKS.flatMap((b) => v1Rows.filter((f) => f.block === b)).map((f) => (
                  <i key={f.id} className={BLOCK_TONE[f.block]} />
                ))}
                {v2Rows.map((f) => (
                  <i key={f.id} className={styles.toneV2} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <ul className={styles.legend}>
        {BLOCKS.map((b) => (
          <li key={b} className={BLOCK_TONE[b]}>
            <span className={styles.swatch} aria-hidden="true" />
            {BLOCK_LABEL[b]}
          </li>
        ))}
        <li className={styles.toneV2}>
          <span className={styles.swatch} aria-hidden="true" />
          Stato, seconda analisi
        </li>
        <li className={styles.toneGrey}>
          <span className={styles.swatch} aria-hidden="true" />
          Esiti non confermati (solo nella seconda analisi)
        </li>
      </ul>
    </figure>
  );
}

function PublishedTypesChart({ data }: { data: DvnsLawData }) {
  const rows = buildPublishedTypeRows(data.view, data.secondAnalysis);
  const max = Math.max(...rows.map((r) => r.total));
  return (
    <figure className={styles.chart} aria-labelledby="tipi-t">
      <figcaption>
        <strong id="tipi-t">Errori pubblicati per tipo</strong>
        <span>Il colore dice da dove viene la norma e quale analisi ha trovato l&apos;errore</span>
      </figcaption>
      <ol className={styles.kinds}>
        {rows.map((row) => (
          <li key={row.key}>
            <span className={styles.kindLabel}>
              {row.label}
              <small>{row.meaning}</small>
            </span>
            <span className={styles.kindPlot}>
              <span className={styles.stack} style={{ width: `${Math.max((row.total / max) * 82, row.total ? 0.8 : 0)}%` }}>
                {BLOCKS.filter((b) => row.v1ByBlock[b] > 0).map((b) => (
                  <span
                    key={b}
                    className={`${styles.segment} ${BLOCK_TONE[b]}`}
                    style={{ flexGrow: row.v1ByBlock[b] }}
                    title={`${BLOCK_LABEL[b]}: ${integer.format(row.v1ByBlock[b])}`}
                  />
                ))}
                {row.v2Confirmed > 0 ? (
                  <span className={`${styles.segment} ${styles.toneV2}`} style={{ flexGrow: row.v2Confirmed }} title={`Seconda analisi: ${integer.format(row.v2Confirmed)}`} />
                ) : null}
              </span>
              <b>{integer.format(row.total)}</b>
            </span>
          </li>
        ))}
      </ol>
      <details className={styles.tableView}>
        <summary>Tabella</summary>
        <div className={styles.tableScroll} role="region" aria-label="Errori per tipo e provenienza" tabIndex={0}>
          <table className={`${styles.table} ${styles.richiami}`}>
            <thead>
              <tr>
                <th scope="col">Tipo</th>
                {BLOCKS.map((b) => (
                  <th key={b} scope="col" className={styles.num}>
                    {BLOCK_LABEL[b]}
                  </th>
                ))}
                <th scope="col" className={styles.num}>
                  Seconda analisi
                </th>
                <th scope="col" className={styles.num}>
                  Totale
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <th scope="row">{row.label}</th>
                  {BLOCKS.map((b) => (
                    <td key={b} className={styles.num}>
                      {integer.format(row.v1ByBlock[b])}
                    </td>
                  ))}
                  <td className={styles.num}>{integer.format(row.v2Confirmed)}</td>
                  <td className={styles.num}>
                    <b>{integer.format(row.total)}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

function VerificationChart({ data }: { data: DvnsLawData }) {
  const { dueAnalisi, secondAnalysis } = data;
  const max = dueAnalisi.seconda.segnalazioni;
  const table = v2OutcomeTable(secondAnalysis);
  const totalByEsito = dueAnalisi.seconda.perEsito;

  return (
    <>
      <ol className={styles.kinds}>
        {V2_OUTCOMES.map((outcome) => {
          const n = totalByEsito[outcome];
          return (
            <li key={outcome}>
              <span className={styles.kindLabel}>
                {V2_OUTCOME_LABEL[outcome]}
                <small>{outcomeText(outcome, dueAnalisi)}</small>
              </span>
              <span className={styles.kindPlot}>
                <span className={styles.stack} style={{ width: `${Math.max((n / max) * 82, n ? 0.8 : 0)}%` }}>
                  <span
                    className={`${styles.segment} ${outcome === "confermato" ? styles.toneV2 : styles.toneGrey}`}
                    style={{ flexGrow: n }}
                  />
                </span>
                <b>{integer.format(n)}</b>
              </span>
            </li>
          );
        })}
      </ol>
      <details className={styles.tableView}>
        <summary>Tabella tipo per esito</summary>
        <div className={styles.tableScroll} role="region" aria-label="Segnalazioni per tipo ed esito" tabIndex={0}>
          <table className={`${styles.table} ${styles.richiami}`}>
            <thead>
              <tr>
                <th scope="col">Tipo</th>
                {V2_OUTCOMES.map((o) => (
                  <th key={o} scope="col" className={styles.num}>
                    {V2_OUTCOME_LABEL[o]}
                  </th>
                ))}
                <th scope="col" className={styles.num}>
                  Totale
                </th>
              </tr>
            </thead>
            <tbody>
              {table.map((row) => (
                <tr key={row.categoria}>
                  <th scope="row">{row.label}</th>
                  {V2_OUTCOMES.map((o) => (
                    <td key={o} className={styles.num}>
                      {integer.format(row.byEsito[o])}
                    </td>
                  ))}
                  <td className={styles.num}>
                    <b>{integer.format(row.total)}</b>
                  </td>
                </tr>
              ))}
              <tr>
                <th scope="row">Totale</th>
                {V2_OUTCOMES.map((o) => (
                  <td key={o} className={styles.num}>
                    <b>{integer.format(totalByEsito[o])}</b>
                  </td>
                ))}
                <td className={styles.num}>
                  <b>{integer.format(dueAnalisi.seconda.segnalazioni)}</b>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

export default async function DvnsLawPage({ searchParams }: { searchParams: SearchParams }) {
  await searchParams;
  let data: DvnsLawData;
  try {
    data = await loadDvnsLaw();
  } catch (error) {
    if (error instanceof DvnsLawUnavailableError) return <Unavailable title={title} />;
    throw error;
  }
  const { dueAnalisi, esempi, findings } = data;
  const byId = new Map(findings.map((f) => [f.id, f]));
  const v2ById = new Map(data.v2Segnalazioni.map((r) => [r.id, r]));
  const atRef = atDate(dueAnalisi.dataRiferimento);
  const mediana = dueAnalisi.rinviiStataliVigenti.medianaAnni;

  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Esperimento</p>
        <h1>{title}</h1>
        <p className={styles.dek}>Rinvii a norme abrogate, date sbagliate e refusi nelle leggi italiane. Li abbiamo contati.</p>
        <p className={styles.meta}>Dati aggiornati {atRef}</p>
        <aside className={styles.experiment} aria-label="Avviso">
          <p>
            <strong>Esperimento.</strong> Gli errori «certi» sono confermati sul testo ufficiale. Quelli «probabili» vanno ancora verificati. I
            dati sono su{" "}
            <a href={dueAnalisi.dati.repository} target="_blank" rel="noreferrer">
              GitHub
            </a>
            .
          </p>
        </aside>
      </header>

      <div className={styles.layout}>
        <nav className={`page-index ${styles.toc}`} aria-labelledby="page-index-title">
          <h2 id="page-index-title">In questa pagina</h2>
          <ul>
            {SECTIONS.filter((s) => s.id !== "norme-richiamate" || data.normeRichiamate).map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`}>{s.label}</a>
              </li>
            ))}
          </ul>
        </nav>

        <div className={styles.body}>
          <section className={styles.intro} aria-label="Introduzione">
            <p>
              Una legge spesso rimanda a un&apos;altra. Se la norma citata viene abrogata e nessuno aggiorna il rinvio, il comma continua a
              richiamare una disposizione che non c&apos;è più, e resta così anche nel testo in vigore.
            </p>
            <p>
              La prima volta abbiamo controllato {integer.format(dueAnalisi.prima.attiAnalizzati)} leggi e decreti dello Stato, dal 1861, e delle
              Regioni, e pubblicato {integer.format(dueAnalisi.prima.pubblicati)} errori, quasi tutti rinvii a norme abrogate. Poi siamo tornati
              sulle leggi dello Stato, tutti i {integer.format(dueAnalisi.seconda.commiAnalizzati)} commi, cercando anche le leggi citate con la
              data o il numero sbagliati. Per una parte della lettura abbiamo usato modelli di intelligenza artificiale.
            </p>
            <p>
              Ne sono uscite {integer.format(dueAnalisi.seconda.segnalazioni)} segnalazioni. Le abbiamo aperte una per una su Normattiva, sul
              testo in vigore {atRef}: {integer.format(dueAnalisi.seconda.confermati)} sono errori, e nessuno era già tra i{" "}
              {integer.format(dueAnalisi.prima.pubblicati)}. In tutto fanno {integer.format(dueAnalisi.totalePubblicati)}, ognuno con la frase
              esatta e il link alla fonte ufficiale.
            </p>
          </section>

          <dl className={styles.stats}>
            <div>
              <dt>Errori pubblicati</dt>
              <dd>{integer.format(dueAnalisi.totalePubblicati)}</dd>
              <span>dalle due analisi</span>
            </div>
            <div>
              <dt>Prima analisi</dt>
              <dd>{integer.format(dueAnalisi.prima.pubblicati)}</dd>
              <span>
                {integer.format(dueAnalisi.prima.certi)} certi, {integer.format(dueAnalisi.prima.probabili)} probabili
              </span>
            </div>
            <div>
              <dt>Seconda analisi</dt>
              <dd>{integer.format(dueAnalisi.seconda.confermati)}</dd>
              <span>su {integer.format(dueAnalisi.seconda.segnalazioni)} segnalazioni controllate</span>
            </div>
            <div>
              <dt>Da quanto è rotto un rinvio</dt>
              <dd>{one.format(mediana)} anni</dd>
              <span>valore mediano, leggi dello Stato in vigore</span>
            </div>
          </dl>

          <DotMatrix data={data} />

          <section id="tipi" className={styles.section}>
            <p className={styles.eyebrow}>Tipi di errore</p>
            <h2>Quasi quattro su cinque sono rinvii a norme che non esistono più</h2>
            <p className={styles.prose}>
              Nella seconda analisi sono comparse molte date sbagliate:{" "}
              {integer.format(data.secondAnalysis.byCategoriaConfermato.data_atto_citato_errata)} leggi citate con un giorno o un mese che non è
              il loro.
            </p>
            <PublishedTypesChart data={data} />
          </section>

          <section id="verifica" className={styles.section}>
            <p className={styles.eyebrow}>La verifica</p>
            <h2>
              Delle {integer.format(dueAnalisi.seconda.segnalazioni)} segnalazioni, {integer.format(dueAnalisi.seconda.confermati)} erano errori
            </h2>
            <p className={styles.prose}>
              Abbiamo aperto su Normattiva l&apos;articolo di ogni segnalazione della seconda analisi, nel testo in vigore {atRef}, e contato solo i
              casi in cui l&apos;errore c&apos;è ancora. In {integer.format(dueAnalisi.seconda.perEsito.condizionato)} il
              rinvio è salvato da una clausola della legge che ha abrogato la norma citata. In{" "}
              {integer.format(dueAnalisi.seconda.perEsito.non_piu_nel_vigente)} il comma è stato riscritto nel frattempo.
            </p>
            <VerificationChart data={data} />
          </section>

          <section id="esempi" className={styles.section}>
            <p className={styles.eyebrow}>Esempi</p>
            <h2>Sette esempi</h2>
            <p className={styles.prose}>La frase è copiata dalla fonte ufficiale. I link aprono la norma.</p>
            <div className={styles.examples}>
              {esempi.map((esempio) => {
                if (esempio.analisi === "prima") {
                  const f = byId.get(esempio.id);
                  if (!f) return null;
                  return <ExampleCardPrima key={esempio.id} f={f} titolo={esempio.titolo} />;
                }
                const row = v2ById.get(esempio.id);
                if (!row) return null;
                return <ExampleCardSeconda key={esempio.id} row={row} esempio={esempio} />;
              })}
            </div>
          </section>

          {data.normeRichiamate ? <NormeRichiamateSection dati={data.normeRichiamate} /> : null}

          <section id="dati" className={styles.section}>
            <p className={styles.eyebrow}>Dati e codice</p>
            <h2>Scarica i dati</h2>
            <p className={styles.prose}>
              L&apos;elenco della prima analisi è in{" "}
              <a href={dueAnalisi.dati.prima} target="_blank" rel="noreferrer">
                risultati/errori.csv
              </a>
              . Le {integer.format(dueAnalisi.seconda.segnalazioni)} segnalazioni della seconda sono in{" "}
              <a href={dueAnalisi.dati.seconda} target="_blank" rel="noreferrer">
                audit_3034_completo.tsv
              </a>
              , con l&apos;esito della verifica e il link alla pagina di Normattiva che abbiamo controllato. Licenza {dueAnalisi.dati.licenza}.
            </p>
            <p>
              <a href={dueAnalisi.dati.repository} className="btn btn-secondary" target="_blank" rel="noreferrer">
                Vai al repository
              </a>
            </p>
          </section>

          <section id="newsletter" className={styles.section}>
            <StudyNewsletterCta
              title="Il report di DVNS Law"
              text="Il report completo è nella newsletter n. 2 di DVNS (18 dicembre 2026). Iscriviti e leggilo."
            />
          </section>
        </div>
      </div>
    </main>
  );
}