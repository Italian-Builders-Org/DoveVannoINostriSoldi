import Link from "next/link";

import dossier from "@/components/dossier/dossier.module.css";
import { numero, pct } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { Classifica } from "@/components/istituzioni/grafici";
import { RegionCrestAttribution } from "@/components/region-crest";
import { istatPopulationGrid2021Data as data, istatPopulationGrid2021Metadata } from "@/lib/istat-population-grid-2021-snapshot";
import { REGION_NAME_BY_ISTAT_CODE } from "@/lib/italy-regions";
import { getRegionGeography, municipalityGeographySource } from "@/lib/municipality-geography";
import { publicPageMetadata } from "@/lib/page-metadata";

import styles from "./griglia.module.css";

// Static page: the data are read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/territori/griglia",
  title: "Dove abitano gli italiani, chilometro per chilometro",
  description:
    "L'Italia divisa in quadrati da un chilometro: quanti sono abitati, quante persone ci vivono, che età hanno e quali regioni sono più affollate.",
  alternates: { canonical: "/territori/griglia" },
});

/** Residents and areas of the municipalities, the closest year to the census with both. */
const ANNO_REGIONI = 2023;

type Fascia = Readonly<{ nome: string; ids: readonly string[] }>;
/** The published bands, joined where two of them would be a single square out of a hundred. */
const FASCE: readonly Fascia[] = [
  { nome: "Nessun abitante", ids: ["0"] },
  { nome: "Da 1 a 9 abitanti", ids: ["1-9"] },
  { nome: "Da 10 a 99", ids: ["10-49", "50-99"] },
  { nome: "Da 100 a 499", ids: ["100-499"] },
  { nome: "Da 500 a 999", ids: ["500-999"] },
  { nome: "Da 1.000 in su", ids: ["1000-4999", "5000+"] },
];

/** Squares out of a hundred: whole parts first, then the largest remainders. */
function suCento(celle: readonly number[]): number[] {
  const totale = celle.reduce((a, b) => a + b, 0);
  const esatti = celle.map((c) => (100 * c) / totale);
  const interi = esatti.map(Math.floor);
  const mancano = 100 - interi.reduce((a, b) => a + b, 0);
  const primi = esatti.map((e, i) => ({ i, resto: e - interi[i] })).sort((a, b) => b.resto - a.resto).slice(0, mancano).map((x) => x.i);
  return interi.map((n, i) => n + (primi.includes(i) ? 1 : 0));
}

