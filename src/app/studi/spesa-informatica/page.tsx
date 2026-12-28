import Link from "next/link";

import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { displayCompanyName, displayEntityName } from "@/lib/entity-display-name";
import { publicPageMetadata } from "@/lib/page-metadata";
import { PUBLIC_SITE_URL } from "@/lib/site";
import { cigUrl, SETTORI, somma, type RigaEnte } from "@/lib/spesa-informatica";
import { loadSpesaInformatica } from "@/lib/spesa-informatica-store";

import base from "../manovra-2027-2029/studio.module.css";
import { EntiSubappalti } from "./enti-subappalti";
import styles from "./spesa-informatica.module.css";

// Static page: the snapshot is read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

const PATH = "/studi/spesa-informatica";
const title = "Quanto spende la PA in informatica, da chi compra e quanto subappalta";
const description =
  "Pagamenti 2019-2026 di Regioni, sanità, Comuni e università per software, licenze, computer e consulenza. Come comprano, quali imprese vincono di più e quanti contratti pubblici hanno un subappalto.";

export const metadata = publicPageMetadata({
  path: PATH,
  image: "/og/spesa-informatica.jpg",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

const N0 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const N1 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const N2 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = (n: number) => N0.format(n);
const mld = (euro: number) => `${N1.format(euro / 1e9)} miliardi`;
const mln = (euro: number) => N1.format(euro / 1e6);
const milioni = (euro: number) => `${int(Math.round(euro / 1e6))} milioni`;
const pct = (part: number, total: number) => `${N1.format((100 * part) / total)}%`;
const crescita = (da: number, a: number) => `+${int(Math.round((100 * (a - da)) / da))}%`;
const date = (iso: string) => iso.split("-").reverse().join("/");

const DESCRIZIONI: Readonly<Record<string, string>> = {
  software: "Programmi su misura, aggiornamenti e correzioni",
  gestione: "Compresi server, postazioni di lavoro e archivi digitali",
  licenze: "Diritto d'uso e acquisto di software già pronto",
  apparati: "Anche stampanti, periferiche e noleggi",
  consulenza: "Incarichi a professionisti e società",
  reti: "Connettività e manutenzione della rete",
  altro: "Servizi registrati dagli enti in voci generiche",
};

function Anni({ anni, valori, max, nome, parziale, formato }: Readonly<{ anni: readonly number[]; valori: readonly number[]; max: number; nome: string; parziale?: number; formato: (n: number) => string }>) {
  return (
    <div className={styles.anni} style={{ gridTemplateColumns: `repeat(${anni.length}, minmax(0, 1fr))` }} role="img" aria-label={`${nome}: ${anni.map((y, i) => `${y} ${formato(valori[i])}`).join(", ")}`}>
      {anni.map((anno, i) => (
        <div key={anno} aria-hidden="true" title={`${anno}: ${formato(valori[i])}`} data-parziale={anno === parziale || undefined}>
          <span><small>{formato(valori[i])}</small><b style={{ height: `${(100 * valori[i]) / max}%` }} /></span>
          <em>{anno}</em>
        </div>
      ))}
    </div>
  );
}

function Quota({ part, total, max = 1 }: Readonly<{ part: number; total: number; max?: number }>) {
  return <span className={styles.quota}><b>{pct(part, total)}</b><i aria-hidden="true"><s style={{ width: `${Math.min(100, (100 * part) / total / max)}%` }} /></i></span>;
}

function TabellaEnti({ righe, titolo, i19, i25 }: Readonly<{ righe: readonly RigaEnte[]; titolo: string; i19: number; i25: number }>) {
  const max = Math.max(...righe.map((r) => r.euro[i25]));
  return (
    <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label={titolo} tabIndex={0}>
      <table className={`${base.table} ${styles.tabella}`}>
        <caption>{titolo}</caption>
        <thead><tr><th scope="col">Ente</th><th scope="col" className={base.num}>2019</th><th scope="col">2025</th><th scope="col" className={base.num}>Su 100 euro pagati nel 2025</th></tr></thead>
        <tbody>
          {righe.map((r) => (
            <tr key={r.nome}>
              <th scope="row">{nomeEnte(r.nome)}</th>
              <td className={base.num} data-label="2019">{r.euro[i19] ? mln(r.euro[i19]) : "nessun dato"}</td>
              <td data-label="2025"><span className={styles.quota}><b>{mln(r.euro[i25])}</b><i aria-hidden="true"><s style={{ width: `${(100 * r.euro[i25]) / max}%` }} /></i></span></td>
              <td className={base.num} data-label="Su 100 euro pagati">{N2.format((100 * r.euro[i25]) / r.pagamenti[i25])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Two registry names that the general rules cannot shorten.
const NOMI: readonly (readonly [RegExp, string])[] = [
  [/^SOCIETA' REGIONALE PER LA SANITA' S\.P\.A\. - SO\.RE\.SA.*$/u, "So.Re.Sa., pagamenti per la sanità campana"],
  [/^SOCIETA' REGIONALE PER LA SANITA' S\.P\.A\.$/u, "So.Re.Sa., spese proprie"],
];
const sigle = (nome: string) => nome.replace(/ - Societ[aà] per Azioni$/u, " SpA").replace(/ - Società a Responsabilità Limitata Semplificata$/u, " Srls")
  .replace(/\bS\.p\.a\.?|\bSpa\b/giu, "SpA").replace(/\bS\.r\.l\.?(?!\w)|\bSrl\b/giu, "Srl");
// ANAC drops accents and apostrophes from many names.
const accenti = (nome: string) => nome
  .replace(/\b(Citt|Universit|Unit|Mobilit|Societ)a\b/gu, "$1à").replace(/\bCantu\b/u, "Cantù").replace(/\bForli\b/u, "Forlì").replace(/ -Cesena/u, "-Cesena")
  .replace(/\bL['’ ](?=\p{Lu})/gu, "l'").replace(/\b[Dd]ell (?=\p{Lu})/gu, "dell'").replace(/^l'/u, "L'")
  .replace("Ca Foscari", "Ca' Foscari").replace("Militare-Min Difesa", "Militare, Ministero della Difesa").replace("1? Reparto", "1° Reparto").replace("Militareper", "Militare per")
  .replace("Perl Assicurazione", "per l'Assicurazione").replace("OTTOBRE2018", "Ottobre 2018").replace(/Provinciale Cz$/u, "Provinciale di Catanzaro").replace(/à per Azioni Esercizi Aeroportuali S\.E\.A\./u, "à Esercizi Aeroportuali SEA").replace(/^Società per Azioni Autostrada/u, "Autostrada").replace("Mm SpA", "MM SpA").replace("Vi.abilita' SpA", "Vi.abilità SpA").replace("Inter.ale", "Interregionale").replace(/ -$/u, "")
  // The only one registered without its place: ANAC tax code 80000970774 is Matera.
  .replace(/^Amministrazione Provinciale$/u, "Provincia di Matera").replace("Cap Holding", "CAP Holding");
const nomeEnte = (nome: string) => NOMI.find(([re]) => re.test(nome))?.[1]
  ?? accenti(sigle(displayEntityName(nome.replace(/,SIGLA .*$|,? IN (?:FORMA ABBREVIATA|ALTERNATIVA|SIGLA) .*$/u, ""))));
const nomeImpresa = (nome: string) => sigle(displayCompanyName(nome.replace(/ - THE ITALIAN.*$| O,IN FORMA.*$| SOCIETA' BENEFIT.*$| SISTEMI APPLICAZIONI.*$/u, "").replace(/ - INGEGNERIA INFORMATICA -/u, " Ingegneria Informatica").replace(/ - (?=S\.R\.L)/u, " ")))
  .replace("ENGINEERING", "Engineering").replace(/\b(Tim|Gpi|Ibm|Kpmg|Ntt|Sap|R1)\b/gu, (m) => m.toUpperCase());

export default function SpesaInformaticaPage() {
  const data = loadSpesaInformatica();
  const { pagamenti: p, contratti: c, imprese, importi, subappalti: s } = data;
  const i19 = p.anni.indexOf(2019), i25 = p.anni.indexOf(2025), i26 = p.anni.indexOf(2026);
  const ultimo = c.anni.length - 1;
  const maxCategoria = Math.max(...p.categorie.map((k) => k.euro[i25]));
  const categorie = [...p.categorie].sort((a, b) => b.euro[i25] - a.euro[i25]);
  const gruppi = [...p.gruppi].sort((a, b) => b.euro[i25] - a.euro[i25]);
  const canale = (id: string) => c.canali.find((x) => x.id === id)!;
  const euro1923 = somma(c.canali.map((x) => x.euro2019_2023));
  const contratti1923 = (id: string) => somma(canale(id).contratti.slice(0, 5));
  const tot1923 = somma(c.totale.slice(0, 5));
  const iva = importi.partitaIva, tetto = importi.tettoCopiato;
  const tetto2425 = somma(tetto.euro.slice(-2)), tettoN = somma(tetto.contratti.slice(-2));
  const nominati = iva.elenco.filter((r) => r.impresa !== null);
  const scelti = ["B41E3CAF0B", "B28410BF32", "B59FE95BB5", "B7A484F39D", "B90091B7D9", "B79E29C6D9", "B683A6EB40", "B737822CB8"].map((cig) => nominati.find((r) => r.cig === cig)!);
  const notebook = tetto.esempi.find((r) => r.cig === "B267467D3C")!;
  const lavori = s.perAnno.filter((r) => r.natura === "LAVORI");
  const nel = (natura: string) => {
    const r = s.perAnno.filter((x) => x.natura === natura && x.anno <= s.periodo[1]);
    return { contratti: somma(r.map((x) => x.contratti)), con: somma(r.map((x) => x.conSubappalto)) };
  };
  const nature = { lavori: nel("LAVORI"), servizi: nel("SERVIZI"), forniture: nel("FORNITURE") };
  const lavoriDi = (anno: number) => lavori.find((r) => r.anno === anno)!;
  const settori = s.settori.filter((r) => r.cpv in SETTORI).sort((a, b) => b.conSubappalto / b.contratti - a.conSubappalto / a.contratti);
  const ordineFasce = ["40-150 mila", "150 mila-1 milione", "1-5 milioni", "oltre 5 milioni"];
  const fasce = ordineFasce.map((voce) => ({ voce, lavori: s.fasceLavori.find((r) => r.voce === voce)!, it: s.fasceInformatica.find((r) => r.voce === voce)! }));
  const maxImpresa = imprese.elenco[0].contratti;
  const zero = s.enti.filter((r) => r.conSubappalto === 0);

  return (
    <main className={`shell ${base.report}`}>
      <nav className={base.breadcrumb} aria-label="Percorso"><Link href="/studi">Studi</Link> <span aria-hidden="true">/</span> <span>Spesa informatica</span></nav>
      <header className={base.hero}>
        <p className={base.eyebrow}>Informatica pubblica e subappalti, 2019-2025</p>
        <h1 className={styles.titolo}>Regioni, sanità, Comuni e università spendono in informatica il doppio del 2019</h1>
        <p className={base.dek}>
          Nel 2025 hanno pagato {mld(p.totale[i25])} di euro per programmi, computer, reti e consulenza. Nel 2019 erano {mld(p.totale[i19])}. Lo studio mostra per che cosa li spendono, come comprano, quali imprese ottengono più contratti e quanto si ricorre al subappalto.
        </p>
        <dl className={base.stats}>
          <div><dt>Pagati nel 2025</dt><dd>{mld(p.totale[i25])}</dd><span>{crescita(p.totale[i19], p.totale[i25])} sul 2019, senza togliere l&apos;inflazione</span></div>
          <div><dt>Su 100 euro pagati</dt><dd>{N2.format((100 * p.totale[i25]) / p.pagamentiTotali[i25])} euro</dd><span>vanno in informatica. Nel 2019 erano {N2.format((100 * p.totale[i19]) / p.pagamentiTotali[i19])}</span></div>
          <div><dt>Affidamenti diretti</dt><dd>{pct(canale("diretto").contratti[ultimo], c.totale[ultimo])}</dd><span>dei contratti informatici del 2025. Nel 2019 erano il {pct(canale("diretto").contratti[0], c.totale[0])}</span></div>
          <div><dt>Lavori con un subappalto</dt><dd>{pct(nature.lavori.con, nature.lavori.contratti)}</dd><span>dei contratti per lavori {s.periodo[0]}-{s.periodo[1]}. Nei servizi l&apos;{pct(nature.servizi.con, nature.servizi.contratti)}</span></div>
        </dl>
      </header>

      <section id="spesa" className={base.section} aria-labelledby="spesa-title">
        <h2 className={styles.titoletto} id="spesa-title">Quanto si paga ogni anno</h2>
        <figure className={styles.figura}>
          <figcaption>Pagamenti per l&apos;informatica, miliardi di euro. Il 2026 è fermo al 19 dicembre</figcaption>
          <Anni anni={p.anni} valori={p.totale} max={Math.max(...p.totale)} nome="Pagamenti in miliardi di euro" parziale={2026} formato={(n) => N1.format(n / 1e9)} />
        </figure>
        <div className={base.prose}>
          <p>
            Al 19 dicembre il 2026 ha già superato il 2025, con {mld(p.totale[i26])}. Una parte dell&apos;aumento viene da enti che prima non comunicavano i pagamenti. Contando soltanto i {int(p.sempre.enti)} enti presenti in tutti gli anni dal 2019 al 2025, l&apos;aumento è del {int(Math.round((100 * (p.sempre.euro[i25] - p.sempre.euro[i19])) / p.sempre.euro[i19]))}%.
          </p>
          <p>
            Sono pagamenti effettivi, usciti dalle casse degli enti. <strong>Mancano i Ministeri, INPS, INAIL e agenzie fiscali</strong>, che non pubblicano questi codici in SIOPE: la spesa di tutta la PA è quindi più alta.
          </p>
        </div>
        <h3>Per che cosa</h3>
        <ul className={styles.legenda} aria-hidden="true"><li><i data-anno="2019" />2019</li><li><i data-anno="2025" />2025</li></ul>
        <ul className={styles.categorie}>
          {categorie.map((k) => (
            <li key={k.id} data-categoria={k.id}>
              <div><h4>{k.nome}</h4><p>{DESCRIZIONI[k.id]}</p></div>
              <div className={styles.coppia}>
                <p><span className={styles.nascosto}>2019: </span><i aria-hidden="true"><b data-anno="2019" style={{ width: `${(100 * k.euro[i19]) / maxCategoria}%` }} /></i><em>{milioni(k.euro[i19])}</em></p>
                <p><span className={styles.nascosto}>2025: </span><i aria-hidden="true"><b data-anno="2025" style={{ width: `${(100 * k.euro[i25]) / maxCategoria}%` }} /></i><strong>{milioni(k.euro[i25])}</strong></p>
              </div>
              <span className={styles.variazione}>{crescita(k.euro[i19], k.euro[i25])}</span>
            </li>
          ))}
        </ul>
        <p className={base.note}>
          <strong>Il cloud non ha una voce propria:</strong> gli enti lo registrano tra le licenze, la gestione dei sistemi o gli altri servizi. Con questi dati non si può dire quanto costa.
          Per il 2023 mancano i pagamenti di {int(p.assenti2023.enti)} enti, quasi tutti sardi, tra cui Regione, Comune di Cagliari e aziende sanitarie. L&apos;anno prima avevano pagato {milioni(p.assenti2023.euro2022)} di euro per l&apos;informatica.
        </p>
      </section>

      <section id="enti" className={base.section} aria-labelledby="enti-title">
        <h2 className={styles.titoletto} id="enti-title">Chi spende di più</h2>
        <ul className={base.bars} data-gruppi>
          {gruppi.map((g) => (
            <li key={g.id}><span className={base.barLabel}>{g.nome}</span><strong>{milioni(g.euro[i25])}</strong><i aria-hidden="true"><b style={{ width: `${(100 * g.euro[i25]) / gruppi[0].euro[i25]}%` }} /></i><small>{g.id === "altri" ? "nel 2025. Nel 2019 quasi nessuno di questi enti comunicava i pagamenti" : `nel 2025, ${crescita(g.euro[i19], g.euro[i25])} sul 2019`}</small></li>
          ))}
        </ul>
        <div className={styles.due}>
          <TabellaEnti titolo="I primi 15 enti, milioni di euro" righe={p.maggiori.slice(0, 15)} i19={i19} i25={i25} />
          <TabellaEnti titolo="I primi 15 Comuni, milioni di euro" righe={p.comuni.slice(0, 15)} i19={i19} i25={i25} />
        </div>
        <p className={base.note}>
          Le «gestioni sanitarie» sono i conti con cui le Regioni pagano la sanità. Alcuni enti comprano tramite una propria società informatica: la tabella riporta quanto l&apos;ente paga alla società, senza i pagamenti di questa ai suoi fornitori.
        </p>
      </section>

      <section id="acquisti" className={base.section} aria-labelledby="acquisti-title">
        <h2 className={styles.titoletto} id="acquisti-title">Nel 2025 più di metà dei contratti è un affidamento diretto</h2>
        <div className={base.prose}>
          <p>
            Tra il 2019 e il 2025 ANAC registra {int(somma(c.totale))} contratti informatici da almeno 40.000 euro. Qui ci sono anche Ministeri, INPS e società pubbliche. Nel 2019 gli affidamenti diretti erano il {pct(canale("diretto").contratti[0], c.totale[0])}, nel 2025 il {pct(canale("diretto").contratti[ultimo], c.totale[ultimo])}. Dal 2020 la legge ha alzato più volte la soglia sotto cui si può comprare senza gara.
          </p>
        </div>
        <figure className={styles.figura}>
          <figcaption>Contratti informatici per modo di acquisto, su 100 di ogni anno</figcaption>
          <ul className={styles.legenda} aria-hidden="true">{c.canali.map((k) => <li key={k.id}><i data-canale={k.id} />{k.nome}</li>)}</ul>
          <ol className={styles.pile}>
            {c.anni.map((anno, i) => (
              <li key={anno}>
                <span>{anno}</span>
                <div role="img" aria-label={`${anno}: ${c.canali.map((k) => `${k.nome} ${pct(k.contratti[i], c.totale[i])}`).join(", ")}`}>
                  {c.canali.map((k) => {
                    const quota = (100 * k.contratti[i]) / c.totale[i];
                    return <b key={k.id} data-canale={k.id} style={{ width: `${quota}%` }} title={`${k.nome}: ${int(k.contratti[i])} contratti, ${N1.format(quota)}%`}>{quota >= 5.5 ? Math.round(quota) : ""}</b>;
                  })}
                </div>
                <small>{int(c.totale[i])}</small>
              </li>
            ))}
          </ol>
        </figure>
        <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label="Contratti e valore per modo di acquisto" tabIndex={0}>
          <table className={`${base.table} ${styles.tabella}`}>
            <caption>Gli affidamenti diretti sono molti ma di importo basso. Contratti e valore, 2019-2023</caption>
            <thead><tr><th scope="col">Come si compra</th><th scope="col">Contratti</th><th scope="col">Valore</th></tr></thead>
            <tbody>
              {c.canali.map((k) => (
                <tr key={k.id}><th scope="row">{k.nome}</th><td data-label="Contratti"><Quota part={contratti1923(k.id)} total={tot1923} /></td><td data-label="Valore"><Quota part={k.euro2019_2023} total={euro1923} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={base.note}>
          Gli accordi quadro e le convenzioni sono contati quando un ente li usa per comprare: il tetto dell&apos;accordo resta fuori. Il valore è quello registrato all&apos;affidamento, che può differire da quanto poi viene pagato. Si ferma al 2023 perché dal 2024 i dati ANAC contengono <a href="#importi">importi errati</a>.
        </p>
        <h3>PNRR, cloud e raggruppamenti</h3>
        <dl className={styles.fatti}>
          <div><dt>PNRR</dt><dd>{pct(c.pnrr[4] ?? 0, c.totale[4])}</dd><span>dei contratti informatici del 2023 era finanziato dal PNRR o dal suo fondo complementare. Nel 2025 lo era il {pct(c.pnrr[ultimo] ?? 0, c.totale[ultimo])}</span></div>
          <div><dt>Cloud</dt><dd>almeno {int(c.cloud[ultimo])}</dd><span>contratti del 2025 citano il cloud nell&apos;oggetto, l&apos;{pct(c.cloud[ultimo], c.totale[ultimo])} del totale. Nel 2019 erano {int(c.cloud[0])}</span></div>
          <div><dt>Polo Strategico Nazionale</dt><dd>{int(somma(c.poloStrategico.contratti))}</dd><span>contratti di {int(c.poloStrategico.enti)} enti per portare i dati pubblici nel cloud nazionale, dal 2022 al 2025</span></div>
          <div><dt>Imprese insieme</dt><dd>{pct(somma(c.raggruppamenti), somma(c.conVincitore))}</dd><span>dei contratti con vincitore noto va a un gruppo di due o più imprese</span></div>
        </dl>
      </section>

      <section id="imprese" className={base.section} aria-labelledby="imprese-title">
        <h2 className={styles.titoletto} id="imprese-title">Le prime dieci imprese hanno più di un contratto su cinque</h2>
        <div className={base.prose}>
          <p>
            ANAC indica il vincitore per {int(imprese.quotaPrime10.su)} contratti informatici: se li dividono {int(imprese.totale)} imprese. Le prime dieci sono presenti in {int(imprese.quotaPrime10.contratti)}, il {pct(imprese.quotaPrime10.contratti, imprese.quotaPrime10.su)}.
          </p>
        </div>
        <ol className={`${base.bars} ${styles.imprese}`} data-imprese>
          {imprese.elenco.slice(0, 20).map((r) => (
            <li key={r.nome}><span className={base.barLabel}>{nomeImpresa(r.nome)}</span><strong>{int(r.contratti)}</strong><i aria-hidden="true"><b style={{ width: `${(100 * r.contratti) / maxImpresa}%` }} /></i><small>{int(r.enti)} enti clienti</small></li>
          ))}
        </ol>
        <p className={base.note}>
          Contratti dal 2019 al 2025, da soli o in gruppo con altre imprese. Il numero di contratti non indica quanto un&apos;impresa incassa: quando partecipa insieme ad altre, ANAC non riporta la parte di ciascuna. Le società di uno stesso gruppo sono contate separatamente.
        </p>
      </section>

      <section id="importi" className={base.section} aria-labelledby="importi-title">
        <h2 className={styles.titoletto} id="importi-title">{iva.contratti} contratti hanno la partita IVA al posto del prezzo</h2>
        <div className={base.prose}>
          <p>
            In {iva.contratti} affidamenti diretti del 2024 e 2025, in vari settori e non solo nell&apos;informatica, l&apos;importo registrato da ANAC è identico alla partita IVA del fornitore. Sommati fanno <strong>{mld(iva.euro)} di euro</strong> che nessuno ha speso.
          </p>
        </div>
        <ul className={styles.errori} data-errori>
          {scelti.map((r) => (
            <li key={r.cig}>
              <p>{nomeEnte(r.ente)}</p>
              <strong>{int(r.euro ?? 0)} €</strong>
              <p>Partita IVA {r.partitaIva}, {nomeImpresa(r.impresa ?? "")}</p>
              <a href={cigUrl(r.cig)} target="_blank" rel="noreferrer">Contratto {r.cig} su ANAC</a>
            </li>
          ))}
        </ul>
        <details className={styles.altri}>
          <summary>Tutti i {iva.contratti} contratti</summary>
          <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label="Contratti con la partita IVA al posto del prezzo" tabIndex={0}>
            <table className={base.table}>
              <thead><tr><th scope="col">Ente</th><th scope="col">Fornitore</th><th scope="col" className={base.num}>Importo registrato</th><th scope="col">Contratto</th></tr></thead>
              <tbody>{iva.elenco.map((r) => <tr key={r.cig}><th scope="row">{nomeEnte(r.ente)} <small>{r.anno}</small></th><td>{r.impresa ? nomeImpresa(r.impresa) : "ditta individuale, non la nominiamo"}</td><td className={base.num}>{r.euro ? `${int(r.euro)} €` : "non mostrato"}</td><td>{r.impresa ? <a href={cigUrl(r.cig)} target="_blank" rel="noreferrer">{r.cig}</a> : "non mostrato"}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
        <h3>55 computer portatili registrati per {milioni(notebook.euro)} di euro</h3>
        <div className={base.prose}>
          <p>
            Quando un ente compra tramite un accordo quadro, a volte viene registrato il valore dell&apos;intero accordo invece di quello dell&apos;ordine. È il caso della {nomeEnte(notebook.ente)} per <a href={cigUrl(notebook.cig)} target="_blank" rel="noreferrer">55 notebook della Polizia Stradale</a>. I contratti informatici del 2024 e del 2025 con questo errore sono almeno {int(tettoN)}, per un totale registrato di {mld(tetto2425)} di euro: più di {Math.floor(tetto2425 / p.totale[i25])} volte quello che Regioni, sanità, Comuni e università hanno pagato in tutto il 2025.
          </p>
          <p>Prima del 2024, quando ANAC usava un&apos;altra piattaforma, i casi erano pochi ogni anno. Per questo la spesa di questa pagina è calcolata sui pagamenti, senza sommare gli importi ANAC degli ultimi due anni.</p>
        </div>
      </section>

      <section id="subappalti" className={base.section} aria-labelledby="subappalti-title">
        <h2 className={styles.titoletto} id="subappalti-title">Il subappalto è frequente nei lavori, raro in servizi e forniture</h2>
        <div className={base.prose}>
          <p>
            Tra il {s.periodo[0]} e il {s.periodo[1]} il {pct(nature.lavori.con, nature.lavori.contratti)} dei contratti per lavori ha almeno un subappalto autorizzato. Nei servizi è l&apos;{pct(nature.servizi.con, nature.servizi.contratti)}, nelle forniture è lo {pct(nature.forniture.con, nature.forniture.contratti)}. Nell&apos;informatica è l&apos;{pct(s.informatica.conSubappalto, s.informatica.contratti)}: {int(s.informatica.conSubappalto)} contratti su {int(s.informatica.contratti)}.
          </p>
        </div>
        <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label="Contratti con un subappalto per valore" tabIndex={0}>
          <table className={`${base.table} ${styles.tabella}`}>
            <caption>Più il contratto è grande, più si subappalta. Quota con almeno un subappalto, {s.periodo[0]}-{s.periodo[1]}</caption>
            <thead><tr><th scope="col">Valore del contratto in euro</th><th scope="col">Lavori</th><th scope="col">Informatica</th></tr></thead>
            <tbody>{fasce.map((f) => <tr key={f.voce}><th scope="row">{f.voce}</th><td data-label="Lavori"><Quota part={f.lavori.conSubappalto} total={f.lavori.contratti} max={0.35} /></td><td data-label="Informatica"><Quota part={f.it.conSubappalto} total={f.it.contratti} max={0.35} /></td></tr>)}</tbody>
          </table>
        </div>
        <h3>Settore per settore</h3>
        <ul className={`${base.bars} ${styles.settori}`} data-settori>
          {settori.map((r) => (
            <li key={r.cpv}><span className={base.barLabel}>{SETTORI[r.cpv]}</span><strong>{pct(r.conSubappalto, r.contratti)}</strong><i aria-hidden="true"><b style={{ width: `${(100 * r.conSubappalto) / r.contratti / (settori[0].conSubappalto / settori[0].contratti)}%` }} /></i><small>{int(r.conSubappalto)} su {int(r.contratti)} contratti</small></li>
          ))}
        </ul>
        <h3>Dal 2024 i subappalti quasi spariscono dai dati</h3>
        <figure className={styles.figura}>
          <figcaption>Contratti per lavori con almeno un subappalto, su 100, per anno di pubblicazione</figcaption>
          <Anni anni={lavori.map((r) => r.anno)} valori={lavori.map((r) => (100 * r.conSubappalto) / r.contratti)} max={20} nome="Lavori con subappalto, percentuale" formato={(n) => N1.format(n)} />
        </figure>
        <div className={base.prose}>
          <p>
            Dal {pct(lavoriDi(2023).conSubappalto, lavoriDi(2023).contratti)} del 2023 si passa al {pct(lavoriDi(2024).conSubappalto, lavoriDi(2024).contratti)} del 2024. Il calo coincide con il passaggio alla nuova piattaforma ANAC, da gennaio 2024. I contratti recenti hanno anche avuto meno tempo per arrivare a un subappalto. Per questo i confronti di questa pagina si fermano al 2023.
          </p>
        </div>
        <h3>Ente per ente</h3>
        <div className={base.prose}>
          <p>
            Sono {int(s.enti.length)} gli enti e le società pubbliche con almeno {s.minimoEnte} contratti per lavori tra il {s.periodo[0]} e il {s.periodo[1]}. Per {zero.length} di loro non risulta alcun subappalto: con così tanti lavori è possibile che non siano stati comunicati ad ANAC.
          </p>
        </div>
        <EntiSubappalti righe={s.enti.map((r) => [nomeEnte(r.ente), r.contratti, r.conSubappalto] as const)} />
        <p className={base.note}>
          Sono i subappalti autorizzati e comunicati ad ANAC. I dati aperti non dicono quanto valgono, quindi la quota è sul numero di contratti. Le imprese che perdono una gara e poi lavorano in subappalto per chi l&apos;ha vinta sono nella pagina <Link href="/appalti/concorrenza">Concorrenza negli appalti</Link>.
        </p>
      </section>

      <section id="metodo" className={base.section} aria-labelledby="metodo-title">
        <h2 className={styles.titoletto} id="metodo-title">Come sono fatti i conti</h2>
        <div className={base.prose}>
          <ul>
            <li>I pagamenti vengono da SIOPE, con i codici che riguardano solo l&apos;informatica. Restano fuori quelli misti: telefonia della sanità, cancelleria e supporti informatici, «altre licenze».</li>
            <li>I contratti vengono dai dati aperti ANAC, da 40.000 euro in su. Prima del 2024 gran parte dei contratti più piccoli non è nei dati, quindi il confronto tra anni sarebbe falsato.</li>
            <li>Un contratto è considerato informatico in base al codice CPV, la classificazione europea degli acquisti pubblici. Toner e cartucce sono esclusi.</li>
            <li>Ogni contratto è contato una volta, nell&apos;anno di pubblicazione. Gare annullate o deserte e contratti cancellati sono esclusi.</li>
            <li>Un importo è considerato errato quando arriva almeno al 99% del valore dell&apos;accordo quadro, oppure quando la stessa cifra si ripete in più contratti fino a superare il valore dell&apos;accordo. I casi reali possono essere di più.</li>
            <li>Maggioli, Engineering, Vodafone, IBM e Oracle compaiono in ANAC sia con il codice fiscale sia con la partita IVA: i loro contratti sono stati sommati.</li>
            <li>Persone fisiche e ditte individuali sono contate, ma non nominate.</li>
          </ul>
        </div>
        <h3>Fonti</h3>
        <ul className={base.sources}>{data.fonti.map((f) => <li key={f.id}><a href={f.url} target="_blank" rel="noreferrer">{f.nome}</a>, {f.ente}. {f.periodo}. Dati scaricati il {date(f.scaricata)}</li>)}</ul>
        <p className={base.links}>
          <Link href="/appalti/licenze-software">Licenze software: Microsoft, Oracle e gli altri</Link>
          <Link href="/appalti/senza-gara">Appalti senza gara: dove sono e chi li affida</Link>
        </p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
