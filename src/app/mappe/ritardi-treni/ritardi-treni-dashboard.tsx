"use client";

import { useCallback, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { TrainstatsBundle, TrainstatsStationPoint } from "@/lib/trainstats/aggregate-bundle";
import {
  TRAINSTATS_DASHBOARD_REPO,
  TRAINSTATS_MIN_MEASURED_RUNS,
  TRAINSTATS_SOURCE_URL,
  trainstatsCategoryLabel,
} from "@/lib/trainstats/constants";

import { RitardiStationMap } from "./ritardi-station-map";
import styles from "./ritardi-treni.module.css";

type StationSearchItem = { cod: string; nome: string };

type ApiResponse = {
  query: { year: string; categoria: string; monthFrom: number; monthTo: number };
  years: string[];
  bundle: TrainstatsBundle;
};

const MONTH_LABELS = [
  "Gen",
  "Feb",
  "Mar",
  "Apr",
  "Mag",
  "Giu",
  "Lug",
  "Ago",
  "Set",
  "Ott",
  "Nov",
  "Dic",
];

function fmtInt(value: number): string {
  return value.toLocaleString("it-IT");
}

function fmtPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value.toLocaleString("it-IT", { maximumFractionDigits: 1 })}%`;
}

function fmtMin(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value.toLocaleString("it-IT", { maximumFractionDigits: 1 })} min`;
}

function puntualitaPct(kpi: TrainstatsBundle["kpi"]): number | null {
  if (kpi.corse_con_misura <= 0) return null;
  return Math.round((kpi.puntuali / kpi.corse_con_misura) * 1000) / 10;
}

