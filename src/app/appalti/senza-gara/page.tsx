import { Rimando } from "@/components/dvns-appalti/rimando";
import Link from "next/link";

import { StudyNewsletterCta } from "@/components/study-newsletter-cta";
import { ITALY_REGIONS_VIEWBOX, italyRegionGeometry } from "@/data/generated/italy-regions";
import { procedure, quota, somma, TIPI_TERRITORIO, type Blocco, type Classe, type Famiglia, type Provincia, type Regione } from "@/lib/appalti-senza-gara-contract";
import { loadAppaltiSenzaGara } from "@/lib/appalti-senza-gara-store";
import { publicPageMetadata } from "@/lib/page-metadata";
import { DocumentUnavailableError } from "@/lib/receipt-document-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import base from "../../comuni/dissesto/dissesto.module.css";
import styles from "./senza-gara.module.css";
import { StazioniList } from "./stazioni-list";

const PATH = "/appalti/senza-gara";
const title = "Appalti senza gara: dove sono e chi li affida";
const description =
  "Quanti appalti da 40.000 euro in su sono affidati direttamente o con procedura negoziata senza bando, per Regione, provincia e ente, dai dati ANAC 2019-2025.";

export const metadata = publicPageMetadata({
  path: PATH,
  image: "/og/appalti-senza-gara.jpg",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

// One verified snapshot per instance; every count is computed by the ETL.
export const dynamic = "force-dynamic";

const FIRST_ROWS = 25;
const SENZA_BANDO: readonly Famiglia[] = ["diretto", "negoziata"];
const GARE: readonly Famiglia[] = ["aperta", "ristretta"];
const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct = (value: number | null) => (value === null ? "n.d." : `${one.format(value)}%`);
const round = (value: number | null) => (value === null ? "n.d." : integer.format(value));
const date = (iso: string) => iso.split("-").reverse().join("/");
const nome = (name: string) => name.split("/")[0];

const SEGMENTS = [
  { key: "diretto", label: "Affidamento diretto", families: ["diretto"] },
  { key: "negoziata", label: "Negoziata senza bando", families: ["negoziata"] },
  { key: "gara", label: "Gara aperta o ristretta", families: GARE },
  { key: "altra", label: "Altre procedure", families: ["altra"] },
] as const satisfies ReadonlyArray<{ key: string; label: string; families: readonly Famiglia[] }>;

const MAP_CLASSES = [
  { key: "1", from: 0, label: "meno di 65%" },
  { key: "2", from: 65, label: "65-70%" },
  { key: "3", from: 70, label: "70-75%" },
  { key: "4", from: 75, label: "75-80%" },
  { key: "5", from: 80, label: "80% e oltre" },
] as const;
const mapClass = (share: number) => MAP_CLASSES.findLast((item) => share >= item.from)?.key ?? "1";

function Shares({ rows, misura, label }: { rows: Array<{ key: string; name: string; block: Blocco }>; misura: 0 | 1; label: string }) {
  return (
    <ul className={styles.shares} aria-label={label}>
      {rows.map(({ key, name, block }) => (
        <li key={key} data-share-row={key}>
          <span>{name}</span>
          <span className={styles.stack} aria-hidden="true">
            {SEGMENTS.map((segment) => <i key={segment.key} data-segment={segment.key} style={{ width: `${quota(block, segment.families, misura) ?? 0}%` }} />)}
          </span>
          <b>{pct(quota(block, SENZA_BANDO, misura))}</b>
          <span className="sr-only">{SEGMENTS.map((segment) => `${segment.label} ${pct(quota(block, segment.families, misura))}`).join(", ")}</span>
        </li>
      ))}
    </ul>
  );
}

function Legend() {
  return (
    <ul className={`${base.legend} ${styles.legend}`} aria-label="Legenda">
      {SEGMENTS.map((segment) => <li key={segment.key}><i data-segment={segment.key} aria-hidden="true" />{segment.label}</li>)}
    </ul>
  );
}

function RegionMap({ regions }: { regions: Regione[] }) {
  const byCode = new Map(regions.map((region) => [region.code, region]));
  return (
    <figure className={base.mapFigure} aria-labelledby="mappa-caption">
      <figcaption id="mappa-caption">
        <strong>Appalti senza bando su 100</strong>
        <span>Affidamenti diretti e negoziate senza bando, 2024-2025</span>
      </figcaption>
      <svg className={base.mapSvg} viewBox={ITALY_REGIONS_VIEWBOX} role="img" aria-label="Mappa delle Regioni per quota di appalti senza bando. Gli stessi dati sono nella tabella accanto.">
        {italyRegionGeometry.map((geometry) => {
          const region = byCode.get(geometry.code);
          const share = region ? quota(region.recenti, SENZA_BANDO) : null;
          return (
            <path key={geometry.code} d={geometry.path} data-share-class={share === null ? "0" : mapClass(share)} data-region={geometry.code}>
              <title>{`${nome(region?.name ?? geometry.code)}: ${pct(share)}`}</title>
            </path>
          );
        })}
      </svg>
      <ul className={base.legend} aria-label="Legenda">
        {MAP_CLASSES.map((item) => <li key={item.key}><i data-share-class={item.key} aria-hidden="true" />{item.label}</li>)}
      </ul>
    </figure>
  );
}

function TerritoryTable({ rows, label, head }: { rows: Array<{ key: string; name: string; block: Blocco; sopraSoglia?: number }>; label: string; head: string }) {
  const above = rows.some((row) => row.sopraSoglia !== undefined);
  return (
    <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label={label} tabIndex={0}>
      <table className={`${base.table} ${styles.compact}`}>
        <thead>
          <tr>
            <th scope="col">{head}</th>
            <th scope="col" className={base.num}>Senza bando</th>
            <th scope="col" className={base.num}>Diretti</th>
            <th scope="col" className={base.num}>Negoziate</th>
            <th scope="col" className={base.num}>Appalti</th>
            {above ? <th scope="col" className={base.num}>Sopra soglia</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} data-territory={row.key}>
              <th scope="row">{row.name}</th>
              <td className={base.num}>{pct(quota(row.block, SENZA_BANDO))}</td>
              <td className={base.num}>{pct(quota(row.block, ["diretto"]))}</td>
              <td className={base.num}>{pct(quota(row.block, ["negoziata"]))}</td>
              <td className={base.num}>{integer.format(procedure(row.block))}</td>
              {above ? <td className={base.num}>{integer.format(row.sopraSoglia ?? 0)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const byShare = (a: { block: Blocco }, b: { block: Blocco }) => (quota(b.block, SENZA_BANDO) ?? 0) - (quota(a.block, SENZA_BANDO) ?? 0);
const provinceRow = (province: Provincia) => ({ key: province.sign, name: province.name, block: province, sopraSoglia: province.sopraSoglia });
const sentence = (value: string) => `${value.charAt(0)}${value.slice(1).toLowerCase()}`
  .replace(/\b(d\.p\.r\.|d\.l\.|dpr)/gu, (match) => match.toUpperCase()).replace("e' ", "è ");

export default async function AppaltiSenzaGaraPage() {
  let data;
  try {
    data = await loadAppaltiSenzaGara();
  } catch (error) {
    if (!(error instanceof DocumentUnavailableError)) throw error;
    return (
      <main className="shell page">
        <div className="page-intro">
          <h1>{title}</h1>
          <p>Dati temporaneamente non disponibili: senza i dati verificati non mostriamo numeri.</p>
        </div>
        <Rimando href="/appalti/affidamenti-ripetuti" titolo="Stesso ente, stessa impresa, più volte">Gli affidamenti diretti ripetuti in DVNS Appalti, con i singoli contratti.</Rimando>
      </main>
    );
  }

  const first = data.national[0];
  const last = data.national[data.national.length - 1];
  const year = last.year;
  const regions = data.byRegion.map((region) => ({ key: region.code, name: nome(region.name), block: region.recenti, sopraSoglia: region.sopraSoglia })).sort(byShare);
  const territory = somma(data.byType.filter((type) => (TIPI_TERRITORIO as readonly string[]).includes(type.id)));
  const total = (id: Classe) => data.classes.find((row) => row.id === id)?.total ?? 0;
  const cases = data.cases.length;
  const withReason = total("urgenza") + total("collegamento");
  const notApplicable = total("nonApplicabile") + total("codiceSenzaTesto");
  const codes = (index: number) => data.negotiatedCodes.map((row) => row.years[index]);
  const y2023 = data.years.indexOf(2023);
  const y2024 = data.years.indexOf(2024);
  // Contracts of 100 million or more are often typing errors: the share of the euro is given with and without them.
  const large = last.oltre100Milioni;
  const largeCount = procedure(large);
  const largeEuro = Object.values(large).reduce((sum, [, amount]) => sum + amount, 0);
  const shareAll = quota(somma([last, large]), SENZA_BANDO, 1);
  const shareWithoutDirect = quota(somma([last, { ...large, diretto: [0, 0] }]), SENZA_BANDO, 1);
  const missingWinner = (from: number, to: number) => data.withoutWinner.reduce((sum, n, i) => (data.years[i] >= from && data.years[i] <= to ? sum + n : sum), 0);
  const cases2024 = data.cases.filter((row) => row[1] === 2024).length;

  return (
    <main className={`shell ${base.report}`}>
      <header className={base.hero}>
        <p className={base.eyebrow}><Link href="/studi">Studi</Link></p>
        <h1>Sopra i 40.000 euro, {round(quota(last, SENZA_BANDO))} appalti su 100 vengono assegnati senza un bando</h1>
        <p className={base.dek}>
          Nel {year} gli affidamenti diretti sono stati il {pct(quota(last, ["diretto"]))} e le procedure negoziate senza bando il{" "}
          {pct(quota(last, ["negoziata"]))}. Sono però contratti più piccoli: valgono il {pct(quota(last, SENZA_BANDO, 1))} degli importi, contando i contratti sotto i 100 milioni.
        </p>
      </header>
      <dl className={base.stats}>
        <div><dt>Appalti nel {year}</dt><dd>{integer.format(procedure(last))}</dd><span>da 40.000 euro in su</span></div>
        <div><dt>Affidamenti diretti</dt><dd>{integer.format(last.diretto[0])}</dd><span>{pct(quota(last, ["diretto"]))} del totale</span></div>
        <div><dt>Negoziate senza bando</dt><dd>{integer.format(last.negoziata[0])}</dd><span>{pct(quota(last, ["negoziata"]))} del totale</span></div>
        <div><dt>Diretti sopra soglia</dt><dd>{integer.format(cases)}</dd><span>dal {first.year} al {year}</span></div>
      </dl>

      <Rimando href="/appalti/affidamenti-ripetuti" titolo="Stesso ente, stessa impresa, più volte">Gli affidamenti diretti ripetuti in DVNS Appalti, con i singoli contratti.</Rimando>

      <section id="anni" className={base.section} aria-labelledby="anni-title">
        <h2 id="anni-title">Gli affidamenti diretti sono passati dal {round(quota(first, ["diretto"]))}% al {round(quota(last, ["diretto"]))}%</h2>
        <Legend />
        <h3 className={base.subtitle}>Su 100 appalti</h3>
        <Shares rows={data.national.map((row) => ({ key: `n-${row.year}`, name: String(row.year), block: row }))} misura={0} label="Quota degli appalti per procedura e anno" />
        <h3 className={base.subtitle}>Su 100 euro</h3>
        <Shares rows={data.national.map((row) => ({ key: `e-${row.year}`, name: String(row.year), block: row }))} misura={1} label="Quota degli importi per procedura e anno" />
        <p className={base.note}>
          La percentuale a destra somma affidamenti diretti e negoziate senza bando. Negli importi non contiamo gli appalti da
          100 milioni in su, perché spesso la cifra è sbagliata: nel {year} sono {integer.format(largeCount)}, per {one.format(largeEuro / 1e9)} miliardi, di cui {one.format(large.diretto[1] / 1e9)} in{" "}
          {integer.format(large.diretto[0])} affidamenti diretti. Contandoli tutti la quota senza bando del {year} sarebbe del {pct(shareAll)}; togliendo solo gli affidamenti diretti da
          100 milioni in su sarebbe del {pct(shareWithoutDirect)}.
        </p>
        <div className={base.prose}>
          <p>
            In questi anni sono cambiate le regole. Dal 2019 la soglia sotto cui un ente può affidare un contratto direttamente è cambiata più
            volte: oggi è di 140.000 euro per servizi e forniture e di 150.000 per i lavori. Un affidamento diretto sotto questa soglia è
            previsto dal Codice dei contratti.
          </p>
        </div>
      </section>

      <section id="regioni" className={base.section} aria-labelledby="regioni-title">
        <h2 id="regioni-title">Tra le Regioni si va dal {round(quota(regions[regions.length - 1].block, SENZA_BANDO))}% all&apos;{round(quota(regions[0].block, SENZA_BANDO))}%</h2>
        <div className={base.mapLayout}>
          <RegionMap regions={data.byRegion} />
          <TerritoryTable rows={regions.map(({ key, name, block }) => ({ key, name, block }))} label="Appalti senza bando per Regione" head="Regione" />
        </div>
        <p className={base.note}>
          Anni 2024 e 2025. Contiamo gli enti pubblici del territorio (Comuni, Province, Regioni, sanità, scuole, università e altri enti locali)
          nella Regione in cui hanno sede. Ministeri, enti nazionali e società pubbliche sono nella tabella per tipo di ente. Un appalto diviso in lotti
          conta un lotto alla volta: poche gare con molti lotti abbassano la quota di una Regione.
        </p>
        <details className={base.details}>
          <summary>Tutte le {integer.format(data.byProvince.length)} province</summary>
          <TerritoryTable rows={data.byProvince.map(provinceRow).sort(byShare)} label="Appalti senza bando per provincia" head="Provincia" />
          <p className={base.note}>«Sopra soglia» conta gli affidamenti diretti sopra soglia dal {first.year} al {year}, le altre colonne il 2024 e il 2025.</p>
        </details>
      </section>

      <section id="enti" className={base.section} aria-labelledby="enti-title">
        <h2 id="enti-title">Quali enti usano di più l&apos;affidamento diretto</h2>
        <TerritoryTable
          rows={data.byType.map((type) => ({ key: type.id, name: type.name, block: type })).sort((a, b) => (quota(b.block, ["diretto"]) ?? 0) - (quota(a.block, ["diretto"]) ?? 0))}
          label="Appalti senza bando per tipo di ente"
          head="Tipo di ente"
        />
        <p className={base.note}>Anni 2024 e 2025. Il tipo di ente viene dall&apos;anagrafe pubblica IndicePA, dove non tutte le stazioni appaltanti sono iscritte.</p>
      </section>

      <section id="cerca" className={base.section} aria-labelledby="cerca-title">
        <h2 id="cerca-title">Cerca un ente</h2>
        <StazioniList
          first={data.stations.slice(0, FIRST_ROWS)}
          total={data.stations.length}
          minimum={data.minimumStation}
          provinces={data.byProvince.map((province) => province.name)}
          types={data.byType.map(({ id, name }) => [id, name])}
        />
        <p className={base.note}>
          Appalti, quote e importi sono del 2024 e 2025; «sopra soglia» va dal {first.year} al {year}. L&apos;elenco contiene gli enti con almeno {data.minimumStation} appalti
          nei due anni e quelli con almeno un affidamento diretto sopra soglia. Sotto i {data.minimumStation} appalti la quota non è indicata.
        </p>
      </section>

      <section id="motivi" className={base.section} aria-labelledby="motivi-title">
        <h2 id="motivi-title">Per {integer.format(cases - withReason)} affidamenti sopra soglia ANAC non pubblica un motivo</h2>
        <div className={base.prose}>
          <p>
            Dal {first.year} al {year} ci sono {integer.format(cases)} affidamenti diretti sopra la soglia in cui il contratto non rientra in nessuna delle eccezioni
            riconoscibili dai dati (le trovi in <Link href="/appalti/concorrenza" prefetch={false}>appalti e concorrenza</Link>). Li abbiamo ricontrollati uno per uno
            nei due campi in cui la stazione appaltante può indicare un&apos;urgenza o un legame con un contratto precedente.
          </p>
        </div>
        <div className={`table-scroll ${base.tableScroll}`} role="region" aria-label="Affidamenti diretti sopra soglia per risposta e anno" tabIndex={0}>
          <table className={`${base.table} ${styles.reasons}`}>
            <thead><tr><th scope="col">Che cosa c&apos;è scritto</th><th scope="col" className={base.num}>Totale</th>{data.years.map((item) => <th key={item} scope="col" className={base.num}>{item}</th>)}</tr></thead>
            <tbody>
              {data.classes.map((row) => (
                <tr key={row.id} data-class={row.id}>
                  <th scope="row">{row.name}</th>
                  <td className={base.num}><strong>{integer.format(row.total)}</strong></td>
                  {row.years.map((n, i) => <td key={data.years[i]} className={base.num}>{integer.format(n)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className={base.prose}>
          <p>
            In {integer.format(withReason)} casi un motivo c&apos;è. In {integer.format(total("nessuna"))} l&apos;ente ha risposto che non c&apos;era urgenza e in{" "}
            {integer.format(notApplicable)} che la domanda non era applicabile: dal 2024, con la nuova piattaforma, è l&apos;unica risposta diversa da un&apos;urgenza.
            {total("vuoto") === 0 ? " Il campo non è mai vuoto." : null}
          </p>
          <p>
            Il 2024 è più alto anche per come sono registrati i dati: {integer.format(data.genericCpv[y2024])} casi su {integer.format(cases2024)} non hanno una vera categoria
            merceologica (codice 99999999), quindi non si può riconoscere un&apos;eccezione legata alla materia, come gli incarichi legali.
          </p>
          <p>
            C&apos;è poi una differenza nei vincitori. Tra i casi contiamo solo gli affidamenti con un vincitore pubblicato: altri {integer.format(missingWinner(first.year, year))} diretti
            sopra soglia non ce l&apos;hanno, {integer.format(missingWinner(first.year, 2023))} fino al 2023 e {integer.format(missingWinner(2024, year))} dal 2024. Per questo il confronto
            tra il 2023 e il 2024 non misura da solo un aumento.
          </p>
          <p>
            Questo non prova che l&apos;affidamento sia irregolare. I dati aperti di ANAC non hanno un campo per la ragione di un affidamento
            diretto, come un fornitore unico o una gara andata deserta: può essere scritta nella determina dell&apos;ente.
          </p>
          <p><a href={`${PATH}/casi`} download>Scarica i {integer.format(cases)} casi in CSV</a>, con il CIG per cercare ogni contratto.</p>
        </div>
        <details className={base.details}>
          <summary>I motivi indicati</summary>
          <ul>{data.reasons.map((row) => <li key={`${row.class}-${row.name}`}>{sentence(row.name)}: {integer.format(row.n)}</li>)}</ul>
        </details>
      </section>

      <section id="metodo" className={base.section} aria-labelledby="metodo-title">
        <h2 id="metodo-title">Metodo, limiti e fonti</h2>
        <div className={base.prose}>
          <ul>
            <li>Contiamo i codici di gara (CIG) da 40.000 euro in su pubblicati dal {first.year} al {year}, esclusi quelli cancellati.</li>
            <li>
              Restano fuori i contratti che attuano un accordo quadro o una convenzione già aggiudicati, gli affidamenti in house e le modifiche di contratti in
              corso. La gara che istituisce un accordo quadro conta.
            </li>
            <li>
              Contiamo anche gli appalti senza un vincitore pubblicato. Nel {year} ANAC lo pubblica per il {pct(data.awardCoverage[data.awardCoverage.length - 1].diretto)} degli
              affidamenti diretti e solo per il {pct(data.awardCoverage[data.awardCoverage.length - 1].aperta)} delle gare aperte. Per questo le quote sono diverse da quelle di{" "}
              <Link href="/appalti/concorrenza" prefetch={false}>appalti e concorrenza</Link>, che guarda solo i contratti con un vincitore.
            </li>
            <li>
              Le negoziate senza bando sommano tre codici ANAC. Dal 2024 quella «sotto soglia» è quasi sparita ({integer.format(codes(y2023)[1])} nel 2023,{" "}
              {integer.format(codes(y2024)[1])} nel 2024) perché le stesse procedure sono registrate come «senza previa pubblicazione».
            </li>
            <li>
              Tra le altre procedure ci sono cottimi fiduciari, negoziate con avviso, dialoghi competitivi e codici che ANAC pubblica senza descrizione. Nel 2019
              erano il {pct(quota(first, ["altra"]))}, nel {year} il {pct(quota(last, ["altra"]))}.
            </li>
            <li>La sede dell&apos;ente viene da IndicePA attraverso il codice fiscale. Gli enti del territorio con una sede nota hanno {integer.format(procedure(territory))} appalti nel 2024 e 2025.</li>
            <li>
              Le soglie degli affidamenti diretti sono quelle in vigore nel mese di pubblicazione; nei mesi in cui la regola cambia usiamo la più alta. Per servizi e forniture è la soglia europea
              (214.000 euro) fino a settembre 2020, poi 75.000 euro. Per i ministeri fino al 2020 la soglia europea era più bassa, quindi qualche caso può mancare. I casi da 100 milioni in su sono
              esclusi.
            </li>
          </ul>
        </div>
        <ul className={base.sources}>
          {data.sources.map((source) => (
            <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer">{source.label}</a>, {source.owner} ({source.license})</li>
          ))}
        </ul>
        <p className={base.note}>Dati letti il {date(data.observedAt)}.</p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}
