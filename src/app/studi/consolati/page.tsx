import dossier from "@/components/dossier/dossier.module.css";
import { importo, numero, pct, uno } from "@/components/dossier/formato";
import { Collegamenti, Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { PROGRAMMI_RETE, riassunto } from "@/lib/consolati-contract";
import { loadConsolati } from "@/lib/consolati-store";
import { publicPageMetadata } from "@/lib/page-metadata";
import { PUBLIC_SITE_URL } from "@/lib/site";

import inglese from "../../../../public/i18n/en/studi--consolati.json";
import styles from "./consolati.module.css";
import { Sedi } from "./sedi";

// Static page: the snapshot is read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

const PATH = "/studi/consolati";
const title = "Consolati italiani: quanto costa la rete e quali servizi offre";
const description =
  "La spesa per ambasciate e consolati dal 2023 al 2025, i passaporti e gli altri servizi, il personale e gli italiani iscritti in ogni sede. Con le fonti ufficiali e i limiti dei dati.";

export const metadata = publicPageMetadata({
  path: PATH,
  image: "/og/consolati.jpg",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

/** Cents to millions with one decimal, for the tables. */
const mln = (cents: number) => uno(cents / 1e8);
/** English names, so that «Switzerland» or «Munich» finds its office in the English version. */
const inInglese = (nome: string) => (inglese as Readonly<Record<string, string>>)[nome] ?? "";
const assente = (n: number | null) => (n === null ? "n.d." : numero(n));

export default function ConsolatiPage() {
  const dati = loadConsolati();
  const { anni, residenti, entrate } = dati;
  const r = riassunto(dati), ora = anni.at(-1)!, prima = anni.at(-2)!;
  const rete = r.rete(ora.anno), incassi = entrate.at(-1)!;
  const capitoli = dati.capitoli.filter((c) => c.nome && c.impegnato >= 3e8 && PROGRAMMI_RETE.includes(c.programma)).sort((a, b) => b.impegnato - a.impegnato);
  const servizi = dati.capitoli.find((c) => c.capitolo === "1615")!;
  const migranti = dati.programmi.find((p) => p.anno === ora.anno && p.programma === "4.8")!;
  const cooperazione = dati.capitoli.filter((c) => c.azione === "Cooperazione migratoria").reduce((sum, c) => sum + c.impegnato, 0);
  const visti = [...dati.visti].sort((a, b) => b.trattati2025 - a.trattati2025)[0];
  const scarto = residenti.anagrafeConsolare - residenti.aire;
  const paesi = [...residenti.paesi].sort((a, b) => b.anagrafeConsolare - a.anagrafeConsolare);

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>{title}</h1>
        <p>Nel {ora.anno} lo Stato ha impegnato {importo(rete.impegnato)} di euro per la rete all&apos;estero. Il bilancio tiene insieme ambasciate e consolati, quindi il costo dei soli consolati non è pubblicato.</p>
      </header>
      <dl className="stat-strip" aria-label={`I numeri principali del ${ora.anno}`}>
        <div><dt>Ambasciate e consolati</dt><dd data-stat="impegnato">{importo(rete.impegnato)}</dd><span className="stat-note">euro impegnati nel {ora.anno}</span></div>
        <div><dt>Uffici consolari</dt><dd data-stat="uffici">{ora.ufficiConsolari}</dd><span className="stat-note">con {numero(ora.personaleConsolati)} addetti</span></div>
        <div><dt>Italiani iscritti</dt><dd data-stat="iscritti">{numero(ora.iscritti)}</dd><span className="stat-note">negli schedari consolari</span></div>
        <div><dt>Passaporti rilasciati</dt><dd data-stat="passaporti">{numero(ora.passaporti!)}</dd><span className="stat-note">nel {ora.anno}</span></div>
      </dl>
      <Indice voci={[["spesa", "La spesa"], ["incassi", "Gli incassi"], ["servizi", "I servizi"], ["sedi", "Sede per sede"], ["iscritti", "Quanti italiani"], ["leggere", "Come leggere i dati"], ["fonti", "Fonti"]]} />

      <Sezione id="spesa" titolo="Ambasciate e consolati hanno un conto solo">
        <p>Due programmi del Ministero degli Affari Esteri pagano la rete: uno copre il funzionamento delle sedi, l&apos;altro soprattutto il personale all&apos;estero. Nessuno dei due separa i consolati dalle ambasciate e una parte della spesa riguarda anche gli istituti di cultura.</p>
        <div className={`table-scroll ${styles.conti}`} role="region" aria-label="Spesa per la rete all'estero per anno" tabIndex={0}>
          <table className="table">
            <thead><tr><th scope="col">Anno</th><th scope="col" className="num">Stanziati</th><th scope="col" className="num">Impegnati</th><th scope="col" className="num">Pagati</th></tr></thead>
            <tbody>{anni.map(({ anno }) => { const n = r.rete(anno); return <tr key={anno} data-anno={anno}><th scope="row">{anno}</th><td className="num">{mln(n.stanziato)}</td><td className="num">{mln(n.impegnato)}</td><td className="num">{mln(n.pagato)}</td></tr>; })}</tbody>
          </table>
        </div>
        <p className={dossier.nota}>Milioni di euro. I pagamenti comprendono somme impegnate negli anni precedenti.</p>
        <h3>Le voci più grandi del {ora.anno}</h3>
        <ul className={dossier.barre}>
          {capitoli.map((c) => <li key={c.capitolo} data-capitolo={c.capitolo}><span>{c.nome}</span><strong>{importo(c.impegnato)}</strong><i aria-hidden="true"><b style={{ width: `${(100 * c.impegnato) / capitoli[0].impegnato}%` }} /></i><small>capitolo {c.capitolo}</small></li>)}
        </ul>
        <p>Il fondo per rafforzare i servizi consolari è nato nel {ora.anno} e vale {importo(servizi.impegnato)}. È destinato ai servizi per i cittadini italiani residenti o presenti all&apos;estero.</p>
        <p>Resta fuori da questi conti il programma «Italiani nel mondo e politiche migratorie», con {importo(migranti.impegnato)} impegnati nel {ora.anno}: {importo(cooperazione)}, senza contare il personale, sono andati alla cooperazione migratoria.</p>
      </Sezione>

      <Sezione id="incassi" titolo={`Gli uffici all'estero hanno incassato ${importo(incassi.dirittiConsolari)} di diritti`}>
        <p>Sono le somme pagate da chi chiede un atto o un documento ad ambasciate e consolati e versate allo Stato nel {ora.anno}. La fonte non separa i passaporti dai visti, che sono pagati dagli stranieri.</p>
        <p>Il contributo per il riconoscimento della cittadinanza ha una voce a parte: {importo(incassi.cittadinanza)}.</p>
        <div className={`table-scroll ${styles.conti}`} role="region" aria-label="Incassi consolari per anno" tabIndex={0}>
          <table className="table">
            <thead><tr><th scope="col">Anno</th><th scope="col" className="num">Diritti consolari</th><th scope="col" className="num">Cittadinanza</th></tr></thead>
            <tbody>{entrate.map((e) => <tr key={e.anno}><th scope="row">{e.anno}</th><td className="num">{mln(e.dirittiConsolari)}</td><td className="num">{mln(e.cittadinanza)}</td></tr>)}</tbody>
          </table>
        </div>
        <p className={dossier.nota}>Milioni di euro versati allo Stato. Sono entrate e non vengono sottratte dalla spesa.</p>
      </Sezione>

      <Sezione id="servizi" titolo={`Passaporti in calo nel ${ora.anno}, carte d'identità in aumento`}>
        <p>Nel {ora.anno} la rete ha rilasciato {numero(ora.passaporti!)} passaporti, contro {numero(prima.passaporti!)} dell&apos;anno prima. Le carte d&apos;identità sono passate da {numero(prima.carteIdentita!)} a {numero(ora.carteIdentita!)}.</p>
        <div className={`table-scroll ${dossier.tabella}`} role="region" aria-label="Servizi consolari per anno" tabIndex={0}>
          <table className="table" data-servizi>
            <thead><tr><th scope="col">Servizio</th>{anni.map((a) => <th key={a.anno} scope="col" className="num">{a.anno}</th>)}</tr></thead>
            <tbody>
              {([["Passaporti", "passaporti"], ["Carte d'identità", "carteIdentita"], ["Documenti di viaggio provvisori", "documentiViaggio"], ["Atti di stato civile", "statoCivile"], ["Atti di cittadinanza", "cittadinanza"], ["Atti di navigazione", "attiNavigazione"], ["Atti notarili", "attiNotarili"]] as const).map(([nome, k]) => (
                <tr key={k}><th scope="row">{nome}</th>{anni.map((a) => <td key={a.anno} className="num">{assente(a[k])}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={dossier.nota}>n.d.: dato non disponibile nell&apos;annuario. Per gli atti di cittadinanza l&apos;ultimo annuario indica un aumento del 24,19%, che non corrisponde al valore del {prima.anno} pubblicato un anno prima: il confronto fra i due anni è incerto.</p>
        <p>La rete tratta anche i visti per gli stranieri: {numero(r.visti.trattati)} domande nel {ora.anno}, con {numero(r.visti.rilasciati)} visti rilasciati. Il Paese con più domande è la {visti.paese}, con {numero(visti.trattati2025)}.</p>
      </Sezione>

      <Sezione id="sedi" titolo={`Da ${numero(r.minimo.iscritti / r.minimo.personale!)} a ${numero(r.massimo.iscritti / r.massimo.personale!)} iscritti per addetto`}>
        <p>Negli uffici consolari ci sono in media {numero(r.consolari.iscritti / r.consolari.personale)} italiani iscritti per ogni addetto. A {r.massimo.sede}, in {r.massimo.paese}, sono {numero(r.massimo.iscritti / r.massimo.personale!)}; a {r.minimo.sede}, in Cina, sono {numero(r.minimo.iscritti / r.minimo.personale!)}.</p>
        <p>Il rapporto non misura la qualità del servizio né i tempi di attesa. Gli addetti si occupano anche dei visti, che l&apos;annuario pubblica solo per Paese e che qui non sono contati.</p>
        <div className={`table-scroll ${styles.conti}`} role="region" aria-label="Uffici consolari per area" tabIndex={0}>
          <table className="table" data-aree>
            <thead><tr><th scope="col">Area</th><th scope="col" className="num">Uffici consolari</th><th scope="col" className="num">Iscritti</th><th scope="col" className="num">Personale</th><th scope="col" className="num">Iscritti per addetto</th><th scope="col" className="num">Pratiche per addetto</th></tr></thead>
            <tbody>
              {[...r.aree, { area: "Totale", ...r.consolari }].map((a) => <tr key={a.area}><th scope="row">{a.area}</th><td className="num">{a.uffici}</td><td className="num">{numero(a.iscritti)}</td><td className="num">{numero(a.personale)}</td><td className="num">{numero(a.iscritti / a.personale)}</td><td className="num">{numero(a.pratiche / a.personale)}</td></tr>)}
            </tbody>
          </table>
        </div>
        <h3>Cerca la tua sede</h3>
        <Sedi righe={dati.sedi.map((s) => [s.sede, s.paese, s.tipo, s.iscritti, s.personale, s.pratiche, [inInglese(s.sede), inInglese(s.paese)].join(" ").trim()])} />
        <p className={dossier.nota}>Le pratiche sono la somma di passaporti, carte d&apos;identità, documenti di viaggio provvisori, atti di stato civile e di cittadinanza del {ora.anno}. Per {r.ambasciate.uffici} sedi, quasi tutte ambasciate, il personale che segue i cittadini non è pubblicato: hanno il {pct(r.ambasciate.iscritti, ora.iscritti)} degli iscritti.</p>
      </Sezione>

      <Sezione id="iscritti" titolo="Tre fonti contano gli italiani all'estero in modo diverso">
        <p>Alla fine del {ora.anno} gli iscritti negli schedari consolari sono {numero(residenti.anagrafeConsolare)}. L&apos;elenco del Ministero dell&apos;Interno usato per le elezioni ne conta {numero(residenti.aire)} e l&apos;Istat {numero(residenti.istat)}.</p>
        <p>Qui il confronto con il personale usa gli schedari consolari, l&apos;unica fonte che dà gli iscritti di ogni sede. Con l&apos;elenco del Ministero dell&apos;Interno il totale sarebbe più basso di {numero(scarto)} persone, il {pct(scarto, residenti.anagrafeConsolare)}.</p>
        <div className={`table-scroll ${dossier.tabella}`} role="region" aria-label="Italiani all'estero secondo consolati e Istat" tabIndex={0}>
          <table className="table" data-paesi>
            <thead><tr><th scope="col">Paese</th><th scope="col" className="num">Schedari consolari</th><th scope="col" className="num">Istat</th><th scope="col" className="num">Differenza</th></tr></thead>
            <tbody>{paesi.map((p) => <tr key={p.paese}><th scope="row">{p.paese}</th><td className="num">{numero(p.anagrafeConsolare)}</td><td className="num">{numero(p.istat)}</td><td className="num">{numero(p.anagrafeConsolare - p.istat)}</td></tr>)}</tbody>
          </table>
        </div>
        <p className={dossier.nota}>I {paesi.length} Paesi pubblicati dall&apos;Istat. Sia il Ministero dell&apos;Interno sia l&apos;Istat partono dagli schedari consolari e dall&apos;AIRE, l&apos;anagrafe dei residenti all&apos;estero tenuta dai Comuni. L&apos;Istat controlla poi le iscrizioni con i segnali di vita presenti in altri archivi.</p>
      </Sezione>

      <Sezione id="leggere" titolo="Come leggere i dati">
        <ul className={styles.metodo}>
          <li><strong>Stanziati, impegnati, pagati.</strong> Lo stanziamento è quanto il bilancio mette a disposizione, l&apos;impegno è la somma che lo Stato si è obbligato a spendere, il pagamento è il denaro uscito nell&apos;anno.</li>
          <li><strong>Costo per sede e per pratica.</strong> Nessuna fonte li pubblica. Dividere la spesa per il numero di sedi o di passaporti darebbe ai consolati anche il costo delle ambasciate.</li>
          <li><strong>Personale.</strong> Sono le persone in servizio negli uffici consolari alla fine del {ora.anno}: diplomatici, impiegati di ruolo, impiegati a contratto e personale distaccato da altre amministrazioni. Nelle ambasciate lavorano altre {numero(ora.personaleAmbasciate)} persone e l&apos;annuario non dice quante si occupano dei cittadini.</li>
          <li><strong>Iscritti e pratiche.</strong> Gli iscritti sono quelli di fine anno, le pratiche quelle dei dodici mesi. Una pratica di cittadinanza e un passaporto richiedono lavoro diverso ma nella somma contano allo stesso modo.</li>
          <li><strong>Consolati onorari.</strong> L&apos;annuario non attribuisce loro iscritti e servizi, quindi non compaiono nell&apos;elenco delle sedi.</li>
        </ul>
      </Sezione>

      <Sezione id="fonti" titolo="Fonti">
        <Fonti fonti={dati.fonti} aggiornato={dati.observedAt} nota="Le somme delle sedi coincidono con i totali per Paese e per area stampati nell'annuario, quelle dei capitoli con i totali dei programmi nel rendiconto." />
      </Sezione>

      <Collegamenti voci={[
        { href: "/ministeri", nome: "Ministeri", testo: "Le spese di ogni ministero." },
        { href: "/studi/exit-tax", nome: "Exit tax", testo: "Quanto vale tassare chi porta la residenza all'estero." },
      ]} />
      <StudyNewsletterCta />
    </main>
  );
}
