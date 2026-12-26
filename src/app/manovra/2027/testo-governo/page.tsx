import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import { amendmentsHref, amendmentsLabel, articleOf, mln, money, pct, stateValue, type Manovra2027Snapshot, type Series } from "@/lib/manovra-2027";
import { loadManovra2027, Manovra2027UnavailableError } from "@/lib/manovra-2027-store";
import type { ArticleCount } from "@/lib/manovra-emendamenti";
import { EmendamentiSnapshotUnavailableError, loadEmendamentiView } from "@/lib/manovra-emendamenti-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import { Diverge, MacroChart, MissionsExplorer, MultiYearExplorer } from "./manovra-2027-explorer";
import styles from "./manovra-2027.module.css";

const PATH = "/manovra/2027/testo-governo";
const title = "La manovra 2027 nel testo del Governo";
const description =
  "Il disegno di legge di bilancio 2027 presentato dal Governo a ottobre 2026, voce per voce: crescita, deficit e debito, saldi del bilancio dello Stato, entrate per imposta, le 34 missioni, le misure principali con gli effetti 2027-2029 e i Ministeri. Ogni numero dai dossier della Camera.";

export const metadata = publicPageMetadata({
  path: PATH,
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

// One verified snapshot per instance, read at request time from dvns_snapshots.
export const dynamic = "force-dynamic";

const DATE = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const day = (iso: string) => DATE.format(new Date(`${iso}T00:00:00Z`));

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <h1>{title}</h1>
        <p>Dati temporaneamente non disponibili: senza lo snapshot verificato non mostriamo numeri.</p>
        <p><Link href="/parlamento/emendamenti">Vai agli emendamenti alla manovra</Link></p>
      </div>
    </main>
  );
}

type AmendmentLinks = { byArticle: Record<string, ArticleCount>; sittingDate: string };

/** The amendments snapshot is optional here: without it the page shows the bill, not the proposals. */
async function loadAmendmentLinks(articles: Set<number>): Promise<AmendmentLinks | null> {
  try {
    const view = await loadEmendamentiView();
    const byArticle: Record<string, ArticleCount> = {};
    for (const article of articles) if (view.byArticle[article]) byArticle[String(article)] = view.byArticle[article];
    return { byArticle, sittingDate: view.act.sittingDate };
  } catch (error) {
    if (error instanceof EmendamentiSnapshotUnavailableError) return null;
    throw error;
  }
}

function point(series: Series[], id: string, year: number): number {
  const value = series.find((s) => s.id === id)?.points.find((p) => p.year === year)?.value;
  if (value === undefined) throw new Error(`manovra 2027: ${id} ${year} assente`);
  return value;
}

