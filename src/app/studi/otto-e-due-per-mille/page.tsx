import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import { dueBreakdown, ottoBreakdown, type PerMilleSnapshot } from "@/lib/per-mille";
import { loadPerMille, PerMilleUnavailableError } from "@/lib/per-mille-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import { DueExplorer, OttoExplorer, type DueExplorerYear, type OttoExplorerYear } from "./per-mille-explorer";
import styles from "./per-mille.module.css";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

const PATH = "/studi/otto-e-due-per-mille";
const title = "8 e 2 per mille: dove vanno le scelte sulla dichiarazione dei redditi";
const description =
  "Quanto ricevono lo Stato, la Chiesa cattolica e le altre confessioni dall'8 per mille, anno per anno dal 2008, e quanto ricevono i partiti dal 2 per mille, con i dati ufficiali del Dipartimento delle Finanze.";

export const metadata = publicPageMetadata({
  path: "/studi/otto-e-due-per-mille",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

// One verified snapshot per instance, read at request time from dvns_snapshots.
export const dynamic = "force-dynamic";

const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const two = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const pct = (value: number, digits = 1) => `${value.toLocaleString("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
const euro = (value: number) => `${integer.format(value)} euro`;
const mld = (value: number) => `${two.format(value / 1e9)} miliardi`;
const mln = (value: number) => `${one.format(value / 1e6)} milioni`;

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <p className="eyebrow">Studio · Fisco e destinazioni IRPEF</p>
        <h1>8 e 2 per mille</h1>
        <p>Dati temporaneamente non disponibili: senza lo snapshot verificato non mostriamo numeri.</p>
      </div>
    </main>
  );
}

export default async function PerMilleStudy() {
  let data: PerMilleSnapshot;
  try {
    data = await loadPerMille();
  } catch (error) {
    if (error instanceof PerMilleUnavailableError) return <Unavailable />;
    throw error;
  }

  const closed = data.otto.years.filter((y) => !y.provisional);
  const latest = closed.at(-1)!;
  const first = closed[0];
  const view = ottoBreakdown(latest);
  const cei = view.rows.find((r) => r.id === "cei")!;
  const state = view.rows.find((r) => r.id === "stato")!;
  const nonExpressed = view.rows.reduce((acc, r) => acc + (r.nonExpressedAmount ?? 0), 0);
  const renounced = view.rows.filter((r) => r.nonExpressedAmount === 0);
  const provisional = data.otto.years.filter((y) => y.provisional);
  const lastProvisional = provisional.at(-1);
  const maxOtto = Math.max(...closed.map((y) => y.amount ?? 0));

  const due = data.due.years;
  const dueLatest = due.at(-1)!;
  const dueFirst = due[0];
  const dueView = dueBreakdown(dueLatest);
  const maxDue = Math.max(...due.map((y) => y.total.amount));
  const discrepancy = data.otto.discrepancies[0];

  const ottoYears: OttoExplorerYear[] = data.otto.years.map((y) => {
    const v = ottoBreakdown(y);
    return {
      payoutYear: y.payoutYear, taxYear: y.taxYear, provisional: y.provisional, amount: y.amount, participation: v.participation,
      split: y.rows.some((r) => r.expressedAmount !== null),
      rows: v.rows.map((r) => ({ id: r.id, name: r.name, choices: r.choices, shareOfChoices: r.shareOfChoices, amount: r.amount, shareOfAmount: r.shareOfAmount, nonExpressedAmount: r.nonExpressedAmount })),
      quotas: v.quotas,
    };
  });
  const dueYears: DueExplorerYear[] = due.map((y) => {
    const v = dueBreakdown(y);
    return {
      declarationYear: y.declarationYear, incomeYear: y.incomeYear, amountLabel: y.amountLabel, amount: y.total.amount, choices: y.total.choices,
      participation: v.participation, parties: v.parties.map((p) => ({ name: p.name, choices: p.choices, shareOfChoices: p.shareOfChoices, amount: p.amount, shareOfAmount: p.shareOfAmount })),
    };
  });

  const source = (id: string) => data.sources.find((s) => s.id === id)!;
  const cite = (id: string, label: string) => <a href={source(id).url} target="_blank" rel="noreferrer">{label}</a>;

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/studi">Studi</Link> <span aria-hidden="true">/</span> <span>8 e 2 per mille</span>
      </nav>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Studio · Fisco e destinazioni IRPEF · dati al {data.observedAt.split("-").reverse().join("/")}</p>
        <h1>{title}</h1>
        <p className={styles.dek}>
          Nel {latest.payoutYear} l&apos;8 per mille dell&apos;IRPEF ha ripartito {mld(latest.amount!)} di euro fra lo Stato e {view.rows.length - 1} confessioni
          religiose. Ha firmato solo il {pct(view.participation)} dei contribuenti, ma la quota di chi non sceglie viene divisa con le stesse
          proporzioni. Il 2 per mille ai partiti vale molto meno: {mln(dueLatest.total.amount)} di euro con le dichiarazioni {dueLatest.declarationYear}.
          Questi sono i numeri del Dipartimento delle Finanze, senza giudizi.
        </p>
        <dl className={styles.stats}>
          <div><dt>8 per mille ripartito nel {latest.payoutYear}</dt><dd>{two.format(latest.amount! / 1e9)} mld €</dd><span>redditi {latest.taxYear}</span></div>
          <div><dt>Contribuenti che scelgono</dt><dd>{pct(view.participation)}</dd><span>{integer.format(latest.validChoices)} su {integer.format(latest.contributors)}</span></div>
          <div><dt>Alla Chiesa cattolica</dt><dd>{pct(cei.shareOfAmount!)}</dd><span>dell&apos;importo {latest.payoutYear}, {pct(cei.shareOfChoices!)} delle scelte</span></div>
          <div><dt>2 per mille ai partiti</dt><dd>{one.format(dueLatest.total.amount / 1e6)} mln €</dd><span>dichiarazioni {dueLatest.declarationYear}, {pct(dueView.participation, 2)} dei contribuenti</span></div>
        </dl>
      </header>

      <section className={styles.section} id="come-funziona" aria-labelledby="come-funziona-title">
        <p className={styles.eyebrow}>01 · Come funziona</p>
        <h2 id="come-funziona-title">Chi non sceglie conta comunque</h2>
        <div className={styles.prose}>
          <p>
            Con la dichiarazione ogni contribuente può destinare l&apos;8 per mille dell&apos;IRPEF allo Stato o a una delle confessioni che hanno
            un&apos;intesa con lo Stato. Nel {latest.payoutYear}, per i redditi {latest.taxYear}, le scelte valide sono state {integer.format(latest.validChoices)}.
            Non hanno scelto {integer.format(latest.notExpressed)} contribuenti, il {pct((latest.notExpressed / latest.contributors) * 100)}.
          </p>
          <p>
            Il MEF spiega che «nel caso di scelte non espresse il riparto è effettuato nella stessa proporzione delle scelte espresse», salvo le
            confessioni che hanno rinunciato a quella quota ({cite("otto", "pagina dell'8 per mille")}). Così, nel {latest.payoutYear},{" "}
            {mld(nonExpressed)} di euro su {mld(latest.amount!)} vengono da chi non ha firmato:{" "}
            {pct((nonExpressed / latest.amount!) * 100)} del totale.
          </p>
          {renounced.length ? (
            <p>
              Nella tabella del {latest.payoutYear} ricevono zero dalle scelte non espresse: {renounced.map((r) => r.name).join(" e ")}.
            </p>
          ) : null}
        </div>
        <div className={styles.split}>
          <figure className={styles.figure}>
            <figcaption><strong>Scelte e soldi, {latest.payoutYear}</strong><span>Quota delle scelte espresse e quota dell&apos;importo totale</span></figcaption>
            <div className={styles.bars}>
              {view.rows.slice(0, 4).map((r) => (
                <div className={styles.barRow} key={r.id}>
                  <span>{r.name}</span>
                  <strong>{pct(r.shareOfChoices!)} · {pct(r.shareOfAmount!)}</strong>
                  <span className={styles.pair} aria-hidden="true">
                    <span className={styles.pairChoices} style={{ width: `${r.shareOfChoices}%` }} />
                    <span className={styles.pairMoney} style={{ width: `${r.shareOfAmount}%` }} />
                  </span>
                </div>
              ))}
            </div>
            <p className={styles.legend}><span className={styles.legendChoices}>Scelte</span><span className={styles.legendMoney}>Importo</span></p>
            <p className={styles.note}>
              Le due quote non coincidono per due motivi: le confessioni che rinunciano alle scelte non espresse lasciano la loro parte agli
              altri, e alla Chiesa cattolica si aggiunge un conguaglio di {euro(cei.adjustment ?? 0)} riferito al terzo anno precedente.
            </p>
          </figure>
          <div className={styles.callout}>
            <h3>Che cosa sono gli importi</h3>
            <p>
              Sono gli importi del riparto pubblicati dal MEF, non pagamenti verificati uno per uno. Per lo Stato il MEF avverte che sono
              «potenzialmente attribuibili in base alle scelte dei contribuenti, vale a dire al lordo delle riduzioni previste dalla normativa»:
              {" "}{euro(state.amount!)} nel {latest.payoutYear} non sono la somma che lo Stato ha effettivamente speso per quelle finalità.
            </p>
            <p>
              Per la Chiesa cattolica il meccanismo prevede un acconto e un conguaglio riferito al terzo anno precedente: nella tabella li
              sommiamo, come fa il totale del MEF.
            </p>
          </div>
        </div>
      </section>

      <section className={styles.section} id="otto-per-mille" aria-labelledby="otto-title">
        <p className={styles.eyebrow}>02 · 8 per mille anno per anno</p>
        <h2 id="otto-title">Scelte e importi per beneficiario, dal {first.payoutYear} al {lastProvisional?.payoutYear ?? latest.payoutYear}</h2>
        <div className={styles.prose}>
          <p>
            Le scelte fatte con i redditi di un anno vengono ripartite quattro anni dopo. Per le ripartizioni{" "}
            {provisional.map((y) => y.payoutYear).join(" e ")} il MEF pubblica solo scelte provvisorie: gli importi non sono ancora calcolati e
            qui restano vuoti, non a zero.
          </p>
        </div>
        <OttoExplorer years={ottoYears} initial={latest.payoutYear} />
        <figure className={styles.figure}>
          <figcaption><strong>Totale ripartito per anno</strong><span>Euro, anni di ripartizione {first.payoutYear}-{latest.payoutYear}</span></figcaption>
          <div className={styles.bars}>
            {closed.map((y) => (
              <div className={styles.barRow} key={y.payoutYear} data-otto-year={y.payoutYear}>
                <span>{y.payoutYear}</span>
                <strong>{mln(y.amount!)}</strong>
                <span className={styles.track} aria-hidden="true"><span className={styles.trackHigh} style={{ width: `${(y.amount! / maxOtto) * 100}%` }} /></span>
              </div>
            ))}
          </div>
        </figure>
      </section>

      <section className={styles.section} id="due-per-mille" aria-labelledby="due-title">
        <p className={styles.eyebrow}>03 · 2 per mille ai partiti</p>
        <h2 id="due-title">Quanto ricevono i partiti, dichiarazione per dichiarazione</h2>
        <div className={styles.prose}>
          <p>
            Dal 2014 il contribuente può destinare il 2 per mille dell&apos;IRPEF a un partito. Partecipano solo i partiti iscritti nel registro
            della Commissione di garanzia degli statuti. Il MEF calcola gli importi «in proporzione alla base imponibile dei contribuenti che
            hanno effettuato la scelta» ({cite("due", "pagina del 2 per mille")}): per questo la quota dei soldi di un partito può essere diversa
            dalla sua quota di scelte.
          </p>
          <p>
            Con le dichiarazioni {dueLatest.declarationYear} hanno scelto {integer.format(dueLatest.total.choices)} contribuenti, il{" "}
            {pct(dueView.participation, 2)}. Con le dichiarazioni {dueFirst.declarationYear} erano {integer.format(dueFirst.total.choices)}.
          </p>
        </div>
        <DueExplorer years={dueYears} initial={dueLatest.declarationYear} />
        <figure className={styles.figure}>
          <figcaption><strong>Totale del 2 per mille per anno di dichiarazione</strong><span>Euro</span></figcaption>
          <div className={styles.bars}>
            {due.map((y) => (
              <div className={styles.barRow} key={y.declarationYear} data-due-year={y.declarationYear}>
                <span>{y.declarationYear}{y.amountLabel === "teorico" ? " (teorico)" : ""}</span>
                <strong>{mln(y.total.amount)}</strong>
                <span className={styles.track} aria-hidden="true"><span className={styles.trackHigh} style={{ width: `${(y.total.amount / maxDue) * 100}%` }} /></span>
              </div>
            ))}
          </div>
          {dueFirst.paid ? (
            <p className={styles.note}>
              Per le dichiarazioni {dueFirst.declarationYear} il MEF distingue il 2 per mille teorico ({euro(dueFirst.total.amount)}), quanto è stato
              erogato nel {dueFirst.declarationYear} ({euro(dueFirst.paid.sameYear)}) e le somme erogate l&apos;anno dopo in base all&apos;art. 11 del
              D.L. 149/2013 ({euro(dueFirst.paid.followingYear)}). Per gli anni successivi pubblica il 2 per mille spettante.
            </p>
          ) : null}
        </figure>
      </section>

      <section className={styles.section} id="cinque-per-mille" aria-labelledby="cinque-title">
        <p className={styles.eyebrow}>04 · E il 5 per mille</p>
        <h2 id="cinque-title">Il 5 per mille è un&apos;altra scelta, con altri beneficiari</h2>
        <div className={styles.prose}>
          <p>
            Il 5 per mille va a enti del terzo settore, ricerca, Comuni e altre categorie, e lo pubblica l&apos;Agenzia delle Entrate
            ({cite("cinque", "elenco dei beneficiari")}). Lo abbiamo già integrato: gli aggregati per territorio dell&apos;anno finanziario 2024 sono
            in <Link href="/dati/ade-cinque-per-mille-territori-2024">5 per mille 2024 per territorio</Link>. Le tre destinazioni non si sommano:
            hanno beneficiari, regole e basi di calcolo diverse.
          </p>
        </div>
      </section>

      <section className={styles.section} id="metodo" aria-labelledby="metodo-title">
        <p className={styles.eyebrow}>05 · Metodo, limiti e fonti</p>
        <h2 id="metodo-title">Come abbiamo controllato i numeri</h2>
        <div className={styles.prose}>
          <ul>
            <li>
              I file sono gli export CSV ufficiali del Dipartimento delle Finanze, scaricati il {data.observedAt.split("-").reverse().join("/")} e
              vincolati con impronta SHA-256: se cambiano, la pubblicazione si ferma.
            </li>
            <li>
              Per ogni anno la somma delle scelte dei beneficiari coincide con il totale pubblicato. La somma degli importi coincide con il totale
              a meno di pochi euro di arrotondamento, come avverte il MEF. Le quote dello Stato per finalità sommano alle scelte per lo Stato.
            </li>
            <li>
              Le percentuali pubblicate dal MEF sono state ricalcolate dai valori: coincidono, con uno scarto di un centesimo di punto in due
              anni (Chiesa cattolica, ripartizioni 2010 e 2011), probabilmente per far sommare la colonna a 100.
            </li>
            {discrepancy ? (
              <li data-discrepancy={discrepancy.taxYear}>
                Per i redditi {discrepancy.taxYear} le due tabelle della stessa serie non coincidono: la tabella dei beneficiari somma{" "}
                {integer.format(discrepancy.beneficiariesChoices)} scelte, il riepilogo dei contribuenti ne indica{" "}
                {integer.format(discrepancy.contributorsValidChoices)}. Ognuna torna con i propri totali; mostriamo entrambe senza correggerle.
              </li>
            ) : null}
            <li>
              Le scelte degli ultimi due anni sono provvisorie. Per le dichiarazioni {dueLatest.declarationYear} il totale dei contribuenti
              usato dal MEF è un dato provvisorio riferito all&apos;anno di imposta {dueLatest.incomeYear - 1}.
            </li>
            <li>Gli importi sono in euro correnti, non corretti per l&apos;inflazione.</li>
          </ul>
        </div>
        <details className={styles.details}>
          <summary>Le note del MEF alla serie dell&apos;8 per mille</summary>
          <ul className={styles.notes}>
            {data.otto.notes.map((note) => <li key={note}>{note}</li>)}
          </ul>
        </details>
        <h3 className={styles.subtitle}>Fonti e licenza</h3>
        <ul className={styles.sources}>
          {data.sources.map((s) => (
            <li key={s.id}>
              <a href={s.url} target="_blank" rel="noreferrer">{s.label}</a>. {s.owner}. Licenza: {s.license}.
            </li>
          ))}
        </ul>
        <p className={styles.note}>
          Il Dipartimento delle Finanze dichiara che i dati statistici sulle dichiarazioni fiscali, tra cui l&apos;8 e il 2 per mille, sono aperti
          con licenza <a href={data.license.url} target="_blank" rel="noreferrer">Creative Commons 3.0</a>; la citazione richiesta è «{data.license.attribution}».
        </p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
