"use client";

import { useMemo, useState } from "react";

import {
  CHAMBER_LABEL,
  DECLARATION_YEARS,
  type Chamber,
  type DeclarationYear,
  type ParlamentariRedditiSnapshot,
  type RedditiMember,
} from "@/lib/parlamentari-redditi";

import { DetailSheet, Portrait } from "./detail-sheet";
import { euro } from "./format";
import styles from "./parlamentari-redditi.module.css";

type ChamberFilter = "tutte" | Chamber;
type SortKey = "income_desc" | "income_asc" | "yoy_desc" | "yoy_asc" | "name";

function declarationFor(member: RedditiMember, year: DeclarationYear) {
  return member.declarations.find((d) => d.declarationYear === year);
}

function incomeFor(member: RedditiMember, year: DeclarationYear): number | null {
  return declarationFor(member, year)?.redditoRiferimento ?? null;
}

function yoyDelta(member: RedditiMember): number | null {
  const from = incomeFor(member, 2025);
  const to = incomeFor(member, 2026);
  if (from === null || to === null) return null;
  return to - from;
}

const signedEuro = (value: number) => {
  const text = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" }).format(Math.abs(value));
  if (value > 0) return `+${text} €`;
  if (value < 0) return `−${text} €`;
  return `${text} €`;
};

export function ParlamentariDatabaseInteractive({ data }: { data: ParlamentariRedditiSnapshot }) {
  const [year, setYear] = useState<DeclarationYear>(2026);
  const [chamber, setChamber] = useState<ChamberFilter>("tutte");
  const [gruppo, setGruppo] = useState<string>("tutti");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("income_desc");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const memberById = useMemo(() => new Map(data.members.map((m) => [m.sourceId, m])), [data.members]);
  const selected = selectedId ? memberById.get(selectedId) ?? null : null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = data.members.filter((member) => {
      if (chamber !== "tutte" && member.chamber !== chamber) return false;
      if (gruppo !== "tutti" && member.gruppo !== gruppo) return false;
      if (!q) return true;
      return member.fullName.toLowerCase().includes(q) || (member.gruppo ?? "").toLowerCase().includes(q);
    });
    return [...rows].sort((a, b) => {
      if (sort === "name") return a.fullName.localeCompare(b.fullName, "it");
      const incomeA = incomeFor(a, year);
      const incomeB = incomeFor(b, year);
      if (sort === "income_desc" || sort === "income_asc") {
        const va = incomeA ?? -1;
        const vb = incomeB ?? -1;
        return sort === "income_desc"
          ? vb - va || a.fullName.localeCompare(b.fullName, "it")
          : va - vb || a.fullName.localeCompare(b.fullName, "it");
      }
      const da = yoyDelta(a);
      const db = yoyDelta(b);
      const va = da ?? (sort === "yoy_desc" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY);
      const vb = db ?? (sort === "yoy_desc" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY);
      return sort === "yoy_desc"
        ? vb - va || a.fullName.localeCompare(b.fullName, "it")
        : va - vb || a.fullName.localeCompare(b.fullName, "it");
    });
  }, [data.members, chamber, gruppo, query, sort, year]);

  const deposited = filtered.filter((m) => incomeFor(m, year) !== null).length;

  return (
    <>
      <section className={styles.section} aria-labelledby="banca-dati-title" id="banca-dati">
        <h2 id="banca-dati-title">Cerca nell&apos;archivio</h2>
        <p className={styles.prose}>
          Tutti i parlamentari e i membri del Governo della XIX legislatura. Per ogni anno di deposito mostriamo
          il reddito di riferimento ufficiale; apri la scheda per la serie completa e i link al PDF.
        </p>
        <div className={styles.filters}>
          <div className={styles.filterGrid}>
            <label>
              Anno dichiarazione
              <select value={year} onChange={(e) => setYear(Number(e.target.value) as DeclarationYear)}>
                {[...DECLARATION_YEARS].reverse().map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Camera
              <select value={chamber} onChange={(e) => setChamber(e.target.value as ChamberFilter)}>
                <option value="tutte">Tutte</option>
                <option value="camera">Camera</option>
                <option value="senato">Senato</option>
                <option value="governo">Governo</option>
              </select>
            </label>
            <label>
              Gruppo
              <select value={gruppo} onChange={(e) => setGruppo(e.target.value)}>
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
              <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                <option value="income_desc">Reddito più alto</option>
                <option value="income_asc">Reddito più basso</option>
                <option value="yoy_desc">Variazione 2025-2026 (alta)</option>
                <option value="yoy_asc">Variazione 2025-2026 (bassa)</option>
                <option value="name">Cognome e nome</option>
              </select>
            </label>
          </div>
          <label>
            Cerca per nome o gruppo
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Es. Rossi, PD, Europa" />
          </label>
          <p className={styles.summaryLine} aria-live="polite">
            {filtered.length} parlamentari nel filtro · {deposited} con dichiarazione {year} · ordinati per{" "}
            {sort === "income_desc"
              ? "reddito decrescente"
              : sort === "income_asc"
                ? "reddito crescente"
                : sort === "yoy_desc"
                  ? "variazione 2025-2026 decrescente"
                  : sort === "yoy_asc"
                    ? "variazione 2025-2026 crescente"
                    : "nome"}
          </p>
        </div>

        <div className={styles.tableScroll} role="region" aria-label="Elenco parlamentari" tabIndex={0}>
          {filtered.map((member) => {
            const income = incomeFor(member, year);
            const delta = yoyDelta(member);
            return (
              <button
                key={member.sourceId}
                type="button"
                className={styles.personRow}
                onClick={() => setSelectedId(member.sourceId)}
                aria-pressed={selectedId === member.sourceId}
              >
                <Portrait member={member} />
                <span>
                  <strong>{member.fullName}</strong>
                  <span>
                    {[CHAMBER_LABEL[member.chamber], member.gruppoAbbr ?? member.gruppo, member.regioneCircoscrizione]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className={styles.num}>
                  {income === null ? <span>Non depositata ({year})</span> : euro(income)}
                  {delta !== null && year === 2026 ? (
                    <span className={delta >= 0 ? styles.deltaUp : styles.deltaDown}>{signedEuro(delta)} vs 2025</span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <DetailSheet member={selected} open={selectedId !== null} onClose={() => setSelectedId(null)} />
    </>
  );
}