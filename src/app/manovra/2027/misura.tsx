"use client";

import { useState, type ReactNode } from "react";

import styles from "./misura.module.css";

/**
 * Total or per resident, for everything inside. Both readings are already in the page, marked
 * with <Vista>: the switch only shows one of them, and without JavaScript the totals stay.
 */
export function Misura({ nota, children }: Readonly<{ nota: ReactNode; children: ReactNode }>) {
  const [misura, setMisura] = useState<"totale" | "abitante">("totale");
  return (
    <div className={styles.misura} data-misura={misura}>
      <div className={styles.scelta}>
        <div className="segmented" role="group" aria-label="Come leggere gli importi">
          <button type="button" aria-pressed={misura === "totale"} onClick={() => setMisura("totale")}>Totale (€)</button>
          <button type="button" aria-pressed={misura === "abitante"} onClick={() => setMisura("abitante")}>Per abitante (€/ab.)</button>
        </div>
        <p>{nota}</p>
      </div>
      {children}
    </div>
  );
}
