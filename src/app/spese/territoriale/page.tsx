import Link from "next/link";

import dossier from "@/components/dossier/dossier.module.css";
import { importo, miliardi, numero, pct } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { Classifica } from "@/components/istituzioni/grafici";
import Pagination from "@/components/pagination";
import { RegionCrestAttribution } from "@/components/region-crest";
import { publicPageMetadata } from "@/lib/page-metadata";
import { offsetFromPage, pageCountFromTotal, pageFromOffset } from "@/lib/pagination";
import {
  queryRgsTerritorial,
  RGS_TERRITORIAL_DEFAULT_LIMIT,
  type RgsTerritorialMeasureId,
  rgsTerritorialMeasures,
  RgsTerritorialQueryError,
  rgsTerritorialSnapshot,
} from "@/lib/rgs-territorial-snapshot";
import { macroAreasPerInhabitant, nationalAmount, nationalDebtInterestCents, nationalMissions, readableLabel, readableTerritory, regionsPerInhabitant } from "@/lib/rgs-territorial-summary";

import styles from "./territoriale.module.css";

type SearchValue = string | string[] | undefined;
type TerritorialPageProps = {
  searchParams: Promise<{
    livello?: SearchValue;
    territorio?: SearchValue;
    misura?: SearchValue;
    limit?: SearchValue;
    offset?: SearchValue;
    pagina?: SearchValue;
  }>;
};

export const metadata = publicPageMetadata({
  path: "/spese/territoriale",
  title: "Quanto spende lo Stato in ogni regione",
  description:
    "La spesa del bilancio dello Stato regione per regione nel 2023: totale, per abitante, per chilometro quadrato e in rapporto al PIL, con le missioni che pesano di più.",
});

const LEVEL_LABELS = {
  national: "Italia",
  macroarea: "Grandi aree",
  region: "Regioni",
} as const;

const MEASURE_LABELS: Readonly<Record<RgsTerritorialMeasureId, string>> = {
  absolute: "Totale",
  "gdp-share": "% del PIL",
  "per-inhabitant": "Per abitante",
  "per-square-kilometre": "Per km²",
};

// The snapshot never changes while the server runs: the reading above the table is worked out once.
const italia = nationalAmount();
const regioni = regionsPerInhabitant();
const aree = macroAreasPerInhabitant();
const missioni = nationalMissions();
const interessi = nationalDebtInterestCents();
/** Valle d'Aosta, Trentino-Alto Adige, Friuli-Venezia Giulia, Sicily and Sardinia. */
const STATUTO_SPECIALE = ["02", "04", "06", "19", "20"];
const ultimaSpeciale = 1 + regioni.findLastIndex((r) => STATUTO_SPECIALE.includes(r.code));
const { source, year } = rgsTerritorialSnapshot;
const perAbitante = (cents: number) => `${numero(cents / 100)} €`;

function paginationHref(
  result: ReturnType<typeof queryRgsTerritorial>,
  offset: number,
): string {
  const query = new URLSearchParams({
    livello: result.query.level,
    misura: result.query.measure,
    limit: String(result.pagination.limit),
  });
  if (result.query.territory) query.set("territorio", result.query.territory);
  if (offset > 0) query.set("offset", String(offset));
  return `/spese/territoriale?${query.toString()}#tabella`;
}

/** `pagina` is the readable form of `offset`; an explicit offset still wins. */
function requestedOffset(params: Awaited<TerritorialPageProps["searchParams"]>): SearchValue {
  if (params.offset !== undefined && params.offset !== "") return params.offset;
  const page = params.pagina;
  if (typeof page === "string" && /^\d+$/.test(page) && Number(page) >= 1) {
    const limit =
      typeof params.limit === "string" && /^\d+$/.test(params.limit) && Number(params.limit) >= 1
        ? Number(params.limit)
        : RGS_TERRITORIAL_DEFAULT_LIMIT;
    return String(offsetFromPage(Number(page), limit));
  }
  return undefined;
}

function safeQuery(params: Awaited<TerritorialPageProps["searchParams"]>) {
  try {
    return {
      result: queryRgsTerritorial({
        level: params.livello,
        territory: params.territorio,
        measure: params.misura,
        limit: params.limit,
        offset: requestedOffset(params),
      }),
      error: null,
    };
  } catch (error) {
    if (!(error instanceof RgsTerritorialQueryError)) throw error;
    return { result: queryRgsTerritorial(), error: "Questa scelta non esiste nei dati. Qui sotto ci sono tutte le regioni." };
  }
}

