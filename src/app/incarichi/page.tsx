import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import dossier from "@/components/dossier/dossier.module.css";
import { euro, importo, numero, pct, uno } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { BarreCifre, ColonneCifre } from "@/components/grafici-cifre";
import { longDate } from "@/lib/format";
import { consulentiRegionaliSnapshot, getConsulentiRegionaliYear } from "@/lib/consulenti-regionali-snapshot";
import { consulentiSnapshot } from "@/lib/consulenti-snapshot";
import { getEditorialTopics } from "@/lib/integrated-editorial";
import { assertIncarichiOverviewScope } from "./overview";
import { nomeRegione, regioniUnite } from "./territori/regioni";
import styles from "./incarichi.module.css";

export const metadata = publicPageMetadata({
  path: "/incarichi",
  title: "Incarichi pubblici",
  description:
    "Quanti incarichi affida la pubblica amministrazione a consulenti esterni e a dipendenti pubblici, quanto risulta pagato e in quali Regioni. Dati annuali dal 2023.",
});

const data = assertIncarichiOverviewScope(consulentiSnapshot);
const esterni = data.externalAppointments;
const dipendenti = data.employeeAppointments;
const recente = data.latestYear;
// The strip and the shares use the last closed year: the current one is still filling up.
const e = esterni.filter((r) => r.year < recente).at(-1)!;
const d = dipendenti.filter((r) => r.year < recente).at(-1)!;
const parziale = { e: esterni.at(-1)!, d: dipendenti.at(-1)! };

/** What each list counts, in plain words. */
const UNITA: Readonly<Record<string, string>> = {
  "consulenze-legali": "incarichi ad avvocati esterni",
  pnrr: "incarichi per il PNRR",
  nominativi: "incarichi con nome e compenso",
  "personale-organi": "dipendenti pubblici, dove lavorano",
};

type Riga = Readonly<{ year: number; assignments: number; paidCents: number }>;
const incarichi = (righe: readonly Riga[]) => righe.map((r) => ({ id: r.year, sotto: String(r.year), valore: r.assignments, cifra: `${Math.round(r.assignments / 1000)}`, parziale: r.year === recente, scelta: r.year === e.year }));
const pagati = (righe: readonly Riga[]) => righe.map((r) => ({ id: r.year, sotto: String(r.year), valore: r.paidCents, cifra: `${Math.round(r.paidCents / 1e8)}`, parziale: r.year === recente, scelta: r.year === e.year }));

function Serie({ righe, chi }: Readonly<{ righe: readonly Riga[]; chi: string }>) {
  return (
    <div className={dossier.due}>
      <figure><figcaption>Migliaia di incarichi</figcaption><ColonneCifre etichetta={`Incarichi a ${chi}, migliaia`} punti={incarichi(righe)} /></figure>
      <figure><figcaption>Milioni di euro pagati finora</figcaption><ColonneCifre etichetta={`Pagato per gli incarichi a ${chi}, milioni di euro`} punti={pagati(righe)} /></figure>
    </div>
  );
}

function Quote({ titolo, voci }: Readonly<{ titolo: string; voci: readonly (readonly [string, number])[] }>) {
  const totale = voci.reduce((somma, [, n]) => somma + n, 0);
  return (
    <div>
      <h3 className={styles.titoletto}>{titolo}</h3>
      <ul className={dossier.barre}>
        {voci.map(([nome, n]) => <li key={nome}><span>{nome}</span><strong>{pct(n, totale)}</strong><i><b style={{ width: `${(100 * n) / totale}%` }} /></i><small>{numero(n)}</small></li>)}
      </ul>
    </div>
  );
}

