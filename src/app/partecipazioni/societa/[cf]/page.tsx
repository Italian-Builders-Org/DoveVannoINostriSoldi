import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Barre, Colonne, euro, Figura, Risultati } from "@/components/partecipate/charts";
import styles from "@/components/partecipate/partecipate.module.css";
import { compactEuro, integer, percent, shortDate } from "@/lib/format";
import { publicPageMetadata } from "@/lib/page-metadata";
import { ANNI, ANNI_ANAC, CATEGORIA_LABEL, CATEGORIE, cigUrl, type Societa, type SocietaConsulenze } from "@/lib/partecipate";
import { elencoPartecipate, studioPartecipate } from "@/lib/partecipate-store";

type Props = { params: Promise<{ cf: string }> };

// Una scheda si genera alla prima visita e resta in cache fino al deployment successivo.
export const dynamic = "force-static";
export const generateStaticParams = () => [];

async function trova(params: Props["params"]): Promise<Societa> {
  const { cf } = await params;
  const s = /^\d{11}$/.test(cf) ? (await elencoPartecipate()).perCf.get(cf) : undefined;
  if (!s) notFound();
  return s;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = await trova(params);
  const path = `/partecipazioni/societa/${s.cf}` as const;
  return publicPageMetadata({
    path,
    title: `${s.nome}: bilanci, soci e consulenze`,
    description: `${s.nome}${s.comune ? `, ${s.comune}` : ""}: soci pubblici, utili e perdite 2019-2023, consulenze affidate e fornitori da dati MEF e ANAC.`,
    alternates: { canonical: path },
  });
}

const haConsulenze = (s: Societa): s is SocietaConsulenze => Boolean(s.consulenze?.n);