export function RitardiTreniDashboard({
  initial,
  stationIndex,
}: {
  initial: ApiResponse;
  stationIndex: StationSearchItem[];
}) {
  const [data, setData] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [year, setYear] = useState(initial.query.year);
  const [categoria, setCategoria] = useState(initial.query.categoria);
  const [monthFrom, setMonthFrom] = useState(initial.query.monthFrom);
  const [monthTo, setMonthTo] = useState(initial.query.monthTo);
  const [selectedCod, setSelectedCod] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const fetchBundle = useCallback(async (query: ApiResponse["query"]) => {
    setPending(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        year: query.year,
        monthFrom: String(query.monthFrom),
        monthTo: String(query.monthTo),
      });
      if (query.categoria) params.set("categoria", query.categoria);
      const response = await fetch(`/api/mappe/ritardi-treni/bundle?${params.toString()}`);
      const json = (await response.json()) as ApiResponse | { error: string };
      if (!response.ok || "error" in json) {
        setError("error" in json ? json.error : "Caricamento non riuscito.");
        return;
      }
      setData(json);
      setSelectedCod(null);
    } catch {
      setError("Caricamento non riuscito. Controlla la connessione e riprova.");
    } finally {
      setPending(false);
    }
  }, []);

  const applyQuery = (patch: Partial<ApiResponse["query"]>) => {
    const next = {
      year: patch.year ?? year,
      categoria: patch.categoria ?? categoria,
      monthFrom: patch.monthFrom ?? monthFrom,
      monthTo: patch.monthTo ?? monthTo,
    };
    setYear(next.year);
    setCategoria(next.categoria);
    setMonthFrom(next.monthFrom);
    setMonthTo(next.monthTo);
    void fetchBundle(next);
  };

  const bundle = data.bundle;
  const selectedStation = useMemo(
    () => bundle.stations.find((s) => s.cod === selectedCod) ?? null,
    [bundle.stations, selectedCod],
  );

  const searchHits = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("it-IT");
    if (q.length < 2) return [];
    return stationIndex
      .filter((item) => item.nome.toLocaleLowerCase("it-IT").includes(q))
      .slice(0, 8);
  }, [search, stationIndex]);

  const histogramData = bundle.histogram.map((row) => ({
  label: row.bucket,
  count: row.count,
}));

  const pickStation = (cod: string) => {
    setSelectedCod(cod);
    setSearch("");
  };

  return (
    <div className={styles.dashboard}>
      <header className={styles.hero}>
        <h1 className="sr-only">Mappa dei ritardi</h1>
        <p className={styles.lead}>
          Puntualità, ritardi e cancellazioni sui treni italiani, aggiornati ogni giorno dai dati TrainStats.
        </p>
        <p className={styles.meta}>
          Dati al{" "}
          {new Date(bundle.builtAt).toLocaleString("it-IT", {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: "Europe/Rome",
          })}
          {bundle.pctMisureScartate !== null
            ? ` · misure di arrivo non utilizzabili: ${bundle.pctMisureScartate.toLocaleString("it-IT", { maximumFractionDigits: 1 })}%`
            : null}
        </p>
      </header>

      <section className={styles.filters} aria-label="Filtri">
        <label className={styles.filter}>
          <span>Anno</span>
          <select value={year} onChange={(e) => applyQuery({ year: e.target.value })} disabled={pending}>
            {data.years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.filter}>
          <span>Categoria</span>
          <select
            value={categoria}
            onChange={(e) => applyQuery({ categoria: e.target.value })}
            disabled={pending}
          >
            <option value="">Tutte</option>
            {bundle.categories.map((code) => (
              <option key={code} value={code}>
                {trainstatsCategoryLabel(code)}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.filter}>
          <span>Da mese</span>
          <select
            value={monthFrom}
            onChange={(e) => applyQuery({ monthFrom: Number(e.target.value) })}
            disabled={pending}
          >
            {MONTH_LABELS.map((label, index) => (
              <option key={label} value={index + 1}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.filter}>
          <span>A mese</span>
          <select
            value={monthTo}
            onChange={(e) => applyQuery({ monthTo: Number(e.target.value) })}
            disabled={pending}
          >
            {MONTH_LABELS.map((label, index) => (
              <option key={label} value={index + 1}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {pending ? <p className={styles.pending}>Aggiornamento…</p> : null}
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
      </section>

      <section className={styles.kpis} aria-label="Indicatori principali">
        <article className={styles.kpi}>
          <h2>Puntualità</h2>
          <p className={styles.kpiValue}>{fmtPct(puntualitaPct(bundle.kpi))}</p>
          <p className={styles.kpiHint}>Arrivi puntuali sulle corse con misura</p>
        </article>
        <article className={styles.kpi}>
          <h2>Ritardo medio</h2>
          <p className={styles.kpiValue}>{fmtMin(bundle.kpi.ritardo_medio)}</p>
          <p className={styles.kpiHint}>Floor a zero: gli anticipi non abbassano la media</p>
        </article>
        <article className={styles.kpi}>
          <h2>Scostamento medio</h2>
          <p className={styles.kpiValue}>{fmtMin(bundle.kpi.scostamento_medio)}</p>
          <p className={styles.kpiHint}>Con segno rispetto all&apos;orario</p>
        </article>
        <article className={styles.kpi}>
          <h2>Corse con misura</h2>
          <p className={styles.kpiValue}>{fmtInt(bundle.kpi.corse_con_misura)}</p>
          <p className={styles.kpiHint}>Denominatore delle percentuali</p>
        </article>
        <article className={styles.kpi}>
          <h2>Non effettuate</h2>
          <p className={styles.kpiValue}>{fmtInt(bundle.kpi.non_effettuate)}</p>
          <p className={styles.kpiHint}>
            di cui soppressi {fmtInt(bundle.kpi.soppresse)}, cancellazioni totali e parziali{" "}
            {fmtInt(bundle.kpi.cancellate_tot)}
          </p>
        </article>
      </section>

      <section className={styles.panel}>
        <div className={styles.panelHead}>
          <h2>Mappa delle stazioni</h2>
          <div className={styles.searchWrap}>
            <label htmlFor="stazione-search" className="sr-only">
              Cerca stazione
            </label>
            <input
              id="stazione-search"
              type="search"
              placeholder="Cerca una stazione…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              autoComplete="off"
            />
            {searchHits.length > 0 ? (
              <ul className={styles.searchResults} role="listbox">
                {searchHits.map((hit) => (
                  <li key={hit.cod}>
                    <button type="button" onClick={() => pickStation(hit.cod)}>
                      {hit.nome}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
        <RitardiStationMap
          stations={bundle.stations}
          selectedCod={selectedCod}
          onSelect={pickStation}
        />
        {selectedStation ? (
          <StationCard station={selectedStation} />
        ) : (
          <p className={styles.hint}>Seleziona una stazione sulla mappa o dalla ricerca per i dettagli.</p>
        )}
      </section>

      <section className={styles.panel}>
        <h2>Distribuzione degli scostamenti all&apos;arrivo</h2>
        <p className={styles.panelNote}>
          Valori negativi: arrivi in anticipo. Le ultime barre indicano cancellazioni parziali e corse non effettuate.
        </p>
        <div className={styles.chart}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={histogramData} margin={{ top: 8, right: 8, left: 0, bottom: 48 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" angle={-35} textAnchor="end" height={60} interval={0} tick={{ fontSize: 11 }} />
              <YAxis tickFormatter={(v) => fmtInt(Number(v))} width={56} />
              <Tooltip formatter={(value) => fmtInt(Number(value))} />
              <Bar dataKey="count" fill="var(--color-accent, #0b57d0)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className={styles.split}>
        <article className={styles.panel}>
          <h2>Stazioni con più ritardi</h2>
          <p className={styles.panelNote}>
            Solo stazioni con almeno {TRAINSTATS_MIN_MEASURED_RUNS} corse misurate nel periodo filtrato.
          </p>
          <RankingTable
            rows={bundle.topStations.map((s) => ({
              title: s.nome,
              subtitle: `${fmtInt(s.corse_con_misura)} corse misurate`,
              pct: s.pct_ritardo,
              extra: fmtMin(s.ritardo_medio),
            }))}
          />
        </article>
        <article className={styles.panel}>
          <h2>Tratte origine-destinazione più critiche</h2>
          <RankingTable
            rows={bundle.topOd.map((row) => ({
              title: `${row.nome_partenza} → ${row.nome_arrivo}`,
              subtitle: `${fmtInt(row.corse_osservate)} corse osservate`,
              pct: row.pct_ritardo,
              extra: fmtMin(row.ritardo_medio),
            }))}
          />
        </article>
      </section>

      <section className={styles.method}>
        <h2>Metodologia e licenze</h2>
        <p>
          I numeri derivano dai CSV giornalieri pubblicati da{" "}
          <a href={TRAINSTATS_SOURCE_URL} rel="noopener noreferrer">
            TrainStats
          </a>
          , aggregati come nella dashboard open source{" "}
          <a href={TRAINSTATS_DASHBOARD_REPO} rel="noopener noreferrer">
            DrElegantia/trainstats-dashboard
          </a>{" "}
          (licenza GNU GPLv3). Dove Vanno i Nostri Soldi li scarica dal mirror pubblico GitHub Pages e non li
          conserva nel repository: la pagina li legge tramite API con cache lato server.
        </p>
        <p>
          Il ritardo medio usa il floor a zero sugli anticipi. Le percentuali usano come denominatore le corse con
          misura di arrivo utilizzabile. Le stazioni con meno di {TRAINSTATS_MIN_MEASURED_RUNS} corse misurate
          compaiono sulla mappa ma vanno interpretate con cautela: spesso sono fermate intermedie poco coperte dai
          dati su origine e destinazione.
        </p>
        <p>
          DVNS non è affiliato a TrainStats, Trenitalia o RFI. Per riusare il codice di questa integrazione vale la
          licenza AGPLv3 del sito, con attribuzione alla dashboard GPLv3 come richiesto dalla sezione 13.
        </p>
      </section>
    </div>
  );
}

function StationCard({ station }: { station: TrainstatsStationPoint }) {
  return (
    <article className={styles.stationCard}>
      <h3>{station.nome}</h3>
      <dl>
        <div>
          <dt>In ritardo</dt>
          <dd>{fmtPct(station.pct_ritardo)}</dd>
        </div>
        <div>
          <dt>Corse osservate</dt>
          <dd>{fmtInt(station.corse_osservate)}</dd>
        </div>
        <div>
          <dt>Corse con misura</dt>
          <dd>{fmtInt(station.corse_con_misura)}</dd>
        </div>
        <div>
          <dt>Ritardo medio</dt>
          <dd>{fmtMin(station.ritardo_medio)}</dd>
        </div>
        <div>
          <dt>Scostamento medio</dt>
          <dd>{fmtMin(station.scostamento_medio)}</dd>
        </div>
      </dl>
      {station.lowSample ? (
        <p className={styles.warn}>
          Meno di {TRAINSTATS_MIN_MEASURED_RUNS} corse misurate: la percentuale può essere instabile.
        </p>
      ) : null}
    </article>
  );
}

function RankingTable({
  rows,
}: {
  rows: { title: string; subtitle: string; pct: number | null; extra: string }[];
}) {
  if (rows.length === 0) {
    return <p className={styles.hint}>Nessun risultato per i filtri scelti.</p>;
  }
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th scope="col">#</th>
          <th scope="col">Nome</th>
          <th scope="col">% in ritardo</th>
          <th scope="col">Ritardo medio</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={`${row.title}-${index}`}>
            <td>{index + 1}</td>
            <td>
              <strong>{row.title}</strong>
              <span className={styles.rowSub}>{row.subtitle}</span>
            </td>
            <td>{fmtPct(row.pct)}</td>
            <td>{row.extra}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}