export default async function RgsTerritorialPage({ searchParams }: TerritorialPageProps) {
  const params = await searchParams;
  const { result, error } = safeQuery(params);
  const firstVisible = result.rows.length === 0 ? 0 : result.pagination.offset + 1;
  const lastVisible = result.pagination.offset + result.pagination.returned;
  const autonomie = missioni.find((m) => m.code === "003")!;
  const [prima, ultima] = [regioni[0], regioni.at(-1)!];

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Quanto spende lo Stato in ogni regione</h1>
        <p>La spesa del bilancio dello Stato nel {year} divisa per regione: quanto arriva a persona, per che cosa e tutti gli importi da filtrare.</p>
      </header>
      <dl className="stat-strip">
        <div><dt>In tutta Italia</dt><dd>{miliardi(italia.totalCents)}</dd><span className="stat-note">spesa divisa fra le regioni</span></div>
        <div><dt>Per abitante</dt><dd>{perAbitante(italia.perInhabitantCents)}</dd><span className="stat-note">media italiana</span></div>
        <div><dt>La più alta</dt><dd>{perAbitante(prima.perInhabitantCents)}</dd><span className="stat-note">{prima.name}, per abitante</span></div>
        <div><dt>La più bassa</dt><dd>{perAbitante(ultima.perInhabitantCents)}</dd><span className="stat-note">{ultima.name}, per abitante</span></div>
      </dl>
      <Indice voci={[["regioni", "Regioni"], ["missioni", "Per che cosa"], ["tabella", "Tutti gli importi"], ["metodo", "Fonti"]]} />

      <Sezione id="regioni" titolo="Regione per regione">
        <p>Spesa dello Stato per abitante e, in piccolo, il totale di ogni regione.</p>
        <Classifica etichetta="Spesa statale per abitante" righe={regioni.map((r) => ({ id: r.code, nome: r.name, codice: r.code, valore: r.perInhabitantCents, testo: perAbitante(r.perInhabitantCents), nota: importo(r.totalCents), scelta: r.perInhabitantCents > italia.perInhabitantCents }))} />
        <p className={dossier.nota}>In grassetto le regioni sopra la media italiana. Le cinque regioni a statuto speciale sono tutte fra le prime {ultimaSpeciale}.</p>
        <h3>Le grandi aree</h3>
        <ul className={dossier.barre} data-aree>
          {aree.map((a) => <li key={a.label}><span>{readableTerritory(a.label)}</span><strong>{perAbitante(a.perInhabitantCents)}</strong><i><b style={{ width: `${(100 * a.perInhabitantCents) / aree[0].perInhabitantCents}%` }} /></i><small>{miliardi(a.totalCents)} in totale</small></li>)}
        </ul>
        <RegionCrestAttribution />
      </Sezione>

      <Sezione id="missioni" titolo="Per che cosa">
        <p>
          Su 100 euro, {pct(autonomie.totalCents, italia.totalCents).replace("%", "")} passano dallo Stato a Regioni, Province e Comuni, che poi li spendono. Dentro c&apos;è anche la parte statale dei soldi per la sanità.
        </p>
        <ul className={dossier.barre} data-missioni>
          {missioni.slice(0, 10).map((m) => <li key={m.code}><span>{m.name}</span><strong>{miliardi(m.totalCents)}</strong><i><b style={{ width: `${(100 * m.totalCents) / missioni[0].totalCents}%` }} /></i><small>{pct(m.totalCents, italia.totalCents)} del totale</small></li>)}
        </ul>
        <details className="data-details">
          <summary>Tutte le missioni</summary>
          <div className="table-scroll" role="region" aria-label="Spesa statale per missione in Italia" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Missione</th><th scope="col" className="num">Totale</th><th scope="col" className="num">Per abitante</th></tr></thead>
              <tbody>{missioni.map((m) => <tr key={m.code}><th scope="row">{m.name}</th><td className="num">{importo(m.totalCents)}</td><td className="num">{perAbitante(m.perInhabitantCents)}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="tabella" titolo="Tutti gli importi">
        <nav className={styles.quickMeasures} aria-label="Unità degli importi">
          {rgsTerritorialMeasures.map((measure) => (
            <Link
              key={measure.id}
              prefetch={false}
              scroll={false}
              href={`/spese/territoriale?${new URLSearchParams({ livello: result.query.level, ...(result.query.territory ? { territorio: result.query.territory } : {}), misura: measure.id, limit: String(result.pagination.limit) })}`}
              aria-current={result.query.measure === measure.id ? "page" : undefined}
            >
              {MEASURE_LABELS[measure.id]}
            </Link>
          ))}
        </nav>
        <form action="/spese/territoriale#tabella" method="get" className={`filter-grid ${styles.filterForm}`}>
          <label>
            <span>Livello</span>
            <select name="livello" defaultValue={result.query.level} key={result.query.level}>
              <option value="region">Regioni</option>
              <option value="macroarea">Grandi aree</option>
              <option value="national">Italia</option>
            </select>
          </label>
          <label>
            <span>Territorio</span>
            <select name="territorio" defaultValue={result.query.territory ?? ""} key={result.query.territory ?? ""}>
              <option value="">Tutti</option>
              {(["national", "macroarea", "region"] as const).map((level) => (
                <optgroup label={LEVEL_LABELS[level]} key={level}>
                  {rgsTerritorialSnapshot.dimensions.territories
                    .filter((territory) => territory.level === level)
                    .map((territory) => (
                      <option value={territory.label} key={territory.label}>{readableTerritory(territory.label)}</option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label>
            <span>Misura</span>
            <select name="misura" defaultValue={result.query.measure} key={result.query.measure}>
              {rgsTerritorialMeasures.map((measure) => (
                <option value={measure.id} key={measure.id}>{MEASURE_LABELS[measure.id]}</option>
              ))}
            </select>
          </label>
          <input type="hidden" name="limit" value={result.pagination.limit} />
          <button className="btn btn-primary" type="submit">Mostra</button>
        </form>
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
        <h3>{result.query.territory ? readableTerritory(result.query.territory) : LEVEL_LABELS[result.query.level]}, {MEASURE_LABELS[result.query.measure].replace(/^[TP]/u, (c) => c.toLowerCase())}</h3>
        {result.rows.length === 0 ? <p>Nessun importo in questa pagina.</p> : (
          <>
            <p>Importi da {numero(firstVisible)} a {numero(lastVisible)} su {numero(result.pagination.total)}.</p>
            <div className={`table-scroll ${styles.dataTable}`} role="region" aria-label="Spesa dello Stato per territorio, tipo e missione" tabIndex={0}>
              <table role="table" className="table table-stack">
                <caption>Spesa dello Stato {year}, {MEASURE_LABELS[result.query.measure].toLowerCase()}</caption>
                <thead role="rowgroup">
                  <tr role="row">
                    <th role="columnheader" scope="col">Territorio</th>
                    <th role="columnheader" scope="col">Parte del bilancio</th>
                    <th role="columnheader" scope="col">Tipo di spesa</th>
                    <th role="columnheader" scope="col">Missione</th>
                    <th role="columnheader" scope="col" className="num">Importo</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {result.rows.map((row, index) => {
                    const previous = result.rows[index - 1];
                    const continued = previous?.territory === row.territory &&
                      previous.title === row.title && previous.category === row.category;
                    return (
                      <tr role="row" key={row.id} className={continued ? styles.continued : undefined}>
                        <th role="rowheader" scope="row">{readableTerritory(row.territory)}</th>
                        <td role="cell">{readableLabel(row.title)}</td>
                        <td role="cell">{readableLabel(row.category)}</td>
                        <td role="cell">{readableLabel(row.mission)}</td>
                        <td role="cell" className={`num ${styles.amount}`}><strong>{row.formattedValue}</strong></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
        <Pagination
          label="Pagine degli importi"
          page={pageFromOffset(result.pagination.offset, result.pagination.limit)}
          pageCount={pageCountFromTotal(result.pagination.total, result.pagination.limit)}
          hrefForPage={(target) => paginationHref(result, offsetFromPage(target, result.pagination.limit))}
          jump={{
            action: "/spese/territoriale#tabella",
            pageParam: "pagina",
            fields: {
              livello: result.query.level,
              misura: result.query.measure,
              limit: String(result.pagination.limit),
              ...(result.query.territory ? { territorio: result.query.territory } : {}),
            },
          }}
        />
        <p className={dossier.nota}>Un importo pari a zero è scritto così nei dati ufficiali, di solito perché è troppo piccolo per l&apos;arrotondamento. Le combinazioni che mancano nei dati ufficiali non sono in elenco.</p>
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          I dati riguardano solo il bilancio dello Stato. La spesa di INPS, Regioni e Comuni è molto più ampia: per averla tutta insieme c&apos;è la pagina <Link href="/territori/fisco" prefetch={false}>Entrate e spese pubbliche per regione</Link>.
        </p>
        <p>
          Italia, grandi aree e regioni sono tre modi di leggere gli stessi soldi e non vanno sommati. Per i valori a persona, per chilometro quadrato e in rapporto al PIL la Ragioneria fa la divisione, ma non indica la popolazione e il PIL che ha usato.
          La Ragioneria dice anche di escludere gli interessi sul debito, ma nei dati ci sono {importo(interessi)} con questa etichetta: qui li lasciamo.
        </p>
        <Fonti
          aggiornato={source.downloadObservedAt}
          fonti={[
            { id: "scheda", nome: "Spesa del bilancio dello Stato per regione", ente: source.publisher, url: source.landingUrl, periodo: String(year) },
            { id: "csv", nome: "File completo", ente: source.publisher, url: source.csvUrl, periodo: String(year) },
            { id: "campi", nome: "Descrizione dei campi", ente: source.publisher, url: source.schemaUrl, periodo: "metodo" },
          ]}
        />
      </Sezione>
    </main>
  );
}