export default function IncarichiPage() {
  const territori = getConsulentiRegionaliYear(e.year);
  const regioni = regioniUnite(territori.territories);
  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Quanti incarichi affida la pubblica amministrazione</h1>
        <p>Consulenze e collaborazioni date a persone e società esterne, e incarichi in più dati ai dipendenti pubblici, dal {esterni[0].year} al {recente}.</p>
      </header>
      <dl className="stat-strip">
        <div><dt>A esterni, {e.year}</dt><dd>{numero(e.assignments)}</dd><span className="stat-note">incarichi</span></div>
        <div><dt>Pagati a esterni</dt><dd>{importo(e.paidCents)}</dd><span className="stat-note">per gli incarichi del {e.year}</span></div>
        <div><dt>A dipendenti, {d.year}</dt><dd>{numero(d.assignments)}</dd><span className="stat-note">incarichi</span></div>
        <div><dt>Pagati a dipendenti</dt><dd>{importo(d.paidCents)}</dd><span className="stat-note">per gli incarichi del {d.year}</span></div>
      </dl>
      <Indice voci={[["esterni", "Esterni"], ["dipendenti", "Dipendenti"], ["chi", "Chi li riceve"], ["regioni", "Regioni"], ["approfondire", "Nomi e dettagli"], ["metodo", "Fonti"]]} />

      <Sezione id="esterni" titolo="Gli incarichi a persone e società esterne">
        <p>
          Nel {e.year} le amministrazioni hanno comunicato {numero(e.assignments)} incarichi a chi non è dipendente pubblico. Ne risultano conclusi {numero(e.completedAssignments)}, il {pct(e.completedAssignments, e.assignments)}.
        </p>
        <Serie righe={esterni} chi="esterni" />
        <p className={dossier.nota}>
          * Il {recente} è parziale: al {longDate(data.source.observedAt)} risultavano {numero(parziale.e.assignments)} incarichi e {importo(parziale.e.paidCents)} pagati. Gli importi seguono l&apos;anno in cui l&apos;incarico è stato dato e possono crescere quando arrivano altri pagamenti.
        </p>
        <details className="data-details">
          <summary>Tutti i numeri sugli esterni</summary>
          <div className="table-scroll" role="region" aria-label="Incarichi a esterni, anno per anno" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Anno</th><th scope="col" className="num">Incarichi</th><th scope="col" className="num">Conclusi</th><th scope="col" className="num">Pagato finora</th><th scope="col" className="num">Persone</th><th scope="col" className="num">Società e organizzazioni</th></tr></thead>
              <tbody>{esterni.map((r) => <tr key={r.year}><th scope="row">{r.year}{r.year === recente ? " (parziale)" : ""}</th><td className="num">{numero(r.assignments)}</td><td className="num">{numero(r.completedAssignments)}</td><td className="num">{euro(r.paidCents)}</td><td className="num">{numero(r.individualRecipients)}</td><td className="num">{numero(r.organizationRecipients)}</td></tr>).reverse()}</tbody>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="dipendenti" titolo="Gli incarichi ai dipendenti pubblici">
        <p>
          Sono incarichi svolti oltre al proprio lavoro, per la stessa amministrazione o per altri. Nel {d.year} sono stati {numero(d.assignments)}, {uno(d.assignments / e.assignments)} per ogni incarico a esterni, con {importo(d.paidCents)} pagati finora.
        </p>
        <Serie righe={dipendenti} chi="dipendenti" />
        <p className={dossier.nota}>* Il {recente} è parziale: {numero(parziale.d.assignments)} incarichi e {importo(parziale.d.paidCents)} pagati al {longDate(data.source.observedAt)}.</p>
        <details className="data-details">
          <summary>Tutti i numeri sui dipendenti</summary>
          <div className="table-scroll" role="region" aria-label="Incarichi a dipendenti, anno per anno" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Anno</th><th scope="col" className="num">Incarichi</th><th scope="col" className="num">Conclusi</th><th scope="col" className="num">Pagato finora</th><th scope="col" className="num">A dirigenti</th><th scope="col" className="num">Ad altri dipendenti</th></tr></thead>
              <tbody>{dipendenti.map((r) => <tr key={r.year}><th scope="row">{r.year}{r.year === recente ? " (parziale)" : ""}</th><td className="num">{numero(r.assignments)}</td><td className="num">{numero(r.completedAssignments)}</td><td className="num">{euro(r.paidCents)}</td><td className="num">{numero(r.managerAssignments)}</td><td className="num">{numero(r.nonManagerAssignments)}</td></tr>).reverse()}</tbody>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="chi" titolo={`Chi riceve gli incarichi, ${e.year}`}>
        <div className={dossier.due}>
          <Quote titolo="Destinatari esterni" voci={[["Persone", e.individualRecipients], ["Società e organizzazioni", e.organizationRecipients]]} />
          <Quote titolo="Incarichi ai dipendenti" voci={[["Dirigenti", d.managerAssignments], ["Altri dipendenti", d.nonManagerAssignments]]} />
        </div>
        <p className={dossier.nota}>Per gli esterni si contano i destinatari, che possono avere più incarichi. Per i dipendenti si contano gli incarichi.</p>
      </Sezione>

      <Sezione id="regioni" titolo={`Dove si paga di più per gli esterni, ${e.year}`}>
        <p>Importi pagati finora da tutte le amministrazioni pubbliche che la fonte attribuisce a ogni territorio, oltre all&apos;ente Regione.</p>
        <BarreCifre etichetta={`Pagato per incarichi a esterni per Regione, ${e.year}`} righe={regioni.map((r) => ({ id: r.territoryLabel, nome: nomeRegione(r.territoryLabel), valore: r.paidCents, cifra: importo(r.paidCents).replace(" milioni", " mln"), nota: `${numero(r.assignments)} incarichi` }))} />
        <p className={dossier.nota}>Gli importi dipendono anche da quanti abitanti e quante amministrazioni ha una Regione.</p>
        <p><Link href="/incarichi/territori" prefetch={false}>Tutti gli anni, Regione per Regione</Link></p>
      </Sezione>

      <Sezione id="approfondire" titolo="Nomi, compensi e atti">
        <p>Per una parte degli enti ci sono anche i singoli incarichi, raccolti dalle pagine di trasparenza. Sono elenchi parziali e non si sommano ai totali di questa pagina.</p>
        <ul className={styles.schede}>
          {getEditorialTopics("incarichi").map((t) => (
            <li key={t.slug}><Link href={`/${t.section}/${t.slug}`} prefetch={false}>{t.title}</Link><strong>{t.primaryMetric}</strong><small>{UNITA[t.slug] ?? t.primaryLabel}</small></li>
          ))}
        </ul>
        <p>Vedi anche <Link href="/incarichi/dettaglio" prefetch={false}>tutti gli elenchi disponibili</Link> e le <Link href="/spese/consulenze" prefetch={false}>consulenze dei ministeri</Link>.</p>
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          Ogni amministrazione comunica i propri incarichi e risponde di quello che scrive: chi non comunica non compare. “Pagato” è la somma versata alla data in cui i dati sono stati scaricati e può essere diversa dal compenso previsto dal contratto.
        </p>
        <p>
          Gli incarichi a esterni e quelli ai dipendenti riguardano gruppi diversi e non vanno sommati. Le spese per consulenze nel bilancio dello Stato seguono altre regole di conteggio.
        </p>
        <Fonti
          aggiornato={data.source.observedAt}
          nota={`${data.source.reuseTerms}.`}
          fonti={[
            { id: "italia", nome: "Consulenti pubblici, totali nazionali", ente: data.source.owner, url: data.source.landingUrl, periodo: `dal ${esterni[0].year} al ${recente}, parziale` },
            { id: "regioni", nome: "Consulenti pubblici, dati per Regione", ente: data.source.owner, url: consulentiRegionaliSnapshot.provenance.landingUrl, periodo: String(e.year) },
            { id: "licenza", nome: "Note legali e licenza", ente: data.source.owner, url: data.source.licenseUrl, periodo: "condizioni di riuso" },
          ]}
        />
      </Sezione>
    </main>
  );
}
