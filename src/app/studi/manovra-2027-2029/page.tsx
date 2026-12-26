import Link from "next/link";
import type { ReactNode } from "react";

import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { categoria, missione, mld, pdfPage, programma, segno, spesaFinale, spesaFinaleGoverno, type Triple } from "@/lib/manovra-triennio";
import { publicPageMetadata } from "@/lib/page-metadata";
import { PUBLIC_SITE_URL } from "@/lib/site";

import { add, Altre, bn, carica, day, diff, Measures, milioni, Stato } from "@/app/manovra/2027/parti";
import { ANNI, Bars, Triennio, Unavailable } from "./shared";
import styles from "./studio.module.css";

const PATH = "/studi/manovra-2027-2029";
const title = "La manovra 2027-2029, tema per tema";
const description =
  "La legge di bilancio 2027-2029 tema per tema: sanità, pensioni, scuola e università, difesa, investimenti, debito, Regioni e Comuni. Quanto si spende ogni anno e che cosa prevede ogni misura, con il comma.";

export const metadata = publicPageMetadata({
  path: PATH,
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

// One verified snapshot per instance, read at request time.
export const dynamic = "force-dynamic";

function Theme({ id, n, name, heading, v, governo, unit, children }: Readonly<{ id: string; n: string; name: string; heading: string; v: Triple; governo: Triple; unit: string; children: ReactNode }>) {
  return (
    <section className={styles.theme} id={id} aria-labelledby={`${id}-title`}>
      <div className={styles.themeSide}>
        <p className={styles.eyebrow}>{n} · {name}</p>
        <p className={styles.big}><strong>{mld(v[0])}</strong> miliardi nel 2027</p>
        <p className={styles.note}>{unit}</p>
        <Triennio v={v} label={name} />
        <p className={styles.note}>Rispetto al testo del Governo, 2027: <strong>{diff(v, governo)} mln</strong></p>
      </div>
      <div className={styles.themeBody}>
        <h2 id={`${id}-title`}>{heading}</h2>
        {children}
      </div>
    </section>
  );
}

export default async function ManovraStudyPage() {
  const data = await carica();
  if (!data) return <Unavailable title={title} />;
  const { camera, governo } = data.totali;
  const m = (code: number) => missione(data, code);
  const p = (code: string) => programma(data, code);
  const cat = (label: string) => categoria(data, label);
  // Regions and Comuni also repay loans: like the totals, this theme counts them out.
  const local = spesaFinale(m(3));
  const deficit = (t: typeof camera, i: number) => t.speseFinali[i] - t.entrateFinali[i];
  const od = data.opzioneDonna;
  const interest = cat("Interessi passivi e altri oneri finanziari");
  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/studi">Studi</Link> <span aria-hidden="true">/</span> <span>Manovra 2027-2029</span>
      </nav>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Legge di bilancio 2027-2029 · {data.act.id} · dati al {day(data.observedAt)}</p>
        <h1>{title}</h1>
        <p className={styles.dek}>
          Nel 2027 lo Stato prevede di spendere {mld(camera.speseFinali[0])} miliardi e di incassarne {mld(camera.entrateFinali[0])}. La differenza,
          {" "}{mld(deficit(camera, 0))} miliardi, si copre con nuovo debito. Questo studio guarda sette temi, dalla sanità ai Comuni: quanto vale ognuno fino al 2029 e che cosa prevedono le misure più importanti.
        </p>
        <Stato data={data} />
        <dl className={styles.stats}>
          <div><dt>Spese finali 2027</dt><dd>{bn(camera.speseFinali[0])}</dd><span>{segno(1, bn(camera.speseFinali[0] - governo.speseFinali[0]))} rispetto al testo del Governo</span></div>
          <div><dt>Entrate finali 2027</dt><dd>{bn(camera.entrateFinali[0])}</dd><span>di cui {mld(cat("Imposte sul patrimonio e sul reddito").v[0])} da imposte su redditi e patrimoni</span></div>
          <div><dt>Interessi e oneri sul debito</dt><dd>{bn(interest.v[0])}</dd><span>{mld(interest.v[2])} miliardi nel 2029</span></div>
          <div><dt>Prestiti da restituire</dt><dd>{bn(camera.rimborsoDebito[0])}</dd><span>si ripagano facendo altro debito, fuori dalle spese finali</span></div>
        </dl>
      </header>

      <nav className={styles.toc} aria-label="Contenuti">
        {[["sanita", "Sanità"], ["pensioni", "Pensioni"], ["scuola", "Scuola"], ["difesa", "Difesa"], ["investimenti", "Investimenti"], ["debito", "Debito"], ["territori", "Regioni e Comuni"], ["metodo", "Fonti"], ["altre-title", "Tutte le pagine"]].map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
      </nav>

      <Theme id="sanita" n="1" name="Sanità" heading="Per il Servizio sanitario 2,9 miliardi in più nel 2027" v={add(p("3.6").v, m(20).v)} governo={add(p("3.6").governo, m(20).governo)} unit="Quota dello Stato per il Servizio sanitario, più il Ministero">
        <Measures data={data} tema="sanita" caption="Misure per la sanità" />
      </Theme>

      <Theme id="pensioni" n="2" name="Pensioni" heading="Un contributo di 300 euro agli over 75, solo per il 2027" v={m(25).v} governo={m(25).governo} unit="Quello che lo Stato aggiunge ai contributi versati all’INPS">
        <p>Il contributo per la salute costa 1.645 milioni e dura un anno. Va a chi compie 75 anni entro il 2026 e ha una pensione fino a 28.000 euro.</p>
        <Measures data={data} tema="pensioni" caption="Misure per le pensioni" />
        <h3 id="opzione-donna" className={styles.anchor}>Opzione donna non è nella manovra</h3>
        <p>{od.norma.testo} (<a href={od.norma.url} target="_blank" rel="noreferrer">decreto-legge 4/2019, art. 16</a>)</p>
        <p>Il testo approvato dalla Camera non la proroga. {od.testo} (<a href={pdfPage(data, "testo", od.pagina)} target="_blank" rel="noreferrer">comma {od.comma}</a>)</p>
        <p>
          Il 22 dicembre la Camera ha votato <a href={pdfPage(data, "ordini", od.ordine.pagina)} target="_blank" rel="noreferrer">l&apos;ordine del giorno n. {od.ordine.numero}</a>, prima firma {od.ordine.firma} ({od.ordine.gruppo}).
          Chiedeva al Governo di reintrodurla in modo stabile, con i requisiti che valevano prima delle restrizioni, e di creare un fondo per le associazioni nate in memoria delle donne uccise. Il Governo era contrario e l&apos;Aula lo ha {od.voto.esito}.
        </p>
        <Bars label={`Votazione n. ${od.voto.numero}, deputati`} rows={([["Favorevoli", od.voto.favorevoli], ["Contrari", od.voto.contrari], ["Astenuti", od.voto.astenuti]] as const).map(([label, value]) => ({ id: label, label, value, text: String(value) }))} />
        <p className={styles.note}>
          Votazione n. {od.voto.numero}, {od.voto.presenti} deputati presenti: <a href={pdfPage(data, "stenografico", od.voto.pagina)} target="_blank" rel="noreferrer">resoconto della seduta</a> e <a href={pdfPage(data, "stenografico", od.voto.paginaElenco)} target="_blank" rel="noreferrer">elenco dei voti</a>.
        </p>
        <p>
          In Commissione erano stati presentati {od.emendamenti.length} emendamenti con Opzione donna nel titolo, della maggioranza e dell&apos;opposizione. Nessuno è stato approvato.
          Solo {od.emendamenti.filter((a) => a.segnalato).length} erano nell&apos;elenco di quelli <a href={pdfPage(data, "bollettino03", od.commissione.segnalati)} target="_blank" rel="noreferrer">indicati dai gruppi per il voto</a>.
          La mattina del 19 dicembre la Commissione ha chiuso l&apos;esame <a href={pdfPage(data, "bollettino18", od.commissione.chiusura)} target="_blank" rel="noreferrer">considerando respinti tutti quelli non approvati</a>.
        </p>
        <div className={styles.tableScroll} role="region" aria-label="Esito degli emendamenti su Opzione donna" tabIndex={0}>
          <table className={styles.table}>
            <caption>Gli emendamenti su Opzione donna in Commissione</caption>
            <thead><tr><th scope="col">Proposta</th><th scope="col">Come è finito</th></tr></thead>
            <tbody>
              {od.emendamenti.map((a) => (
                <tr key={a.id}>
                  <th scope="row"><a href={a.url} target="_blank" rel="noreferrer">Emendamento {a.id}</a><small>{a.gruppo}</small></th>
                  <td>
                    {a.esito === "votato" ? <>Votato e <a href={pdfPage(data, "bollettino18", od.commissione.voto)} target="_blank" rel="noreferrer">respinto il 18 dicembre</a></>
                      : a.segnalato ? <>Indicato per il voto, con <a href={pdfPage(data, "bollettino15", od.commissione.parere)} target="_blank" rel="noreferrer">parere contrario</a> di relatori e Governo salvo ritiro. I bollettini non riportano né un voto né un ritiro</>
                        : "Non indicato per il voto, respinto alla chiusura"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Theme>

      <Theme id="scuola" n="3" name="Scuola, università e ricerca" heading="Scuola: 6,5 miliardi più del 2026, poi 870 milioni in meno entro il 2029" v={add(m(22).v, spesaFinale(m(23)), m(17).v)} governo={add(m(22).governo, spesaFinaleGoverno(m(23)), m(17).governo)} unit={`Scuola ${mld(m(22).v[0])}, università ${mld(spesaFinale(m(23))[0])}, ricerca ${mld(m(17).v[0])}`}>
        <Measures data={data} tema="scuola" caption="Misure per scuola, università e ricerca" />
      </Theme>

      <Theme id="difesa" n="4" name="Difesa, sicurezza e giustizia" heading="Alla difesa 37,5 miliardi, a polizia e giustizia 25,9" v={add(m(5).v, m(7).v, m(6).v)} governo={add(m(5).governo, m(7).governo, m(6).governo)} unit={`Difesa ${mld(m(5).v[0])}, ordine pubblico ${mld(m(7).v[0])}, giustizia ${mld(m(6).v[0])}`}>
        <Measures data={data} tema="difesa" caption="Misure per difesa, sicurezza e giustizia" />
      </Theme>

      <Theme id="investimenti" n="5" name="Investimenti" heading="Gli investimenti scendono da 61,2 a 46,9 miliardi in due anni" v={add(cat("Investimenti fissi lordi e acquisti di terreni").v, cat("Contributi agli investimenti ad amministrazioni pubbliche").v)} governo={add(cat("Investimenti fissi lordi e acquisti di terreni").governo, cat("Contributi agli investimenti ad amministrazioni pubbliche").governo)} unit="Opere e acquisti dello Stato, più i contributi agli investimenti di altri enti pubblici">
        <p>{ANNI.map((y, i) => `${mld(cat("Investimenti fissi lordi e acquisti di terreni").v[i] + cat("Contributi agli investimenti ad amministrazioni pubbliche").v[i])} nel ${y}`).join(", ")}, in miliardi. I bonus edilizi, che il bilancio registra come contributi alle imprese, non sono contati qui.</p>
        <Measures data={data} tema="investimenti" caption="Treni, energia e Mezzogiorno" />
      </Theme>

      <Theme id="debito" n="6" name="Debito e interessi" heading="Gli interessi crescono ogni anno" v={interest.v} governo={interest.governo} unit="Interessi e altri oneri finanziari nel bilancio dello Stato">
        <p>Oltre agli interessi, nel 2027 scadono {mld(camera.rimborsoDebito[0])} miliardi di prestiti da restituire, che diventano {mld(camera.rimborsoDebito[2])} nel 2029.</p>
        <p>Nel bilancio la missione «Debito pubblico» vale {bn(spesaFinale(m(34))[0])}: una parte degli interessi è scritta in altre missioni del bilancio.</p>
        <p>Il disavanzo dello Stato nel 2027 passa da {mld(deficit(governo, 0))} a {mld(deficit(camera, 0))} miliardi con le modifiche della Camera. Nel 2029 scende a {mld(deficit(camera, 2))}.</p>
        <p className={styles.note}>Il deficit di cui si parla in Europa è un altro calcolo, su tutta la pubblica amministrazione: l&apos;obiettivo del Governo è 3,4% del PIL nel 2027, 3,2% nel 2028 e 2,3% nel 2029.</p>
      </Theme>

      <Theme id="territori" n="7" name="Regioni e Comuni" heading={`A Regioni e Comuni ${mld(local[0])} miliardi, più della metà per la sanità`} v={local} governo={spesaFinaleGoverno(m(3))} unit={`Di cui ${mld(p("3.6").v[0])} per la sanità, ${mld(p("3.5").v[0])} alle autonomie speciali, ${mld(p("3.10").v[0] - p("3.10").rimborso[0])} agli enti locali`}>
        <p className={styles.note}>Sono esclusi {milioni(m(3).v[0] - local[0])} milioni di mutui a carico dello Stato restituiti nel 2027.</p>
        <Measures data={data} tema="territori" caption="Misure per Regioni e Comuni" />
        <h3>E le manovre delle Regioni?</h3>
        <p>Ogni Regione approva il proprio bilancio 2027-2029 per conto suo e non esiste ancora una fonte unica che li raccolga. Li aggiungeremo quando i testi approvati saranno pubblicati: fino ad allora non diamo numeri parziali.</p>
      </Theme>

      <section className={styles.section} id="metodo" aria-labelledby="metodo-title">
        <p className={styles.eyebrow}>Fonti e limiti</p>
        <h2 id="metodo-title">Da dove vengono i numeri</h2>
        <ul className={styles.prose}>
          <li>Gli importi sono stanziamenti di competenza: quanto lo Stato può impegnare, non quanto ha già pagato.</li>
          <li>Le tabelle delle misure riportano la cifra scritta nel comma. Non tutte sono soldi in più: alcune rifinanziano fondi che c&apos;erano già.</li>
          <li>Dove il comma non riporta un anno scriviamo «non previsto», non zero.</li>
          <li>Se il Senato cambia il testo, aggiorneremo la pagina con la legge pubblicata in Gazzetta Ufficiale.</li>
        </ul>
        <ul className={styles.sources}>
          {data.sources.map((s) => <li key={s.id}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></li>)}
        </ul>
      </section>
      <Altre path={PATH} />
      <StudyNewsletterCta />
    </main>
  );
}
