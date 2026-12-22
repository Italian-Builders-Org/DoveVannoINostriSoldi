import type { Metadata } from "next";
import Link from "next/link";

import { euro, Risultati, schedaHref } from "@/components/partecipate/charts";
import styles from "@/components/partecipate/partecipate.module.css";
import { integer } from "@/lib/format";
import { publicPageMetadata } from "@/lib/page-metadata";
import { cercaSocieta, FILTRI, leggiRicerca, ORDINI, REGIONI, RICERCA_MAX, urlRicerca, type Ricerca } from "@/lib/partecipate";
import { elencoPartecipate, studioPartecipate } from "@/lib/partecipate-store";

const PATH = "/partecipazioni/societa";
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const filtrata = Object.keys(await searchParams).length > 0;
  return {
    ...publicPageMetadata({
      path: PATH,
      title: "Cerca una società partecipata",
      description: "Una scheda per ogni società con quote pubbliche: soci, utili e perdite 2019-2023, consulenze affidate, fornitori e controlli.",
      alternates: { canonical: PATH },
    }),
    // Le combinazioni di filtri sono viste della stessa pagina.
    ...(filtrata ? { robots: { index: false, follow: true } } : {}),
  };
}

function Scelta<K extends string>({ label, voci, attiva, href }: { label: string; voci: Record<K, string>; attiva: K; href: (k: K) => string }) {
  return (
    <div>
      <span id={`scelta-${label}`}>{label}</span>
      <nav className="segmented" aria-labelledby={`scelta-${label}`}>
        {(Object.keys(voci) as K[]).map((k) => <Link key={k} href={href(k)} prefetch={false} scroll={false} aria-current={k === attiva ? "page" : undefined}>{voci[k]}</Link>)}
      </nav>
    </div>
  );
}

export default async function CercaSocieta({ searchParams }: Props) {
  const ricerca: Ricerca = leggiRicerca(await searchParams);
  const { societa } = await elencoPartecipate();
  const esito = cercaSocieta(societa, ricerca);

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/partecipazioni">Partecipazioni</Link><span aria-hidden="true">/</span><span>Società</span>
      </nav>
      <header className={styles.hero}>
        <h1>Cerca una società partecipata</h1>
        <p className={styles.dek}>
          {integer(studioPartecipate.elenco.societa)} società in cui un ente pubblico ha una quota: chi le possiede, se guadagnano o perdono, quante consulenze
          affidano e a chi. <Link href="/studi/societa-partecipate">Leggi l&apos;analisi completa</Link>.
        </p>
      </header>

      <form className={styles.search} action={PATH} method="get" role="search">
        <label>Nome, Comune o codice fiscale
          <input className="input" type="search" name="q" defaultValue={ricerca.q} maxLength={RICERCA_MAX} placeholder="Es. ATAC, Abbanoa, Taranto" autoComplete="off" />
        </label>
        <label>Regione della sede
          <select className="input" name="regione" defaultValue={ricerca.regione}>
            <option value="">Tutta Italia</option>
            {REGIONI.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        {ricerca.filtro !== "tutte" ? <input type="hidden" name="filtro" value={ricerca.filtro} /> : null}
        {ricerca.ordina !== "consulenze" ? <input type="hidden" name="ordina" value={ricerca.ordina} /> : null}
        <button className="btn btn-primary" type="submit">Cerca</button>
      </form>
      <div className={styles.filters}>
        <Scelta label="Mostra" voci={FILTRI} attiva={ricerca.filtro} href={(filtro) => urlRicerca(ricerca, { filtro })} />
        <Scelta label="Ordina per" voci={ORDINI} attiva={ricerca.ordina} href={(ordina) => urlRicerca(ricerca, { ordina })} />
      </div>

      <p className={styles.count} role="status">
        <strong>{integer(esito.totale)}</strong> {esito.totale === 1 ? "società trovata" : "società trovate"}
        {ricerca.q ? ` per «${ricerca.q}»` : ""}{ricerca.regione ? ` in ${ricerca.regione}` : ""}
      </p>
      {esito.righe.length ? (
        <ol className={styles.results}>
          {esito.righe.map((s) => (
            <li key={s.cf}>
              <div>
                <h2><Link href={schedaHref(s.cf)} prefetch={false}>{s.nome}</Link></h2>
                <p>{[s.comune, s.settore].filter(Boolean).join(" · ")}</p>
                {s.perditeRicorrenti ? <p>In perdita {s.perditeRicorrenti} anni su 5</p> : null}
              </div>
              <div className={styles.cell}>
                <span>Utili e perdite 2019-2023</span>
                {s.risultati.some((v) => v !== null) ? <Risultati valori={s.risultati} altezza={36} compatto /> : <span>Non dichiarati</span>}
              </div>
              <div className={styles.cell}>
                <span>Consulenze 2019-2025</span>
                {s.consulenze?.n ? <><strong>{euro(s.consulenze.eur)}</strong><span>{integer(s.consulenze.n)} {s.consulenze.n === 1 ? "contratto" : "contratti"}</span></>
                  : <span>{s.controllo && !s.quotata ? "Nessun contratto trovato" : "Non cercate: fuori dal perimetro"}</span>}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.prose}>Nessuna società con questi criteri. Prova con una sola parola del nome, con il Comune della sede, oppure <Link href={PATH}>riparti dall&apos;elenco completo</Link>.</p>
      )}
      {esito.pagine > 1 ? (
        <nav className={styles.pager} aria-label="Pagine dei risultati">
          {esito.pagina > 1 ? <Link href={urlRicerca(ricerca, { pagina: esito.pagina - 1 })} prefetch={false}>Precedenti</Link> : <span />}
          <span>Pagina {integer(esito.pagina)} di {integer(esito.pagine)}</span>
          {esito.pagina < esito.pagine ? <Link href={urlRicerca(ricerca, { pagina: esito.pagina + 1 })} prefetch={false} className="link-arrow">Successive</Link> : <span />}
        </nav>
      ) : null}
      <p className={styles.note}>
        Società con codice fiscale italiano nel censimento MEF 2023. Le consulenze sono cercate solo per le società a controllo pubblico non quotate. Utili e
        perdite sono quelli dichiarati dalle amministrazioni socie: un anno vuoto non è un anno a zero.
      </p>
    </main>
  );
}
