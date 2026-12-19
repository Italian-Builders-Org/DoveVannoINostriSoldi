"use client";

import { useEffect, useRef } from "react";

import {
  CHAMBER_LABEL,
  DECLARATION_YEARS,
  officialProfileUrl,
  type RedditiMember,
} from "@/lib/parlamentari-redditi";

import { euro } from "./format";
import styles from "./parlamentari-redditi.module.css";

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
}

export function Portrait({ member }: { member: RedditiMember }) {
  if (member.photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- ritratto da fonte istituzionale esterna
      <img className={styles.portrait} src={member.photoUrl} alt="" width={44} height={44} loading="lazy" />
    );
  }
  return <span className={styles.portrait} aria-hidden="true">{initials(member.fullName)}</span>;
}

export function DetailSheet({
  member,
  open,
  onClose,
}: {
  member: RedditiMember | null;
  open: boolean;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  if (!member) return null;
  const profile = officialProfileUrl(member);

  return (
    <dialog
      ref={dialogRef}
      className={styles.sheet}
      aria-labelledby="redditi-sheet-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className={styles.sheetHeader}>
        <div>
          <p className={styles.eyebrow}>
            {CHAMBER_LABEL[member.chamber]}
            {member.isGoverno && member.governoRole ? ` · ${member.governoRole}` : ""}
          </p>
          <h3 id="redditi-sheet-title">{member.fullName}</h3>
        </div>
        <button type="button" className={styles.iconButton} onClick={onClose} aria-label="Chiudi scheda">
          ×
        </button>
      </div>
      <div className={styles.sheetContent}>
        <p>{[member.gruppo, member.regioneCircoscrizione, member.professione].filter(Boolean).join(" · ")}</p>
        <h4>Redditi dichiarati, 2022-2026</h4>
        <div className={styles.timeline}>
          {[...DECLARATION_YEARS].reverse().map((year) => {
            const row = member.declarations.find((d) => d.declarationYear === year);
            return (
              <div key={year} className={styles.timelineRow}>
                <span>
                  <strong>Dichiarazione {year}</strong>
                  {row ? (
                    <small>
                      Redditi {row.taxYear}
                      {row.modello ? ` · ${row.modello}` : ""}
                    </small>
                  ) : (
                    <small>Non presente in archivio</small>
                  )}
                </span>
                <strong>
                  {!row
                    ? "n.d."
                    : row.redditoImponibile !== null
                      ? euro(row.redditoImponibile)
                      : row.redditoComplessivo !== null
                        ? `${euro(row.redditoComplessivo)} (complessivo)`
                        : "importo non leggibile"}
                </strong>
                {row ? (
                  <small>
                    {[
                      row.redditoComplessivo !== null ? `Complessivo (RN1) ${euro(row.redditoComplessivo)}` : null,
                      row.redditoImponibile !== null ? `Imponibile (RN4) ${euro(row.redditoImponibile)}` : null,
                      row.impostaLorda !== null ? `Imposta lorda ${euro(row.impostaLorda)}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                ) : null}
                {row ? (
                  <span className={styles.links}>
                    <a href={row.officialPageUrl} target="_blank" rel="noreferrer">
                      Scheda ufficiale
                    </a>
                    {row.pdfUrl ? (
                      <a href={row.pdfUrl} target="_blank" rel="noreferrer">
                        PDF dichiarazione
                      </a>
                    ) : null}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
        <div className={styles.links}>
          {profile ? (
            <a href={profile} target="_blank" rel="noreferrer">
              Profilo istituzionale
            </a>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}