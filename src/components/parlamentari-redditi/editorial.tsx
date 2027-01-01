"use client";

import { useMemo, useState } from "react";

import {
  CHAMBER_LABEL,
  type DeclarationYear,
  type ParlamentariRedditiSnapshot,
} from "@/lib/parlamentari-redditi";

import { DetailSheet } from "./detail-sheet";
import { euro, integer, signedEuro } from "./format";
import styles from "./parlamentari-redditi.module.css";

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
        <h2 id="gruppi-title">I gruppi parlamentari</h2>
        <div className={styles.toggleRow}>
          {([2025, 2026] as const).map((y) => (
            <button key={y} type="button" aria-pressed={chartYear === y} onClick={() => onChartYear(y)}>
              Dichiarazioni {y}
            </button>
          ))}
        </div>
        <figure className={styles.figure} aria-labelledby="gruppi-caption">
          <figcaption id="gruppi-caption">
            <strong>Imponibile mediano per gruppo</strong>
            <span>Gruppi con almeno tre dichiarazioni nell&apos;anno · tra parentesi le persone · euro</span>
          </figcaption>
          {groups.map((row) => (
            <div key={row.gruppo} className={styles.barRow}>
              <span>
                {row.gruppo} <span className={styles.meta}>({row.count})</span>
              </span>
              <strong>{euro(row.median)}</strong>
              <span className={styles.track} aria-hidden="true">
                <span style={{ width: `${row.median ? (100 * row.median) / maxGroup : 0}%` }} />
              </span>
            </div>
          ))}
        </figure>
      </section>

      <section className={styles.section} aria-labelledby="camere-title">
        <h2 id="camere-title">Camera e Senato</h2>
        <figure className={styles.figure} aria-labelledby="camere-caption">
          <figcaption id="camere-caption">
            <strong>Imponibile mediano per Camera</strong>
            <span>Dichiarazioni {chartYear} · tra parentesi le persone con imponibile in archivio</span>
          </figcaption>
          {chambers.map((row) => (
            <div key={row.chamber} className={styles.barRow}>
              <span>
                {CHAMBER_LABEL[row.chamber]} <span className={styles.meta}>({integer.format(row.count)})</span>
              </span>
              <strong>{euro(row.median)}</strong>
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
  const [topYear, setTopYear] = useState<"2025" | "2026">("2025");
  const [chartYear, setChartYear] = useState<DeclarationYear>(2025);

  const memberById = useMemo(() => new Map(data.members.map((m) => [m.sourceId, m])), [data.members]);
  const selected = selectedId ? memberById.get(selectedId) ?? null : null;
  const topRows = data.topEarners[topYear];
  const topMax = topRows[0]?.amount ?? 1;
  const paired = data.paired.people;

  return (
    <>
      <section className={styles.section} aria-labelledby="top-title">
        <h2 id="top-title">I dieci redditi più alti</h2>
        <p className={styles.prose}>
          Classifica per reddito imponibile. Le dichiarazioni 2026 sono ancora parziali: per il quadro completo
          conviene guardare il 2025.
        </p>
        <figure className={styles.figure} aria-labelledby="top-caption">
          <figcaption id="top-caption">
            <strong>Reddito imponibile</strong>
            <span>euro</span>
          </figcaption>
          <div className={styles.toggleRow}>
            {(["2025", "2026"] as const).map((y) => (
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
        <h2 id="governo-title">I membri del Governo in archivio</h2>
        <p className={styles.prose}>
          {integer.format(data.governo.length)} persone con incarico nel Governo Meloni, tra ministri, viceministri e
          sottosegretari. &quot;n.d.&quot; indica che la dichiarazione dell&apos;anno non è in archivio o non riporta
          l&apos;imponibile.
        </p>
        <div className={styles.tableScroll} role="region" aria-labelledby="governo-table" tabIndex={0}>
          <table className={styles.table} id="governo-table">
            <caption>Reddito imponibile dei membri del Governo</caption>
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
                        className={styles.linkButton}
                        onClick={() => setSelectedId(row.sourceId)}
                        aria-haspopup="dialog"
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
          Solo per chi ha l&apos;imponibile in entrambe le dichiarazioni
          {paired ? ` (${integer.format(paired)} persone)` : ""}.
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
                <strong className={styles.delta}>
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