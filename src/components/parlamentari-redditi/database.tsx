"use client";

import { useMemo, useState } from "react";

import {
  CHAMBER_LABEL,
  comparableIncome,
  DECLARATION_YEARS,
  matchesChamberFilter,
  sortMembers,
  yoyDelta,
  type ChamberFilter,
  type DeclarationYear,
  type ParlamentariRedditiSnapshot,
  type RedditiMember,
  type SortKey,
} from "@/lib/parlamentari-redditi";

import { DetailSheet, Portrait } from "./detail-sheet";
import { euro, signedEuro } from "./format";
import styles from "./parlamentari-redditi.module.css";

// Rendering ~700 rows with portraits at once makes the page long and slow on phones.
const PAGE_SIZE = 50;

const SORT_LABEL: Record<SortKey, string> = {
  income_desc: "imponibile decrescente",
  income_asc: "imponibile crescente",
  yoy_desc: "variazione 2025-2026 decrescente",
  yoy_asc: "variazione 2025-2026 crescente",
  name: "nome",
};

function yearCell(member: RedditiMember, year: DeclarationYear) {
  const declaration = member.declarations.find((d) => d.declarationYear === year);
  if (!declaration) return <span>Nessuna dichiarazione {year}</span>;
  const comparable = comparableIncome(member, year);
  if (comparable !== null) return euro(comparable);
  if (declaration.redditoComplessivo !== null) {
    return <span>{euro(declaration.redditoComplessivo)} complessivo</span>;
  }
  return <span>Importo non leggibile</span>;
}

export function ParlamentariDatabaseInteractive({ data }: { data: ParlamentariRedditiSnapshot }) {
  const [year, setYear] = useState<DeclarationYear>(2025);
  const [chamber, setChamber] = useState<ChamberFilter>("tutte");
  const [gruppo, setGruppo] = useState<string>("tutti");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("income_desc");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const memberById = useMemo(() => new Map(data.members.map((m) => [m.sourceId, m])), [data.members]);
  const selected = selectedId ? memberById.get(selectedId) ?? null : null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = data.members.filter((member) => {
      if (!matchesChamberFilter(member, chamber)) return false;
      if (gruppo !== "tutti" && member.gruppo !== gruppo) return false;
      if (!q) return true;
      return member.fullName.toLowerCase().includes(q) || (member.gruppo ?? "").toLowerCase().includes(q);
    });
    return sortMembers(rows, sort, year);
  }, [data.members, chamber, gruppo, query, sort, year]);

  const withFigure = filtered.filter((m) => comparableIncome(m, year) !== null).length;
  const shown = filtered.slice(0, visible);
  // Any filter change starts again from the first page.
  const resetPage = () => setVisible(PAGE_SIZE);

  return (
    <>
      <section className={styles.section} aria-labelledby="banca-dati-title" id="banca-dati">
        <h2 id="banca-dati-title">Cerca un parlamentare</h2>
        <p className={styles.prose}>
          Per ogni anno mostriamo il reddito imponibile dichiarato. La scheda di ogni persona riporta anche il
          complessivo, l&apos;imposta lorda e i link ai documenti ufficiali.
        </p>

        <div className={styles.filters}>
          <div className={styles.filterGrid}>
            <label>
              Anno della dichiarazione
              <select
                value={year}
                onChange={(e) => {
                  setYear(Number(e.target.value) as DeclarationYear);
                  resetPage();
                }}
              >
                {[...DECLARATION_YEARS].reverse().map((y) => (
                  <option key={y} value={y}>
                    {y} (redditi {y - 1})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Istituzione
              <select
                value={chamber}
                onChange={(e) => {
                  setChamber(e.target.value as ChamberFilter);
                  resetPage();
                }}
              >
                <option value="tutte">Tutte</option>
                <option value="camera">Camera</option>
                <option value="senato">Senato</option>
                <option value="governo">Membri del Governo</option>
              </select>
            </label>
            <label>
              Gruppo
              <select
                value={gruppo}
                onChange={(e) => {
                  setGruppo(e.target.value);
                  resetPage();
                }}
              >
                <option value="tutti">Tutti</option>
                {data.gruppi.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Ordina per
              <select
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as SortKey);
                  resetPage();
                }}
              >
                <option value="income_desc">Imponibile più alto</option>
                <option value="income_asc">Imponibile più basso</option>
                <option value="yoy_desc">Aumento 2025-2026 più ampio</option>
                <option value="yoy_asc">Calo 2025-2026 più ampio</option>
                <option value="name">Nome</option>
              </select>
            </label>
          </div>
          <label>
            Cerca per nome o gruppo
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                resetPage();
              }}
              placeholder="Es. Rossi, Lega, Misto"
            />
          </label>
          <p className={styles.summaryLine} aria-live="polite">
            {filtered.length} profili · {withFigure} con imponibile {year} · ordinati per {SORT_LABEL[sort]}
          </p>
        </div>

        <ul className={styles.personList} aria-label="Elenco dei profili">
          {shown.map((member) => {
            const delta = yoyDelta(member);
            return (
              <li key={member.sourceId}>
                <button
                  type="button"
                  className={styles.personRow}
                  onClick={() => setSelectedId(member.sourceId)}
                  aria-haspopup="dialog"
                >
                  <Portrait member={member} />
                  <span>
                    <strong>{member.fullName}</strong>
                    <span>
                      {[
                        member.isGoverno ? member.governoRole ?? "Governo" : null,
                        CHAMBER_LABEL[member.chamber] === "Governo" ? null : CHAMBER_LABEL[member.chamber],
                        member.gruppoAbbr ?? member.gruppo,
                        member.regioneCircoscrizione,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span className={styles.num}>
                    {yearCell(member, year)}
                    {delta !== null && year === 2026 ? (
                      <span className={styles.delta}>{signedEuro(delta)} sul 2025</span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {filtered.length > visible ? (
          <button type="button" className={styles.moreButton} onClick={() => setVisible((v) => v + PAGE_SIZE)}>
            Mostra altri {Math.min(PAGE_SIZE, filtered.length - visible)} profili
          </button>
        ) : null}
      </section>

      <DetailSheet member={selected} open={selectedId !== null} onClose={() => setSelectedId(null)} />
    </>
  );
}
