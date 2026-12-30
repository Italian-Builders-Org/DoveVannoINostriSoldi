import Link from "next/link";
import type { ReactNode } from "react";

import { MANOVRA_2027_PATH, MANOVRA_2027_PAGINE } from "@/lib/manovra-pagine";
import { biennio, elencoCommi, euroCent, mld, mln, pdfPage, segno, type Beneficiario, type Bonus, type Fisco, type ManovraTriennio, type Misura, type Tema, type Triple } from "@/lib/manovra-triennio";
import { spesaPerAbitante } from "@/lib/manovra-pro-capite";
import { loadManovraTriennio, ManovraTriennioUnavailableError } from "@/lib/manovra-triennio-store";
import { publicPageMetadata } from "@/lib/page-metadata";
import { PUBLIC_SITE_URL } from "@/lib/site";

import { Vista } from "./vista";
import { ANNI, euroMln } from "@/app/studi/manovra-2027-2029/shared";
import styles from "@/app/studi/manovra-2027-2029/studio.module.css";

const DATE = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const day = (iso: string) => DATE.format(new Date(`${iso}T00:00:00Z`));
export const bn = (euro: number) => `${mld(euro)} mld`;
export const milioni = (euro: number) => mln(Math.round(euro / 1e6));
/** Billions from one billion up, millions below: «0,0 mld» says nothing. */
export const importo = (euro: number) => (Math.abs(euro) >= 1e9 ? bn(euro) : `${milioni(euro)} mln`);
export const diff = (v: Triple, g: Triple) => segno(v[0] - g[0], milioni(Math.abs(v[0] - g[0])));
export const add = (...rows: Triple[]) => [0, 1, 2].map((i) => rows.reduce((a, r) => a + r[i], 0)) as Triple;
export const fonte = (data: ManovraTriennio, id: string) => data.sources.find((s) => s.id === id)!;

