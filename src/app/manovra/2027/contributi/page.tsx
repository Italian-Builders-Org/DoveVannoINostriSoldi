import Link from "next/link";
import type { CSSProperties } from "react";

import { ITALY_REGION_NAMES } from "@/lib/manovra-regioni";
import { MANOVRA_2027_PATH } from "@/lib/manovra-pagine";
import { biennio, CATEGORIA_LABELS, CATEGORIE, datiMappa, euroCent, filtraBeneficiari, leggiFiltri, PAGE_SIZE, pdfPage, raggruppa, TIPO_LABELS, type Categoria, type Filtri, type ManovraTriennio } from "@/lib/manovra-triennio";
import { loadManovraTriennio, ManovraTriennioUnavailableError } from "@/lib/manovra-triennio-store";
import { COMUNE_PICCOLO, euroAbitante, perAbitante, type Popolazione } from "@/lib/manovra-pro-capite";
import { loadPopolazione } from "@/lib/manovra-pro-capite-store";
import { publicPageMetadata } from "@/lib/page-metadata";
import { PUBLIC_SITE_URL } from "@/lib/site";

import { Misura } from "../misura";
import misura from "../misura.module.css";
import { Altre } from "../parti";
import { Vista } from "../vista";
import { ContributiMap } from "@/app/studi/manovra-2027-2029/contributi-map";
import { Bars, euroBreve, Unavailable } from "@/app/studi/manovra-2027-2029/shared";
import styles from "@/app/studi/manovra-2027-2029/studio.module.css";

const PATH = "/manovra/2027/contributi";
const N0 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const title = "La mappa dei contributi della manovra 2027";
const description = "Feste, parrocchie, campi sportivi, strade: i 798 contributi degli ordini del giorno alla legge di bilancio 2027, Comune per Comune, con importo e pagina dell’atto della Camera.";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props) {
  const filtered = Object.keys(await searchParams).length > 0;
  return publicPageMetadata({
    path: PATH, title, description,
    alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
    ...(filtered ? { robots: { index: false, follow: true } } : {}),
    openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
  });
}

function href(f: Filtri, pagina: number) {
  const q = new URLSearchParams();
  if (f.q) q.set("q", f.q);
  if (f.regione) q.set("regione", f.regione);
  if (f.tipo) q.set("tipo", f.tipo);
  if (f.odg) q.set("odg", f.odg);
  if (f.categoria) q.set("categoria", f.categoria);
  if (f.comune) q.set("comune", f.comune);
  if (f.ordine) q.set("ordine", f.ordine);
  if (pagina > 1) q.set("pagina", String(pagina));
  const text = q.toString();
  return `${PATH}${text ? `?${text}` : ""}#elenco`;
}

