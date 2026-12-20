"use client";

import Link from "next/link";
import { useState } from "react";

import {
  CRITICITA_LABEL,
  ESITO_LABEL,
  GRAVITA_LABEL,
  TIPO_SHORT,
  type DeliberaRow,
  entePath,
} from "@/lib/corte-dei-conti";

import { day } from "./format";
import styles from "./corte-dei-conti.module.css";

function badgeClass(gravita: number): string {
  if (gravita >= 5) return styles.badgeMax;
  if (gravita >= 4) return styles.badgeHigh;
  if (gravita >= 3) return styles.badgeMid;
  return styles.badgeLow;
}

export function DeliberaCard({
  row,
  enteKey,
  titoloAtto = false,
}: {
  row: DeliberaRow;
  enteKey?: string | null;
  /** Nella scheda di un ente il nome è già nel titolo della pagina: si mostra il numero dell'atto. */
  titoloAtto?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const href = enteKey ? entePath(enteKey) : row.codiceIstat ? entePath(`istat:${row.codiceIstat}`) : undefined;
  return (
    <article className={styles.deliberaCard}>
      <header className={styles.deliberaHeader}>
        <div>
          <h3>
            {titoloAtto ? (
              `Delibera ${row.numero ? `n. ${row.numero}/` : ""}${row.anno}`
            ) : href ? (
              <Link href={href}>{row.enteNormalizzato}</Link>
            ) : (
              row.enteNormalizzato
            )}
          </h3>
          <p className={styles.deliberaMeta}>
            {row.sezioneRegionale}
            {row.provinciaSigla ? ` · ${row.provinciaSigla}` : ""} · {row.anno}
            {row.dataDeposito ? ` · deposito ${day(row.dataDeposito)}` : ""}
          </p>
        </div>
        <div className={styles.badges}>
          <span className={styles.badgeTipo}>{TIPO_SHORT[row.tipoCode]}</span>
          <span className={badgeClass(row.gravita)}>{GRAVITA_LABEL[row.gravita]}</span>
          {row.isAllegato ? <span className={styles.badgeMuted}>Allegato</span> : null}
        </div>
      </header>
      {row.esitoCategoria ? (
        <p className={styles.deliberaEsito}>{ESITO_LABEL[row.esitoCategoria]}</p>
      ) : null}
      {row.sintesiBreve ? <p className={styles.deliberaSintesi}>{row.sintesiBreve}</p> : null}
      {row.criticitaTags.length > 0 ? (
        <ul className={styles.tagList}>
          {row.criticitaTags.map((tag) => (
            <li key={tag}>{CRITICITA_LABEL[tag]}</li>
          ))}
        </ul>
      ) : null}
      {row.pqmText ? (
        <div className={styles.pqmBlock}>
          <button type="button" className={styles.linkButton} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            {open ? "Chiudi il dispositivo P.Q.M." : "Mostra il dispositivo P.Q.M."}
          </button>
          {open ? <p className={styles.pqmText}>{row.pqmText}</p> : null}
        </div>
      ) : (
        <p className={styles.deliberaMeta}>P.Q.M. non disponibile in formato leggibile.</p>
      )}
      <p className={styles.links}>
        <a href={row.permalink} target="_blank" rel="noopener noreferrer">
          Atto ufficiale sulla banca dati della Corte dei conti
        </a>
      </p>
    </article>
  );
}