/** The acts write final accents as apostrophes: «Competitivita'». */
export const pulito = (text: string) => text.replace(/a'(?=\s|,|$)/gu, "à");
/** What the ten most changed programmes are, in everyday words. */
export const PAROLE: Record<string, string> = {
  "11.9": "Crediti d’imposta alle imprese, superbonus compreso",
  "3.6": "Servizio sanitario",
  "14.11": "Strade, autostrade e Ponte sullo Stretto",
  "33.1": "Fondi da distribuire durante l’anno",
  "5.2": "Esercito",
  "5.9": "Comandi e uffici comuni della Difesa",
  "13.6": "Trasporto pubblico locale",
  "25.3": "Pensioni e sgravi sui contributi",
};

/** The verified payload, or null: without it no page shows numbers. */
export async function carica(): Promise<ManovraTriennio | null> {
  try {
    return await loadManovraTriennio();
  } catch (error) {
    if (error instanceof ManovraTriennioUnavailableError) return null;
    throw error;
  }
}

export function metadati(path: `/${string}`, title: string, description: string) {
  return publicPageMetadata({
    path, title, description,
    alternates: { canonical: `${PUBLIC_SITE_URL}${path}` },
    openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${path}`, locale: "it_IT" },
  });
}

export function Stato({ data }: Readonly<{ data: ManovraTriennio }>) {
  const published = data.iter.at(-1)?.date;
  return (
    <aside className={styles.status} aria-label="Stato della legge">
      <strong>Il Parlamento ha approvato la manovra.</strong> Il {day("2026-12-29")} il Senato ha votato lo stesso testo della Camera ({data.act.senato}): i numeri di queste pagine non cambiano.{" "}
      {published ? <>È in Gazzetta Ufficiale dal {day(published)}.</> : "Manca la pubblicazione in Gazzetta Ufficiale."}
      <ol className={styles.iter}>
        {data.iter.map((step) => <li key={step.label} data-done={step.date ? "" : undefined}><strong>{step.date ? day(step.date) : "Da fare"}</strong><span>{step.label}</span></li>)}
      </ol>
    </aside>
  );
}

/** The frame of every analysis page: the way back to the overview, the sources and the other pages. */
export function Analisi({ data, path, titolo, intro, note, occhiello, fonti, children }: Readonly<{ data: ManovraTriennio; path: string; titolo: string; intro: ReactNode; note?: ReactNode; occhiello?: string; fonti: readonly string[]; children: ReactNode }>) {
  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/manovra" prefetch={false}>Manovra</Link> <span aria-hidden="true">/</span> <Link href={MANOVRA_2027_PATH} prefetch={false}>2027</Link> <span aria-hidden="true">/</span> <span>{MANOVRA_2027_PAGINE.find((p) => p.href === path)?.breve}</span>
      </nav>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>{occhiello ?? `Manovra 2027 · testo approvato dal Parlamento il ${day("2026-12-29")}`}</p>
        <h1>{titolo}</h1>
        <p className={styles.dek}>{intro}</p>
      </header>
      {children}
      <section className={styles.section} id="fonti" aria-labelledby="fonti-title">
        <h2 id="fonti-title">Fonti</h2>
        {note && <div className={styles.note}>{note}</div>}
        <ul className={styles.sources}>{fonti.map((id) => { const s = fonte(data, id); return <li key={id}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></li>; })}</ul>
      </section>
      <Altre path={path} />
    </main>
  );
}

export function Altre({ path }: Readonly<{ path: string }>) {
  return (
    <nav className={styles.section} aria-labelledby="altre-title">
      <h2 id="altre-title">Il resto della manovra</h2>
      <ul className={styles.altre}>
        <li><Link href={MANOVRA_2027_PATH} prefetch={false}><strong>Manovra 2027</strong><span>La panoramica, con tutti i numeri principali</span></Link></li>
        {MANOVRA_2027_PAGINE.filter((p) => p.href !== path).map((p) => <li key={p.href}><Link href={p.href} prefetch={false}><strong>{p.titolo}</strong><span>{p.sommario}</span></Link></li>)}
      </ul>
    </nav>
  );
}

export function People({ data, rows }: Readonly<{ data: ManovraTriennio; rows: readonly Beneficiario[] }>) {
  return (
    <ul className={styles.people}>
      {rows.map((b) => (
        <li key={b.id}>
          <span><strong>{b.nome}</strong>{b.provincia && ` (${b.provincia})`}<small>{b.finalita} · <a href={pdfPage(data, "ordini", b.pagina)} target="_blank" rel="noreferrer">p. {b.pagina}</a></small></span>
          <strong className={styles.num}>{euroCent(biennio(b))}</strong>
        </li>
      ))}
    </ul>
  );
}

export function Measures({ data, tema, caption }: Readonly<{ data: ManovraTriennio; tema: Tema; caption: string }>) {
  const rows: Misura[] = data.misure.filter((m) => m.tema === tema);
  return (
    <div className={styles.tableScroll} role="region" aria-label={caption} tabIndex={0}>
      <table className={`${styles.table} ${styles.measures}`}>
        <caption>{caption}, milioni di euro</caption>
        <thead><tr><th scope="col">Misura</th>{ANNI.map((y) => <th scope="col" key={y} className={styles.num}>{y}</th>)}<th scope="col">Comma</th></tr></thead>
        <tbody>
          {rows.map((m) => (
            <tr key={`${m.comma}-${m.label}`}>
              <th scope="row">{m.label}{m.nota && <small>{m.nota}</small>}</th>
              {m.anni.map((v, i) => <td key={ANNI[i]} className={styles.num} data-label={ANNI[i]}>{euroMln(v)}{m.entrata && v !== null && " (entrata)"}</td>)}
              <td data-label="Comma"><a href={pdfPage(data, "testo", m.pagina)} target="_blank" rel="noreferrer" aria-label={`Comma ${m.comma}, pagina ${m.pagina} del testo`}>{m.comma}</a></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FiscoTable({ data, rows, caption, label }: Readonly<{ data: ManovraTriennio; rows: Fisco[]; caption: string; label: string }>) {
  return (
    <div className={styles.tableScroll} role="region" aria-label={label} tabIndex={0}>
      <table className={`${styles.table} ${styles.bonus} ${styles.fisco}`}>
        <caption>{caption}</caption>
        <thead><tr><th scope="col">Che cosa cambia</th><th scope="col">Fonte</th></tr></thead>
        <tbody>
          {rows.map((f) => (
            <tr key={f.nome}>
              <th scope="row">{f.nome}<small>{f.testo}{f.effetto && <> <strong>Stima: {f.effetto}.</strong></>}</small></th>
              <td data-label="Fonte">
                {f.pagina !== null && <a href={pdfPage(data, "testo", f.pagina)} target="_blank" rel="noreferrer" aria-label={`${elencoCommi(f.commi)}, pagina ${f.pagina} del testo`}>{f.commi.length > 1 ? "commi" : "comma"} {f.commi.join(", ")}</a>}
                {f.pagina !== null && f.paginaDossier !== null && ", "}
                {f.paginaDossier !== null && <a href={pdfPage(data, "dossier", f.paginaDossier)} target="_blank" rel="noreferrer" aria-label={`${f.nome}, pagina ${f.paginaDossier} del dossier`}>dossier p. {f.paginaDossier}</a>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BonusTable({ data, rows, caption, abitanti }: Readonly<{ data: ManovraTriennio; rows: Bonus[]; caption: string; abitanti: number }>) {
  return (
    <div className={styles.tableScroll} role="region" aria-label={caption} tabIndex={0}>
      <table className={`${styles.table} ${styles.bonus}`}>
        <caption>{caption}</caption>
        <thead><tr><th scope="col">Bonus</th><th scope="col">Quanto vale</th><th scope="col"><Vista di="totale">Quanto costa</Vista><Vista di="abitante">Costo per abitante</Vista></th><th scope="col">Comma</th></tr></thead>
        <tbody>
          {rows.map((b) => (
            <tr key={b.nome}>
              <th scope="row">{b.nome}<small>{b.chi}{b.nota && `. ${b.nota}`}</small></th>
              <td data-label="Vale">{b.valore ?? <span className={styles.missing}>non scritto nel comma</span>}</td>
              <td data-label="Costa">
                {b.spesa === null ? <span className={styles.missing}>non scritto nel comma</span> : <>
                  <Vista di="totale">{b.spesa}</Vista>
                  <Vista di="abitante">{spesaPerAbitante(b.spesa, abitanti) ?? <span className={styles.missing}>non calcolato</span>}</Vista>
                </>}
              </td>
              <td data-label="Comma"><a href={pdfPage(data, "testo", b.pagina)} target="_blank" rel="noreferrer" aria-label={`${elencoCommi(b.commi)}, pagina ${b.pagina} del testo`}>{b.commi.join(", ")}</a></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