export default function TerritorialGridPage() {
  const { totals } = data;
  const source = istatPopulationGrid2021Metadata.source;
  const celle = new Map<string, number>(data.populationBands.map((b) => [b.id, b.cells]));
  const fasce = FASCE.map((f) => ({ nome: f.nome, celle: f.ids.reduce((sum, id) => sum + celle.get(id)!, 0) }));
  const quadrati = suCento(fasce.map((f) => f.celle)).flatMap((n, fascia) => Array<number>(n).fill(fascia));
  const residenti = totals.residentPopulation;
  const gruppi = [
    { titolo: "Età", voci: [["0-15 anni", totals.populationFieldPop0_15], ["15-64 anni", totals.populationAge15to64], ["65 anni e oltre", totals.populationAge65plus]] },
    { titolo: "Luogo di nascita", voci: [["Italia", totals.bornInItaly], ["Altro paese dell'Unione europea", totals.bornInOtherEuCountry], ["Resto del mondo", totals.bornOutsideEu]] },
    { titolo: "Donne e uomini", voci: [["Donne", totals.femalePopulation], ["Uomini", totals.malePopulation]] },
    { titolo: "Lavoro", voci: [["Persone occupate", totals.employed]] },
  ] as const;
  const regioni = Object.entries(REGION_NAME_BY_ISTAT_CODE).map(([id, nome]) => {
    const territorio = getRegionGeography(ANNO_REGIONI, id);
    if (!territorio) throw new Error(`Superficie assente: ${nome}`);
    return { id, nome: nome.split("/")[0], ...territorio };
  }).sort((a, b) => b.densityPerSquareKilometre - a.densityPerSquareKilometre);
  const media = regioni.reduce((a, r) => a + r.residentPopulation, 0) / regioni.reduce((a, r) => a + r.surfaceSquareKilometres, 0);

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Dove abitano gli italiani, chilometro per chilometro</h1>
        <p>ISTAT divide l&apos;Italia in quadrati da un chilometro per lato e conta chi ci vive. I dati vengono dal censimento del {data.reference.censusYear}.</p>
      </header>
      <dl className="stat-strip">
        <div><dt>Residenti</dt><dd data-testid="grid-population">{numero(residenti)}</dd><span className="stat-note">censimento {data.reference.censusYear}</span></div>
        <div><dt>Quadrati</dt><dd data-testid="grid-cells">{numero(totals.cells)}</dd><span className="stat-note">da un chilometro per lato</span></div>
        <div><dt>Senza abitanti</dt><dd>{pct(totals.cellsWithZeroPopulation, totals.cells)}</dd><span className="stat-note">{numero(totals.cellsWithZeroPopulation)} quadrati</span></div>
        <div><dt>Molto affollati</dt><dd>{numero(celle.get("5000+")!)}</dd><span className="stat-note">quadrati con almeno 5.000 persone</span></div>
      </dl>
      <Indice voci={[["quadrati", "Quadrati"], ["persone", "Persone"], ["regioni", "Regioni"], ["metodo", "Fonti"]]} />

      <Sezione id="quadrati" titolo="Se l'Italia fosse fatta di cento quadrati">
        <p>In {numero(quadrati.filter((f) => f === 0).length)} non abiterebbe nessuno. Solo {numero(quadrati.filter((f) => f === 5).length)} avrebbero almeno mille abitanti.</p>
        <div className={styles.cento}>
          <div className={styles.quadrati} role="img" aria-label={`Su cento quadrati: ${fasce.map((f, i) => `${f.nome.toLowerCase()} ${quadrati.filter((q) => q === i).length}`).join("; ")}`}>
            {quadrati.map((f, i) => <b key={i} data-fascia={f} aria-hidden="true" />)}
          </div>
          <ul className={styles.fasce}>
            {fasce.map((f, i) => <li key={f.nome}><i data-fascia={i} aria-hidden="true" /><span>{f.nome}</span><strong>{numero(f.celle)}</strong><span>{pct(f.celle, totals.cells)}</span></li>)}
          </ul>
        </div>
        <details className="data-details">
          <summary>Tutte le fasce</summary>
          <div className="table-scroll" role="region" aria-label="Quadrati per numero di abitanti" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Abitanti nel quadrato</th><th scope="col" className="num">Quadrati</th><th scope="col" className="num">Quota</th></tr></thead>
              <tbody>{data.populationBands.map((b) => <tr key={b.id}><th scope="row">{b.id === "0" ? "Nessuno" : b.label}</th><td className="num">{numero(b.cells)}</td><td className="num">{pct(b.cells, totals.cells)}</td></tr>)}</tbody>
              <tfoot><tr><th scope="row">Totale</th><td className="num">{numero(totals.cells)}</td><td className="num">{pct(1, 1)}</td></tr></tfoot>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="persone" titolo="Chi sono le persone contate">
        <div className={dossier.due}>
          {gruppi.map((g) => (
            <div key={g.titolo}>
              <h4>{g.titolo}</h4>
              <ul className={dossier.barre}>{g.voci.map(([nome, v]) => <li key={nome}><span>{nome}</span><strong>{pct(v, residenti)}</strong><i><b style={{ width: `${(100 * v) / residenti}%` }} /></i><small>{numero(v)} persone</small></li>)}</ul>
            </div>
          ))}
        </div>
        <p className={dossier.nota}>Quote su tutti i residenti. ISTAT chiama la prima fascia di età 0-15, ma le tre fasce sommate danno esattamente i residenti: chi ha 15 anni è contato una volta sola.</p>
      </Sezione>

      <Sezione id="regioni" titolo="Le regioni più affollate">
        <p>Abitanti per chilometro quadrato a fine {ANNO_REGIONI}. In tutta Italia sono {numero(media)}.</p>
        <Classifica etichetta="Abitanti per chilometro quadrato" righe={regioni.map((r) => ({ id: r.id, nome: r.nome, codice: r.id, valore: r.densityPerSquareKilometre, testo: numero(r.densityPerSquareKilometre), scelta: r.densityPerSquareKilometre > media }))} />
        <p className={dossier.nota}>In grassetto le regioni sopra la media italiana. Il calcolo usa i residenti e la superficie dei Comuni, più recenti dei quadrati.</p>
        <RegionCrestAttribution />
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          I quadrati seguono una griglia europea e non i confini dei Comuni. Quelli a cavallo di un confine di Stato sono contati anche se una parte è all&apos;estero: sono {numero(data.borderCells.filter((b) => b.id !== "IT").reduce((a, b) => a + b.cells, 0))}.
        </p>
        <p>I dati dei singoli Comuni sono in <Link href="/territori" prefetch={false}>Territori</Link> e nella <Link href="/comuni/mappa" prefetch={false}>mappa dei Comuni</Link>.</p>
        <Fonti
          aggiornato={source.acquiredAt}
          fonti={[
            { id: "griglia", nome: "Popolazione per griglia regolare", ente: "ISTAT", url: source.landingUrl, periodo: `censimento ${data.reference.censusYear}` },
            { id: "file", nome: "File completo dei quadrati", ente: "ISTAT", url: source.assetUrl, periodo: `censimento ${data.reference.censusYear}` },
            { id: "nota", nome: "Nota metodologica della griglia", ente: "ISTAT", url: source.methodologyUrl, periodo: "metodo" },
            { id: "comuni", nome: "Residenti e superficie dei Comuni", ente: "ISTAT", url: municipalityGeographySource.methodologyUrl, periodo: `31 dicembre ${ANNO_REGIONI}` },
          ]}
        />
      </Sezione>
    </main>
  );
}