export default async function Manovra2027Page() {
  let data: Manovra2027Snapshot;
  try {
    data = await loadManovra2027();
  } catch (error) {
    if (error instanceof Manovra2027UnavailableError) return <Unavailable />;
    throw error;
  }
  const s = data.series;
  const referenced = new Set([...data.misure, ...data.pluriennali].map((m) => articleOf(m.ref)).filter((a): a is number => a !== null));
  const amendments = await loadAmendmentLinks(referenced);
  const amendmentNote = (ref: string) => {
    const article = articleOf(ref);
    const count = article === null ? undefined : amendments?.byArticle[String(article)];
    return article !== null && count ? <> · <Link href={amendmentsHref(article)} prefetch={false} data-amendments-link={article}>{amendmentsLabel(count)}</Link></> : null;
  };
  const mostAmended = amendments
    ? [...data.misure, ...data.pluriennali]
        .map((m) => ({ label: m.label, ref: m.ref, article: articleOf(m.ref) }))
        .filter((m): m is { label: string; ref: string; article: number } => m.article !== null && Boolean(amendments.byArticle[String(m.article)]))
        .filter((m, i, all) => all.findIndex((x) => x.article === m.article) === i)
        .sort((a, b) => amendments.byArticle[String(b.article)].modifying - amendments.byArticle[String(a.article)].modifying)
        .slice(0, 8)
    : [];
  const rec = data.reconciliation;
  const source = (id: string) => data.sources.find((x) => x.id === id)!;
  const cite = (id: string, page: string) => <a href={source(id).url} target="_blank" rel="noreferrer">{id === "sintesi" ? "dossier di sintesi" : "dossier sulle misure"}, {page}</a>;

  const flow = [
    { id: "sezione1", label: "Prima sezione: le norme della legge", value: rec.sezioni.sezioneI },
    { id: "sezione2", label: "Seconda sezione: rifinanziamenti e tagli alle tabelle", value: rec.sezioni.sezioneII },
    { id: "retroazione", label: "Più gettito per la crescita indotta", value: stateValue(data, "retroazione") },
    { id: "interessi", label: "Più interessi sul debito", value: stateValue(data, "interessi") },
  ];
  const flowMax = Math.max(...flow.map((f) => Math.abs(f.value)));
  const titles = data.entrate.filter((r) => r.parent === null);
  const taxes = data.entrate.filter((r) => r.parent !== null);
  const taxMax = Math.max(...taxes.map((r) => Math.abs(r.ddl)));
  const better = data.misure.filter((m) => m.mln > 0);
  const worse = data.misure.filter((m) => m.mln < 0).sort((a, b) => a.mln - b.mln);
  const measureMax = Math.max(...data.misure.filter((m) => m.id !== "bonusEdilizi").map((m) => Math.abs(m.mln)));
  const ministryMax = Math.max(...data.ministeri.map((m) => Math.abs(m.ddl)));
  const superbonus = data.misure.find((m) => m.id === "bonusEdilizi")!;
  const irpef = taxes.find((r) => r.id === "irpef")!;
  const ires = taxes.find((r) => r.id === "ires")!;
  const defence = data.ministeri.find((m) => m.id === "difesa")!;
  const mef = data.ministeri.find((m) => m.id === "mef")!;
  const m11 = data.missioni.find((m) => m.id === "M11")!;
  const measure = (id: string) => data.misure.find((m) => m.id === id)!.mln;
  const superbonusLater = data.pluriennali.find((m) => m.id === "superbonus")!.years.find((y) => y.year === 2028)!.mln ?? 0;

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/manovra">Manovra</Link> <span aria-hidden="true">/</span> <Link href="/manovra/2027" prefetch={false}>2027</Link> <span aria-hidden="true">/</span> <span>Testo del Governo</span>
      </nav>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Legge di bilancio 2027 · {data.act.id} · dati al {day(data.observedAt)}</p>
        <h1>{title}</h1>
        <p className={styles.dek}>
          Il disegno di legge di bilancio per il 2027 ha {data.act.articles} articoli ed è stato presentato alla Camera il 30 ottobre 2026. Questa pagina legge quel testo: il quadro macro, i saldi, le imposte che salgono e scendono, le 34 missioni della spesa, le misure con gli effetti
          dal 2027 al 2029 e i Ministeri. Ogni numero viene dai dossier del Servizio Studi della Camera e porta la pagina da cui è preso.
        </p>
        <p className={styles.callout}>
          <strong>La Camera ha cambiato il testo il 22 dicembre 2026.</strong> I numeri aggiornati sono nella pagina{" "}
          <Link href="/manovra/2027" prefetch={false}>Manovra 2027</Link>.
        </p>
        <dl className={styles.stats}>
          <div><dt>Deficit 2027</dt><dd>{pct(point(s, "deficit", 2027))}</dd><span>del PIL; {pct(point(s, "deficitSenzaClausola", 2027))} senza la clausola per difesa ed energia</span></div>
          <div><dt>Debito/PIL 2027</dt><dd>{pct(point(s, "debitoPil", 2027))}</dd><span>sale da {pct(point(s, "debitoPil", 2026))} nel 2026</span></div>
          <div><dt>Effetto sul PIL 2027</dt><dd>{pct(point(s, "impattoPil", 2027), true)}</dd><span>crescita programmatica {pct(point(s, "crescitaProgrammatica", 2027))}</span></div>
          <div><dt>Manovra sul saldo 2027</dt><dd>{money(rec.sezioni.manovra, true)}</dd><span>miglioramento del bilancio dello Stato, prima e seconda sezione</span></div>
        </dl>
      </header>

      <section className={styles.section} aria-labelledby="iter">
        <p className={styles.eyebrow}>A che punto è</p>
        <h2 id="iter">L&apos;iter: Camera, Senato, approvazione entro il 31 dicembre</h2>
        <ol className={styles.iter} data-iter>
          {data.iter.map((step) => (
            <li key={step.id} data-status={step.status}>
              <strong>{step.status === "done" ? "Fatto" : step.status === "current" ? "In corso" : "Prossimo"}</strong>
              <span>{step.label}</span>
              <span className={styles.note}>{step.date ? day(step.date) : "data da fissare"}</span>
            </li>
          ))}
        </ol>
        <p className={styles.note}>
          Fonte: <a href={data.act.url} target="_blank" rel="noreferrer">scheda dell&apos;atto {data.act.id} sul sito della Camera</a>. In Commissione sono state presentate
          migliaia di proposte di modifica: le trovi tutte, con firmatari e articoli, nella pagina <Link href="/parlamento/emendamenti">emendamenti alla manovra</Link>.
        </p>
      </section>

      <section className={styles.section} aria-labelledby="quadro">
        <p className={styles.eyebrow}>Il quadro</p>
        <h2 id="quadro">Crescita debole, deficit sopra il 3% per la difesa e l&apos;energia</h2>
        <div className={styles.prose}>
          <p>
            Senza manovra il PIL crescerebbe dello {pct(point(s, "crescitaTendenziale", 2027))} nel 2027; con le misure il Governo stima {pct(point(s, "crescitaProgrammatica", 2027))}.
            Il deficit sale al {pct(point(s, "deficit", 2027))} del PIL perché l&apos;Italia attiva la clausola nazionale di salvaguardia, che nel 2027 e nel 2028 consente più deficit
            per spese di difesa ed energia: senza, il deficit sarebbe al {pct(point(s, "deficitSenzaClausola", 2027))}. Il debito arriva al {pct(point(s, "debitoPil", 2027))} del PIL,
            gli interessi a {money(point(s, "interessi", 2027) * 1000)} nel 2027 e a {money(point(s, "interessi", 2029) * 1000)} nel 2029.
          </p>
        </div>
        <MacroChart series={s} />
        <p className={styles.note}>Fonti: {cite("sintesi", "pp. 6-7 e 12")}; {cite("misure", "p. 1")}. Le previsioni sono del Governo (DPFP, ottobre 2026).</p>
      </section>

      <section className={styles.section} aria-labelledby="saldi">
        <p className={styles.eyebrow}>Il bilancio dello Stato 2027</p>
        <h2 id="saldi">Da dove viene il miglioramento di {money(rec.sezioni.conEffettiIndotti)}</h2>
        <div className={styles.prose}>
          <p>
            Nel 2027 lo Stato prevede {money(stateValue(data, "entrateFinali"))} di entrate finali e {money(stateValue(data, "speseFinali"))} di spese finali: il saldo netto da finanziare è
            di {money(stateValue(data, "saldoNetto2027"))}. La manovra lo migliora. Le norme della prima sezione valgono {money(rec.sezioni.sezioneI, true)}, soprattutto perché i crediti del
            superbonus maturati nel 2023 vengono spalmati in dieci anni ({money(superbonus.mln, true)} nel 2027). La seconda sezione, che rifinanzia le leggi di spesa, pesa {money(rec.sezioni.sezioneII, true)}.
          </p>
        </div>
        <div className={styles.flow} data-flow>
          {flow.map((f) => (
            <div key={f.id} className={styles.flowRow}>
              <span>{f.label}</span>
              <Diverge value={f.value} max={flowMax} />
              <strong>{money(f.value, true)}</strong>
            </div>
          ))}
          <div className={`${styles.flowRow} ${styles.flowTotal}`}>
            <span>Effetto complessivo sul saldo netto</span>
            <span />
            <strong data-flow-total>{money(rec.sezioni.conEffettiIndotti, true)}</strong>
          </div>
        </div>
        <p className={styles.note}>
          Prima e seconda sezione insieme danno {money(rec.sezioni.manovra, true)} (il dossier scrive «2,3 miliardi»); con la retroazione fiscale e gli interessi {money(rec.sezioni.conEffettiIndotti, true)} («3,2 miliardi»).
          A parte, {money(stateValue(data, "clausolaEnergia"))} di indebitamento della clausola per l&apos;energia finanziano interventi già previsti, tra cui misure PNRR. Fonte: {cite("sintesi", data.pages.misure)}.
        </p>
      </section>

      <section className={styles.section} aria-labelledby="entrate">
        <p className={styles.eyebrow}>Le entrate</p>
        <h2 id="entrate">Meno IRPEF, più tasse su banche, assicurazioni ed energia</h2>
        <div className={styles.prose}>
          <p>
            L&apos;effetto netto della manovra sulle entrate finali è piccolo ({mln(titles.reduce((a, r) => a + r.ddl, 0), true)} milioni), ma sotto si muove molto: l&apos;IRPEF scende di {mln(Math.abs(irpef.ddl))} milioni,
            l&apos;IRES sale di {mln(ires.ddl)}. Le misure che lo spiegano sono più sotto, anno per anno.
          </p>
        </div>
        <div className={styles.tableScroll} role="region" aria-label="Entrate dello Stato" tabIndex={0}>
          <table className={styles.table} data-table="entrate">
            <caption>Entrate finali dello Stato 2027, milioni di euro: bilancio a legislazione vigente (BLV) ed effetto del disegno di legge</caption>
            <thead><tr><th scope="col">Voce</th><th scope="col" className={styles.num}>BLV</th><th scope="col" className={styles.num}>Effetto ddl</th><th scope="col" className={styles.barCol}><span className="sr-only">Barra</span></th></tr></thead>
            <tbody>
              {titles.map((t) => [
                <tr key={t.id}><th scope="row">{t.label}</th><td className={styles.num}><strong>{mln(t.blv)}</strong></td><td className={styles.num}><strong>{mln(t.ddl, true)}</strong></td><td className={styles.barCol} /></tr>,
                ...data.entrate.filter((r) => r.parent === t.id).map((r) => (
                  <tr key={r.id} className={styles.childRow}><th scope="row">{r.label}</th><td className={styles.num}>{mln(r.blv)}</td><td className={styles.num}>{mln(r.ddl, true)}</td><td className={styles.barCol}><Diverge value={r.ddl} max={taxMax} /></td></tr>
                )),
              ])}
              <tr><th scope="row">Entrate finali</th><td className={styles.num} colSpan={2}><strong>{mln(stateValue(data, "entrateFinali"))}</strong></td><td className={styles.barCol} /></tr>
            </tbody>
          </table>
        </div>
        <p className={styles.note}>Fonte: {cite("sintesi", data.pages.entrate)}. I titoli ricostruiscono le entrate finali ({mln(rec.entrate.rebuilt)}); le singole imposte differiscono dal loro titolo di qualche milione per arrotondamento.</p>
      </section>

      <section className={styles.section} aria-labelledby="missioni">
        <p className={styles.eyebrow}>La spesa per missione</p>
        <h2 id="missioni">Le 34 missioni: dove la manovra aggiunge e dove toglie</h2>
        <div className={styles.prose}>
          <p>
            Lo spostamento più grande è nella missione {m11.label.toLowerCase()} ({mln(m11.ddl, true)} milioni): sono i crediti del superbonus rinviati. Crescono invece difesa,
            trasporti, fondi da ripartire e politiche sociali. Le missioni sommano {mln(rec.missioni.rebuilt)} milioni compreso il rimborso del debito (il dossier: {mln(rec.missioni.published)}).
          </p>
        </div>
        <MissionsExplorer missions={data.missioni} />
        <p className={styles.note}>Fonte: {cite("sintesi", data.pages.missioni)}. Le righe «di cui» sono parte della missione sopra e non si sommano.</p>
      </section>

      <section className={styles.section} aria-labelledby="misure">
        <p className={styles.eyebrow}>Le misure principali</p>
        <h2 id="misure">Le misure che pesano di più sul 2027</h2>
        <p className={styles.prose}>Effetto sul saldo netto da finanziare del 2027, in milioni. «art.» indica una norma della prima sezione; la sigla di un Ministero un rifinanziamento della seconda.</p>
        <div className={styles.measures} data-measures>
          <section aria-labelledby="meglio">
            <h3 id="meglio">Migliorano i conti</h3>
            <ul className={styles.measureList}>
              {better.map((m) => (
                <li key={m.id} data-measure-2027={m.id}>
                  <span>{m.label}</span><strong>{money(m.mln, true)}</strong>
                  <Diverge value={Math.min(m.mln, measureMax)} max={measureMax} />
                  <small>{m.ref} · {m.section === "I" ? "prima sezione" : "seconda sezione"}{m.id === "bonusEdilizi" ? " · barra tagliata: fuori scala" : ""}{amendmentNote(m.ref)}</small>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="peggio">
            <h3 id="peggio">Costano</h3>
            <ul className={styles.measureList}>
              {worse.map((m) => (
                <li key={m.id} data-measure-2027={m.id}>
                  <span>{m.label}</span><strong>{money(m.mln, true)}</strong>
                  <Diverge value={m.mln} max={measureMax} />
                  <small>{m.ref} · {m.section === "I" ? "prima sezione" : "seconda sezione"}{amendmentNote(m.ref)}</small>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <p className={styles.note}>Fonte: {cite("sintesi", data.pages.misure)}. È una selezione del dossier, non l&apos;elenco completo: la somma delle righe non dà il totale della manovra.</p>
      </section>

      <section className={styles.section} aria-labelledby="anni">
        <p className={styles.eyebrow}>Anno per anno</p>
        <h2 id="anni">{data.pluriennali.length} misure dal 2027 al 2029</h2>
        <div className={styles.prose}>
          <p>
            Molte misure cambiano peso negli anni. Il bollo auto gratis per una vettura fino a 80 kW parte dal 2028; il rinvio dei crediti del superbonus fa risparmiare
            nel 2027 ma costa {money(Math.abs(superbonusLater))} l&apos;anno dal 2028 al 2036; il gettito anticipato dalle banche nel 2027 si restituisce in parte nel 2029. Filtra per ambito e scegli l&apos;anno.
          </p>
        </div>
        <MultiYearExplorer rows={data.pluriennali} amendments={amendments?.byArticle ?? null} />
        <p className={styles.note}>
          Fonte: {cite("misure", "pp. 2-11")}, che riporta gli effetti indicati dalla relazione tecnica. Questi importi non si sommano con quelli della sezione precedente: misurano saldi diversi.
        </p>
      </section>

      {mostAmended.length ? (
        <section className={styles.section} aria-labelledby="emendate">
          <p className={styles.eyebrow}>In Commissione</p>
          <h2 id="emendate">Le misure su cui si concentrano gli emendamenti</h2>
          <p className={styles.prose}>
            Proposte di modifica depositate in Commissione Bilancio (fascicolo del {day(amendments!.sittingDate)}) sugli articoli delle misure di questa pagina.
            Separiamo le proposte che modificano l&apos;articolo da quelle che chiedono di inserire un articolo nuovo dopo di esso, spesso su temi diversi.
          </p>
          <div className={styles.tableScroll} role="region" aria-label="Emendamenti per misura" tabIndex={0}>
            <table className={styles.table} data-table="emendate">
              <caption>Proposte di modifica per articolo, ordinate per quelle che modificano l&apos;articolo</caption>
              <thead><tr><th scope="col">Misura</th><th scope="col">Articolo</th><th scope="col" className={styles.num}>Lo modificano</th><th scope="col" className={styles.num}>Articoli aggiuntivi</th><th scope="col" className={styles.num}>Inammissibili</th></tr></thead>
              <tbody>
                {mostAmended.map((m) => {
                  const c = amendments!.byArticle[String(m.article)];
                  return (
                    <tr key={m.article} data-amended-article={m.article}>
                      <th scope="row">{m.label}</th>
                      <td><Link href={amendmentsHref(m.article)} prefetch={false}>art. {m.article}</Link></td>
                      <td className={styles.num}>{mln(c.modifying)}</td>
                      <td className={styles.num}>{mln(c.additional)}</td>
                      <td className={styles.num}>{mln(c.inadmissible)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className={styles.note}>
            Fonte: fascicolo delle proposte emendative della V Commissione, Camera dei deputati. Un articolo contiene spesso più misure: i conteggi sono per articolo, non per singola misura.
            Tutte le proposte, con firmatari ed esiti, nella pagina <Link href="/parlamento/emendamenti">emendamenti alla manovra</Link>.
          </p>
        </section>
      ) : null}

      <section className={styles.section} aria-labelledby="ministeri">
        <p className={styles.eyebrow}>I Ministeri</p>
        <h2 id="ministeri">Difesa {mln(defence.ddl, true)} milioni, Economia {mln(mef.ddl, true)}</h2>
        <div className={styles.prose}>
          <p>
            La spesa finale della Difesa sale a {money(defence.total)} ({pct((100 * defence.ddl) / defence.blv, true)}), con {money(Math.abs(measure("difesaInvestimenti")))} per gli investimenti pluriennali e {money(Math.abs(measure("difesaFunzionamento")))} per il funzionamento.
            Il Lavoro cresce di {mln(data.ministeri.find((m) => m.id === "lavoro")!.ddl)} milioni (madri lavoratrici, congedi, carta sanitaria per gli anziani, uscita dal lavoro).
            L&apos;Economia scende di {money(Math.abs(mef.ddl))}, per l&apos;effetto contabile del superbonus.
          </p>
        </div>
        <div className={styles.tableScroll} role="region" aria-label="Spesa finale dei Ministeri" tabIndex={0}>
          <table className={styles.table} data-table="ministeri">
            <caption>Spesa finale dei Ministeri 2027, milioni di euro</caption>
            <thead><tr><th scope="col">Ministero</th><th scope="col" className={styles.num}>BLV</th><th scope="col" className={styles.num}>Manovra</th><th scope="col" className={styles.num}>Totale</th><th scope="col" className={styles.barCol}><span className="sr-only">Barra</span></th></tr></thead>
            <tbody>
              {data.ministeri.map((m) => (
                <tr key={m.id}><th scope="row">{m.label}</th><td className={styles.num}>{mln(m.blv)}</td><td className={styles.num}>{mln(m.ddl, true)}</td><td className={styles.num}>{mln(m.total)}</td><td className={styles.barCol}><Diverge value={m.ddl} max={ministryMax} /></td></tr>
              ))}
              <tr><th scope="row">Spese finali</th><td className={styles.num}><strong>{mln(data.ministeriTotal.blv)}</strong></td><td className={styles.num}><strong>{mln(data.ministeriTotal.ddl, true)}</strong></td><td className={styles.num}><strong>{mln(data.ministeriTotal.total)}</strong></td><td className={styles.barCol} /></tr>
            </tbody>
          </table>
        </div>
        <p className={styles.note}>Fonte: {cite("sintesi", data.pages.ministeri)}. {data.ministeriNote}.</p>
      </section>

      <section className={styles.section} aria-labelledby="metodo">
        <p className={styles.eyebrow}>Metodo e fonti</p>
        <h2 id="metodo">Come abbiamo controllato i numeri</h2>
        <ul className={styles.prose}>
          <li>Ogni valore è letto dalla frase o dalla cella del dossier e confrontato con il PDF bloccato per SHA-256: se il testo cambia, la pagina non si aggiorna.</li>
          <li>Le tabelle devono tornare: i tre titoli di entrata danno {mln(rec.entrate.rebuilt)} milioni, le 34 missioni {mln(rec.missioni.rebuilt)}, i Ministeri {mln(rec.ministeri.total)} (tabella: {mln(data.ministeriTotal.total)}). Gli scarti sono arrotondamenti al milione.</li>
          <li>Quando il dossier non indica un anno, mostriamo «non indicato», mai zero.</li>
          {data.notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
        <ol className={styles.sources}>
          {data.sources.map((src) => <li key={src.id}><a href={src.url} target="_blank" rel="noreferrer">{src.label}</a>. {src.license}.</li>)}
        </ol>
        <div className={styles.links}>
          <Link href="/parlamento/emendamenti" className="btn btn-primary">Gli emendamenti alla manovra</Link>
          <Link href="/manovra" className="btn btn-secondary">Manovra a confronto con gli anni passati</Link>
        </div>
      </section>
    </main>
  );
}
