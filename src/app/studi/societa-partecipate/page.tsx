import Link from "next/link";

import { Barre, Colonne, euro, Figura, Istogramma, Legenda, partiCategorie, SocietaLink, VOCI } from "@/components/partecipate/charts";
import styles from "@/components/partecipate/partecipate.module.css";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { ITALY_REGIONS_VIEWBOX, italyRegionGeometry } from "@/data/generated/italy-regions";
import { compactEuro, integer, percent, shortDate } from "@/lib/format";
import { publicPageMetadata } from "@/lib/page-metadata";
import { ANNI, cigUrl, type Studio } from "@/lib/partecipate";
import { studioPartecipate as s } from "@/lib/partecipate-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import study from "../studies.module.css";

const PATH = "/studi/societa-partecipate";
const title = "Società pubbliche: consulenze, perdite e cause";
const description =
  "Chi compra consulenze tra le società a controllo pubblico, da chi e con quali procedure; quali società partecipate perdono da anni; quanti crediti e quante cause hanno in bilancio. Dati ANAC, MEF, bilanci e Corte dei conti.";

export const metadata = publicPageMetadata({
  path: PATH,
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

export const dynamic = "force-static";

const mln = (v: number) => new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" }).format(Math.abs(v) < 50_000 ? 0 : v / 1e6).replace("-", "−");
const fascia = (righe: Studio["soglia"]["fasce"], da: number) => { const f = righe.find((r) => r.da === da)!; return f.legale + f.altro; };
const PROCEDURE = [
  ["diretto", "Affidamento diretto"], ["gara", "Gara aperta o ristretta"], ["negoziata", "Procedura negoziata"], ["adesione_in_house", "Adesione a convenzione o in house"], ["altro", "Altro o non classificato"],
] as const;
const TIPI: Record<string, string> = {
  impresa_o_studio: "Imprese e studi associati", persona_fisica: "Professionisti singoli", raggruppamento_o_piu_soggetti: "Raggruppamenti di più soggetti",
  nome_non_mostrato: "Partita IVA, possibile professionista", codice_non_valido: "Codice fiscale non valido alla fonte", non_indicato: "Fornitore non indicato",
};

function Ripetuti() {
  const inizio = Date.UTC(2024, 0, 1);
  const durata = Date.UTC(2026, 0, 1) - inizio;
  return (
    <Figura id="ripetuti" titolo="Stesso cliente, stesso fornitore, molti affidamenti" unita="un cerchio per ogni affidamento diretto, area proporzionale all'importo; le 15 coppie con la somma più alta, 2024-2025">
      <Legenda voci={[{ tono: "dato", label: "Anche altre consulenze" }, { tono: "contesto", label: "Solo servizi legali" }]} />
      <ol className={styles.strips}>
        <li className={styles.stripAxis} aria-hidden="true"><span /><div className={styles.stripDates}><span>gen 2024</span><span>gen 2025</span><span>dic 2025</span></div><strong /></li>
        {s.ripetuti.coppie.slice(0, 15).map((c) => (
          <li key={`${c.cf}-${c.cfFornitore}`} className={c.legale ? styles.contesto : styles.dato}>
            <span><SocietaLink cf={c.cf}>{c.societa}</SocietaLink><br /><span className={styles.meta}>{c.fornitore}</span></span>
            <div className={styles.strip} role="img" aria-label={`${c.contratti.length} affidamenti tra ${shortDate(c.contratti[0].data)} e ${shortDate(c.contratti.at(-1)!.data)}`}>
              {c.contratti.map((x) => {
                const d = Math.max(6, Math.sqrt(x.eur / s.soglia.eur) * 30);
                return <i key={x.cig} title={`${shortDate(x.data)}: ${euro(x.eur)} (CIG ${x.cig})`} style={{ left: `${((Date.parse(x.data) - inizio) / durata) * 100}%`, width: d, height: d }} />;
              })}
            </div>
            <strong>{euro(c.contratti.reduce((a, x) => a + x.eur, 0))}<br /><span className={styles.meta}>{c.contratti.length} contratti</span></strong>
          </li>
        ))}
      </ol>
    </Figura>
  );
}

function Perdite() {
  const scala = (v: number) => Math.round(Math.min(1, Math.abs(v) / 40e6) ** 0.5 * 62);
  return (
    <Figura id="perdite-anni" titolo="Le venti società con le perdite più alte" unita="risultato d'esercizio in milioni di euro, società in perdita in almeno quattro anni su cinque; ordinate per somma delle perdite. Più il blu è pieno, più la perdita è alta; gli utili sono in grigio">
      <div className="table-scroll" role="region" aria-label="Risultati 2019-2023 delle venti società" tabIndex={0}>
        <table className={styles.heat}>
          <thead><tr><th scope="col">Società</th>{ANNI.map((a) => <th key={a} scope="col">{a}</th>)}<th scope="col">Perdite</th></tr></thead>
          <tbody>
            {s.perdite.prime.map((p) => (
              <tr key={p.cf}>
                <th scope="row"><SocietaLink cf={p.cf}>{p.nome}</SocietaLink>{p.controllo ? "" : " *"}</th>
                {p.risultati.map((v, i) => <td key={ANNI[i]} className={v < 0 ? undefined : styles.utile} style={{ "--mix": `${v < 0 ? scala(v) : 0}%` } as React.CSSProperties} title={`${p.nome}, ${ANNI[i]}: ${integer(v)} €`}>{mln(v)}</td>)}
                <td>{mln(-p.lordeEur)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.note}>* Nessuna amministrazione dichiara al MEF di controllarla: la quota pubblica può essere di minoranza.</p>
    </Figura>
  );
}

function MappaPerdite() {
  const perNome = new Map(s.perdite.regioni.map((r) => [r.nome, r]));
  const quota = (r: { osservate: number; ricorrenti: number }) => (100 * r.ricorrenti) / r.osservate;
  const classe = (q: number) => (q === 0 ? 0 : q < 5 ? 1 : q < 7 ? 2 : q < 9 ? 3 : 4);
  const legenda = [[4, "9% o più"], [3, "dal 7 al 9%"], [2, "dal 5 al 7%"], [1, "meno del 5%"], [0, "nessuna"]] as const;
  return (
    <Figura id="perdite-regioni" titolo="Dove si perde più spesso" unita="quota di società in perdita in almeno quattro anni su cinque, per regione della sede">
      <div className={styles.mapLayout}>
        <svg viewBox={ITALY_REGIONS_VIEWBOX} className={styles.map} role="img" aria-label="Mappa delle regioni per quota di società in perdita ricorrente">
          {italyRegionGeometry.map((g) => {
            const r = perNome.get(g.name.split("/")[0]);
            return r ? <path key={g.code} d={g.path} className={styles[`map${classe(quota(r))}`]}><title>{`${r.nome}: ${r.ricorrenti} società su ${r.osservate} (${percent(quota(r))})`}</title></path> : null;
          })}
        </svg>
        <ul className={styles.mapLegend} aria-label="Legenda">
          {legenda.map(([k, label]) => <li key={k}><i className={styles[`map${k}`]} aria-hidden="true" />{label}</li>)}
        </ul>
      </div>
      <details className={styles.details}>
        <summary>I valori di tutte le regioni</summary>
        <div className="table-scroll" role="region" aria-label="Società in perdita ricorrente per regione" tabIndex={0}>
          <table className={styles.table}>
            <thead><tr><th scope="col">Regione</th><th scope="col" className={styles.num}>In perdita</th><th scope="col" className={styles.num}>Società</th><th scope="col" className={styles.num}>Quota</th></tr></thead>
            <tbody>{[...perNome.values()].sort((a, b) => quota(b) - quota(a) || a.nome.localeCompare(b.nome, "it")).map((r) => (
              <tr key={r.nome}><th scope="row">{r.nome}</th><td className={styles.num}>{r.ricorrenti}</td><td className={styles.num}>{r.osservate}</td><td className={styles.num}>{percent(quota(r))}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </details>
      <p className={styles.note}>In Molise sono 3 su 11: con pochi casi la percentuale dice poco. Confini: ISTAT, CC BY 4.0.</p>
    </Figura>
  );
}

export default function StudioPartecipate() {
  const { soglia, totali, perdite, ripetuti } = s;
  const sotto = fascia(soglia.fasce, 135_000);
  const sopra = fascia(soglia.fasce, 140_000);
  const maxFasce = Math.max(...soglia.fasce.map((f) => f.legale + f.altro));
  const maxPrima = Math.max(...soglia.prima.map((f) => f.legale + f.altro));
  const quota = (v: number) => (100 * v) / totali.eur;
  const prima = s.societa[0];
  const contenzioso = Object.values(s.contenzioso.filter((v) => v.tipo === "fondo_contenzioso").reduce<Record<string, { cf: string; nome: string; anno: number; eur: number; voci: string[] }>>((acc, v) => {
    const r = (acc[v.cf] ??= { cf: v.cf, nome: v.nome, anno: v.anno, eur: 0, voci: [] });
    r.eur += v.eur;
    r.voci.push(`${v.voce}, p. ${v.pagina}`);
    return acc;
  }, {})).sort((a, b) => b.eur - a.eur);
  const quattro = perdite.anniInPerdita[4].n;
  const cinque = perdite.anniInPerdita[5].n;
  const [a24, a25] = s.anni.slice(-2);
  const grandi = (a: Studio["anni"][number]) => a.eur - a.sotto40.eur;

  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <p className="eyebrow">Studio · Società partecipate · dati 2019-2025</p>
        <h1>{title}</h1>
        <dl className={study.indicators}>
          <div><dt>Consulenze affidate</dt><dd>{compactEuro(totali.eur)}</dd><span>{integer(totali.n)} contratti, 2019-2025</span></div>
          <div><dt>Senza gara</dt><dd>{percent(quota(totali.diretti.eur), 0)}</dd><span>del valore in affidamento diretto</span></div>
          <div><dt>In perdita ricorrente</dt><dd>{perdite.n}</dd><span>società, almeno 4 anni su 5</span></div>
          <div><dt>Le loro perdite</dt><dd>{compactEuro(perdite.perditeLordeEur)}</dd><span>somma 2019-2023</span></div>
        </dl>
        <p className={styles.dek}>
          Acqua, rifiuti, autobus, autostrade, farmacie: una parte dei servizi pubblici passa da società di Comuni, Regioni e Stato. Abbiamo incrociato i
          contratti pubblicati da ANAC con il censimento del MEF, i bilanci e le delibere della Corte dei conti per vedere chi compra
          consulenze, chi perde da anni e chi ha più cause e crediti incerti.
        </p>
        <p className={styles.actions}>
          <Link className="btn btn-primary" href="/partecipazioni/societa">Cerca la tua società</Link>
          <Link href="/partecipazioni">Il censimento delle partecipazioni</Link>
        </p>
        <nav className="page-index" aria-label="In questa pagina">
          <p>In questa pagina</p>
          <ul>
            {[["soglia", "La soglia"], ["compratori", "Chi compra"], ["fornitori", "Chi vende"], ["procedure", "Come si affida"], ["perdite", "Le perdite"], ["cause", "Crediti e cause"], ["corte", "Corte dei conti"], ["metodo", "Fonti e metodo"]].map(([id, l]) => <li key={id}><a href={`#${id}`}>{l}</a></li>)}
          </ul>
        </nav>
      </header>

      <section className={styles.section} id="soglia" aria-labelledby="soglia-title">
        <p className="eyebrow">01 · La soglia</p>
        <h2 id="soglia-title">A 140 mila euro gli affidamenti si fermano: {sotto} contratti appena sotto, {sopra} appena sopra</h2>
        <p>
          Dal luglio 2023 una stazione appaltante può affidare servizi senza gara fino a 140 mila euro esclusi. Tra il 2024 e il 2025 gli affidamenti
          diretti di consulenze si accumulano nell&apos;ultimo gradino utile e spariscono subito dopo.
        </p>
        <Figura id="soglia-dopo" titolo="Affidamenti diretti di consulenze per importo" unita={`numero di contratti per fasce di 5 mila euro, tra 100 e 180 mila euro, 2024-2025; ${integer(soglia.diretti)} affidamenti in tutto`}>
          <Legenda voci={VOCI} />
          <Istogramma fasce={soglia.fasce} soglia={{ eur: 140_000, label: "140 mila €: da qui serve una procedura" }} altezza={300} max={maxFasce} etichette={[130_000, 135_000, 140_000]}
            descrizione={`${sotto} contratti tra 135 e 140 mila euro, ${sopra} tra 140 e 145 mila`} />
        </Figura>
        <div className={styles.duo}>
          <Figura id="soglia-prima" titolo="Prima la soglia era 139 mila, e il gradino c'era già" unita="affidamenti diretti, luglio 2021 - giugno 2023">
            <Istogramma fasce={soglia.prima} soglia={{ eur: 139_000, label: "139 mila €" }} altezza={170} max={maxPrima} etichette={[135_000, 140_000]}
              descrizione={`${fascia(soglia.prima, 135_000)} contratti tra 135 e 140 mila euro, ${fascia(soglia.prima, 140_000)} tra 140 e 145 mila`} />
          </Figura>
          <Figura id="soglia-altre" titolo="Con gara o negoziazione il gradino non si vede" unita="procedure diverse dall'affidamento diretto, 2024-2025, stessa scala del grafico precedente">
            <Istogramma fasce={soglia.altreProcedure} soglia={{ eur: 140_000, label: "140 mila €" }} altezza={170} max={maxPrima} etichette={[135_000, 140_000]}
              descrizione={`${fascia(soglia.altreProcedure, 135_000)} contratti tra 135 e 140 mila euro, ${fascia(soglia.altreProcedure, 140_000)} tra 140 e 145 mila`} />
          </Figura>
        </div>
        <p>
          I {soglia.vicini.n} contratti appena sotto la soglia valgono {compactEuro(soglia.vicini.eur)} e riguardano {soglia.vicineSocieta} società: la più presente,{" "}
          {soglia.peso[0].nome}, ne ha {soglia.peso[0].n}.
        </p>
        <p className={styles.note}>
          Restare sotto la soglia è legittimo e un importo vicino al limite non prova un frazionamento. I servizi legali e le società di acqua, energia e
          trasporti seguono in parte regole diverse. Il grafico mostra dove si concentrano gli importi, non perché.
        </p>
      </section>

      <section className={styles.section} id="compratori" aria-labelledby="compratori-title">
        <p className="eyebrow">02 · Chi compra</p>
        <h2 id="compratori-title">{prima.nome} è prima con {compactEuro(prima.eur)}</h2>
        <p>Ogni nome apre la scheda della società, con fornitori, contratti e bilanci. Conta anche la dimensione: chi gestisce miliardi compra di solito più consulenze.</p>
        <Figura id="compratori-barre" titolo="Le quindici società che hanno affidato di più" unita={`valore aggiudicato 2019-2025, euro; ${integer(totali.societa)} società hanno almeno un contratto, su ${integer(totali.perimetro)} a controllo pubblico non quotate`}>
          <Legenda voci={VOCI} />
          <Barre righe={s.societa.map((r) => ({ key: r.cf, nome: <SocietaLink cf={r.cf}>{r.nome}</SocietaLink>, meta: `${integer(r.n)} contratti`, valore: compactEuro(r.eur), parti: partiCategorie(r.categorie) }))} />
        </Figura>
      </section>

      <section className={styles.section} id="fornitori" aria-labelledby="fornitori-title">
        <p className="eyebrow">03 · Chi vende</p>
        <h2 id="fornitori-title">Un mercato frammentato: i primi dieci fornitori hanno il {percent(quota(s.primi10Eur), 0)} del valore</h2>
        <div className={styles.duo}>
          <Figura id="fornitori-barre" titolo="I quindici fornitori con più valore" unita="euro aggiudicati 2019-2025; le società di uno stesso gruppo sono contate separatamente">
            <Barre righe={s.fornitori.map((r) => ({ key: r.cf, nome: r.nome, meta: `${r.clienti} clienti`, valore: compactEuro(r.eur), parti: [{ v: r.eur }] }))} />
          </Figura>
          <Figura id="fornitori-tipi" titolo="A chi vanno i contratti" unita="numero di contratti per tipo di fornitore">
            <Barre righe={Object.entries(s.tipiFornitore).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => ({ key: k, nome: TIPI[k], meta: euro(v.eur), valore: integer(v.n), parti: [{ v: v.n }] }))} />
            <p className={styles.note}>I nomi dei professionisti singoli non sono pubblicati qui. Restano nella fonte ANAC, contratto per contratto.</p>
          </Figura>
        </div>
        <h3>Gli affidamenti che si ripetono</h3>
        <p>
          In {ripetuti.n} casi una società ha dato allo stesso fornitore almeno {ripetuti.minimo} affidamenti diretti, ognuno sotto i 140 mila euro, che insieme
          superano la soglia: {compactEuro(ripetuti.eur)} in due anni. In {ripetuti.soloLegali} casi si tratta solo di servizi legali, dove più incarichi per cause diverse sono normali.
        </p>
        <Ripetuti />
        <details className={styles.details}>
          <summary>Tutti i {ripetuti.n} casi con i codici dei contratti</summary>
          <div className="table-scroll" role="region" aria-label="Affidamenti ripetuti" tabIndex={0}>
            <table className={`${styles.table} ${styles.wide}`}>
              <thead><tr><th scope="col">Società</th><th scope="col">Fornitore</th><th scope="col" className={styles.num}>Contratti</th><th scope="col" className={styles.num}>Somma</th><th scope="col">CIG</th></tr></thead>
              <tbody>{ripetuti.coppie.map((c) => (
                <tr key={`${c.cf}-${c.cfFornitore}`}><th scope="row"><SocietaLink cf={c.cf}>{c.societa}</SocietaLink></th><td>{c.fornitore}</td><td className={styles.num}>{c.contratti.length}</td>
                  <td className={styles.num}>{euro(c.contratti.reduce((a, x) => a + x.eur, 0))}</td>
                  <td>{c.contratti.map((x, i) => <span key={x.cig}>{i ? ", " : ""}<a href={cigUrl(x.cig)} target="_blank" rel="noreferrer">{x.cig}</a></span>)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </details>
        <p className={styles.note}>Alcuni importi sono tetti massimi, non spesa effettiva. Un affidamento ripetuto non è di per sé irregolare.</p>
      </section>

      <section className={styles.section} id="procedure" aria-labelledby="procedure-title">
        <p className="eyebrow">04 · Come si affida</p>
        <h2 id="procedure-title">Le gare sono {integer(s.procedure.gara.n)} su {integer(totali.n)}, ma pesano per il {percent(quota(s.procedure.gara.eur), 0)} del valore</h2>
        <div className={styles.duo}>
          <Figura id="procedure-barre" titolo="Procedura scelta" unita="quota del valore aggiudicato, 2019-2025">
            <Barre max={totali.eur} righe={[...PROCEDURE].sort((a, b) => s.procedure[b[0]].eur - s.procedure[a[0]].eur).map(([k, nome]) => ({ key: k, nome, meta: `${integer(s.procedure[k].n)} contratti`, valore: percent(quota(s.procedure[k].eur)), parti: [{ v: s.procedure[k].eur, titolo: euro(s.procedure[k].eur) }] }))} />
          </Figura>
          <Figura id="anni" titolo="Valore per anno" unita="milioni di euro, contratti sotto e sopra i 40 mila euro">
            <Legenda voci={[{ tono: "dato", label: "40 mila € o più" }, { tono: "contesto", label: "Sotto 40 mila €" }]} />
            <Colonne altezza={220} descrizione={s.anni.map((a) => `${a.anno}: ${mln(a.eur)} milioni`).join("; ")}
              righe={s.anni.map((a) => ({ label: String(a.anno), valore: mln(a.eur), titolo: `${a.anno}: ${integer(a.n)} contratti, di cui ${integer(a.sotto40.n)} sotto 40 mila €`, parti: [{ tono: "contesto", v: a.sotto40.eur }, { tono: "dato", v: grandi(a) }] }))} />
          </Figura>
        </div>
        <p className={styles.note}>
          Il salto del 2024 non è un aumento della spesa: da quell&apos;anno la banca dati raccoglie anche i contratti piccoli. Il confronto regge solo tra 2024 e
          2025: sopra i 40 mila euro si passa da {compactEuro(grandi(a24))} a {compactEuro(grandi(a25))}.
        </p>
      </section>

      <section className={styles.section} id="perdite" aria-labelledby="perdite-title">
        <p className="eyebrow">05 · Le perdite</p>
        <h2 id="perdite-title">{cinque} società hanno chiuso in perdita cinque bilanci su cinque</h2>
        <p>
          Altre {quattro} hanno perso in quattro anni su cinque. Insieme sommano {compactEuro(perdite.perditeLordeEur)} di perdite tra il 2019 e il 2023; tolti i pochi anni in utile restano{" "}
          {compactEuro(-perdite.nettoEur)}. Il triennio 2020-2022 comprende la pandemia e il caro energia.
        </p>
        <div className={styles.duo}>
          <Figura id="perdite-distribuzione" titolo="Quanti anni in perdita su cinque" unita={`numero di società, ${integer(perdite.anniInPerdita.reduce((a, r) => a + r.n, 0))} con tutti i bilanci 2019-2023`}>
            <Colonne altezza={260} descrizione={perdite.anniInPerdita.map((r) => `${r.n} società con ${r.anni} anni in perdita`).join("; ")}
              righe={perdite.anniInPerdita.map((r) => ({ label: r.anni === 0 ? "mai" : r.anni === 1 ? "1 anno" : `${r.anni} anni`, valore: integer(r.n), titolo: `${integer(r.n)} società`, parti: [{ tono: r.anni >= 4 ? "dato" : "contesto", v: r.n }] }))} />
            <p>Le {perdite.n} società in perdita ricorrente hanno affidato {integer(perdite.consulenze.n)} contratti di consulenza per {compactEuro(perdite.consulenze.eur)}.</p>
            <p className={styles.note}>Una perdita non è sempre cattiva gestione: per una grande infrastruttura può essere prevista dal piano finanziario, per un servizio pubblico può dipendere dalle tariffe.</p>
          </Figura>
          <MappaPerdite />
        </div>
        <Perdite />
        <p className={styles.actions}><Link href="/partecipazioni/societa?filtro=perdita" prefetch={false}>Vedi tutte le {perdite.n} società in perdita ricorrente</Link></p>
      </section>

      <section className={styles.section} id="cause" aria-labelledby="cause-title">
        <p className="eyebrow">06 · Crediti e cause</p>
        <h2 id="cause-title">{s.crediti[0].nome} considera a rischio {compactEuro(s.crediti[0].eur)} di crediti</h2>
        <p>Non esiste un archivio pubblico delle cause delle società. Lo abbiamo ricavato leggendo i bilanci di quindici aziende di acqua, rifiuti e trasporti: qui ci sono quelle che pubblicano il dato.</p>
        <div className={styles.duo}>
          <Figura id="crediti" titolo="Crediti che la società teme di non incassare" unita="fondo svalutazione crediti, ultimo bilancio letto">
            <Barre righe={s.crediti.map((r) => ({ key: r.cf, nome: <SocietaLink cf={r.cf}>{r.nome}</SocietaLink>, meta: String(r.anno), valore: euro(r.eur), parti: [{ v: r.eur, titolo: r.nota }] }))} />
          </Figura>
          <Figura id="contenzioso" titolo="Soldi messi da parte per le cause" unita="somma dei fondi per contenzioso, vertenze e cause di lavoro">
            <Barre righe={contenzioso.map((r) => ({ key: r.cf, nome: <SocietaLink cf={r.cf}>{r.nome}</SocietaLink>, meta: String(r.anno), valore: euro(r.eur), parti: [{ v: r.eur, titolo: r.voci.join("; ") }] }))} />
          </Figura>
        </div>
        <p className={styles.note}>
          Gli anni dei bilanci sono diversi, quindi l&apos;ordine è indicativo. Il fondo di ATAC riguarda i crediti verso Roma Capitale. Le società con bilancio consolidato
          comprendono le controllate. Un fondo è una stima prudente, non una perdita già avvenuta.
        </p>
      </section>

      <section className={styles.section} id="corte" aria-labelledby="corte-title">
        <p className="eyebrow">07 · Corte dei conti</p>
        <h2 id="corte-title">Che cosa ha scritto la Corte dei conti</h2>
        <p>Sette delibere delle Sezioni di controllo che parlano di quattro società. Le frasi sono citate dal testo e il destinatario è l&apos;ente socio.</p>
        <ul className={styles.cards}>
          {s.corteConti.map((d) => (
            <li key={`${d.delibera}-${d.sezione}`}>
              <h3>{d.cf ? <SocietaLink cf={d.cf}>{d.societa}</SocietaLink> : d.societa}</h3>
              <span className={styles.meta}>{d.ente} · {shortDate(d.deposito)}</span>
              <blockquote>«{d.citazione}»</blockquote>
              <a className="link-external" href={d.permalink} target="_blank" rel="noreferrer">Delibera {d.delibera}</a>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.section} id="metodo" aria-labelledby="metodo-title">
        <p className="eyebrow">08 · Fonti e metodo</p>
        <h2 id="metodo-title">Che cosa contano questi numeri</h2>
        <div className={styles.prose}>
          <ul>
            <li><strong>Consulenze.</strong> Contratti ANAC 2019-2025 delle {integer(totali.perimetro)} società a controllo pubblico dichiarato al MEF, escluse le quotate. La categoria viene dal codice europeo dei servizi (CPV). È il valore aggiudicato, non il pagato.</li>
            <li><strong>Esclusioni.</strong> Restano fuori i contratti senza aggiudicazione pubblicata, gli accordi quadro, gli importi mancanti o palesemente errati e i servizi diversi da una consulenza, come lavoro temporaneo, call center o conciliazioni. Restano dentro circa 200 righe identiche tranne che per il codice, meno dell&apos;1% del valore: possono essere lotti veri.</li>
            <li><strong>Perdite.</strong> Revisione periodica delle partecipazioni del MEF. La distribuzione degli anni in perdita coincide con la Tabella III.7 del Rapporto MEF. Comprende società con quota pubblica anche di minoranza.</li>
            <li><strong>Bilanci e cause.</strong> Letti su quindici bilanci pubblicati: non sono un campione rappresentativo.</li>
          </ul>
          <h3>Fonti</h3>
          <ul>
            <li><a className="link-external" href="https://dati.anticorruzione.it/opendata" target="_blank" rel="noreferrer">ANAC, Banca dati nazionale dei contratti pubblici</a></li>
            <li><a className="link-external" href="https://www.de.mef.gov.it/it/attivita_istituzionali/partecipazioni_pubbliche/open_data_partecipazioni/index.html" target="_blank" rel="noreferrer">MEF, dati aperti sulle partecipazioni pubbliche 2019-2023</a></li>
            <li><a className="link-external" href="https://banchedati.corteconti.it/" target="_blank" rel="noreferrer">Corte dei conti, banca dati del controllo</a></li>
            {s.bilanci.map((b) => <li key={b.url}><a className="link-external" href={b.url} target="_blank" rel="noreferrer">{b.nome}: {b.titolo.slice(0, 13).toLowerCase()}</a></li>)}
          </ul>
        </div>
      </section>

      <StudyNewsletterCta />
    </main>
  );
}
