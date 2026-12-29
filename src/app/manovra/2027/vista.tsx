import type { ReactNode } from "react";

import styles from "./misura.module.css";

/** One of the two readings switched by <Misura>. */
export function Vista({ di, children }: Readonly<{ di: "totale" | "abitante"; children: ReactNode }>) {
  return <div className={styles.vista} data-vista={di}>{children}</div>;
}
