"use client";

import { useMemo, useState } from "react";

import {
  CHAMBER_LABEL,
  type DeclarationYear,
  type ParlamentariRedditiSnapshot,
} from "@/lib/parlamentari-redditi";

import { DetailSheet } from "./detail-sheet";
import { euro } from "./format";
import styles from "./parlamentari-redditi.module.css";

const signedEuro = (value: number) => {
  const text = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" }).format(Math.abs(value));
  if (value > 0) return `+${text} €`;
  if (value < 0) return `−${text} €`;
  return `${text} €`;
};
const pct = (value: number | null) =>
  value === null ? "n.d." : `${value.toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

function RankList({
  rows,
  maxAmount,
  onSelect,
}: {
  rows: { sourceId: string; fullName: string; amount: number; meta: string }[];
  maxAmount: number;
  onSelect: (sourceId: string) => void;
}) {
  return (
    <ol className={styles.rank}>
      {rows.map((row) => (
        <li key={row.sourceId}>
          <button type="button" onClick={() => onSelect(row.sourceId)}>
            <span>
              {row.fullName} <span className={styles.meta}>· {row.meta}</span>
            </span>
            <strong>{euro(row.amount)}</strong>
            <span className={styles.rankTrack} aria-hidden="true">
              <span className={styles.rankBar} style={{ width: `${maxAmount ? (100 * row.amount) / maxAmount : 0}%` }} />
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function GroupChamberCharts({
  data,
  chartYear,
  onChartYear,
}: {
  data: ParlamentariRedditiSnapshot;
  chartYear: DeclarationYear;
  onChartYear: (year: DeclarationYear) => void;
}) {
  const groups = data.groupByYear[chartYear];
  const maxGroup = groups[0]?.median ?? 1;
  const chambers = data.chamberByYear[chartYear];
  const maxChamber = Math.max(...chambers.map((c) => c.median ?? 0), 1);

  return (
    <>
      <section className={styles.section} aria-labelledby="gruppi-title">
        <h2 id="gruppi-title">Reddito mediano per gruppo parlamentare</h2>
        <div className={styles.toggleRow}>
          {([2026, 2025] as const).map((y) => (
            <button key={y} type="button" aria-pressed={chartYear === y} onClick={() => onChartYear(y)}>
              Dichiarazioni {y}
            </button>
          ))}
        </div>
        <figure className={styles.figure} aria-labelledby="gruppi-caption">
          <figcaption id="gruppi-caption">
            <strong>Mediana e media per gruppo</strong>
            <span>Solo gruppi con almeno tre dichiarazioni nell&apos;anno · importi in euro</span>
          </figcaption>
          {groups.map((row) => (
            <div key={row.gruppo} className={styles.barRow}>
              <span>
                {row.gruppo} <span className={styles.meta}>({row.count})</span>
              </span>
              <strong>
                med. {euro(row.median)} · media {euro(row.average)}
              </strong>
              <span className={styles.track} aria-hidden="true">
                <span style={{ width: `${row.median ? (100 * row.median) / maxGroup : 0}%` }} />
              </span>
            </div>
          ))}
        </figure>
      </section>

      <section className={styles.section} aria-labelledby="camere-title">
        <h2 id="camere-title">Camera, Senato e Governo a confronto</h2>
        <figure className={styles.figure} aria-labelledby="camere-caption">
          <figcaption id="camere-caption">
            <strong>Mediana per istituzione</strong>
            <span>Dichiarazioni {chartYear}</span>
          </figcaption>
          {chambers.map((row) => (
            <div key={row.chamber} className={styles.barRow}>
              <span>
                {CHAMBER_LABEL[row.chamber]} <span className={styles.meta}>({row.count} dichiarazioni)</span>
              </span>
              <strong>
                med. {euro(row.median)} · media {euro(row.average)}
              </strong>
              <span className={styles.track} aria-hidden="true">
                <span style={{ width: `${row.median ? (100 * row.median) / maxChamber : 0}%` }} />
              </span>
            </div>
          ))}
        </figure>
      </section>
    </>
  );
}

export function ParlamentariStudyEditorial({ data }: { data: ParlamentariRedditiSnapshot }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [topYear, setTopYear] = useState<"2025" | "2026">("2026");
  const [chartYear, setChartYear] = useState<DeclarationYear>(2026);

  const memberById = useMemo(() => new Map(data.members.map((m) => [m.sourceId, m])), [data.members]);
  const selected = selectedId ? memberById.get(selectedId) ?? null : null;
  const topRows = data.topEarners[topYear];
  const topMax = topRows[0]?.amount ?? 1;

  return (
    <>
      <section className={styles.section} aria-labelledby="top-title">
        <h2 id="top-title">I dieci redditi più alti</h2>
        <p className={styles.prose}>
          Classifica sui redditi di riferimento dichiarati ufficialmente. Per cercare un nome o aprire ogni PDF usa
          la banca dati completa.
        </p>
        <figure className={styles.figure} aria-labelledby="top-caption">
          <figcaption id="top-caption">
            <strong>Reddito di riferimento per dichiarazione</strong>
            <span>importi in euro</span>
          </figcaption>
          <div className={styles.toggleRow}>
            {(["2026", "2025"] as const).map((y) => (
              <button key={y} type="button" aria-pressed={topYear === y} onClick={() => setTopYear(y)}>
                Dichiarazioni {y}
              </button>
            ))}
          </div>
          <RankList
            rows={topRows.map((row) => ({
              sourceId: row.sourceId,
              fullName: row.fullName,
              amount: row.amount,
              meta: [CHAMBER_LABEL[row.chamber], row.gruppo].filter(Boolean).join(" · "),
            }))}
            maxAmount={topMax}
            onSelect={setSelectedId}
          />
        </figure>
      </section>

      <section className={styles.section} aria-labelledby="governo-title">
        <h2 id="governo-title">Governo Meloni e vertici</h2>
        <p className={styles.prose}>
          I ministri e i sottosegretari compaiono anche nell&apos;anagrafe patrimoniale del Senato. Dove manca la
          dichiarazione 2026 il campo resta vuoto: il deposito è ancora in corso.
        </p>
        <div className={styles.tableScroll} role="region" aria-labelledby="governo-table" tabIndex={0}>
          <table className={styles.table} id="governo-table">
            <caption>Reddito dichiarato dei membri del Governo</caption>
            <thead>
              <tr>
                <th scope="col">Nome</th>
                <th scope="col">Incarico</th>
                <th scope="col" className={styles.num}>
                  2025
                </th>
                <th scope="col" className={styles.num}>
                  2026
                </th>
                <th scope="col" className={styles.num}>
                  Variazione
                </th>
              </tr>
            </thead>
            <tbody>
              {data.governo.map((row) => {
                const delta = row.income2025 !== null && row.income2026 !== null ? row.income2026 - row.income2025 : null;
                return (
                  <tr key={row.sourceId}>
                    <th scope="row">
                      <button
                        type="button"
                        onClick={() => setSelectedId(row.sourceId)}
                        style={{ all: "unset", cursor: "pointer", textDecoration: "underline", textUnderlineOffset: ".15em" }}
                      >
                        {row.fullName}
                      </button>
                    </th>
                    <td>{row.role}</td>
                    <td className={styles.num}>{euro(row.income2025)}</td>
                    <td className={styles.num}>{euro(row.income2026)}</td>
                    <td className={styles.num}>{delta === null ? "n.d." : signedEuro(delta)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <GroupChamberCharts data={data} chartYear={chartYear} onChartYear={setChartYear} />

      <section className={styles.section} aria-labelledby="yoy-title">
        <h2 id="yoy-title">Le variazioni più ampie tra 2025 e 2026</h2>
        <p className={styles.prose}>
          Solo per chi ha già depositato entrambe le dichiarazioni. Il confronto usa il reddito di riferimento
          (imponibile se presente, altrimenti complessivo).
        </p>
        <ol className={styles.rank}>
          {data.yoyVariations.map((row) => (
            <li key={row.sourceId}>
              <button type="button" onClick={() => setSelectedId(row.sourceId)}>
                <span>
                  {row.fullName}{" "}
                  <span className={styles.meta}>
                    · {CHAMBER_LABEL[row.chamber]}
                    {row.gruppo ? ` · ${row.gruppo}` : ""} · {euro(row.from)} → {euro(row.to)}
                  </span>
                </span>
                <strong className={row.delta >= 0 ? styles.deltaUp : styles.deltaDown}>
                  {signedEuro(row.delta)}
                  {row.deltaPct !== null ? ` (${pct(row.deltaPct)})` : ""}
                </strong>
              </button>
            </li>
          ))}
        </ol>
      </section>

      <DetailSheet member={selected} open={selectedId !== null} onClose={() => setSelectedId(null)} />
    </>
  );
}