import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import dossier from "@/components/dossier/dossier.module.css";
import { euro, importo, miliardi, numero, pct, uno } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { ColonneCifre } from "@/components/grafici-cifre";
import { longDate } from "@/lib/format";
import { readableTitle } from "@/lib/readable-case";
import { buildSportPublicSpendingView, SPORT_PROGRAM_LABEL } from "@/lib/sport-public-spending";
import styles from "./sport.module.css";

export const metadata = publicPageMetadata({
  path: "/spese/sport",
  title: "Sport e grandi eventi: quanto spende lo Stato",
  description:
    "I fondi dello Stato per lo sport: stanziamenti dal 2017, contributi a Sport e Salute, CONI, Milano Cortina 2026 e Taranto 2026, pagamenti di Palazzo Chigi e affidamenti di Sport e Salute.",
});

const cents = (euros: number) => Math.round(euros * 100);
const cifra = (euros: number | null) => (euros === null ? "Non previsto" : importo(cents(euros)));
const esatto = (euros: number | null) => (euros === null ? "Non previsto" : euro(cents(euros)));
const mese = (valore: string) => new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${valore}-01T00:00:00Z`));

/** The source writes in capitals: lower case, with the proper names restored. */
const NOMI = ["Presidenza del Consiglio dei ministri", "Milano Cortina", "Sport e Salute", "Taranto", "Mediterraneo", "CONI", "Comitato italiano paralimpico", "Agenzia italiana per la gioventù", "Giro d'Italia", "NADO Italia", "World Anti-Doping Agency", "Credito Sportivo", "Sport e periferie", "Istat", "Torino", "WADA", "UEFA", "Covid", "Italia", "Mezzogiorno"];
const leggibile = (testo: string) => NOMI.reduce((t, nome) => t.replace(new RegExp(`\\b${nome}\\b`, "giu"), nome), readableTitle(testo))
  .replace(/ I (?=\p{Ll})/gu, " i ").replace(/istituo /g, "istituto ").replace(/(i|dei|olimpici) giochi/g, "$1 Giochi").replace(/XX giochi/g, "XX Giochi").replace(/(\p{L}+it)a'/gu, "$1à").replace(/societa'/g, "società");

export default async function SportSpendingPage() {
  const { budgetLaw, pcm, rgs, chapters, procurement, entities } = await buildSportPublicSpendingView();
  const previsto = chapters.programs2026Forecast.find((p) => p.program === SPORT_PROGRAM_LABEL)!;
  const pagato = chapters.programs2025Paid.find((p) => p.program === SPORT_PROGRAM_LABEL)!;
  const giovani = chapters.programs2026Forecast.filter((p) => p !== previsto).reduce((somma, p) => somma + p.amountEur, 0);
  const missione = previsto.amountEur + giovani;
  const capitolo = (n: string) => chapters.focus.find((c) => c.number === n)!;
  const cortina = (capitolo("8014").paid2025Eur ?? 0) + (capitolo("2001").paid2025Eur ?? 0);
  const salute = capitolo("1897");
  const destinatari = [...chapters.focus].sort((a, b) => (b.paid2025Eur ?? 0) - (a.paid2025Eur ?? 0));
  const massimo = Math.max(...destinatari.flatMap((c) => [c.paid2025Eur ?? 0, c.forecast2026Eur ?? 0]));
  const primo = budgetLaw.series[0];
  const chigi = pcm.series;

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Quanto spende lo Stato per lo sport</h1>
        <p>I fondi del bilancio dello Stato per lo sport, chi li riceve, i grandi eventi del 2026 e i pagamenti della Presidenza del Consiglio.</p>
      </header>
      <dl className="stat-strip">
        <div><dt>Previsti nel {budgetLaw.latest.year}</dt><dd>{importo(cents(previsto.amountEur))}</dd><span className="stat-note">per lo sport, nella legge di bilancio</span></div>
        <div><dt>Pagati nel 2025</dt><dd>{importo(cents(pagato.amountEur))}</dd><span className="stat-note">dal Ministero dell&apos;Economia</span></div>
        <div><dt>Milano Cortina, 2025</dt><dd>{importo(cents(cortina))}</dd><span className="stat-note">versati ai commissari dei Giochi</span></div>
        <div><dt>Sport e Salute, 2025</dt><dd>{cifra(salute.paid2025Eur)}</dd><span className="stat-note">versati alla società dello Stato</span></div>
      </dl>
      <Indice voci={[["stanziamenti", "Stanziamenti"], ["destinatari", "Chi li riceve"], ["chigi", "Palazzo Chigi"], ["societa", "Società"], ["metodo", "Fonti"]]} />

      <Sezione id="stanziamenti" titolo={`Quanto prevede il bilancio dal ${primo.year}`}>
        <p>
          La legge di bilancio mette insieme giovani e sport: {miliardi(cents(budgetLaw.latest.enactedEur))} nel {budgetLaw.latest.year}, contro {importo(cents(primo.enactedEur))} nel {primo.year}.
          {budgetLaw.previous && budgetLaw.deltaPct !== null && ` Rispetto al ${budgetLaw.previous.year} la somma ${budgetLaw.deltaPct >= 0 ? "cresce" : "cala"} del ${uno(Math.abs(budgetLaw.deltaPct))}%.`}
        </p>
        <ColonneCifre etichetta="Stanziamenti per giovani e sport, milioni di euro" punti={budgetLaw.series.map((r) => ({ id: r.year, sotto: String(r.year), valore: r.enactedEur, cifra: numero(r.enactedEur / 1e6) }))} />
        <p className={dossier.nota}>Milioni di euro autorizzati all&apos;inizio di ogni anno, senza correzione per l&apos;aumento dei prezzi.</p>
        <h3>Come si dividono nel {budgetLaw.latest.year}</h3>
        <ul className={dossier.barre}>
          {([["Sport e attività ricreative", previsto.amountEur, "Sport e Salute, CONI, grandi eventi, impianti"], ["Giovani", giovani, "in gran parte servizio civile"]] as const).map(([nome, valore, nota]) => (
            <li key={nome}><span>{nome}</span><strong>{importo(cents(valore))}</strong><i><b style={{ width: `${(100 * valore) / missione}%` }} /></i><small>{pct(valore, missione)}, {nota}</small></li>
          ))}
        </ul>
      </Sezione>

      <Sezione id="destinatari" titolo="Chi riceve i fondi per lo sport">
        <ul className={dossier.legenda} aria-label="Legenda">
          <li><i className={styles.pagato} />Pagato nel 2025</li><li><i className={styles.previsto} />Previsto per il 2026</li>
        </ul>
        <ol className={styles.coppie}>
          {destinatari.map((c) => (
            <li key={c.number} data-capitolo={c.number}>
              <h3>{c.shortLabel}</h3>
              <dl>
                {([["2025", c.paid2025Eur, styles.pagato], ["2026", c.forecast2026Eur, styles.previsto]] as const).map(([anno, valore, tinta]) => (
                  <div key={anno}><dt>{anno}</dt><dd><i aria-hidden="true"><b className={tinta} style={{ width: `${(100 * (valore ?? 0)) / massimo}%` }} /></i><strong>{cifra(valore)}</strong></dd></div>
                ))}
              </dl>
            </li>
          ))}
        </ol>
        <p className={dossier.nota}>Sono i destinatari principali. “Non previsto” vuol dire che la voce manca nel documento di quell&apos;anno. I versamenti ai commissari sono una parte del costo degli eventi.</p>
        <details className="data-details">
          <summary>Tutte le {chapters.sport.length} voci per lo sport</summary>
          <div className="table-scroll" role="region" aria-label="Tutte le voci di bilancio per lo sport" tabIndex={0}>
            <table className={`table ${styles.voci}`}>
              <thead><tr><th scope="col">Voce del bilancio</th><th scope="col" className="num">Pagato 2025</th><th scope="col" className="num">Previsto 2026</th></tr></thead>
              <tbody>{chapters.sport.map((c) => <tr key={c.number}><th scope="row">{leggibile(c.chapterLabel)}</th><td className="num">{esatto(c.paid2025Eur)}</td><td className="num">{esatto(c.forecast2026Eur)}</td></tr>)}</tbody>
              <tfoot><tr><th scope="row">Totale</th><td className="num">{esatto(pagato.amountEur)}</td><td className="num">{esatto(previsto.amountEur)}</td></tr></tfoot>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="chigi" titolo="Quanto paga Palazzo Chigi">
        <p>
          Una parte dei fondi passa dal Ministero dell&apos;Economia alla Presidenza del Consiglio, che poi la distribuisce. Nel {pcm.referenceYear} Palazzo Chigi ha pagato {importo(pcm.paymentsCents)} per giovani e sport e ne ha impegnati {importo(pcm.commitmentsCents)}.
        </p>
        <ColonneCifre etichetta="Pagamenti di Palazzo Chigi per giovani e sport, milioni di euro" punti={chigi.map((r) => ({ id: r.year, sotto: String(r.year), valore: r.paymentsCents, cifra: numero(r.paymentsCents / 1e8) }))} />
        <p className={dossier.nota}>Milioni di euro pagati ogni anno. Questi importi non si sommano a quelli del Ministero, perché in parte sono gli stessi soldi.</p>
        <p>
          Nel {rgs.referenceYear} il Ministero dell&apos;Economia ha impegnato {miliardi(rgs.commitmentsCpCents)} per giovani e sport. Tutti i conti della Presidenza sono nella pagina su <Link href="/palazzo-chigi" prefetch={false}>Palazzo Chigi</Link>.
        </p>
      </Sezione>

      <Sezione id="societa" titolo="Le società pubbliche dello sport">
        <ul className={styles.societa}>
          {entities.map((s) => (
            <li key={s.id}>
              <h3>{s.name}</h3>
              <p>{s.role}</p>
              <p className={styles.quota}><strong>{s.mefShare}</strong><small>del Ministero dell&apos;Economia</small></p>
              <p className={styles.collegamenti}>
                <a className="link-external" href={s.siteUrl} target="_blank" rel="noreferrer">Sito</a>
                {s.at.hubUrl && <a className="link-external" href={s.at.hubUrl} target="_blank" rel="noreferrer">Trasparenza</a>}
                {s.at.bandiUrl && <a className="link-external" href={s.at.bandiUrl} target="_blank" rel="noreferrer">Bandi</a>}
              </p>
            </li>
          ))}
        </ul>
        {procurement && (
          <>
            <h3>I contratti senza gara di Sport e Salute</h3>
            <p>
              Da {mese(procurement.from)} a {mese(procurement.to)} la società ha pubblicato {numero(procurement.uniqueCig)} affidamenti diretti, per {importo(cents(procurement.totalEur))}.
              {procurement.maxSingleEur !== null && ` Il più grande vale ${importo(cents(procurement.maxSingleEur))}.`} Un affidamento diretto è un contratto assegnato senza una gara.
            </p>
            <p className={dossier.nota}>L&apos;importo è indicato per {numero(procurement.rowsWithAmount)} affidamenti. Ogni contratto è contato una volta. Le gare non sono comprese.</p>
          </>
        )}
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          Lo stanziamento è la somma autorizzata, il pagamento è il denaro uscito. Mancano la spesa di Regioni e Comuni, i bilanci delle federazioni e il costo completo dei grandi eventi, quindi questa pagina non dà il totale della spesa pubblica per lo sport.
        </p>
        <p>
          La spesa di tutte le amministrazioni per sport, cultura e tempo libero è nella pagina sulla <Link href="/spese/cultura" prefetch={false}>cultura</Link>. Per il resto del bilancio c&apos;è la <Link href="/spese/legge-di-bilancio" prefetch={false}>legge di bilancio</Link>.
        </p>
        <Fonti
          nota={`Legge di bilancio scaricata il ${longDate(budgetLaw.observedAt)}, conto di Palazzo Chigi il ${longDate(pcm.acquiredAt)}.`}
          fonti={[
            { id: "legge", nome: "Legge di bilancio, stanziamenti per missione", ente: "Ragioneria Generale dello Stato", url: budgetLaw.datasetUrl, periodo: `dal ${primo.year} al ${budgetLaw.latest.year}` },
            { id: "voci-2026", nome: "Legge di bilancio, voci di spesa", ente: "Ragioneria Generale dello Stato", url: chapters.forecastUrl, periodo: "2026" },
            { id: "voci-2025", nome: "Rendiconto dello Stato, voci di spesa", ente: "Ragioneria Generale dello Stato", url: chapters.accountUrl, periodo: "2025" },
            { id: "chigi", nome: "Conto finanziario", ente: pcm.sourceTitle, url: pcm.sourceUrl, periodo: `dal ${chigi[0].year} al ${pcm.referenceYear}` },
            { id: "partecipazioni", nome: "Elenco delle partecipazioni", ente: "Ministero dell'Economia e delle Finanze", url: entities[0].sourceUrl, periodo: "quote nelle società" },
            ...(procurement && entities[0].at.affidamentiUrl ? [{ id: "affidamenti", nome: "Affidamenti diretti", ente: "Sport e Salute S.p.A.", url: entities[0].at.affidamentiUrl, periodo: `da ${mese(procurement.from)} a ${mese(procurement.to)}` }] : []),
          ]}
        />
      </Sezione>
    </main>
  );
}