export default async function BeneficiariPage({ searchParams }: Props) {
  let data: ManovraTriennio;
  try {
    data = await loadManovraTriennio();
  } catch (error) {
    if (error instanceof ManovraTriennioUnavailableError) return <Unavailable title={title} />;
    throw error;
  }
  const popolazione: Popolazione = loadPopolazione();
  const { comuni, italia, anno, fonte } = popolazione;
  const filters = leggiFiltri(await searchParams, data);
  const rows = filtraBeneficiari(data, filters, comuni);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(filters.pagina, pages);
  const shown = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const total = rows.reduce((a, b) => a + biennio(b), 0);
  const regions = Object.entries(ITALY_REGION_NAMES).filter(([code]) => data.beneficiari.some((b) => b.regione === code)).sort((a, b) => a[1].localeCompare(b[1], "it"));

  const intero = !(filters.q || filters.regione || filters.tipo || filters.odg || filters.categoria || filters.comune || filters.ordine) && page === 1;
  const categorie = raggruppa(data.beneficiari, (b) => b.categoria).map((g) => ({ ...g, id: g.key as Categoria, label: CATEGORIA_LABELS[g.key as Categoria] }));
  const comune = filters.comune ? data.punti[filters.comune] : null;
  const perRegione = new Map(raggruppa(data.beneficiari, (b) => b.regione).map((g) => [g.key, g]));
  const territori = Object.entries(ITALY_REGION_NAMES).flatMap(([code, name]) => {
    const g = perRegione.get(code);
    return g ? [{ id: code, name, righe: g.righe, euro: g.cent / 100, media: g.cent / 100 / popolazione.regioni[code] }] : [];
  });
  const conRegione = territori.reduce((a, r) => a + r.euro, 0);
  const vuote = Object.entries(ITALY_REGION_NAMES).filter(([code]) => !perRegione.has(code)).map(([, name]) => name);
  const barre = (key: "euro" | "media") => [...territori].sort((a, b) => b[key] - a[key]).map((r) => ({
    id: r.id, label: <Link href={`${PATH}?regione=${r.id}#elenco`} prefetch={false}>{r.name}</Link>, value: r[key],
    text: key === "euro" ? euroBreve(r.euro) : euroAbitante(r.media),
    detail: key === "euro" ? `${r.righe} ${r.righe === 1 ? "contributo" : "contributi"}` : `${N0.format(popolazione.regioni[r.id])} abitanti`,
  }));
  const residenti = <a href={fonte.url} target="_blank" rel="noreferrer">ISTAT, {anno}</a>;
  const pdf = data.sources.find((s) => s.id === "ordini")!.url;

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso"><Link href="/manovra">Manovra</Link> <span aria-hidden="true">/</span> <Link href={MANOVRA_2027_PATH} prefetch={false}>2027</Link> <span aria-hidden="true">/</span> <span>Contributi</span></nav>
      <header className={styles.hero}>
        <h1>{title}</h1>
        <p className={styles.dek}>
          {data.beneficiari.length} contributi per {euroBreve(data.beneficiari.reduce((a, b) => a + biennio(b), 0) / 100)} in due anni: feste, chiese, campi sportivi, strade, associazioni. I nomi e gli importi li hanno scritti i deputati negli ordini del giorno del 22 dicembre 2026.
        </p>
        <p className={styles.note}>Il Governo ha dato parere favorevole, ma i soldi arrivano solo dopo la legge e i decreti dei ministeri.</p>
      </header>
      {intero && (
        <>
          <section aria-labelledby="mappa-title" id="mappa">
            <h2 id="mappa-title" className={styles.h2}>Dove vanno</h2>
            <ContributiMap anno={anno} dati={datiMappa(data, comuni)} categorie={CATEGORIE} regioni={regions.map(([code, name]) => ({ code, name }))} elenco={PATH} pdf={pdf} />
          </section>
          <section className={styles.section} aria-labelledby="regioni-title" id="regioni">
            <h2 id="regioni-title">Regione per Regione</h2>
            <Misura nota={<>Per abitante vuol dire diviso per i residenti della Regione ({residenti}). La media italiana è {euroAbitante(conRegione / italia)} in due anni.</>}>
              <div className={misura.dueColonne} style={{ "--righe": Math.ceil(territori.length / 2) } as CSSProperties}>
                <Vista di="totale"><Bars label="Contributi 2027 e 2028 per Regione" rows={barre("euro")} /></Vista>
                <Vista di="abitante"><Bars label="Contributi 2027 e 2028 per Regione, euro per abitante" rows={barre("media")} /></Vista>
              </div>
            </Misura>
            <p className={styles.note}>
              Per {new Intl.ListFormat("it").format(vuote)} gli atti non indicano contributi. Restano fuori quelli senza una Regione, per {euroBreve(data.beneficiari.reduce((a, b) => a + (b.regione ? 0 : biennio(b)), 0) / 100)}. La media di una Regione può dipendere da pochi contributi grandi.
            </p>
          </section>
          <section className={styles.section} aria-labelledby="cosa-title" id="cosa">
            <h2 id="cosa-title">Per che cosa</h2>
            <Bars label="Importo 2027 e 2028 per finalità" rows={categorie.map((c) => ({ id: c.key, label: <Link href={`${PATH}?categoria=${c.key}#elenco`} prefetch={false}>{c.label}</Link>, detail: `${c.righe} contributi`, value: c.cent, text: euroBreve(c.cent / 100) }))} />
            <p className={styles.note}>La finalità è quella scritta nell’atto. L’abbiamo raggruppata noi: un contributo che ne ha più di una sta in quella principale.</p>
          </section>
        </>
      )}
      <section className={intero ? styles.section : undefined} aria-labelledby="elenco-title" id="elenco">
      <h2 id="elenco-title" className={styles.h2}>{comune ? `I contributi a ${comune.nome}` : filters.categoria ? CATEGORIA_LABELS[filters.categoria as Categoria] : "Cerca nell’elenco"}</h2>
      {!intero && <p className={styles.links}><Link href={PATH} prefetch={false}>Torna alla mappa</Link></p>}
      <form action={`${PATH}#elenco`} method="get" className={styles.filters} role="search">
        <label className={styles.wide}>Cerca<input className="input" type="search" name="q" maxLength={80} defaultValue={filters.q} placeholder="Comune, ente o progetto" /></label>
        <label>Per che cosa<select className="input" name="categoria" defaultValue={filters.categoria}><option value="">Tutto</option>{CATEGORIE.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <label>Regione<select className="input" name="regione" defaultValue={filters.regione}><option value="">Tutte</option>{regions.map(([code, name]) => <option key={code} value={code}>{name}</option>)}<option value="nd">Nazionale o non indicata</option></select></label>
        <label>Chi riceve<select className="input" name="tipo" defaultValue={filters.tipo}><option value="">Tutti</option>{Object.entries(TIPO_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label>Ordine del giorno<select className="input" name="odg" defaultValue={filters.odg}><option value="">Tutti</option>{data.ordini.map((o) => <option key={o.numero} value={o.numero}>{o.gruppo}, n. {o.numero}</option>)}</select></label>
        <label>In ordine di<select className="input" name="ordine" defaultValue={filters.ordine}><option value="">Importo</option><option value="abitante">Importo per abitante</option></select></label>
        {comune && <input type="hidden" name="comune" value={filters.comune} />}
        <button type="submit" className="btn btn-primary">Cerca</button>
        {!intero && <Link href={`${PATH}#elenco`} prefetch={false}>Azzera</Link>}
      </form>
      <p className={styles.count} role="status"><strong>{rows.length}</strong> {rows.length === 1 ? "contributo" : "contributi"}, {euroCent(total)} tra 2027 e 2028{comune && <>, {euroAbitante(total / 100 / comuni[filters.comune])} per abitante ({N0.format(comuni[filters.comune])} residenti)</>}</p>
      {shown.length === 0 ? <p>Nessun contributo corrisponde alla ricerca. Prova con meno parole o togli un filtro.</p> : (
        <div className={styles.tableScroll} role="region" aria-label="Elenco dei contributi" tabIndex={0}>
          <table className={`${styles.table} ${styles.stack}`}>
            <thead><tr><th scope="col">Chi riceve</th><th scope="col">Per che cosa</th><th scope="col" className={styles.num}>2027</th><th scope="col" className={styles.num}>2028</th><th scope="col" className={styles.num}>Per abitante, 2 anni</th><th scope="col">Atto</th></tr></thead>
            <tbody>
              {shown.map((b) => {
                const residents = b.istat ? comuni[b.istat] : undefined, media = perAbitante(biennio(b) / 100, residents);
                return (
                <tr key={b.id}>
                  <th scope="row">{b.nome}<small>{[b.istat ? data.punti[b.istat].nome : b.provincia, b.regione && ITALY_REGION_NAMES[b.regione]].filter(Boolean).join(", ") || "Luogo non indicato"}</small></th>
                  <td>{b.finalita}<small>{CATEGORIA_LABELS[b.categoria]}</small></td>
                  {b.cent.map((c, i) => <td key={i} className={styles.num} data-label={2027 + i}>{c === null ? <span className={styles.missing}>non previsto</span> : euroCent(c)}</td>)}
                  <td className={styles.num} data-label="Per abitante">{media === null ? <span className={styles.missing}>senza Comune</span> : <>{euroAbitante(media)}<small>{N0.format(residents!)} abitanti</small></>}</td>
                  <td data-label="Atto" className={styles.atto}><a href={pdfPage(data, "ordini", b.pagina)} target="_blank" rel="noreferrer">n. {b.odg}, p. {b.pagina}</a></td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <nav className={styles.pager} aria-label="Pagine">
          {page > 1 ? <Link href={href(filters, page - 1)} prefetch={false} rel="prev">Precedente</Link> : <span />}
          <span>Pagina {page} di {pages}</span>
          {page < pages ? <Link href={href(filters, page + 1)} prefetch={false} rel="next">Successiva</Link> : <span />}
        </nav>
      )}
      </section>
      <p className={styles.note}>Per abitante è la somma di 2027 e 2028 divisa per i residenti del Comune ({residenti}). Non è quello che riceve ogni persona. Nei Comuni sotto i {N0.format(COMUNE_PICCOLO)} abitanti basta un contributo per avere una media alta. Associazioni e parrocchie contano nel Comune della loro sede.</p>
      <p className={styles.links}><a href={pdf} target="_blank" rel="noreferrer">Gli atti della Camera del 22 dicembre 2026</a></p>
      <Altre path={PATH} />
    </main>
  );
}
