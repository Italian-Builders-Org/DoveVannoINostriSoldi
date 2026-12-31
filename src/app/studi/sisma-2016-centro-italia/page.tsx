import Link from "next/link";
import type { ReactNode } from "react";

import { BarreSoldi, Legenda } from "@/components/barre-soldi";
import { importo, numero as n, pct, uno } from "@/components/dossier/formato";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { publicPageMetadata } from "@/lib/page-metadata";
import { PUBLIC_SITE_URL } from "@/lib/site";
import { loadSisma2016Snapshot } from "@/lib/sisma-2016-centro-italia-store";

import base from "../manovra-2027-2029/studio.module.css";
import { attuatore, FASI, impresa, maiuscola, misura, MOTIVI, opera } from "./etichette";
import styles from "./sisma-2016.module.css";

// Pagina statica: lo snapshot si legge una volta, durante la build.
export const dynamic = "force-static";

const PATH = "/studi/sisma-2016-centro-italia";
const title = "Sisma 2016 nel Centro Italia: dove sono i soldi e a che punto sono i lavori";
const description =
  "Contributi alle case, opere pubbliche, contratti, varianti, sospensioni e pagamenti per la ricostruzione in Marche, Umbria, Lazio e Abruzzo. Ogni cifra con la sua fase contabile, la data e la fonte.";