function SezioneConsulenze({ s }: { s: SocietaConsulenze }) {
  const c = s.consulenze;
  const altriEur = c.eur - c.fornitori.reduce((a, f) => a + f.eur, 0);
  return (
    <>
      <p>
        {integer(c.n)} {c.n === 1 ? "contratto" : "contratti"} tra il 2019 e il 2025; {percent((100 * c.diretti[1]) / (c.eur || 1), 0)} del valore in affidamento diretto.
      </p>
      <div className={styles.duo}>
        <Figura id="consulenze-tipo" titolo="Per che cosa" unita="valore aggiudicato per tipo di consulenza">
          <Barre righe={CATEGORIE.filter((k) => c.categorie[k]).map((k) => ({ key: k, nome: CATEGORIA_LABEL[k], meta: `${integer(c.categorie[k]![0])} contratti`, valore: euro(c.categorie[k]![1]), parti: [{ v: c.categorie[k]![1] }] }))} />
        </Figura>
        <Figura id="consulenze-anni" titolo="Quando" unita="numero di contratti per anno; dal 2024 la banca dati raccoglie anche quelli piccoli">
          <Colonne altezza={170} descrizione={c.anni.map(([n], i) => `${ANNI_ANAC[i]}: ${n}`).join("; ")}
            righe={c.anni.map(([n, e], i) => ({ label: String(ANNI_ANAC[i]), valore: n ? integer(n) : undefined, titolo: `${ANNI_ANAC[i]}: ${integer(n)} contratti, ${euro(e)}`, parti: [{ tono: "dato", v: n }] }))} />
        </Figura>
      </div>
      <Figura id="consulenze-fornitori" titolo="A chi" unita="fornitori per valore aggiudicato; i professionisti singoli sono sommati senza nome">
        <Barre righe={[
          ...c.fornitori.map((f) => ({ key: f.cf, nome: f.nome, meta: `${integer(f.n)} ${f.n === 1 ? "contratto" : "contratti"}`, valore: euro(f.eur), parti: [{ v: f.eur }] })),
          ...(c.altriFornitori ? [{ key: "altri", nome: "Altri fornitori e professionisti", meta: `${integer(c.altriFornitori)} ${c.altriFornitori === 1 ? "contratto" : "contratti"}`, valore: euro(Math.max(0, altriEur)), parti: [{ tono: "contesto", v: Math.max(0, altriEur) }] }] : []),
        ]} />
      </Figura>
      <h3>I contratti più grandi</h3>
      <div className="table-scroll" role="region" aria-label="Contratti di consulenza più grandi" tabIndex={0}>
        <table className={`${styles.table} ${styles.wide}`}>
          <thead><tr><th scope="col">CIG</th><th scope="col">Data</th><th scope="col">Tipo</th><th scope="col">Fornitore</th><th scope="col">Procedura</th><th scope="col" className={styles.num}>Importo</th></tr></thead>
          <tbody>{c.contratti.map((x) => (
            <tr key={x.cig}><th scope="row"><a className="link-external" href={cigUrl(x.cig)} target="_blank" rel="noreferrer">{x.cig}</a></th><td>{shortDate(x.data)}</td><td>{CATEGORIA_LABEL[x.cat]}</td>
              <td>{x.fornitore ?? "Nome non mostrato"}</td><td>{x.diretto ? "Affidamento diretto" : "Altra procedura"}</td><td className={styles.num}>{euro(x.eur)}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <p className={styles.note}>
        Valore aggiudicato, non pagato: alcuni importi sono tetti massimi.{c.fuori ? ` Altri ${integer(c.fuori)} contratti trovati non sono sommati perché senza aggiudicazione pubblicata, accordi quadro, senza importo valido o relativi ad altri servizi.` : ""}
      </p>
    </>
  );
}

export default async function SchedaSocieta({ params }: Props) {
  const s = await trova(params);
  const anomali = new Set(s.anomali);
  const pagamenti = s.pagamenti.map((v, i) => (anomali.has(i) ? null : v));
  const ultimo = s.risultati.findLastIndex((v) => v !== null);
  const delibere = studioPartecipate.corteConti.filter((d) => d.cf === s.cf);
  const bilancio = studioPartecipate.bilanci.find((b) => b.cf === s.cf);
  const voci = studioPartecipate.contenzioso.filter((v) => v.cf === s.cf);
  const credito = studioPartecipate.crediti.find((v) => v.cf === s.cf);
  const quote = s.soci.reduce((a, [, q]) => a + q, 0);
  const conBilanci = s.risultati.some((v) => v !== null);

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/partecipazioni">Partecipazioni</Link><span aria-hidden="true">/</span><Link href="/partecipazioni/societa">Società</Link><span aria-hidden="true">/</span><span>{s.nome}</span>
      </nav>
      <header className={styles.hero}>
        <h1>{s.nome}</h1>
        <p className={styles.meta}>{[s.denominazione, s.comune, s.settore, `CF ${s.cf}`].filter(Boolean).join(" · ")}</p>
        <div className={styles.tags}>
          {s.fuoriCensimento ? <span className="tag">Fuori dal censimento MEF delle società</span> : <span className="tag">{s.controllo ? "Controllo pubblico dichiarato" : "Controllo pubblico non dichiarato"}</span>}
          {s.quotata ? <span className="tag">Quotata o del gruppo di una quotata</span> : null}
          {s.stato && s.stato !== "Attiva" ? <span className="tag">{s.stato}</span> : null}
          {s.perditeRicorrenti ? <span className="tag tag-accent">In perdita {s.perditeRicorrenti} anni su 5</span> : null}
        </div>
      </header>

      <dl className="stat-strip">
        <div><dt>{ultimo >= 0 ? `Risultato ${ANNI[ultimo]}` : "Risultato"}</dt><dd>{ultimo >= 0 ? euro(s.risultati[ultimo]!) : "n.d."}</dd><span className="stat-note">{ultimo < 0 ? "non dichiarato al MEF" : s.risultati[ultimo]! < 0 ? "perdita" : "utile"}</span></div>
        <div><dt>Valore della produzione</dt><dd>{s.produzione === null ? "n.d." : euro(s.produzione)}</dd><span className="stat-note">bilancio 2023</span></div>
        <div><dt>Consulenze affidate</dt><dd>{s.consulenze?.n ? euro(s.consulenze.eur) : s.controllo && !s.quotata ? "nessuna" : "n.d."}</dd><span className="stat-note">{s.consulenze?.n ? `${integer(s.consulenze.n)} contratti, 2019-2025` : s.controllo && !s.quotata ? "trovata in ANAC, 2019-2025" : "non cercate per questa società"}</span></div>
        <div><dt>Addetti</dt><dd>{s.addetti === null ? "n.d." : integer(s.addetti)}</dd><span className="stat-note">dichiarati al 2023</span></div>
      </dl>

      {conBilanci ? (
        <section className={styles.section} aria-labelledby="risultati-title">
          <h2 id="risultati-title">Utili e perdite</h2>
          <Figura id="risultati" titolo="Risultato d'esercizio" unita="euro, utili sopra la linea e perdite sotto"><Risultati valori={s.risultati} altezza={200} /></Figura>
        </section>
      ) : null}

      {s.soci.length || pagamenti.some((v) => v !== null) || anomali.size ? (
        <section className={styles.section} aria-labelledby="soci-title">
          <h2 id="soci-title">Il rapporto con gli enti pubblici</h2>
          <div className={styles.duo}>
            {s.soci.length ? (
              <Figura id="soci" titolo="Soci pubblici diretti" unita={`quota dichiarata; ${integer(s.nSoci)} ${s.nSoci === 1 ? "partecipazione dichiarata" : "partecipazioni dichiarate"} in tutto, anche indirette`}>
                <Barre max={100} righe={s.soci.map(([nome, q]) => ({ key: nome, nome, valore: percent(q, 2), parti: [{ v: q }] }))} />
                {quote > 100.5 ? <p className={styles.note}>Le quote dichiarate superano il 100%: le amministrazioni hanno comunicato dati non coerenti tra loro.</p> : null}
              </Figura>
            ) : null}
            {pagamenti.some((v) => v !== null) || anomali.size ? (
              <Figura id="pagamenti" titolo="Pagamenti dichiarati dagli enti soci" unita="euro per anno: contratti di servizio, contributi, aumenti di capitale e altro">
                <Colonne altezza={190} descrizione={pagamenti.map((v, i) => `${ANNI[i]}: ${v === null ? "non mostrato o non dichiarato" : euro(v)}`).join("; ")}
                  righe={pagamenti.map((v, i) => ({ label: String(ANNI[i]), valore: v === null ? (anomali.has(i) ? "anomalo" : "n.d.") : v >= 1e6 ? compactEuro(v).replace(" €", "") : integer(v), titolo: `${ANNI[i]}: ${v === null ? "non disponibile" : euro(v)}`, parti: [{ tono: "dato", v: v ?? 0 }] }))} />
                {s.anomali.map((i) => <p key={i} className={styles.warning}>Per il {ANNI[i]} la fonte riporta {euro(s.pagamenti[i]!)}, oltre dieci volte gli altri valori della società. È probabile un errore di compilazione: non lo mettiamo nel grafico.</p>)}
              </Figura>
            ) : null}
          </div>
          <p className={styles.note}>I pagamenti possono essere il corrispettivo di un servizio, non un salvataggio.</p>
        </section>
      ) : null}

      <section className={styles.section} aria-labelledby="consulenze-title">
        <h2 id="consulenze-title">Consulenze affidate</h2>
        {haConsulenze(s) ? <SezioneConsulenze s={s} /> : (
          <p>{s.controllo && !s.quotata ? "Nessun contratto di consulenza con importo valido nei dati ANAC 2019-2025. Prima del 2024 quelli sotto 40 mila euro sono raccolti solo in parte."
            : "Per questa società non abbiamo cercato consulenze: la ricerca copre le società a controllo pubblico dichiarato e non quotate."}</p>
        )}
      </section>

      {voci.length || credito || delibere.length ? (
        <section className={styles.section} aria-labelledby="controlli-title">
          <h2 id="controlli-title">Crediti, cause e controlli</h2>
          {voci.length || credito ? (
            <Figura id="bilancio" titolo="Voci lette nel bilancio" unita={`euro, esercizio ${credito?.anno ?? voci[0].anno}`}>
              <Barre righe={[...(credito ? [{ voce: "Crediti a rischio di non incasso", eur: credito.eur, pagina: null }] : []), ...voci].map((v) => ({ key: v.voce, nome: v.voce, meta: v.pagina ? `p. ${v.pagina} del PDF` : undefined, valore: euro(v.eur), parti: [{ v: v.eur }] }))} />
            </Figura>
          ) : null}
          {delibere.length ? (
            <ul className={styles.cards}>
              {delibere.map((d) => (
                <li key={d.delibera}><h3>Corte dei conti, {d.delibera}</h3><span className={styles.meta}>{d.ente} · {shortDate(d.deposito)}</span><blockquote>«{d.citazione}»</blockquote>
                  <a className="link-external" href={d.permalink} target="_blank" rel="noreferrer">Leggi la delibera</a></li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      <section className={styles.section} aria-labelledby="fonti-title">
        <h2 id="fonti-title">Fonti</h2>
        <ul className={styles.prose}>
          <li><a className="link-external" href="https://www.de.mef.gov.it/it/attivita_istituzionali/partecipazioni_pubbliche/open_data_partecipazioni/index.html" target="_blank" rel="noreferrer">MEF, partecipazioni pubbliche 2019-2023</a>: soci, bilanci e pagamenti dichiarati dalle amministrazioni.</li>
          {haConsulenze(s) ? <li><a className="link-external" href="https://dati.anticorruzione.it/opendata" target="_blank" rel="noreferrer">ANAC, contratti pubblici 2019-2025</a>: consulenze e fornitori.</li> : null}
          {bilancio ? <li><a className="link-external" href={bilancio.url} target="_blank" rel="noreferrer">{bilancio.titolo.slice(0, 13)}</a></li> : null}
        </ul>
        <p className={styles.actions}><Link href="/studi/societa-partecipate">Il confronto con le altre società</Link><Link href="/partecipazioni/societa">Cerca un&apos;altra società</Link></p>
      </section>
    </main>
  );
}
