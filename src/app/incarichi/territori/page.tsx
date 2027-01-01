import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import dossier from "@/components/dossier/dossier.module.css";
import { euro, importo, numero, pct } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { BarreCifre, ColonneCifre, SceltaAnno } from "@/components/grafici-cifre";
import { longDate } from "@/lib/format";
import {
  consulentiRegionaliSnapshot as snapshot,
  getConsulentiRegionaliYear,
} from "@/lib/consulenti-regionali-snapshot";
import { nomeRegione, regioniUnite } from "./regioni";

type SearchValue = string | string[] | undefined;
type PageProps = {
  searchParams: Promise<{ anno?: SearchValue }>;
};

export const metadata = publicPageMetadata({
  path: "/incarichi/territori",
  title: "Consulenze e incarichi esterni per territorio",
  description:
    "Incarichi affidati dalle pubbliche amministrazioni a persone e società esterne, Regione per Regione: quanti sono, quanto risulta pagato e come cambiano dal 2023.",
});

function one(value: SearchValue): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function parseYear(raw: string | undefined): { year?: number; error: string | null } {
  if (raw === undefined || raw === "") return { year: undefined, error: null };
  if (!/^\d{4}$/.test(raw)) {
    return { year: undefined, error: "L'anno deve essere indicato con quattro cifre." };
  }
  const year = Number(raw);
  if (!snapshot.years.some((item) => item.year === year)) {
    return {
      year: undefined,
      error: `Il ${year} non è disponibile. Anni disponibili: ${snapshot.years.map((item) => item.year).join(", ")}.`,
    };
  }
  return { year, error: null };
}