export const metadata = publicPageMetadata({
  path: PATH,
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

const giorno = (iso: string) => iso.split("-").reverse().join("/");

const PAROLE: readonly (readonly [string, string])[] = [
  ["Stanziato", "Somma messa a disposizione da una legge, un decreto o l'Unione europea."],
  ["Programmato", "Costo previsto per le opere inserite nei piani della ricostruzione."],
  ["Concesso", "Contributo riconosciuto a chi ha presentato la domanda."],
  ["Impegnato", "Somma vincolata a un progetto con un obbligo giuridico."],
  ["Aggiudicato", "Prezzo offerto da chi ha vinto la gara o ricevuto l'affidamento."],
  ["Pagato", "Denaro uscito dalle casse, anche con i nomi liquidato o erogato."],
];

const DATASET: readonly (readonly [string, readonly (readonly [string, string])[]])[] = [
  ["Fondi e contributi", [["quadro-fondi", "Quadro per canale"], ["privata-regione", "Case e imprese, per regione"], ["privata-comune", "Case e imprese, per Comune"], ["protezione-civile", "Trasferimenti della Protezione Civile"], ["emergenza-lazio", "Spesa per l'emergenza nel Lazio"], ["aiuti-imprese", "Aiuti alle imprese"], ["nextappennino", "Graduatorie NextAppennino"], ["opencoesione", "Progetti OpenCoesione"], ["pnrr-cratere", "Progetti PNRR nei Comuni del cratere"]]],
  ["Opere pubbliche", [["pubblica-regione", "Per regione"], ["pubblica-comune", "Per Comune"], ["pubblica-fase", "Per fase"], ["pubblica-opere", "Elenco delle opere"], ["avanzamento-opere", "Fasi 2025 e 2026 a confronto"], ["opencup", "Schede dei progetti (CUP)"], ["enti-attuatori", "Enti attuatori"], ["ordinanze", "Ordinanze del Commissario"], ["riscontro-actionaid", "Opere al 30 aprile 2025"]]],
  ["Contratti e pagamenti", [["contratti", "Contratti, uno per CIG"], ["gare", "Gare e aggiudicazioni"], ["cup-cig", "Collegamenti tra opere e contratti"], ["varianti", "Varianti"], ["sospensioni", "Sospensioni"], ["stati-avanzamento", "Stati di avanzamento"], ["subappalti", "Subappalti"], ["fonti-contratti", "Fonti di finanziamento dei contratti"], ["pagamenti-cup", "Pagamenti per opera"]]],
];

function Barre({ voci, etichetta }: Readonly<{ etichetta: string; voci: readonly Readonly<{ nome: string; valore: number; cifra: string; nota?: string }>[] }>) {
  const massimo = Math.max(...voci.map((v) => v.valore), 1);
  return (
    <ul className={base.bars} aria-label={etichetta}>
      {voci.map((v) => (
        <li key={v.nome}>
          <span className={base.barLabel}>{v.nome}</span><strong>{v.cifra}</strong>
          <i aria-hidden="true"><b style={{ width: `${(100 * v.valore) / massimo}%` }} /></i>
          {v.nota ? <small>{v.nota}</small> : null}
        </li>
      ))}
    </ul>
  );
}

function Tabella({ titolo, colonne, children }: Readonly<{ titolo: string; colonne: readonly (readonly [string, boolean?])[]; children: ReactNode }>) {
  return (
    <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label={titolo} tabIndex={0}>
      <table className={base.table}>
        <caption>{titolo}</caption>
        <thead><tr>{colonne.map(([nome, num]) => <th key={nome} scope="col" className={num ? styles.num : undefined}>{nome}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

const Cifre = ({ voci }: Readonly<{ voci: readonly (readonly [string, string, string])[] }>) => (
  <dl className={`${base.stats} ${styles.cifre}`}>{voci.map(([nome, valore, nota]) => <div key={nome}><dt>{nome}</dt><dd>{valore}</dd><span>{nota}</span></div>)}</dl>
);

const Vedi = ({ id, children }: Readonly<{ id: string; children: ReactNode }>) => <Link href={`/dati/sisma-2016-${id}`} prefetch={false}>{children}</Link>;

export default function Sisma2016StudioPage() {
  const d = loadSisma2016Snapshot();
  const { contratti: c, avanzamento: a, altriCanali: altri, tracciabilita: tr, pubblicaMacrofasi: fasi } = d;
  const quadro = (canale: string, stato: string) => d.quadro.find((r) => r.canale === canale && r.stato.startsWith(stato))!.importoCents;
  const concesso = quadro("Ricostruzione privata", "Concesso"), liquidato = quadro("Ricostruzione privata", "Liquidato");
  const programmato = quadro("Ricostruzione pubblica", "Programmato");
  const confronto = (nome: string) => a.confronto.find((r) => r.nome === nome)!;
  const ferme = confronto("Stessa fase"), avanti = confronto("Fase successiva"), indietro = confronto("Fase precedente");
  const t = c.termini;

  return (
    <main className={`shell page ${base.report} ${styles.pagina}`}>
      <header className={`${base.hero} ${styles.hero}`}>
        <p className={base.eyebrow}>Studio · Ricostruzione</p>
        <h1>{title}</h1>
        <p className={base.dek}>
          Per le case e le imprese danneggiate lo Stato ha concesso {importo(concesso)} di euro e ne ha pagati {importo(liquidato)}.
          Per le opere pubbliche sono previsti {importo(programmato)}: su {n(tr.opere)} interventi, {n(fasi.conclusi.interventi)} sono conclusi e {n(fasi.in_corso.interventi)} hanno i lavori in corso.
        </p>
        <p className={base.note}>Case e imprese al 31 maggio 2026, opere pubbliche al 30 aprile 2026, contratti al 3 dicembre 2026. Pagina aggiornata il <time dateTime={d.updatedAt}>{giorno(d.updatedAt)}</time>.</p>
      </header>

      <nav className={base.toc} aria-label="In questa pagina">
        {[["case", "Case e imprese"], ["opere", "Opere pubbliche"], ["ferme", "Opere nella stessa fase"], ["contratti", "Contratti"], ["tempi", "Tempi dei lavori"], ["finanziatori", "Chi finanzia"], ["altri", "Altri fondi"], ["manca", "Che cosa manca"], ["dati", "Dati e fonti"]].map(([id, nome]) => <a key={id} href={`#${id}`}>{nome}</a>)}
      </nav>

      <section className={base.section} id="case">
        <h2>Case e imprese: pagati {n(Math.round((100 * liquidato) / concesso))} euro ogni 100 concessi</h2>
        <p className={base.prose}>È la ricostruzione privata. Il cittadino presenta la domanda, l&apos;Ufficio speciale la approva e la Cassa Depositi e Prestiti paga l&apos;impresa man mano che i lavori avanzano.</p>
        <Legenda resto="Concesso, ancora da pagare" />
        <BarreSoldi etichetta="Contributi concessi e pagati per regione" voci={[...d.privataRegioni].sort((x, y) => y.concessoCents - x.concessoCents).map((r) => ({ id: r.regione, nome: maiuscola(r.regione), finanziato: r.concessoCents, pagato: r.liquidatoCents, nota: `${n(r.rcrApprovate)} domande approvate su ${n(r.rcrPresentate)}` }))} />
        <p><Vedi id="privata-comune">Tutti i Comuni, con cantieri aperti e chiusi</Vedi></p>
      </section>

      <section className={base.section} id="opere">
        <h2>Opere pubbliche: {pct(fasi.pre_lavori.interventi + fasi.non_avviati.interventi, tr.opere)} prima dell&apos;inizio dei lavori</h2>
        <p className={base.prose}>Scuole, municipi, strade, ospedali, cimiteri. L&apos;importo è il costo programmato. Nelle statistiche del Commissario «avviato» comprende anche la nomina del responsabile e la progettazione, quindi qui le fasi sono divise.</p>
        <Barre etichetta="Opere pubbliche per fase" voci={([["non_avviati", "Non avviate"], ["pre_lavori", "Progettazione e gara"], ["in_corso", "Lavori in corso"], ["conclusi", "Lavori conclusi o collaudati"], ["rinunce", "Rinunce o revoche"]] as const).map(([k, nome]) => ({ nome, valore: fasi[k].interventi, cifra: `${n(fasi[k].interventi)} opere`, nota: `${importo(fasi[k].importoCents)} di costo programmato` }))} />
        <p><Vedi id="pubblica-opere">Elenco delle {n(tr.opere)} opere</Vedi></p>
      </section>

      <section className={base.section} id="ferme">
        <h2>In un anno {n(ferme.opere)} opere sono rimaste nella stessa fase</h2>
        <p className={base.prose}>
          Il confronto è tra il 30 aprile 2025 e il 30 aprile 2026. {n(avanti.opere)} opere sono passate a una fase successiva, {n(indietro.opere)} risultano in una fase precedente.
          Le {n(ferme.opere)} opere nella stessa fase valgono {importo(ferme.importoCents)}. Una fase può durare più di un anno anche quando il lavoro procede: il dato indica dove guardare, senza spiegare il motivo.
        </p>
        <Barre etichetta="Opere rimaste nella stessa fase" voci={a.stessaFase.map((r) => ({ nome: FASI[r.nome] ?? r.nome, valore: r.opere, cifra: `${n(r.opere)} opere`, nota: `${importo(r.importoCents)} di costo programmato` }))} />
        <Tabella titolo="Le opere più costose rimaste nella stessa fase, prima dei lavori" colonne={[["Opera"], ["Comune"], ["Fase nelle due date"], ["Costo programmato", true]]}>
          {a.maggiori.map((r) => <tr key={r.nome}><th scope="row">{opera(r.nome)}</th><td>{r.comune} ({r.provincia})</td><td>{FASI[r.fase] ?? r.fase}</td><td className={styles.num}>{importo(r.importoCents)}</td></tr>)}
        </Tabella>
        <p className={base.note}>{n(confronto("Non presente nel 2025").opere)} opere non erano nell&apos;elenco del 2025 e {n(confronto("Non confrontabile").opere)} hanno un codice ripetuto o provvisorio: sono fuori dal confronto. <Vedi id="avanzamento-opere">Tutte le opere, con la fase nelle due date</Vedi></p>
      </section>

      <section className={base.section} id="contratti">
        <h2>{n(c.singoli.numero)} contratti per {importo(c.singoli.importoCents)}</h2>
        <p className={base.prose}>
          ANAC, l&apos;Autorità anticorruzione, pubblica {n(c.cig)} procedure collegate alle opere del sisma. Ognuna ha un codice, il CIG, e qui conta una volta sola.
          La somma comprende solo i contratti con un importo di aggiudicazione attendibile.
        </p>
        <Barre etichetta="Contratti per settore" voci={c.perSettore.map((r) => ({ nome: r.nome, valore: r.importoCents, cifra: importo(r.importoCents), nota: `${n(r.contratti)} contratti` }))} />
        <Cifre voci={[
          ["Ribasso mediano nei lavori", `${uno(c.ribassi.mediana)}%`, `su ${n(c.ribassi.numero)} contratti con un ribasso valido`],
          ["Contratti con varianti", n(c.varianti.cig), `${n(c.varianti.numero)} varianti comunicate`],
          ["Contratti con subappalti", n(c.subappalti.cig), `${n(c.subappalti.numero)} subappalti autorizzati`],
          ["Contratti collaudati", n(c.collaudi), "con la data di collaudo pubblicata"],
        ]} />
        <h3>Accordi quadro: {importo(c.accordiQuadro.importoCents)} di valore massimo</h3>
        <p className={base.prose}>Sono {n(c.accordiQuadro.numero)} accordi con cui un ente fissa prezzi e imprese per lavori futuri. La cifra è un tetto e i contratti che ne derivano sono già nel conto dei contratti, perciò resta separata.</p>
        <h3>Varianti: i motivi più frequenti</h3>
        <Barre etichetta="Motivi delle varianti" voci={c.varianti.motivi.map((r) => ({ nome: MOTIVI[r.nome] ?? r.nome, valore: r.numero, cifra: n(r.numero) }))} />
        <Tabella titolo="Le stazioni appaltanti con gli importi più alti" colonne={[["Ente"], ["Contratti", true], ["Aggiudicato", true]]}>
          {d.stazioni.map((r) => <tr key={r.nome}><th scope="row">{attuatore(r.nome)}</th><td className={styles.num}>{n(r.contratti)}</td><td className={styles.num}>{importo(r.importoCents)}</td></tr>)}
        </Tabella>
        <Tabella titolo="Le imprese con gli importi più alti, da sole" colonne={[["Impresa"], ["Contratti", true], ["Aggiudicato", true]]}>
          {d.imprese.prime.map((r) => <tr key={r.nome}><th scope="row">{impresa(r.nome)}</th><td className={styles.num}>{n(r.contratti)}</td><td className={styles.num}>{importo(r.importoCents)}</td></tr>)}
        </Tabella>
        <p className={base.prose}>
          La tabella conta i {n(d.imprese.una.contratti)} contratti vinti da una sola impresa, {importo(d.imprese.una.importoCents)} in tutto.
          Altri {importo(d.imprese.gruppo.importoCents)} sono andati a {n(d.imprese.gruppo.contratti)} raggruppamenti, per i quali ANAC non indica quanto spetta a ogni impresa.
          Per {importo(d.imprese.altri.importoCents)} l&apos;affidatario è una persona, uno studio o non è indicato.
        </p>
        <p className={base.note}>Fuori dalla somma: {n(c.piccoli)} affidamenti in forma semplificata (Smart CIG), {n(c.senzaImporto)} procedure senza importo di aggiudicazione e {n(c.esclusi)} con un valore dubbio o ripetuto. In un caso la verifica di un progetto è registrata per 2,3 miliardi. <Vedi id="contratti">Cerca un contratto per CIG, ente o impresa</Vedi></p>
      </section>

      <section className={base.section} id="tempi">
        <h2>Tempi: {n(t.oltre)} lavori finiti dopo il termine, su {n(t.conFine)} con la data di fine</h2>
        <p className={base.prose}>
          Metà di questi {n(t.oltre)} ha superato il termine di oltre {n(t.medianaGiorni)} giorni. Il termine è quello comunicato alla firma o all&apos;avvio: proroghe e sospensioni autorizzate possono averlo spostato.
        </p>
        <Cifre voci={[
          ["Contratti di lavori", n(t.lavori), `${n(t.conTermine)} hanno un termine pubblicato`],
          ["Termine già passato", n(t.scaduti), "al 3 dicembre 2026"],
          ["Di questi, senza data di fine", n(t.senzaFine), "né fine lavori né collaudo comunicati"],
          ["Chiusi prima della fine", n(c.chiusureAnticipate.cig), "contratti risolti o sciolti con accordo"],
        ]} />
        <p className={base.prose}>Una data di fine assente può indicare un cantiere aperto oppure una comunicazione mai arrivata ad ANAC. I dati non permettono di distinguere i due casi.</p>
        <h3>Sospensioni: {n(c.sospensioni.numero)} in {n(c.sospensioni.cig)} contratti</h3>
        <p className={base.prose}>Per {n(c.sospensioni.senzaRipresa)} contratti c&apos;è almeno una sospensione senza data di ripresa.</p>
        <Barre etichetta="Motivi delle sospensioni" voci={c.sospensioni.motivi.map((r) => ({ nome: MOTIVI[r.nome] ?? r.nome, valore: r.numero, cifra: n(r.numero) }))} />
        <p><Vedi id="sospensioni">Tutte le sospensioni</Vedi> · <Vedi id="varianti">Tutte le varianti</Vedi></p>
      </section>

      <section className={base.section} id="finanziatori">
        <h2>Chi finanzia che cosa</h2>
        <p className={base.prose}>Ogni riga ha una fase contabile diversa, spiegata qui sotto. Le righe non si sommano: spesso raccontano lo stesso euro in momenti successivi.</p>
        <dl className={styles.parole}>{PAROLE.map(([parola, senso]) => <div key={parola}><dt>{parola}</dt><dd>{senso}</dd></div>)}</dl>
        <Tabella titolo="Fondi per canale e fase contabile" colonne={[["Canale"], ["Fase"], ["Importo", true], ["Data e fonte"]]}>
          {d.quadro.map((r) => (
            <tr key={`${r.canale}-${r.stato}`}>
              <th scope="row">{r.canale}<small>{r.dettaglio}</small></th><td>{r.stato}</td><td className={styles.num}>{importo(r.importoCents)}</td>
              <td>{giorno(r.dataAggiornamento)}<br /><a href={r.url} rel="noreferrer">{r.fonte}</a></td>
            </tr>
          ))}
        </Tabella>
      </section>

      <section className={base.section} id="altri">
        <h2>Altri fondi: emergenza, coesione e imprese</h2>
        <p className={base.prose}>Questi elenchi vengono da archivi diversi e in parte si sovrappongono ai contributi già visti. Ognuno va letto da solo.</p>
        <h3>Protezione Civile: {importo(altri.protezioneCivile.importoCents)} trasferiti</h3>
        <p className={base.prose}>Sono {n(altri.protezioneCivile.trasferimenti)} trasferimenti agli enti che hanno gestito l&apos;emergenza.</p>
        <Barre etichetta="Trasferimenti della Protezione Civile per ente" voci={altri.protezioneCivile.enti.map((r) => ({ nome: r.nome, valore: r.importoCents, cifra: importo(r.importoCents), nota: r.numero === 1 ? "1 trasferimento" : `${n(r.numero)} trasferimenti` }))} />
        <h3>OpenCoesione: {n(altri.openCoesione.progetti)} progetti</h3>
        <Cifre voci={[
          ["Finanziato", importo(altri.openCoesione.finanziatoCents), "fondi europei e nazionali di coesione"],
          ["Impegnato", importo(altri.openCoesione.impegniCents), "obblighi giuridici presi"],
          ["Pagato", importo(altri.openCoesione.pagamentiCents), "al 31 agosto 2026"],
        ]} />
        <h3>Aiuti alle imprese nel Registro nazionale</h3>
        <p className={base.prose}>Importi concessi, per misura. Alcune misure coprono anche il sisma del 2009 o altre aree e la prima comprende contributi già contati nella ricostruzione privata.</p>
        <Barre etichetta="Aiuti alle imprese per misura" voci={altri.aiutiImprese.map((r) => ({ nome: misura(r.nome), valore: r.importoCents, cifra: importo(r.importoCents), nota: `${n(r.numero)} aiuti` }))} />
        <h3>NextAppennino: {n(altri.nextAppennino.voci)} proposte nelle graduatorie leggibili</h3>
        <Barre etichetta="Esito delle proposte NextAppennino" voci={altri.nextAppennino.esiti.slice(0, 5).map((r) => ({ nome: r.nome, valore: r.numero, cifra: n(r.numero) }))} />
        <h3>Emergenza nel Lazio: {importo(altri.emergenzaLazio.vociCents)} dal 2016 al 2019</h3>
        <p className={base.prose}>È l&apos;unica regione con la spesa divisa per voce: casette, contributi a chi ha trovato alloggio da solo, rifiuti, ricoveri per animali. Nella tabella della Corte dei conti il totale è {importo(altri.emergenzaLazio.totaleStampatoCents)}, perché include due volte un subtotale di {importo(altri.emergenzaLazio.contatoDueVolteCents)}. <Vedi id="emergenza-lazio">Le voci, anno per anno</Vedi></p>
      </section>

      <section className={base.section} id="manca">
        <h2>Che cosa manca nei dati</h2>
        <Barre etichetta="Opere collegate ai contratti" voci={[
          { nome: "Opere con almeno un contratto collegato", valore: tr.conCig, cifra: n(tr.conCig), nota: pct(tr.conCig, tr.opere) },
          { nome: "Opere con il codice del progetto ma senza contratti", valore: tr.conCupSenzaCig, cifra: n(tr.conCupSenzaCig), nota: pct(tr.conCupSenzaCig, tr.opere) },
          { nome: "Opere senza codice del progetto (CUP)", valore: tr.senzaCup, cifra: n(tr.senzaCup), nota: pct(tr.senzaCup, tr.opere) },
        ]} />
        <ul className={styles.elenco}>{d.gaps.map((g) => <li key={g}>{g}</li>)}</ul>
      </section>

      <section className={base.section} id="dati">
        <h2>Dati e fonti</h2>
        <p className={base.prose}>I {n(d.datasets.length)} elenchi usati in questa pagina si possono consultare e scaricare. Persone fisiche, ditte individuali e studi professionali sono indicati senza nome.</p>
        <div className={styles.gruppi}>
          {DATASET.map(([gruppo, voci]) => <div key={gruppo}><h3>{gruppo}</h3><ul>{voci.map(([id, nome]) => <li key={id}><Vedi id={id}>{nome}</Vedi></li>)}</ul></div>)}
        </div>
        <h3>Fonti</h3>
        <ul className={styles.elenco}>
          <li><a href={d.sources.foiaGithub} rel="noreferrer">Dati del Commissario ottenuti da ActionAid e OnData</a> con richiesta di accesso, luglio 2026</li>
          <li><a href={d.sources.rapporto2026} rel="noreferrer">Rapporto sulla ricostruzione 2026</a> del Commissario straordinario</li>
          <li><a href={d.sources.anac} rel="noreferrer">ANAC</a>, <a href={d.sources.opencup} rel="noreferrer">OpenCUP</a>, <a href={d.sources.opencoesione} rel="noreferrer">OpenCoesione</a> e <a href={d.sources.rna} rel="noreferrer">Registro nazionale degli aiuti</a></li>
          <li><a href={d.sources.protezioneCivile} rel="noreferrer">Trasferimenti della Protezione Civile</a> e <a href={d.sources.nextappennino} rel="noreferrer">ordinanze NextAppennino</a></li>
          <li>Corte dei conti: <a href={d.sources.corteFsue} rel="noreferrer">delibera 21/2021 sul Fondo di solidarietà europeo</a>, <a href={d.sources.cortePnc} rel="noreferrer">relazione PNRR di dicembre 2025</a>, delibera 129/2020 della Sezione Lazio</li>
        </ul>
        <p className={base.note}>La pagina riporta ciò che le amministrazioni pubblicano e non attribuisce responsabilità.</p>
      </section>

      <StudyNewsletterCta />
    </main>
  );
}