export default async function IncarichiTerritoriPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const { year: requestedYear, error } = parseYear(one(params.anno));
  const selected = getConsulentiRegionaliYear(requestedYear);
  const recente = snapshot.latestYear;
  const parziale = selected.year === recente;
  const regioni = regioniUnite(selected.territories);
  const doppie = regioni.filter((r) => r.etichette > 1);
  const prime = regioni[0].paidCents + regioni[1].paidCents;
  const punti = (valore: (y: (typeof snapshot.years)[number]) => number, scala: number) => snapshot.years.map((y) => ({ id: y.year, sotto: String(y.year), valore: valore(y), cifra: numero(valore(y) / scala), parziale: y.year === recente, scelta: y.year === selected.year }));

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Quanto si spende per gli incarichi esterni, Regione per Regione</h1>
        <p>Consulenze e collaborazioni che le amministrazioni pubbliche affidano a persone e società esterne, divise per territorio.</p>
      </header>
      {error ? (
        <div className="notice warning-notice" role="alert">
          <strong>Anno non valido</strong>
          <p>{error} Qui sotto trovi il {selected.year}.</p>
        </div>
      ) : null}
      <SceltaAnno anni={snapshot.years.map((y) => y.year).reverse()} scelto={selected.year} parziale={recente} href={(anno) => `/incarichi/territori?anno=${anno}`} />
      <dl className="stat-strip" data-testid="territori-summary">
        <div><dt>Pagato, {selected.year}{parziale ? " parziale" : ""}</dt><dd data-testid="territori-total">{importo(selected.paidCents)}</dd><span className="stat-note">{euro(selected.paidCents)}</span></div>
        <div><dt>Incarichi</dt><dd>{numero(selected.assignments)}</dd><span className="stat-note">dati nel {selected.year}</span></div>
        <div><dt>Prime due Regioni</dt><dd>{pct(prime, selected.paidCents)}</dd><span className="stat-note">{nomeRegione(regioni[0].territoryLabel)} e {nomeRegione(regioni[1].territoryLabel)}, sul totale pagato</span></div>
      </dl>
      {parziale ? (
        <p className={dossier.nota} data-testid="territori-partial-year">Il {recente} arriva fino al {longDate(snapshot.provenance.observedAt)}: i numeri possono ancora crescere e non si confrontano con gli anni interi.</p>
      ) : null}
      <Indice voci={[["regioni", "Regioni"], ["anni", "Anni"], ["metodo", "Fonti"]]} />

      <Sezione id="regioni" titolo={`Le Regioni nel ${selected.year}`}>
        <p>Il totale comprende tutte le amministrazioni pubbliche che la fonte attribuisce al territorio, oltre all&apos;ente Regione.</p>
        <BarreCifre etichetta={`Pagato per incarichi a esterni per Regione, ${selected.year}`} righe={regioni.map((r) => ({ id: r.territoryLabel, nome: nomeRegione(r.territoryLabel), valore: r.paidCents, cifra: importo(r.paidCents).replace(" milioni", " mln"), nota: `${numero(r.assignments)} incarichi` }))} />
        <p className={dossier.nota}>
          Gli importi dipendono anche da quanti abitanti e quante amministrazioni ha una Regione.
          {doppie.length > 0 && ` La fonte scrive ${doppie.map((r) => nomeRegione(r.territoryLabel)).join(" e ")} in due modi diversi: qui le due righe sono unite.`}
        </p>
        <details className="data-details">
          <summary>Tutti i numeri del {selected.year}</summary>
          <div className="table-scroll" role="region" aria-label={`Incarichi esterni per Regione, ${selected.year}`} tabIndex={0} data-testid="territori-table">
            <table className="table">
              <thead><tr><th scope="col">Regione</th><th scope="col" className="num">Incarichi</th><th scope="col" className="num">Conclusi</th><th scope="col" className="num">Pagato finora</th><th scope="col" className="num">Incarichi a persone</th><th scope="col" className="num">Incarichi a società e organizzazioni</th></tr></thead>
              <tbody>
                {regioni.map((r) => <tr key={r.territoryLabel}><th scope="row">{nomeRegione(r.territoryLabel)}</th><td className="num">{numero(r.assignments)}</td><td className="num">{numero(r.completedAssignments)}</td><td className="num">{euro(r.paidCents)}</td><td className="num">{numero(r.individualRecipients)}</td><td className="num">{numero(r.organizationRecipients)}</td></tr>)}
              </tbody>
              <tfoot><tr><th scope="row">Italia</th><td className="num">{numero(selected.assignments)}</td><td className="num">{numero(regioni.reduce((s, r) => s + r.completedAssignments, 0))}</td><td className="num">{euro(selected.paidCents)}</td><td className="num">{numero(regioni.reduce((s, r) => s + r.individualRecipients, 0))}</td><td className="num">{numero(regioni.reduce((s, r) => s + r.organizationRecipients, 0))}</td></tr></tfoot>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="anni" titolo={`In Italia dal ${snapshot.years[0].year}`}>
        <div className={dossier.due}>
          <figure><figcaption>Migliaia di incarichi</figcaption><ColonneCifre etichetta="Incarichi a esterni in Italia, migliaia" punti={punti((y) => y.assignments, 1000)} /></figure>
          <figure><figcaption>Milioni di euro pagati finora</figcaption><ColonneCifre etichetta="Pagato per incarichi a esterni in Italia, milioni di euro" punti={punti((y) => y.paidCents, 1e8)} /></figure>
        </div>
        <p className={dossier.nota}>* Anno parziale. Gli importi seguono l&apos;anno in cui l&apos;incarico è stato dato: quelli degli anni recenti possono crescere quando arrivano altri pagamenti.</p>
        <details className="data-details">
          <summary>Pagato in ogni Regione, anno per anno</summary>
          <div className="table-scroll" role="region" aria-label="Pagato per incarichi esterni, per Regione e anno" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Regione</th>{snapshot.years.map((y) => <th key={y.year} scope="col" className="num">{y.year}{y.year === recente ? "*" : ""}</th>)}</tr></thead>
              <tbody>
                {regioni.map((r) => (
                  <tr key={r.territoryLabel}><th scope="row">{nomeRegione(r.territoryLabel)}</th>{snapshot.years.map((y) => {
                    const riga = regioniUnite(y.territories).find((x) => x.territoryLabel === r.territoryLabel);
                    return <td key={y.year} className="num">{riga ? euro(riga.paidCents) : "Non disponibile"}</td>;
                  })}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          Gli incarichi a esterni vanno a persone e organizzazioni che non sono dipendenti pubblici. Ogni amministrazione comunica i propri e risponde di quello che scrive: chi non comunica non compare.
          “Pagato” è la somma versata alla data in cui i dati sono stati scaricati e può essere diversa dal compenso previsto dal contratto.
        </p>
        <p>
          La <Link href="/incarichi" prefetch={false}>pagina nazionale</Link> aggiunge gli incarichi ai dipendenti pubblici; i suoi totali sono di pochi giorni prima e possono differire leggermente. Le <Link href="/spese/consulenze" prefetch={false}>consulenze dei ministeri</Link> vengono dal bilancio dello Stato e non vanno sommate a questi importi.
        </p>
        <Fonti
          aggiornato={snapshot.provenance.observedAt}
          nota={`${snapshot.provenance.reuseTerms}.`}
          fonti={[
            { id: "regioni", nome: "Consulenti pubblici, dati per Regione", ente: snapshot.provenance.owner, url: snapshot.provenance.landingUrl, periodo: `dal ${snapshot.periodo.from} al ${snapshot.periodo.to}, parziale` },
            { id: "licenza", nome: "Note legali e licenza", ente: snapshot.provenance.owner, url: snapshot.provenance.licenseUrl, periodo: "condizioni di riuso" },
          ]}
        />
        <p><a href={`/api/incarichi/territori?anno=${selected.year}`}>Scarica i dati del {selected.year} in formato JSON</a></p>
      </Sezione>
    </main>
  );
}
